(function (root, factory) {
  'use strict';
  var engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  if (root) root.TreasureEngine = engine;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_KEYS = 100000;
  var MAX_DONATIONS = 100000;
  var UINT32_RANGE = 4294967296;
  var PRIZE_IDS = ['flight', 'menorah', 'extra'];

  function fail(message) { throw new Error(message); }
  function text(value, field, max) {
    if (typeof value !== 'string' || !value.trim() || value.length > (max || 200)) {
      fail('Invalid ' + field);
    }
    return value.trim();
  }
  function timestamp(value) {
    var date = value === undefined ? new Date() : new Date(value);
    if (!Number.isFinite(date.getTime())) fail('Invalid timestamp');
    return date.toISOString();
  }

  // Decimal parsing deliberately rejects fractional kopeks instead of rounding.
  function amountToCents(amount) {
    if (typeof amount !== 'number' && typeof amount !== 'string') fail('Invalid amount');
    if (typeof amount === 'number' && !Number.isFinite(amount)) fail('Invalid amount');
    var raw = String(amount).trim();
    if (raw.length > 24) fail('Amount is too large');
    var match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(raw);
    if (!match) fail('Amount must be nonnegative RUB with at most two decimals');
    var cents = BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0');
    if (cents > BigInt(Number.MAX_SAFE_INTEGER)) fail('Amount exceeds safe integer range');
    return Number(cents);
  }
  function safeAdd(a, b) {
    var result = a + b;
    if (!Number.isSafeInteger(result)) fail('Donation total exceeds safe integer range');
    return result;
  }
  function rublesFromCents(cents) {
    var amount = cents / 100;
    if (amountToCents(amount) !== cents) fail('Amount cannot be represented safely');
    return amount;
  }
  function entitlement(cents, thresholdCents) {
    return Number(BigInt(cents) / BigInt(thresholdCents));
  }
  function keyId(number) { return 'K-' + String(number).padStart(4, '0'); }
  function baseCheck(event) {
    if (!event || event.version !== 1) fail('Unsupported event');
    text(event.id, 'event id');
    if (!Number.isSafeInteger(event.thresholdCents) || event.thresholdCents <= 0 ||
        amountToCents(event.threshold) !== event.thresholdCents) fail('Invalid key threshold');
    if (!Array.isArray(event.donations) || event.donations.length > MAX_DONATIONS ||
        !Array.isArray(event.keys) || event.keys.length > MAX_KEYS ||
        !Array.isArray(event.prizes) || event.prizes.length !== 3) fail('Invalid event collections');
    if (!Number.isSafeInteger(event.nextKeyNumber) || event.nextKeyNumber < 1 ||
        event.nextKeyNumber > MAX_KEYS + 1) fail('Invalid next key number');
    if (!Number.isSafeInteger(event.revision) || event.revision < 0) fail('Invalid revision');
    if (!event.results || typeof event.results !== 'object' || Array.isArray(event.results)) fail('Invalid results');
    return event;
  }
  function createEvent(options) {
    options = options || {};
    var now = timestamp(options.now);
    var threshold = options.threshold === undefined ? 18000 : options.threshold;
    var cents = amountToCents(threshold);
    if (cents <= 0) fail('Threshold must be greater than zero');
    return {
      version: 1,
      id: text(options.id || ('maor-' + now.replace(/[^0-9]/g, '')), 'event id'),
      threshold: rublesFromCents(cents),
      thresholdCents: cents,
      createdAt: now,
      updatedAt: now,
      revision: 0,
      donations: [],
      keys: [],
      nextKeyNumber: 1,
      prizes: [
        { id: 'flight', title: 'טיסה לישראל', enabled: true, state: 'open', snapshot: null, result: null },
        { id: 'menorah', title: 'חנוכייה', enabled: true, state: 'open', snapshot: null, result: null },
        { id: 'extra', title: 'פרס שלישי', enabled: false, state: 'open', snapshot: null, result: null }
      ],
      results: {}
    };
  }

  function totals(donations) {
    var map = new Map();
    donations.forEach(function (donation) {
      var entry = map.get(donation.donorId) || { donorId: donation.donorId, name: donation.name, totalCents: 0 };
      entry.name = donation.name;
      if (donation.confirmed) entry.totalCents = safeAdd(entry.totalCents, donation.amountCents);
      map.set(donation.donorId, entry);
    });
    return map;
  }
  function activeKeys(event) {
    baseCheck(event);
    return event.keys.filter(function (key) { return key.status === 'active'; }).map(function (key) {
      return Object.assign({}, key);
    });
  }
  function donorSummary(event) {
    baseCheck(event);
    var map = totals(event.donations);
    map.forEach(function (entry) { entry.keyIds = []; });
    event.keys.forEach(function (key) {
      if (key.status === 'active' && map.has(key.donorId)) map.get(key.donorId).keyIds.push(key.id);
    });
    return Array.from(map.values()).map(function (entry) {
      return Object.assign({}, entry, { totalAmount: entry.totalCents / 100, keyCount: entry.keyIds.length });
    });
  }
  function getPrize(event, prizeId) {
    baseCheck(event);
    var prize = event.prizes.find(function (item) { return item.id === prizeId; });
    if (!prize) fail('Unknown prize');
    return prize;
  }

  function normalizeDonation(input) {
    if (!input || typeof input.confirmed !== 'boolean') fail('Donation confirmed must be a boolean');
    var cents = amountToCents(input.amount);
    return {
      id: text(input.id, 'donation id'),
      donorId: text(input.donorId, 'donor id'),
      name: text(input.name || 'תורם אנונימי', 'donor name'),
      amount: rublesFromCents(cents),
      amountCents: cents,
      source: text(input.source || 'manual', 'donation source', 100),
      confirmed: input.confirmed
    };
  }
  function upsertDonation(event, input, options) {
    baseCheck(event);
    var donation = normalizeDonation(input);
    var old = event.donations.find(function (item) { return item.id === donation.id; });
    if (old && ['id', 'donorId', 'name', 'amountCents', 'source', 'confirmed'].every(function (field) {
      return old[field] === donation[field];
    })) return event;
    if (!old && event.donations.length >= MAX_DONATIONS) fail('Too many donations');
    var now = timestamp(options && options.now);
    donation.createdAt = old ? old.createdAt : now;
    donation.updatedAt = now;
    var donations = old ? event.donations.map(function (item) {
      return item.id === donation.id ? donation : item;
    }) : event.donations.concat([donation]);
    var map = totals(donations);
    var affected = new Set([donation.donorId]);
    if (old) affected.add(old.donorId);
    var keys = event.keys.map(function (key) { return Object.assign({}, key); });
    var nextNumber = event.nextKeyNumber;

    affected.forEach(function (donorId) {
      var summary = map.get(donorId);
      var entitled = entitlement(summary ? summary.totalCents : 0, event.thresholdCents);
      if (entitled > MAX_KEYS) fail('Too many keys');
      var existing = keys.filter(function (key) {
        return key.donorId === donorId && key.status === 'active';
      }).sort(function (a, b) { return a.number - b.number; });
      existing.forEach(function (key) { if (summary) key.name = summary.name; });
      // Revoke the newest tickets. A revoked number is never reused or renumbered.
      if (existing.length > entitled) {
        existing.slice(entitled).forEach(function (key) {
          key.status = 'revoked';
          key.revokedAt = now;
          key.revocationReason = 'donation-adjustment';
        });
      }
      var count = Math.max(0, entitled - existing.length);
      if (keys.length + count > MAX_KEYS || nextNumber + count > MAX_KEYS + 1) fail('Too many keys');
      for (var i = 0; i < count; i += 1) {
        keys.push({ id: keyId(nextNumber), number: nextNumber, donorId: donorId,
          name: summary.name, status: 'active', issuedAt: now, revokedAt: null });
        nextNumber += 1;
      }
    });
    return Object.assign({}, event, { donations: donations, keys: keys, nextKeyNumber: nextNumber,
      updatedAt: now, revision: event.revision + 1 });
  }

  function replacePrize(event, prize, now, result) {
    var next = Object.assign({}, event, {
      prizes: event.prizes.map(function (item) { return item.id === prize.id ? prize : item; }),
      updatedAt: now,
      revision: event.revision + 1
    });
    if (result) next.results = Object.assign({}, event.results, { [prize.id]: result });
    return next;
  }
  function configurePrize(event, prizeId, updates, options) {
    var prize = getPrize(event, prizeId);
    if (prize.state !== 'open') fail('A frozen prize cannot be edited');
    if (!updates || typeof updates !== 'object') fail('Invalid prize settings');
    var next = Object.assign({}, prize);
    if (updates.title !== undefined) next.title = text(updates.title, 'prize title');
    if (updates.enabled !== undefined) {
      if (typeof updates.enabled !== 'boolean') fail('Invalid enabled setting');
      next.enabled = updates.enabled;
    }
    if (next.title === prize.title && next.enabled === prize.enabled) return event;
    return replacePrize(event, next, timestamp(options && options.now));
  }
  function freezePrize(event, prizeId, options) {
    var prize = getPrize(event, prizeId);
    if (!prize.enabled) fail('Prize is disabled');
    if (prize.state === 'frozen' || prize.state === 'drawn') return event;
    if (prize.state !== 'open') fail('Invalid prize state');
    var pool = activeKeys(event).map(function (key) {
      return Object.freeze({ id: key.id, number: key.number, donorId: key.donorId, name: key.name });
    });
    if (!pool.length) fail('Cannot freeze an empty key pool');
    var now = timestamp(options && options.now);
    var snapshot = Object.freeze({
      id: event.id + ':' + prizeId + ':' + (event.revision + 1),
      prizeId: prizeId,
      title: prize.title,
      threshold: event.threshold,
      thresholdCents: event.thresholdCents,
      frozenAt: now,
      poolSize: pool.length,
      keys: Object.freeze(pool)
    });
    return replacePrize(event, Object.assign({}, prize, { state: 'frozen', snapshot: snapshot }), now);
  }

  function secureUint32() {
    if (typeof globalThis === 'undefined' || !globalThis.crypto || !globalThis.crypto.getRandomValues) {
      fail('Secure randomness is unavailable');
    }
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  }
  function uniformIndex(size, randomUint32) {
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_KEYS) fail('Invalid draw pool size');
    var random = randomUint32 || secureUint32;
    if (typeof random !== 'function') fail('Invalid random source');
    var limit = Math.floor(UINT32_RANGE / size) * size;
    for (var attempts = 0; attempts < 1024; attempts += 1) {
      var value = random();
      if (!Number.isSafeInteger(value) || value < 0 || value >= UINT32_RANGE) fail('Invalid random value');
      if (value < limit) return value % size;
    }
    fail('Random source failed rejection sampling');
  }
  function drawPrize(event, prizeId, options) {
    var prize = getPrize(event, prizeId);
    if (prize.state === 'drawn' && prize.result) return event;
    if (!prize.enabled || prize.state !== 'frozen' || !prize.snapshot) fail('Freeze this prize before drawing');
    var snapshot = prize.snapshot;
    if (!Array.isArray(snapshot.keys) || snapshot.poolSize !== snapshot.keys.length) fail('Invalid frozen pool');
    var index = uniformIndex(snapshot.keys.length, options && options.randomUint32);
    var winner = snapshot.keys[index];
    var now = timestamp(options && options.now);
    var result = Object.freeze({
      prizeId: prizeId,
      keyId: winner.id,
      keyNumber: winner.number,
      donorId: winner.donorId,
      name: winner.name,
      drawnAt: now,
      poolSize: snapshot.keys.length,
      snapshotId: snapshot.id,
      index: index
    });
    return replacePrize(event, Object.assign({}, prize, { state: 'drawn', result: result }), now, result);
  }

  // Call this on JSON import. It validates ledger entitlement and preserved draw records.
  function validateEvent(event) {
    baseCheck(event);
    var donationIds = new Set();
    event.donations.forEach(function (donation) {
      var normalized = normalizeDonation(donation);
      if (donationIds.has(donation.id) || !['id', 'donorId', 'name', 'amount', 'amountCents', 'source', 'confirmed'].every(function (field) {
        return normalized[field] === donation[field];
      })) fail('Invalid donation ledger');
      donationIds.add(donation.id);
    });
    var keyIds = new Set();
    var keyMap = new Map();
    var activeCounts = new Map();
    var maximumNumber = 0;
    event.keys.forEach(function (key) {
      if (!Number.isSafeInteger(key.number) || key.number < 1 || key.number > MAX_KEYS ||
          key.id !== keyId(key.number) || keyIds.has(key.id) ||
          (key.status !== 'active' && key.status !== 'revoked')) fail('Invalid key ledger');
      text(key.donorId, 'key donor id');
      text(key.name, 'key donor name');
      keyIds.add(key.id);
      keyMap.set(key.id, key);
      maximumNumber = Math.max(maximumNumber, key.number);
      if (key.status === 'active') activeCounts.set(key.donorId, (activeCounts.get(key.donorId) || 0) + 1);
    });
    if (maximumNumber + 1 !== event.nextKeyNumber || event.keys.length !== maximumNumber) fail('Invalid key sequence');
    var summaries = totals(event.donations);
    summaries.forEach(function (summary, donorId) {
      if ((activeCounts.get(donorId) || 0) !== entitlement(summary.totalCents, event.thresholdCents)) {
        fail('Key entitlement does not match donations');
      }
      activeCounts.delete(donorId);
    });
    if (activeCounts.size) fail('Active keys have no donor ledger');
    var prizeIds = new Set();
    event.prizes.forEach(function (prize) {
      if (PRIZE_IDS.indexOf(prize.id) < 0 || prizeIds.has(prize.id) || typeof prize.enabled !== 'boolean' ||
          ['open', 'frozen', 'drawn'].indexOf(prize.state) < 0) fail('Invalid prize');
      text(prize.title, 'prize title');
      prizeIds.add(prize.id);
      if (prize.state === 'open') {
        if (prize.snapshot || prize.result || event.results[prize.id]) fail('Open prize has a saved draw');
        return;
      }
      var snapshot = prize.snapshot;
      if (!snapshot || snapshot.prizeId !== prize.id || !Array.isArray(snapshot.keys) ||
          !snapshot.keys.length || snapshot.keys.length > MAX_KEYS || snapshot.poolSize !== snapshot.keys.length ||
          snapshot.thresholdCents !== event.thresholdCents) fail('Invalid frozen pool');
      var frozenIds = new Set();
      snapshot.keys.forEach(function (key) {
        var original = keyMap.get(key.id);
        if (!original || original.number !== key.number || original.donorId !== key.donorId ||
            frozenIds.has(key.id)) fail('Invalid frozen key');
        text(key.name, 'frozen donor name');
        frozenIds.add(key.id);
      });
      if (prize.state === 'drawn') {
        var result = prize.result;
        if (!result || !Number.isSafeInteger(result.index) || result.index < 0 || result.index >= snapshot.keys.length) fail('Invalid result');
        var winner = snapshot.keys[result.index];
        if (result.prizeId !== prize.id || result.snapshotId !== snapshot.id || result.poolSize !== snapshot.keys.length ||
            result.keyId !== winner.id || result.keyNumber !== winner.number || result.donorId !== winner.donorId ||
            result.name !== winner.name || !event.results[prize.id] ||
            !['prizeId', 'keyId', 'keyNumber', 'donorId', 'name', 'drawnAt', 'poolSize', 'snapshotId', 'index'].every(function (field) {
              return event.results[prize.id][field] === result[field];
            })) fail('Result does not match frozen pool');
      } else if (prize.result || event.results[prize.id]) fail('Undrawn prize has a result');
    });
    if (Object.keys(event.results).some(function (id) { return PRIZE_IDS.indexOf(id) < 0; })) fail('Unknown prize result');
    return event;
  }

  return Object.freeze({
    MAX_KEYS: MAX_KEYS,
    createEvent: createEvent,
    amountToCents: amountToCents,
    upsertDonation: upsertDonation,
    activeKeys: activeKeys,
    donorSummary: donorSummary,
    getPrize: getPrize,
    configurePrize: configurePrize,
    freezePrize: freezePrize,
    drawPrize: drawPrize,
    uniformIndex: uniformIndex,
    validateEvent: validateEvent
  });
}));
