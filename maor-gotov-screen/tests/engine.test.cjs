'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const E = require('../public/treasure-engine.js');
const NOW = '2026-12-06T15:00:00.000Z';
const create = () => E.createEvent({ id: 'test-event', now: NOW });
const donation = (id, donorId, amount, name = 'תורם') => ({ id, donorId, amount, name, source: 'manual', confirmed: true });
const add = (event, item) => E.upsertDonation(event, item, { now: NOW });

test('default is one shared key per cumulative 18,000 RUB; split payments accumulate', () => {
  const initial = create();
  const first = add(initial, donation('a', 'donor1', 10000));
  const second = add(first, donation('b', 'donor1', 26000));
  assert.equal(first.keys.length, 0);
  assert.deepEqual(E.activeKeys(second).map(k => k.id), ['K-0001', 'K-0002']);
  assert.equal(initial.donations.length, 0);
  assert.equal(first.donations.length, 1);
  assert.equal(second.prizes[2].enabled, false);
  assert.equal(E.donorSummary(second)[0].totalAmount, 36000);
  E.validateEvent(second);
});

test('a duplicate transaction upsert is idempotent; same names never merge distinct donor IDs', () => {
  let event = add(create(), donation('a', 'donor1', 18000, 'משה'));
  assert.strictEqual(add(event, donation('a', 'donor1', 18000, 'משה')), event);
  event = add(event, donation('b', 'donor2', 9000, 'משה'));
  event = add(event, donation('c', 'donor3', 9000, 'משה'));
  assert.equal(E.activeKeys(event).length, 1);
  assert.equal(E.donorSummary(event).length, 3);
  E.validateEvent(event);
});

test('exact boundaries, confirmation, zero refunds, and cents are handled without rounding', () => {
  let event = add(create(), donation('a', 'one', '17999.99'));
  assert.equal(E.activeKeys(event).length, 0);
  event = add(event, donation('b', 'one', '0.01'));
  assert.equal(E.activeKeys(event).length, 1);
  event = add(event, { ...donation('a', 'one', '17999.99'), confirmed: false });
  assert.equal(E.activeKeys(event).length, 0);
  event = add(event, donation('a', 'one', 36000));
  assert.deepEqual(E.activeKeys(event).map(k => k.id), ['K-0002', 'K-0003']);
  event = add(event, donation('a', 'one', 0));
  assert.equal(E.activeKeys(event).length, 0);
  E.validateEvent(event);
});

test('refunds revoke newest keys; later payments create new immutable numbers', () => {
  let event = add(create(), donation('a', 'one', 54000));
  const before = JSON.stringify(event);
  const refunded = add(event, donation('a', 'one', 18000));
  assert.equal(JSON.stringify(event), before);
  assert.deepEqual(E.activeKeys(refunded).map(k => k.id), ['K-0001']);
  assert.deepEqual(refunded.keys.filter(k => k.status === 'revoked').map(k => k.id), ['K-0002', 'K-0003']);
  event = add(refunded, donation('b', 'one', 18000));
  assert.deepEqual(E.activeKeys(event).map(k => k.id), ['K-0001', 'K-0004']);
  E.validateEvent(event);
});

test('reassigning a transaction recalculates both explicit donor identities', () => {
  let event = add(create(), donation('a', 'one', 18000));
  event = add(event, donation('a', 'two', 18000));
  assert.equal(event.keys[0].status, 'revoked');
  assert.equal(event.keys[1].donorId, 'two');
  assert.equal(event.keys[1].id, 'K-0002');
  E.validateEvent(event);
});

test('frozen pool and donor names remain unchanged after refunds or later donations', () => {
  let event = add(create(), donation('a', 'one', 18000, 'שם בזמן ההקפאה'));
  event = E.freezePrize(event, 'flight', { now: NOW });
  const frozen = JSON.stringify(E.getPrize(event, 'flight').snapshot);
  event = add(event, donation('a', 'one', 0, 'שם חדש'));
  event = add(event, donation('b', 'two', 36000, 'תורם חדש'));
  assert.equal(JSON.stringify(E.getPrize(event, 'flight').snapshot), frozen);
  event = E.drawPrize(event, 'flight', { now: NOW, randomUint32: () => 0 });
  assert.equal(event.results.flight.keyId, 'K-0001');
  assert.equal(event.results.flight.name, 'שם בזמן ההקפאה');
  assert.equal(event.results.flight.poolSize, 1);
  E.validateEvent(event);
  E.validateEvent(JSON.parse(JSON.stringify(event)));
});

test('each chest independently uses the global pool and may pick the same donor', () => {
  let event = add(create(), donation('a', 'one', 18000));
  event = E.configurePrize(event, 'extra', { enabled: true, title: 'פרס נוסף' }, { now: NOW });
  for (const id of ['flight', 'menorah', 'extra']) {
    event = E.freezePrize(event, id, { now: NOW });
    event = E.drawPrize(event, id, { now: NOW, randomUint32: () => 0 });
    assert.equal(event.results[id].keyId, 'K-0001');
  }
  const old = event;
  event = E.drawPrize(event, 'flight', { randomUint32: () => { throw Error('Must not reroll'); } });
  assert.strictEqual(event, old);
  assert.strictEqual(E.freezePrize(event, 'flight'), event);
  E.validateEvent(event);
});

test('unbiased integer selection handles zero, maximum, rejection, and bad entropy', () => {
  assert.equal(E.uniformIndex(3, () => 0), 0);
  assert.equal(E.uniformIndex(2, () => 0xffffffff), 1);
  const values = [0xffffffff, 2];
  assert.equal(E.uniformIndex(3, () => values.shift()), 2);
  assert.equal(values.length, 0);
  assert.throws(() => E.uniformIndex(0, () => 0), /pool size/);
  assert.throws(() => E.uniformIndex(3, () => -1), /random value/);
  assert.throws(() => E.uniformIndex(3, () => 1.5), /random value/);
  assert.throws(() => E.uniformIndex(3, () => 0xffffffff), /rejection sampling/);
});

test('empty pools, disabled prizes, drawing before freeze, and frozen edits are rejected', () => {
  const empty = create();
  assert.throws(() => E.freezePrize(empty, 'flight'), /empty/);
  assert.throws(() => E.freezePrize(empty, 'extra'), /disabled/);
  assert.throws(() => E.drawPrize(empty, 'flight'), /Freeze/);
  let event = add(empty, donation('a', 'one', 18000));
  event = E.freezePrize(event, 'flight', { now: NOW });
  assert.throws(() => E.configurePrize(event, 'flight', { title: 'changed' }), /cannot be edited/);
});

test('invalid monetary values and excessive issuance fail without modifying the input', () => {
  for (const amount of [-1, NaN, Infinity, '1.001', 0.1 + 0.2, '9007199254740991', '18,000']) {
    assert.throws(() => add(create(), donation('a', 'one', amount)));
  }
  assert.equal(E.amountToCents('18000.01'), 1800001);
  assert.equal(E.amountToCents('0'), 0);
  assert.throws(() => E.createEvent({ threshold: 0 }), /greater than zero/);
  assert.throws(() => add(create(), donation('huge', 'one', '90071992547409.91')), /safely/);
  const event = create();
  assert.throws(() => add(event, donation('a', 'one', 18000 * (E.MAX_KEYS + 1))), /Too many keys/);
  assert.equal(event.keys.length, 0);
  assert.equal(event.donations.length, 0);
});

test('import validation detects duplicates, changed entitlement, and modified draw records', () => {
  let event = add(create(), donation('a', 'one', 18000));
  event = E.freezePrize(event, 'flight', { now: NOW });
  event = E.drawPrize(event, 'flight', { now: NOW, randomUint32: () => 0 });
  const clone = () => JSON.parse(JSON.stringify(event));
  let bad = clone();
  bad.donations.push({ ...bad.donations[0] });
  assert.throws(() => E.validateEvent(bad), /ledger/);
  bad = clone();
  bad.keys[0].status = 'revoked';
  assert.throws(() => E.validateEvent(bad), /entitlement/);
  bad = clone();
  bad.prizes[0].result.keyId = 'K-0002';
  assert.throws(() => E.validateEvent(bad), /Result/);
});
