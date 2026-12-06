'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the production crypto path in an isolated runtime. No actual event
// data or browser storage is read or written by these synthetic fixtures.
const source = fs.readFileSync(path.join(__dirname, '../public/treasure-engine.js'), 'utf8');
const NOW = '2026-12-06T16:00:00.000Z';
const donation = (id, donorId, amount, name = donorId) =>
  ({ id, donorId, amount, name, source: 'audit-fixture', confirmed: true });

function engineWithCrypto(getRandomValues) {
  const context = vm.createContext({ module: { exports: {} } });
  if (getRandomValues) context.crypto = { getRandomValues };
  vm.runInContext('Math.random = function () { throw new Error("Insecure RNG must never be used"); };', context);
  vm.runInContext(source, context, { filename: 'treasure-engine.js' });
  return context.module.exports;
}

function threeKeys(E) {
  let event = E.createEvent({ id: 'audit-fixture', now: NOW });
  event = E.upsertDonation(event, donation('gift-a', 'donor-a', 36000), { now: NOW });
  event = E.upsertDonation(event, donation('gift-b', 'donor-b', 18000), { now: NOW });
  return E.freezePrize(event, 'flight', { now: NOW });
}

test('real draw defaults to CSPRNG and rejects the biased UINT32 tail', () => {
  const values = [0xffffffff, 4];
  let calls = 0;
  const E = engineWithCrypto(buffer => {
    calls++;
    assert.equal(Object.prototype.toString.call(buffer), '[object Uint32Array]');
    assert.equal(buffer.length, 1);
    buffer[0] = values.shift();
    return buffer;
  });
  const frozen = threeKeys(E);
  const drawn = E.drawPrize(frozen, 'flight', { now: NOW });
  assert.equal(calls, 2);
  assert.equal(values.length, 0);
  assert.equal(drawn.results.flight.keyId, 'K-0002');
  assert.equal(drawn.results.flight.poolSize, 3);
  assert.equal(E.getPrize(frozen, 'flight').state, 'frozen');
  assert.equal(E.getPrize(frozen, 'flight').result, null);
});

test('unavailable secure entropy fails closed without creating a result', () => {
  const E = engineWithCrypto();
  const frozen = threeKeys(E);
  const before = JSON.stringify(frozen);
  assert.throws(() => E.drawPrize(frozen, 'flight'), /Secure randomness is unavailable/);
  assert.equal(JSON.stringify(frozen), before);
  assert.equal(E.getPrize(frozen, 'flight').state, 'frozen');
  assert.equal(Object.keys(frozen.results).length, 0);
});

test('a saved result survives JSON reload and replay never consumes entropy', () => {
  const firstEngine = engineWithCrypto(buffer => { buffer[0] = 2; return buffer; });
  const drawn = firstEngine.drawPrize(threeKeys(firstEngine), 'flight', { now: NOW });
  let entropyCalls = 0;
  const restoredEngine = engineWithCrypto(() => {
    entropyCalls++;
    throw new Error('Replay must not obtain another random value');
  });
  const restored = restoredEngine.validateEvent(JSON.parse(JSON.stringify(drawn)));
  const resultBefore = JSON.stringify(restored.results.flight);
  for (let i = 0; i < 10; i++) {
    assert.strictEqual(restoredEngine.drawPrize(restored, 'flight'), restored);
    assert.strictEqual(restoredEngine.freezePrize(restored, 'flight'), restored);
  }
  assert.equal(entropyCalls, 0);
  assert.equal(JSON.stringify(restored.results.flight), resultBefore);
  assert.equal(restored.results.flight.keyId, 'K-0003');
});

test('every frozen key remains selectable; revoked-before and issued-after keys are excluded', () => {
  let entropy = 0;
  const E = engineWithCrypto(buffer => { buffer[0] = entropy; return buffer; });
  let event = E.createEvent({ id: 'audit-snapshot-fixture', now: NOW });
  event = E.upsertDonation(event, donation('gift-a', 'donor-a', 54000), { now: NOW });
  event = E.upsertDonation(event, donation('gift-b', 'donor-b', 36000, 'Frozen name'), { now: NOW });
  event = E.upsertDonation(event, donation('gift-a', 'donor-a', 18000), { now: NOW });
  event = E.freezePrize(event, 'flight', { now: NOW });
  const snapshot = E.getPrize(event, 'flight').snapshot;
  const eligible = Array.from(snapshot.keys, key => key.id);
  assert.deepEqual(eligible, ['K-0001', 'K-0004', 'K-0005']);

  // None of these later changes can alter the closed prize's population.
  event = E.upsertDonation(event, donation('gift-a', 'donor-a', 54000), { now: NOW });
  event = E.upsertDonation(event, donation('gift-c', 'donor-c', 18000), { now: NOW });
  event = E.upsertDonation(event, donation('gift-b', 'donor-b', 36000, 'Updated name'), { now: NOW });
  const winners = [];
  const donorWins = new Map();
  for (entropy = 0; entropy < eligible.length; entropy++) {
    const drawn = E.drawPrize(event, 'flight', { now: NOW });
    const result = drawn.results.flight;
    winners.push(result.keyId);
    donorWins.set(result.donorId, (donorWins.get(result.donorId) || 0) + 1);
    assert.equal(result.poolSize, 3);
    assert.equal(result.snapshotId, snapshot.id);
    if (result.donorId === 'donor-b') assert.equal(result.name, 'Frozen name');
    E.validateEvent(JSON.parse(JSON.stringify(drawn)));
  }
  assert.deepEqual(winners, eligible);
  assert.equal(donorWins.get('donor-a'), 1);
  assert.equal(donorWins.get('donor-b'), 2);
  assert.equal(donorWins.has('donor-c'), false);
});
