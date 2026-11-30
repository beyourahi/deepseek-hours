import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

/**
 * @typedef {object} DshStatusShape
 * @property {boolean} peak
 * @property {1 | 2} multiplier
 * @property {'Peak' | 'Off-Peak'} label
 * @property {'2x' | '1x'} short
 * @property {number} nextMs
 * @property {string} nextLabel
 * @property {boolean} nextPeak
 */

/**
 * @typedef {object} DshPartsShape
 * @property {number} dow
 * @property {number} minute
 * @property {number} dayStartMs
 */

/**
 * @typedef {object} DshParamShape
 * @property {number | null} atMs
 */

/**
 * @typedef {object} DshSchedule
 * @property {(envDate: string, fallbackMs: number) => number} dshResolveNow
 * @property {(ms: number) => DshPartsShape} dshParts
 * @property {() => ReadonlyArray<readonly [number, number]>} dshPeakWindows
 * @property {(ms: number) => boolean} dshIsPeak
 * @property {(ms: number) => number} dshNextSwitch
 * @property {(ms: number) => string} dshFormatClock
 * @property {(nextMs: number, nowMs: number) => string} dshFormatSwitch
 * @property {(ms: number) => DshStatusShape} dshStatus
 * @property {(param: string) => DshParamShape} dshParseParam
 */

const SOURCE = readFileSync('Scripts/deepseek-hours/lib/schedule.js', 'utf8');
const context = /** @type {DshSchedule} */ ({});
vm.runInNewContext(SOURCE, context);
const api = context;

/**
 * Copy a vm-realm object into this realm so strict deep equality only compares values.
 *
 * @template {object} T
 * @param {T} value
 * @returns {T}
 */
function plain(value) {
  return { ...value };
}

// Dhaka is UTC+6, so local time is UTC plus six hours.
const MON_0600 = Date.parse('2026-11-30T00:00:00Z');
const MON_065959999 = Date.parse('2026-11-30T00:59:59.999Z');
const MON_0700 = Date.parse('2026-11-30T01:00:00Z');
const MON_1000 = Date.parse('2026-11-30T04:00:00Z');
const MON_1030 = Date.parse('2026-11-30T04:30:00Z');
const MON_1200 = Date.parse('2026-11-30T06:00:00Z');
const MON_1600 = Date.parse('2026-11-30T10:00:00Z');
const TUE_0700 = Date.parse('2026-12-01T01:00:00Z');
const TUE_095959999 = Date.parse('2026-12-01T03:59:59.999Z');
const TUE_1000 = Date.parse('2026-12-01T04:00:00Z');
const TUE_1200 = Date.parse('2026-12-01T06:00:00Z');
const TUE_155959999 = Date.parse('2026-12-01T09:59:59.999Z');
const TUE_1600 = Date.parse('2026-12-01T10:00:00Z');
const FRI_155959999 = Date.parse('2026-12-04T09:59:59.999Z');
const FRI_1600 = Date.parse('2026-12-04T10:00:00Z');
const MON_NEXT_0700 = Date.parse('2026-12-07T01:00:00Z');
const DAY_MS = 86400000;

test('dshIsPeak is true at Mon 07:00 and false a millisecond earlier', function () {
  assert.equal(api.dshIsPeak(MON_0700), true);
  assert.equal(api.dshIsPeak(MON_065959999), false);
});

test('dshIsPeak windows are half-open on Tue-Fri', function () {
  for (let day = 0; day < 4; day += 1) {
    const offset = day * DAY_MS;
    assert.equal(api.dshIsPeak(TUE_095959999 + offset), true, '09:59:59.999 peak');
    assert.equal(api.dshIsPeak(TUE_1000 + offset), false, '10:00 off-peak');
    assert.equal(api.dshIsPeak(TUE_1200 + offset), true, '12:00 peak');
    assert.equal(api.dshIsPeak(TUE_155959999 + offset), true, '15:59:59.999 peak');
    assert.equal(api.dshIsPeak(TUE_1600 + offset), false, '16:00 off-peak');
  }
});

test('dshIsPeak is false all weekend and from Fri 16:00 through Mon 06:59', function () {
  const satStart = Date.parse('2026-12-04T18:00:00Z');
  const sunStart = Date.parse('2026-12-05T18:00:00Z');
  for (let hour = 0; hour < 24; hour += 1) {
    assert.equal(api.dshIsPeak(satStart + hour * 3600000 + 1800000), false);
    assert.equal(api.dshIsPeak(sunStart + hour * 3600000 + 1800000), false);
  }
  const weekendStart = FRI_1600;
  const weekendEnd = Date.parse('2026-12-07T00:59:00Z');
  for (let ms = weekendStart; ms <= weekendEnd; ms += 900000) {
    assert.equal(api.dshIsPeak(ms), false);
  }
});

test('dshNextSwitch walks weekday boundaries', function () {
  assert.equal(api.dshNextSwitch(MON_0600), MON_0700);
  assert.equal(api.dshNextSwitch(MON_0700), MON_1000);
  assert.equal(api.dshNextSwitch(MON_1030), MON_1200);
  assert.equal(api.dshNextSwitch(MON_1200), MON_1600);
  assert.equal(api.dshNextSwitch(MON_1600), TUE_0700);
});

test('dshNextSwitch skips the weekend without a special case', function () {
  assert.equal(api.dshNextSwitch(FRI_155959999), FRI_1600);
  assert.equal(api.dshNextSwitch(FRI_1600), MON_NEXT_0700);
  assert.equal(api.dshNextSwitch(FRI_1600) - FRI_1600, 63 * 3600000);
  assert.equal(api.dshNextSwitch(Date.parse('2026-12-05T06:00:00Z')), MON_NEXT_0700);
  assert.equal(api.dshNextSwitch(Date.parse('2026-12-06T17:59:00Z')), MON_NEXT_0700);
});

test('dshNextSwitch is strictly future and flips dshIsPeak over two weeks', function () {
  const start = MON_0600;
  const end = start + 14 * DAY_MS;
  for (let ms = start; ms < end; ms += 900000) {
    const nextMs = api.dshNextSwitch(ms);
    assert.ok(nextMs > ms, 'next switch must be strictly later');
    assert.equal(api.dshIsPeak(nextMs), !api.dshIsPeak(ms), 'state must flip at the switch');
  }
});

test('dshNextSwitch handles year rollover and a Dhaka/UTC date mismatch', function () {
  const thursday1600 = Date.parse('2026-12-31T10:00:00Z');
  assert.equal(api.dshNextSwitch(thursday1600), Date.parse('2027-01-01T01:00:00Z'));

  const utcSunday2000 = Date.parse('2026-11-29T20:00:00Z');
  assert.equal(api.dshIsPeak(utcSunday2000), false);
  assert.equal(api.dshNextSwitch(utcSunday2000), MON_0700);
  assert.equal(api.dshFormatSwitch(MON_0700, utcSunday2000), '7 AM');
});

test('dshFormatClock renders 12-hour Dhaka time', function () {
  assert.equal(api.dshFormatClock(MON_0700), '7 AM');
  assert.equal(api.dshFormatClock(MON_1000), '10 AM');
  assert.equal(api.dshFormatClock(MON_1200), '12 PM');
  assert.equal(api.dshFormatClock(MON_1600), '4 PM');
  assert.equal(api.dshFormatClock(Date.parse('2026-11-30T18:05:00Z')), '12:05 AM');
  assert.equal(api.dshFormatClock(Date.parse('2026-11-30T18:00:00Z')), '12 AM');
  assert.equal(api.dshFormatClock(Date.parse('2026-12-01T07:30:00Z')), '1:30 PM');
});

test('dshFormatSwitch uses relative day words', function () {
  assert.equal(api.dshFormatSwitch(MON_1000, MON_0700), '10 AM');
  assert.equal(api.dshFormatSwitch(MON_0700, Date.parse('2026-11-29T20:00:00Z')), '7 AM');
  assert.equal(api.dshFormatSwitch(TUE_0700, MON_1600), 'tomorrow 7 AM');
  assert.equal(api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-06T06:00:00Z')), 'tomorrow 7 AM');
  assert.equal(
    api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-05T06:00:00Z')),
    'day after tomorrow 7 AM'
  );
  assert.equal(api.dshFormatSwitch(MON_NEXT_0700, FRI_1600), 'Mon 7 AM');
  assert.equal(api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-04T17:59:59.999Z')), 'Mon 7 AM');
  assert.equal(api.dshFormatSwitch(Date.parse('2026-11-30T14:00:00Z'), MON_1000), 'tonight 8 PM');
  assert.equal(
    api.dshFormatSwitch(Date.parse('2026-12-01T14:30:00Z'), MON_1000),
    'tomorrow night 8:30 PM'
  );
});

test('every reachable footer label is one of the allowed phrases', function () {
  const allowed = /^(?:(?:tomorrow|day after tomorrow) )?(?:7|10|12|4) (?:AM|PM)$|^Mon 7 AM$/;
  const instants = [];
  const end = MON_0600 + 7 * DAY_MS;
  for (let ms = MON_0600; ms <= end; ms += 900000) {
    instants.push(ms);
  }
  const nextSwitches = new Set(instants.map(function (ms) {
    return api.dshNextSwitch(ms);
  }));
  for (const nextMs of nextSwitches) {
    instants.push(nextMs - 1);
  }
  const labels = instants.map(function (ms) {
    return api.dshStatus(ms).nextLabel;
  });
  let longest = '';
  for (const label of labels) {
    assert.ok(allowed.test(label), 'unexpected footer label ' + label);
    assert.equal(label.includes(':00'), false, 'round minutes must drop :00: ' + label);
    assert.equal(label.includes('night'), false, 'no night wording for reachable instants: ' + label);
    if (label.length > longest.length) {
      longest = label;
    }
  }
  assert.equal(longest, 'day after tomorrow 7 AM');
});

test('dshStatus reports peak and off-peak states consistently', function () {
  assert.deepEqual(plain(api.dshStatus(MON_0700)), {
    peak: true,
    multiplier: 2,
    label: 'Peak',
    short: '2x',
    nextMs: MON_1000,
    nextLabel: '10 AM',
    nextPeak: false
  });
  assert.deepEqual(plain(api.dshStatus(MON_1000)), {
    peak: false,
    multiplier: 1,
    label: 'Off-Peak',
    short: '1x',
    nextMs: MON_1200,
    nextLabel: '12 PM',
    nextPeak: true
  });
});

test('dshStatus and dshParts reject non-finite instants', function () {
  assert.throws(function () {
    api.dshStatus(NaN);
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshStatus(Infinity);
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshParts(NaN);
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshParts(Infinity);
  }, { name: 'RangeError' });
});

test('dshResolveNow falls back only for unusable dates', function () {
  const fallback = Date.parse('2026-12-01T02:00:00Z');
  assert.equal(api.dshResolveNow('2026-12-01T02:00:00Z', 1), fallback);
  assert.equal(api.dshResolveNow('', 1234), 1234);
  assert.equal(api.dshResolveNow('garbage', 1234), 1234);
  assert.throws(function () {
    api.dshResolveNow('garbage', NaN);
  }, { name: 'RangeError' });
});

test('dshParseParam accepts only ISO-8601 instants', function () {
  const iso = Date.parse('2026-12-01T02:00:00Z');
  assert.deepEqual(plain(api.dshParseParam('')), { atMs: null });
  assert.deepEqual(plain(api.dshParseParam('small')), { atMs: null });
  assert.deepEqual(plain(api.dshParseParam('accessoryRectangular')), { atMs: null });
  assert.deepEqual(plain(api.dshParseParam('5')), { atMs: null });
  assert.deepEqual(plain(api.dshParseParam('2026-12-01')), { atMs: null });
  assert.deepEqual(plain(api.dshParseParam('2026-12-01T02:00:00Z')), { atMs: iso });
  assert.deepEqual(plain(api.dshParseParam('2026-12-01T08:00:00+06:00')), { atMs: iso });
  assert.deepEqual(plain(api.dshParseParam('bogus 2026-12-01T02:00:00Z')), { atMs: iso });
});

test('the shipped schedule source stays a pure global script', function () {
  const forbidden = ['import', 'export', 'module.exports', 'require(', 'Date.now', 'Intl'];
  for (const token of forbidden) {
    assert.equal(SOURCE.includes(token), false, 'schedule.js must not contain ' + token);
  }
});
