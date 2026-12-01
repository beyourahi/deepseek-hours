import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

/**
 * @typedef {object} DshRateShape
 * @property {number} multiplier
 * @property {string} label
 * @property {string} short
 */

/**
 * @typedef {object} DshTestVectorShape
 * @property {string} name
 * @property {string} utc
 * @property {string} timeZone
 * @property {boolean} isPeak
 * @property {number} multiplier
 * @property {string} nextSwitch
 * @property {string} prevSwitch
 * @property {string} windowStart
 * @property {number} progress
 */

/**
 * @typedef {object} DshScheduleDataShape
 * @property {number} version
 * @property {string} timezone
 * @property {string} defaultDisplayTimeZone
 * @property {number[]} weekdays
 * @property {Array<[number, number]>} peakWindowsUtc
 * @property {{peak: DshRateShape, offPeak: DshRateShape}} rates
 * @property {DshTestVectorShape[]} testVectors
 */

/**
 * @typedef {object} DshStatusShape
 * @property {boolean} peak
 * @property {1 | 2} multiplier
 * @property {'Peak' | 'Off-Peak'} label
 * @property {'2x' | '1x'} short
 * @property {number} nextMs
 * @property {string} nextLabel
 * @property {boolean} nextPeak
 * @property {number} windowStartMs
 * @property {number} windowDurationMs
 * @property {number} progress
 * @property {string} nextRateLabel
 * @property {string} untilLabel
 * @property {number} remainingMs
 * @property {string} remainingLabel
 * @property {string} timeZone
 */

/**
 * @typedef {object} DshPartsShape
 * @property {number} dow
 * @property {number} minute
 * @property {number} dayStartMs
 * @property {number} year
 * @property {number} month
 * @property {number} day
 * @property {number} offsetMinutes
 * @property {string} timeZone
 */

/**
 * @typedef {object} DshParamShape
 * @property {number | null} atMs
 * @property {string | null} tz
 * @property {string | null} url
 */

/**
 * @typedef {object} DshSegmentShape
 * @property {number} startMs
 * @property {number} endMs
 * @property {boolean} peak
 * @property {boolean} active
 * @property {boolean} upcoming
 */

/**
 * @typedef {object} DshPeakWindowShape
 * @property {number} startMs
 * @property {number} endMs
 * @property {boolean} active
 * @property {boolean} upcoming
 */

/**
 * @typedef {object} DshDayScheduleShape
 * @property {string} timeZone
 * @property {number} dayStartMs
 * @property {number} dayEndMs
 * @property {number} year
 * @property {number} month
 * @property {number} day
 * @property {DshSegmentShape[]} segments
 * @property {DshPeakWindowShape[]} peakWindows
 */

/**
 * @typedef {object} DshSchedule
 * @property {(envDate: string, fallbackMs: number) => number} dshResolveNow
 * @property {() => DshScheduleDataShape} dshScheduleData
 * @property {(overrideTz?: string) => string} dshResolveTimeZone
 * @property {(tz: string) => number | null} dshParseFixedOffset
 * @property {(tz: string) => boolean} dshIsValidTimeZone
 * @property {(ms: number, timeZone?: string) => DshPartsShape} dshParts
 * @property {() => ReadonlyArray<readonly [number, number]>} dshPeakWindows
 * @property {(ms: number) => boolean} dshIsPeak
 * @property {(ms: number) => number} dshNextSwitch
 * @property {(ms: number) => number} dshPrevSwitch
 * @property {(ms: number, timeZone?: string) => string} dshFormatClock
 * @property {(nextMs: number, nowMs: number, timeZone?: string) => string} dshFormatSwitch
 * @property {(nextMs: number, nowMs: number, timeZone?: string) => string} dshFormatUntil
 * @property {(nextPeak: boolean, nextMs: number, nowMs: number, timeZone?: string) => string} dshFormatNextRate
 * @property {(remainingMs: number) => string} dshFormatDuration
 * @property {(ms: number, timeZone?: string) => DshStatusShape} dshStatus
 * @property {(ms: number, timeZone?: string) => DshDayScheduleShape} dshDaySchedule
 * @property {(param: string) => DshParamShape} dshParseParam
 */

/** @type {DshScheduleDataShape} */
const SCHEDULE_JSON = JSON.parse(readFileSync('Scripts/deepseek-hours/schedule.json', 'utf8'));

const SOURCE = readFileSync('Scripts/deepseek-hours/lib/schedule.js', 'utf8');
const context = /** @type {DshSchedule} */ ({});
vm.runInNewContext(SOURCE, context);
const api = context;

/**
 * Load the shipped source into its own vm realm with the supplied runtime globals.
 *
 * @param {object} globals
 * @returns {DshSchedule}
 */
function loadApi(globals) {
  const sandbox = { ...globals };
  vm.runInNewContext(SOURCE, sandbox);
  return /** @type {DshSchedule} */ (sandbox);
}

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

/**
 * Copy any vm-realm value into this realm through JSON.
 *
 * @template T
 * @param {T} value
 * @returns {T}
 */
function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * @param {string} value
 * @returns {(key: string) => string}
 */
function env(value) {
  return function (key) {
    return key === 'timeline-time-zone' ? value : '';
  };
}

/**
 * @param {() => unknown} readJSON
 * @returns {{ exists: (path: string) => boolean, read: (path: string) => string, readJSON: (path: string) => unknown }}
 */
function fileWith(readJSON) {
  return {
    exists: function (path) {
      return true;
    },
    read: function (path) {
      return '';
    },
    readJSON: readJSON
  };
}

/**
 * Minimal Intl.DateTimeFormat stand-in for deterministic time-zone resolution tests.
 *
 * @param {string} defaultZone
 * @param {string[]} acceptedZones
 * @returns {object}
 */
function makeIntl(defaultZone, acceptedZones) {
  /**
   * @param {string} [locale]
   * @param {{ timeZone?: string }} [options]
   * @returns {{ resolvedOptions: () => { timeZone?: string }, formatToParts: () => unknown[] }}
   */
  function DateTimeFormat(locale, options) {
    const zone = options && options.timeZone;
    if (zone === undefined) {
      return {
        resolvedOptions: function () {
          return { timeZone: defaultZone };
        },
        formatToParts: function () {
          return [];
        }
      };
    }
    if (acceptedZones.indexOf(zone) === -1) {
      throw new RangeError('unrecognised time zone ' + zone);
    }
    return {
      resolvedOptions: function () {
        return { timeZone: zone };
      },
      formatToParts: function () {
        return [];
      }
    };
  }
  return { DateTimeFormat: DateTimeFormat };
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

test('schedule.json keeps the canonical UTC contract', function () {
  assert.equal(SCHEDULE_JSON.version, 1);
  assert.equal(SCHEDULE_JSON.timezone, 'UTC');
  assert.equal(SCHEDULE_JSON.defaultDisplayTimeZone, 'Asia/Dhaka');
  assert.deepEqual(SCHEDULE_JSON.weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(SCHEDULE_JSON.peakWindowsUtc, [
    [60, 240],
    [360, 600]
  ]);
  assert.deepEqual(SCHEDULE_JSON.rates, {
    peak: { multiplier: 2, label: 'Peak', short: '2x' },
    offPeak: { multiplier: 1, label: 'Off-Peak', short: '1x' }
  });
  assert.ok(SCHEDULE_JSON.testVectors.length >= 10, 'shared vectors are present');
  for (const vector of SCHEDULE_JSON.testVectors) {
    assert.equal(typeof vector.name, 'string', 'vector has a name');
    assert.ok(Number.isFinite(Date.parse(vector.utc)), vector.name + ' utc parses');
    assert.ok(Number.isFinite(Date.parse(vector.nextSwitch)), vector.name + ' next switch parses');
    assert.ok(Number.isFinite(Date.parse(vector.prevSwitch)), vector.name + ' previous switch parses');
    assert.ok(vector.progress >= 0 && vector.progress <= 1, vector.name + ' progress is bounded');
  }
});

test('dshScheduleData mirrors schedule.json with or without $file', function () {
  const fromFile = loadApi({
    $file: fileWith(function () {
      return JSON.parse(JSON.stringify(SCHEDULE_JSON));
    })
  });
  assert.deepEqual(toPlain(fromFile.dshScheduleData()), SCHEDULE_JSON);

  const noFile = loadApi({});
  assert.deepEqual(toPlain(noFile.dshScheduleData()), SCHEDULE_JSON);

  const throwing = loadApi({
    $file: fileWith(function () {
      throw new Error('missing file');
    })
  });
  assert.deepEqual(toPlain(throwing.dshScheduleData()), SCHEDULE_JSON);

  const malformed = loadApi({
    $file: fileWith(function () {
      return { version: 1, weekdays: 'nope' };
    })
  });
  assert.deepEqual(toPlain(malformed.dshScheduleData()), SCHEDULE_JSON);

  const altered = JSON.parse(JSON.stringify(SCHEDULE_JSON));
  altered.peakWindowsUtc = [[0, 60]];
  const custom = loadApi({
    $file: fileWith(function () {
      return altered;
    })
  });
  assert.deepEqual(toPlain(custom.dshScheduleData()).peakWindowsUtc, [[0, 60]]);
});

test('dshPeakWindows reads the canonical UTC windows', function () {
  assert.deepEqual(toPlain(api.dshPeakWindows()), [
    [60, 240],
    [360, 600]
  ]);
});

test('shared test vectors cover UTC, Dhaka, Shanghai, and New York', function () {
  const zones = SCHEDULE_JSON.testVectors.map(function (vector) {
    return vector.timeZone;
  });
  for (const zone of ['UTC', 'Asia/Dhaka', 'Asia/Shanghai', 'America/New_York']) {
    assert.ok(zones.indexOf(zone) > -1, 'vectors cover ' + zone);
  }
  const nyMonths = SCHEDULE_JSON.testVectors
    .filter(function (vector) {
      return vector.timeZone === 'America/New_York';
    })
    .map(function (vector) {
      return new Date(Date.parse(vector.utc)).getUTCMonth();
    });
  assert.ok(nyMonths.indexOf(6) > -1, 'summer vectors cover EDT');
  assert.ok(nyMonths.indexOf(11) > -1, 'winter vectors cover EST');
});

test('shared test vectors agree on UTC peak state and switches', function () {
  for (const vector of SCHEDULE_JSON.testVectors) {
    const ms = Date.parse(vector.utc);
    assert.ok(Number.isFinite(ms), vector.name + ' has a finite instant');
    assert.equal(api.dshIsPeak(ms), vector.isPeak, vector.name + ' peak state');
    assert.equal(api.dshNextSwitch(ms), Date.parse(vector.nextSwitch), vector.name + ' next switch');
    assert.equal(api.dshPrevSwitch(ms), Date.parse(vector.prevSwitch), vector.name + ' previous switch');
    const status = api.dshStatus(ms, vector.timeZone);
    assert.equal(status.peak, vector.isPeak, vector.name + ' status peak');
    assert.equal(status.multiplier, vector.multiplier, vector.name + ' multiplier');
    assert.equal(status.windowStartMs, Date.parse(vector.windowStart), vector.name + ' window start');
    assert.equal(
      status.windowDurationMs,
      Date.parse(vector.nextSwitch) - Date.parse(vector.windowStart),
      vector.name + ' window duration'
    );
    assert.ok(status.progress >= 0 && status.progress <= 1, vector.name + ' progress bounds');
    assert.ok(Math.abs(status.progress - vector.progress) < 0.000001, vector.name + ' progress');
    assert.equal(status.timeZone, vector.timeZone);
  }
});

test('dshResolveTimeZone follows override, env, system, Intl, then Dhaka', function () {
  const accepted = ['Asia/Shanghai', 'America/New_York', 'Asia/Tokyo', 'Europe/London'];
  const intl = makeIntl('Asia/Tokyo', accepted);
  const both = loadApi({
    Intl: intl,
    $getenv: env('Asia/Shanghai'),
    $system: { timeZone: 'America/New_York' }
  });
  assert.equal(both.dshResolveTimeZone(), 'Asia/Shanghai');
  assert.equal(both.dshResolveTimeZone('Europe/London'), 'Europe/London');
  assert.equal(both.dshResolveTimeZone('Mars/Olympus'), 'Asia/Shanghai');
  assert.equal(both.dshResolveTimeZone('UTC+05:30'), 'UTC+05:30');

  const systemOnly = loadApi({
    Intl: intl,
    $getenv: env(''),
    $system: { timeZone: 'America/New_York' }
  });
  assert.equal(systemOnly.dshResolveTimeZone(), 'America/New_York');
  assert.equal(systemOnly.dshResolveTimeZone('bogus'), 'America/New_York');

  const intlOnly = loadApi({
    Intl: intl,
    $getenv: env(''),
    $system: { timeZone: 'bogus' }
  });
  assert.equal(intlOnly.dshResolveTimeZone(), 'Asia/Tokyo');

  const none = loadApi({
    Intl: makeIntl('', accepted),
    $getenv: env(''),
    $system: { timeZone: '' }
  });
  assert.equal(none.dshResolveTimeZone(), 'Asia/Dhaka');
});

test('dshParseFixedOffset accepts bounded offsets and rejects the rest', function () {
  assert.equal(api.dshParseFixedOffset('UTC'), 0);
  assert.equal(api.dshParseFixedOffset('GMT'), 0);
  assert.equal(api.dshParseFixedOffset('+05:30'), 330);
  assert.equal(api.dshParseFixedOffset('-04:00'), -240);
  assert.equal(api.dshParseFixedOffset('UTC+6'), 360);
  assert.equal(api.dshParseFixedOffset('GMT-3'), -180);
  assert.equal(api.dshParseFixedOffset('+14:00'), 840);
  assert.equal(api.dshParseFixedOffset('-12:00'), -720);
  assert.equal(api.dshParseFixedOffset('+14:30'), null);
  assert.equal(api.dshParseFixedOffset('-12:30'), null);
  assert.equal(api.dshParseFixedOffset('+24:00'), null);
  assert.equal(api.dshParseFixedOffset('Asia/Dhaka'), null);
  assert.equal(api.dshParseFixedOffset('5'), null);
  assert.equal(api.dshParseFixedOffset(''), null);
});

test('dshIsValidTimeZone accepts IANA names and bounded offsets only', function () {
  for (const zone of ['Asia/Dhaka', 'America/New_York', 'UTC', 'GMT', '+05:30', '-04:00', 'UTC+6', '+14:00', '-12:00']) {
    assert.equal(api.dshIsValidTimeZone(zone), true, zone + ' is valid');
  }
  for (const zone of ['', '   ', 'Mars/Phobos', '+14:30', '-12:30', '+24:00', 'Dhaka', 'nowhere']) {
    assert.equal(api.dshIsValidTimeZone(zone), false, zone + ' is invalid');
  }
});

test('dshParts reports civil parts in the resolved display zone', function () {
  assert.deepEqual(plain(api.dshParts(MON_0700, 'Asia/Dhaka')), {
    dow: 1,
    minute: 420,
    dayStartMs: Date.parse('2026-11-29T18:00:00Z'),
    year: 2026,
    month: 11,
    day: 30,
    offsetMinutes: 360,
    timeZone: 'Asia/Dhaka'
  });
  assert.deepEqual(plain(api.dshParts(MON_0700, 'Asia/Shanghai')), {
    dow: 1,
    minute: 540,
    dayStartMs: Date.parse('2026-11-29T16:00:00Z'),
    year: 2026,
    month: 11,
    day: 30,
    offsetMinutes: 480,
    timeZone: 'Asia/Shanghai'
  });
  assert.deepEqual(plain(api.dshParts(MON_0700, 'UTC')), {
    dow: 1,
    minute: 60,
    dayStartMs: Date.parse('2026-11-30T00:00:00Z'),
    year: 2026,
    month: 11,
    day: 30,
    offsetMinutes: 0,
    timeZone: 'UTC'
  });
  assert.deepEqual(plain(api.dshParts(MON_0700, '+05:30')), {
    dow: 1,
    minute: 390,
    dayStartMs: Date.parse('2026-11-29T18:30:00Z'),
    year: 2026,
    month: 11,
    day: 30,
    offsetMinutes: 330,
    timeZone: '+05:30'
  });
  assert.deepEqual(plain(api.dshParts(MON_0700, '-04:00')), {
    dow: 0,
    minute: 1260,
    dayStartMs: Date.parse('2026-11-29T04:00:00Z'),
    year: 2026,
    month: 11,
    day: 29,
    offsetMinutes: -240,
    timeZone: '-04:00'
  });
});

test('dshParts follows America/New_York through EST, EDT, spring forward and fall back', function () {
  assert.deepEqual(plain(api.dshParts(Date.parse('2026-12-07T01:00:00Z'), 'America/New_York')), {
    dow: 0,
    minute: 1200,
    dayStartMs: Date.parse('2026-12-06T05:00:00Z'),
    year: 2026,
    month: 12,
    day: 6,
    offsetMinutes: -300,
    timeZone: 'America/New_York'
  });
  assert.deepEqual(plain(api.dshParts(Date.parse('2026-07-06T09:30:00Z'), 'America/New_York')), {
    dow: 1,
    minute: 330,
    dayStartMs: Date.parse('2026-07-06T04:00:00Z'),
    year: 2026,
    month: 7,
    day: 6,
    offsetMinutes: -240,
    timeZone: 'America/New_York'
  });

  const beforeSpring = plain(api.dshParts(Date.parse('2026-03-08T06:59:00Z'), 'America/New_York'));
  const afterSpring = plain(api.dshParts(Date.parse('2026-03-08T07:00:00Z'), 'America/New_York'));
  assert.equal(beforeSpring.minute, 119, '01:59 EST');
  assert.equal(beforeSpring.offsetMinutes, -300);
  assert.equal(afterSpring.minute, 180, '03:00 EDT');
  assert.equal(afterSpring.offsetMinutes, -240);
  assert.equal(afterSpring.dayStartMs, Date.parse('2026-03-08T05:00:00Z'));

  const firstFallHour = plain(api.dshParts(Date.parse('2026-11-01T05:30:00Z'), 'America/New_York'));
  const secondFallHour = plain(api.dshParts(Date.parse('2026-11-01T06:30:00Z'), 'America/New_York'));
  assert.equal(firstFallHour.minute, 90, '01:30 EDT');
  assert.equal(firstFallHour.offsetMinutes, -240);
  assert.equal(secondFallHour.minute, 90, '01:30 EST');
  assert.equal(secondFallHour.offsetMinutes, -300);
  assert.equal(secondFallHour.dayStartMs, Date.parse('2026-11-01T04:00:00Z'));
});

test('dshFormatClock renders 12-hour time in any display zone', function () {
  assert.equal(api.dshFormatClock(MON_0700, 'Asia/Dhaka'), '7 AM');
  assert.equal(api.dshFormatClock(MON_1000, 'Asia/Dhaka'), '10 AM');
  assert.equal(api.dshFormatClock(MON_1200, 'Asia/Dhaka'), '12 PM');
  assert.equal(api.dshFormatClock(MON_1600, 'Asia/Dhaka'), '4 PM');
  assert.equal(api.dshFormatClock(Date.parse('2026-11-30T18:05:00Z'), 'Asia/Dhaka'), '12:05 AM');
  assert.equal(api.dshFormatClock(Date.parse('2026-11-30T18:00:00Z'), 'Asia/Dhaka'), '12 AM');
  assert.equal(api.dshFormatClock(Date.parse('2026-12-01T07:30:00Z'), 'Asia/Dhaka'), '1:30 PM');
  assert.equal(api.dshFormatClock(MON_0700, 'Asia/Shanghai'), '9 AM');
  assert.equal(api.dshFormatClock(MON_0700, 'UTC'), '1 AM');
  assert.equal(api.dshFormatClock(MON_0700, '+05:30'), '6:30 AM');
  assert.equal(api.dshFormatClock(MON_0700, '-04:00'), '9 PM');
  assert.equal(api.dshFormatClock(Date.parse('2026-12-07T01:00:00Z'), 'America/New_York'), '8 PM');
  assert.equal(api.dshFormatClock(Date.parse('2026-07-06T09:30:00Z'), 'America/New_York'), '5:30 AM');
});

test('dshFormatSwitch stays same-day short and names only the needed day', function () {
  assert.equal(api.dshFormatSwitch(MON_1000, MON_0700, 'Asia/Dhaka'), '10 AM');
  assert.equal(api.dshFormatSwitch(MON_0700, Date.parse('2026-11-29T20:00:00Z'), 'Asia/Dhaka'), '7 AM');
  assert.equal(api.dshFormatSwitch(Date.parse('2026-11-30T14:00:00Z'), MON_1000, 'Asia/Dhaka'), '8 PM');
  assert.equal(api.dshFormatSwitch(Date.parse('2026-11-30T17:00:00Z'), MON_1000, 'Asia/Dhaka'), '11 PM');
  assert.equal(api.dshFormatSwitch(TUE_0700, MON_1600, 'Asia/Dhaka'), '7 AM tomorrow');
  assert.equal(
    api.dshFormatSwitch(Date.parse('2026-12-01T14:30:00Z'), MON_1000, 'Asia/Dhaka'),
    '8:30 PM tomorrow'
  );
  assert.equal(
    api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-05T06:00:00Z'), 'Asia/Dhaka'),
    'Mon 7 AM'
  );
  assert.equal(
    api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-06T06:00:00Z'), 'Asia/Dhaka'),
    '7 AM tomorrow'
  );
  assert.equal(api.dshFormatSwitch(MON_NEXT_0700, FRI_1600, 'Asia/Dhaka'), 'Mon 7 AM');
  assert.equal(
    api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-04T17:59:59.999Z'), 'Asia/Dhaka'),
    'Mon 7 AM'
  );
  assert.equal(api.dshFormatSwitch(MON_1000, MON_0700, 'Asia/Shanghai'), '12 PM');
  assert.equal(
    api.dshFormatSwitch(Date.parse('2026-12-07T04:00:00Z'), Date.parse('2026-12-07T01:00:00Z'), 'America/New_York'),
    '11 PM'
  );

  const samples = [
    api.dshFormatSwitch(MON_1000, MON_0700, 'Asia/Dhaka'),
    api.dshFormatSwitch(Date.parse('2026-11-30T17:00:00Z'), MON_1000, 'Asia/Dhaka'),
    api.dshFormatSwitch(TUE_0700, MON_1600, 'Asia/Dhaka'),
    api.dshFormatSwitch(Date.parse('2026-12-01T14:30:00Z'), MON_1000, 'Asia/Dhaka'),
    api.dshFormatSwitch(MON_NEXT_0700, Date.parse('2026-12-05T06:00:00Z'), 'Asia/Dhaka'),
    api.dshFormatSwitch(MON_NEXT_0700, FRI_1600, 'Asia/Dhaka')
  ];
  for (const label of samples) {
    for (const banned of ['tonight', 'tomorrow night', 'day after tomorrow', 'at tomorrow', 'at Mon', ':00']) {
      assert.equal(label.includes(banned), false, label + ' must not contain ' + banned);
    }
  }
});

test('dshFormatSwitch counts civil days across 23h and 25h DST days', function () {
  assert.equal(
    api.dshFormatSwitch(Date.parse('2026-03-09T04:00:00Z'), Date.parse('2026-03-08T05:00:00Z'), 'America/New_York'),
    '12 AM tomorrow'
  );
  assert.equal(
    api.dshFormatSwitch(Date.parse('2026-11-02T05:00:00Z'), Date.parse('2026-11-01T04:00:00Z'), 'America/New_York'),
    '12 AM tomorrow'
  );
  assert.equal(
    api.dshFormatUntil(Date.parse('2026-03-09T04:00:00Z'), Date.parse('2026-03-08T05:00:00Z'), 'America/New_York'),
    'until 12 AM tomorrow'
  );
});

test('dshFormatUntil prefixes the switch text without a rate or night wording', function () {
  assert.equal(api.dshFormatUntil(MON_1000, MON_0700, 'Asia/Dhaka'), 'until 10 AM');
  assert.equal(api.dshFormatUntil(Date.parse('2026-11-30T17:00:00Z'), MON_1000, 'Asia/Dhaka'), 'until 11 PM');
  assert.equal(api.dshFormatUntil(TUE_0700, MON_1600, 'Asia/Dhaka'), 'until 7 AM tomorrow');
  assert.equal(
    api.dshFormatUntil(Date.parse('2026-12-01T14:30:00Z'), MON_1000, 'Asia/Dhaka'),
    'until 8:30 PM tomorrow'
  );
  assert.equal(api.dshFormatUntil(MON_NEXT_0700, FRI_1600, 'Asia/Dhaka'), 'until Mon 7 AM');
  assert.equal(
    api.dshFormatUntil(MON_NEXT_0700, Date.parse('2026-12-05T06:00:00Z'), 'Asia/Dhaka'),
    'until Mon 7 AM'
  );
  assert.equal(api.dshFormatUntil(MON_0700, Date.parse('2026-11-29T20:00:00Z'), 'Asia/Dhaka'), 'until 7 AM');

  const samples = [
    api.dshFormatUntil(MON_1000, MON_0700, 'Asia/Dhaka'),
    api.dshFormatUntil(Date.parse('2026-11-30T17:00:00Z'), MON_1000, 'Asia/Dhaka'),
    api.dshFormatUntil(TUE_0700, MON_1600, 'Asia/Dhaka'),
    api.dshFormatUntil(Date.parse('2026-12-01T14:30:00Z'), MON_1000, 'Asia/Dhaka'),
    api.dshFormatUntil(MON_NEXT_0700, FRI_1600, 'Asia/Dhaka')
  ];
  for (const label of samples) {
    assert.equal(label.startsWith('until '), true, label + ' starts with until');
    for (const banned of ['tonight', 'tomorrow night', 'day after tomorrow', 'at tomorrow', 'at Mon', ':00']) {
      assert.equal(label.includes(banned), false, label + ' must not contain ' + banned);
    }
  }

  assert.throws(function () {
    api.dshFormatUntil(NaN, MON_1000, 'Asia/Dhaka');
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshFormatUntil(Infinity, MON_1000, 'Asia/Dhaka');
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshFormatUntil(MON_1000, NaN, 'Asia/Dhaka');
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshFormatUntil(MON_1000, Infinity, 'Asia/Dhaka');
  }, { name: 'RangeError' });
});

test('dshFormatNextRate names the next rate and switch', function () {
  assert.equal(api.dshFormatNextRate(false, MON_1000, MON_0700, 'Asia/Dhaka'), '1x at 10 AM');
  assert.equal(api.dshFormatNextRate(true, TUE_0700, MON_1600, 'Asia/Dhaka'), '2x at 7 AM tomorrow');
  assert.equal(api.dshFormatNextRate(true, MON_NEXT_0700, FRI_1600, 'Asia/Dhaka'), '2x Mon 7 AM');
  assert.equal(api.dshFormatNextRate(true, TUE_0700, MON_1600, 'Asia/Shanghai'), '2x at 9 AM tomorrow');
  assert.equal(
    api.dshFormatNextRate(true, MON_0700, Date.parse('2026-11-29T20:00:00Z'), 'Asia/Dhaka'),
    '2x at 7 AM'
  );
  assert.equal(
    api.dshFormatNextRate(true, MON_NEXT_0700, Date.parse('2026-12-05T06:00:00Z'), 'Asia/Dhaka'),
    '2x Mon 7 AM'
  );
  for (const label of [
    api.dshFormatNextRate(false, MON_1000, MON_0700, 'Asia/Dhaka'),
    api.dshFormatNextRate(true, TUE_0700, MON_1600, 'Asia/Dhaka'),
    api.dshFormatNextRate(true, MON_NEXT_0700, FRI_1600, 'Asia/Dhaka')
  ]) {
    assert.equal(label.includes('at tomorrow'), false, label + ' must not say at tomorrow');
    assert.equal(label.includes('at Mon'), false, label + ' must not say at Mon');
    assert.equal(label.includes('tonight'), false, label + ' must not say tonight');
    assert.equal(label.includes('day after tomorrow'), false, label + ' must not say day after tomorrow');
  }
});

test('dshFormatDuration formats remainders up to days', function () {
  assert.equal(api.dshFormatDuration(0), '0m');
  assert.equal(api.dshFormatDuration(-5000), '0m');
  assert.equal(api.dshFormatDuration(30000), '1m');
  assert.equal(api.dshFormatDuration(45 * 60000), '45m');
  assert.equal(api.dshFormatDuration(3 * 3600000), '3h');
  assert.equal(api.dshFormatDuration((3 * 60 + 24) * 60000), '3h 24m');
  assert.equal(api.dshFormatDuration(2 * DAY_MS), '2d');
  assert.equal(api.dshFormatDuration(63 * 3600000), '2d 15h');
  assert.throws(function () {
    api.dshFormatDuration(NaN);
  }, { name: 'RangeError' });
  assert.throws(function () {
    api.dshFormatDuration(Infinity);
  }, { name: 'RangeError' });
});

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

test('dshPrevSwitch walks back over the weekend', function () {
  assert.equal(api.dshPrevSwitch(MON_0700), MON_0700);
  assert.equal(api.dshPrevSwitch(MON_0700 + 1), MON_0700);
  assert.equal(api.dshPrevSwitch(MON_065959999), Date.parse('2026-11-27T10:00:00Z'));
  assert.equal(api.dshPrevSwitch(FRI_1600), FRI_1600);
  assert.equal(api.dshPrevSwitch(FRI_1600 + 1), FRI_1600);
  assert.equal(api.dshPrevSwitch(Date.parse('2026-12-05T12:00:00Z')), FRI_1600);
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
  assert.equal(api.dshFormatSwitch(MON_0700, utcSunday2000, 'Asia/Dhaka'), '7 AM');
});

test('every reachable timer label stays short and free of clunky day words', function () {
  const nextAllowed = /^(?:(?:7|10|12|4) (?:AM|PM)|(?:7|10|12|4) (?:AM|PM) tomorrow|Mon 7 AM)$/;
  const untilAllowed = /^until (?:(?:7|10|12|4) (?:AM|PM)(?: tomorrow)?|Mon 7 AM)$/;
  const instants = [];
  const end = MON_0600 + 7 * DAY_MS;
  for (let ms = MON_0600; ms <= end; ms += 900000) {
    instants.push(ms);
  }
  const nextSwitches = new Set(
    instants.map(function (ms) {
      return api.dshNextSwitch(ms);
    })
  );
  for (const nextMs of nextSwitches) {
    instants.push(nextMs - 1);
  }
  let longestNext = '';
  let longestUntil = '';
  for (const ms of instants) {
    const status = api.dshStatus(ms, 'Asia/Dhaka');
    assert.ok(nextAllowed.test(status.nextLabel), 'unexpected footer label ' + status.nextLabel);
    assert.ok(untilAllowed.test(status.untilLabel), 'unexpected until label ' + status.untilLabel);
    for (const banned of ['at tomorrow', 'at Mon', 'tonight', 'tomorrow night', 'day after tomorrow', ':00']) {
      assert.equal(status.untilLabel.includes(banned), false, status.untilLabel + ' must not contain ' + banned);
    }
    assert.ok(status.untilLabel.length <= 19, 'until label stays short: ' + status.untilLabel);
    if (status.nextLabel.length > longestNext.length) {
      longestNext = status.nextLabel;
    }
    if (status.untilLabel.length > longestUntil.length) {
      longestUntil = status.untilLabel;
    }
  }
  assert.equal(longestNext, '7 AM tomorrow');
  assert.equal(longestUntil, 'until 7 AM tomorrow');
  assert.equal(longestUntil.length, 19);
});

test('dshStatus reports peak and off-peak states consistently', function () {
  assert.deepEqual(plain(api.dshStatus(MON_0700, 'Asia/Dhaka')), {
    peak: true,
    multiplier: 2,
    label: 'Peak',
    short: '2x',
    nextMs: MON_1000,
    nextLabel: '10 AM',
    nextPeak: false,
    windowStartMs: MON_0700,
    windowDurationMs: 10800000,
    progress: 0,
    nextRateLabel: '1x at 10 AM',
    untilLabel: 'until 10 AM',
    remainingMs: 10800000,
    remainingLabel: '3h',
    timeZone: 'Asia/Dhaka'
  });
  assert.deepEqual(plain(api.dshStatus(MON_1000, 'Asia/Dhaka')), {
    peak: false,
    multiplier: 1,
    label: 'Off-Peak',
    short: '1x',
    nextMs: MON_1200,
    nextLabel: '12 PM',
    nextPeak: true,
    windowStartMs: MON_1000,
    windowDurationMs: 7200000,
    progress: 0,
    nextRateLabel: '2x at 12 PM',
    untilLabel: 'until 12 PM',
    remainingMs: 7200000,
    remainingLabel: '2h',
    timeZone: 'Asia/Dhaka'
  });
});

test('dshStatus reports remaining time through long off-peak runs', function () {
  const status = api.dshStatus(FRI_1600, 'Asia/Dhaka');
  assert.equal(status.peak, false);
  assert.equal(status.remainingMs, 63 * 3600000);
  assert.equal(status.remainingLabel, '2d 15h');
  assert.equal(status.nextRateLabel, '2x Mon 7 AM');
  assert.equal(status.untilLabel, 'until Mon 7 AM');
  assert.equal(status.progress, 0);
  assert.equal(status.windowStartMs, FRI_1600);
});

test('dshStatus untilLabel stays short across the week and the DST edges', function () {
  /** @type {Array<[number, string, string, number]>} */
  const cases = [
    [MON_0700, 'Asia/Dhaka', 'until 10 AM', 2],
    [MON_1000, 'Asia/Dhaka', 'until 12 PM', 1],
    [MON_1600, 'Asia/Dhaka', 'until 7 AM tomorrow', 1],
    [Date.parse('2026-11-30T09:00:00Z'), 'Asia/Shanghai', 'until 6 PM', 2],
    [Date.parse('2026-12-05T06:00:00Z'), 'Asia/Dhaka', 'until Mon 7 AM', 1],
    [FRI_1600, 'Asia/Dhaka', 'until Mon 7 AM', 1],
    [Date.parse('2026-11-01T03:00:00Z'), 'America/New_York', 'until 8 PM tomorrow', 1],
    [Date.parse('2026-11-01T16:00:00Z'), 'America/New_York', 'until 8 PM', 1],
    [Date.parse('2026-11-02T03:00:00Z'), 'America/New_York', 'until 11 PM', 2],
    [Date.parse('2026-11-02T04:30:00Z'), 'America/New_York', 'until 1 AM tomorrow', 1],
    [Date.parse('2026-03-08T04:00:00Z'), 'America/New_York', 'until 9 PM tomorrow', 1],
    [Date.parse('2026-03-08T20:00:00Z'), 'America/New_York', 'until 9 PM', 1],
    [Date.parse('2026-03-09T03:00:00Z'), 'America/New_York', 'until 12 AM tomorrow', 2]
  ];
  for (const entry of cases) {
    const ms = entry[0];
    const zone = entry[1];
    const expected = entry[2];
    const multiplier = entry[3];
    const status = api.dshStatus(ms, zone);
    assert.equal(status.multiplier, multiplier, zone + ' ' + expected + ' rate state');
    assert.equal(status.untilLabel, expected, zone + ' until label');
    assert.equal(status.untilLabel.startsWith('until '), true);
    for (const banned of ['tonight', 'tomorrow night', 'day after tomorrow', 'at tomorrow', 'at Mon', ':00']) {
      assert.equal(status.untilLabel.includes(banned), false, status.untilLabel + ' must not contain ' + banned);
    }
  }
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
  assert.deepEqual(plain(api.dshParseParam('')), { atMs: null, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('small')), { atMs: null, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('accessoryRectangular')), { atMs: null, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('5')), { atMs: null, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('2026-12-01')), { atMs: null, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('2026-12-01T02:00:00Z')), { atMs: iso, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('2026-12-01T08:00:00+06:00')), { atMs: iso, tz: null, url: null });
  assert.deepEqual(plain(api.dshParseParam('bogus 2026-12-01T02:00:00Z')), { atMs: iso, tz: null, url: null });
});

test('dshParseParam reads atMs, tz, and url in any order', function () {
  const iso = Date.parse('2026-12-01T02:00:00Z');
  assert.deepEqual(plain(api.dshParseParam('tz=Asia/Tokyo url=https://example.com/a?b=1 2026-12-01T02:00:00Z')), {
    atMs: iso,
    tz: 'Asia/Tokyo',
    url: 'https://example.com/a?b=1'
  });
  assert.deepEqual(plain(api.dshParseParam('url=http://localhost:3000 2026-12-01T02:00:00Z tz=+05:30')), {
    atMs: iso,
    tz: '+05:30',
    url: 'http://localhost:3000'
  });
  assert.deepEqual(plain(api.dshParseParam('tz=UTC-04:00')), {
    atMs: null,
    tz: 'UTC-04:00',
    url: null
  });
});

test('dshParseParam ignores invalid time zones and unsafe URLs', function () {
  const empty = { atMs: null, tz: null, url: null };
  assert.deepEqual(plain(api.dshParseParam('tz=Mars/Olympus')), empty);
  assert.deepEqual(plain(api.dshParseParam('tz=')), empty);
  assert.deepEqual(plain(api.dshParseParam('tz=+14:30')), empty);
  const unsafe = [
    'url=javascript:alert(1)',
    'url=data:text/html;base64,AAAA',
    'url=file:///etc/passwd',
    'url=ftp://example.com',
    'url=/relative/path',
    'url=example.com',
    'url=//example.com',
    'url=https://user:pass@example.com',
    'url=https://example.com/\u0001',
    'url=https://example.com:0',
    'url=https://example.com:65536',
    'url=https://-bad.example',
    'url=https://exa_mple.com'
  ];
  for (const text of unsafe) {
    assert.deepEqual(plain(api.dshParseParam(text)), empty, text + ' is rejected');
  }
  assert.deepEqual(plain(api.dshParseParam('url=' + 'a'.repeat(2049))), empty);
  assert.deepEqual(plain(api.dshParseParam('x'.repeat(2049))), empty);
});

test('dshParseParam accepts safe http and https URLs', function () {
  const urls = [
    'https://example.com',
    'http://example.com/path?q=1#top',
    'HTTPS://Example.COM',
    'http://localhost:3000/a',
    'https://127.0.0.1:8080'
  ];
  for (const url of urls) {
    assert.deepEqual(plain(api.dshParseParam('url=' + url)), {
      atMs: null,
      tz: null,
      url: url
    });
  }
});

test('the shipped schedule source stays a pure global script', function () {
  const forbidden = ['import', 'export', 'module.exports', 'require(', 'Date.now'];
  for (const token of forbidden) {
    assert.equal(SOURCE.includes(token), false, 'schedule.js must not contain ' + token);
  }
  assert.equal(/\p{Extended_Pictographic}/u.test(SOURCE), false, 'schedule.js has no emoji');
});

/**
 * Assert one contiguous, active-day slice without gaps or overlaps.
 *
 * @param {DshDayScheduleShape} day
 * @returns {void}
 */
function assertContiguous(day) {
  assert.ok(day.segments.length > 0, 'day has segments');
  let cursor = day.dayStartMs;
  let active = 0;
  for (const segment of day.segments) {
    assert.equal(segment.startMs, cursor, 'segments are contiguous');
    assert.ok(segment.endMs > segment.startMs, 'segments have duration');
    if (segment.active) {
      active += 1;
    }
    cursor = segment.endMs;
  }
  assert.equal(cursor, day.dayEndMs, 'segments cover the whole day');
  assert.equal(active, 1, 'exactly one segment is active');
}

test('dshDaySchedule splits a Dhaka weekday into contiguous segments', function () {
  const day = api.dshDaySchedule(Date.parse('2026-11-30T06:00:00Z'), 'Asia/Dhaka');
  assert.equal(day.timeZone, 'Asia/Dhaka');
  assert.equal(day.year, 2026);
  assert.equal(day.month, 11);
  assert.equal(day.day, 30);
  assert.equal(day.dayStartMs, Date.parse('2026-11-29T18:00:00Z'));
  assert.equal(day.dayEndMs, Date.parse('2026-11-30T18:00:00Z'));
  assert.deepEqual(
    toPlain(day.segments).map(function (segment) {
      return [segment.startMs, segment.endMs, segment.peak];
    }),
    [
      [Date.parse('2026-11-29T18:00:00Z'), Date.parse('2026-11-30T01:00:00Z'), false],
      [Date.parse('2026-11-30T01:00:00Z'), Date.parse('2026-11-30T04:00:00Z'), true],
      [Date.parse('2026-11-30T04:00:00Z'), Date.parse('2026-11-30T06:00:00Z'), false],
      [Date.parse('2026-11-30T06:00:00Z'), Date.parse('2026-11-30T10:00:00Z'), true],
      [Date.parse('2026-11-30T10:00:00Z'), Date.parse('2026-11-30T18:00:00Z'), false]
    ]
  );
  assert.deepEqual(toPlain(day.peakWindows), [
    {
      startMs: Date.parse('2026-11-30T01:00:00Z'),
      endMs: Date.parse('2026-11-30T04:00:00Z'),
      active: false,
      upcoming: false
    },
    {
      startMs: Date.parse('2026-11-30T06:00:00Z'),
      endMs: Date.parse('2026-11-30T10:00:00Z'),
      active: true,
      upcoming: false
    }
  ]);
  assertContiguous(day);
});

test('dshDaySchedule shows a weekend Dhaka day with no peak windows', function () {
  const day = api.dshDaySchedule(Date.parse('2026-12-05T06:00:00Z'), 'Asia/Dhaka');
  assert.equal(day.dayStartMs, Date.parse('2026-12-04T18:00:00Z'));
  assert.equal(day.dayEndMs, Date.parse('2026-12-05T18:00:00Z'));
  assert.deepEqual(toPlain(day.peakWindows), []);
  assert.equal(day.segments.length, 1);
  assert.equal(day.segments[0]?.peak, false);
  assertContiguous(day);
});

test('dshDaySchedule carries the cross-midnight UTC peak into a New York evening', function () {
  const day = api.dshDaySchedule(Date.parse('2026-12-06T17:00:00Z'), 'America/New_York');
  assert.equal(day.dayStartMs, Date.parse('2026-12-06T05:00:00Z'));
  assert.equal(day.dayEndMs, Date.parse('2026-12-07T05:00:00Z'));
  assert.deepEqual(toPlain(day.peakWindows), [
    {
      startMs: Date.parse('2026-12-07T01:00:00Z'),
      endMs: Date.parse('2026-12-07T04:00:00Z'),
      active: false,
      upcoming: true
    }
  ]);
  assert.deepEqual(
    toPlain(day.segments).map(function (segment) {
      return [segment.startMs, segment.endMs, segment.peak];
    }),
    [
      [Date.parse('2026-12-06T05:00:00Z'), Date.parse('2026-12-07T01:00:00Z'), false],
      [Date.parse('2026-12-07T01:00:00Z'), Date.parse('2026-12-07T04:00:00Z'), true],
      [Date.parse('2026-12-07T04:00:00Z'), Date.parse('2026-12-07T05:00:00Z'), false]
    ]
  );
  assertContiguous(day);

  const active = api.dshDaySchedule(Date.parse('2026-12-07T02:00:00Z'), 'America/New_York');
  assert.equal(active.peakWindows.length, 1);
  assert.equal(active.peakWindows[0]?.active, true);
  assert.equal(active.peakWindows[0]?.upcoming, false);
  assertContiguous(active);
});

test('dshDaySchedule keeps 23h and 25h DST days contiguous', function () {
  const spring = api.dshDaySchedule(Date.parse('2026-03-08T17:00:00Z'), 'America/New_York');
  assert.equal(spring.dayStartMs, Date.parse('2026-03-08T05:00:00Z'));
  assert.equal(spring.dayEndMs, Date.parse('2026-03-09T04:00:00Z'));
  assert.equal(spring.dayEndMs - spring.dayStartMs, 23 * 3600000);
  assert.deepEqual(toPlain(spring.peakWindows), [
    {
      startMs: Date.parse('2026-03-09T01:00:00Z'),
      endMs: Date.parse('2026-03-09T04:00:00Z'),
      active: false,
      upcoming: true
    }
  ]);
  assertContiguous(spring);

  const fall = api.dshDaySchedule(Date.parse('2026-11-01T17:00:00Z'), 'America/New_York');
  assert.equal(fall.dayStartMs, Date.parse('2026-11-01T04:00:00Z'));
  assert.equal(fall.dayEndMs, Date.parse('2026-11-02T05:00:00Z'));
  assert.equal(fall.dayEndMs - fall.dayStartMs, 25 * 3600000);
  assert.deepEqual(toPlain(fall.peakWindows), [
    {
      startMs: Date.parse('2026-11-02T01:00:00Z'),
      endMs: Date.parse('2026-11-02T04:00:00Z'),
      active: false,
      upcoming: true
    }
  ]);
  assertContiguous(fall);
});

test('dshResolveTimeZone reads $system.timeZone() object results', function () {
  const accepted = ['Asia/Tokyo', 'America/New_York', 'Asia/Dhaka'];
  const withIdentifier = loadApi({
    Intl: makeIntl('Asia/Tokyo', accepted),
    $getenv: env(''),
    $system: {
      timeZone: function () {
        return { identifier: 'America/New_York', abbreviation: 'EST', offsetSeconds: -18000 };
      }
    }
  });
  assert.equal(withIdentifier.dshResolveTimeZone(), 'America/New_York');

  const offsetOnly = loadApi({
    Intl: makeIntl('Asia/Tokyo', accepted),
    $getenv: env(''),
    $system: {
      timeZone: function () {
        return { abbreviation: 'EST', offsetSeconds: -18000 };
      }
    }
  });
  assert.equal(offsetOnly.dshResolveTimeZone(), '-05:00');

  const plusOffset = loadApi({
    Intl: makeIntl('Asia/Tokyo', accepted),
    $getenv: env(''),
    $system: {
      timeZone: function () {
        return { offsetSeconds: 19800 };
      }
    }
  });
  assert.equal(plusOffset.dshResolveTimeZone(), '+05:30');

  const stringValue = loadApi({
    Intl: makeIntl('Asia/Tokyo', accepted),
    $getenv: env(''),
    $system: { timeZone: 'America/New_York' }
  });
  assert.equal(stringValue.dshResolveTimeZone(), 'America/New_York');

  for (const returned of [null, undefined, {}, { identifier: '' }]) {
    const apiWith = loadApi({
      Intl: makeIntl('Asia/Tokyo', accepted),
      $getenv: env(''),
      $system: {
        timeZone: function () {
          return returned;
        }
      }
    });
    assert.equal(apiWith.dshResolveTimeZone(), 'Asia/Tokyo', 'falls through for ' + JSON.stringify(returned));
  }

  const throwing = loadApi({
    Intl: makeIntl('Asia/Tokyo', accepted),
    $getenv: env(''),
    $system: {
      timeZone: function () {
        throw new Error('no zone');
      }
    }
  });
  assert.equal(throwing.dshResolveTimeZone(), 'Asia/Tokyo');

  const oversized = loadApi({
    Intl: makeIntl('Asia/Tokyo', accepted),
    $getenv: env(''),
    $system: {
      timeZone: function () {
        return { offsetSeconds: 60000 };
      }
    }
  });
  assert.equal(oversized.dshResolveTimeZone(), 'Asia/Tokyo');
});

test('dshParts and dshDaySchedule start on the civil day when DST skips local midnight', function () {
  const cairoMs = Date.parse('2026-04-24T12:00:00Z');
  const cairo = plain(api.dshParts(cairoMs, 'Africa/Cairo'));
  assert.equal(cairo.year, 2026);
  assert.equal(cairo.month, 4);
  assert.equal(cairo.day, 24);
  assert.equal(cairo.dayStartMs, Date.parse('2026-04-23T22:00:00Z'));
  assert.equal(plain(api.dshParts(cairo.dayStartMs, 'Africa/Cairo')).day, 24, 'day start is on the target civil day');
  assert.equal(
    plain(api.dshParts(cairo.dayStartMs - 1, 'Africa/Cairo')).day,
    23,
    'a millisecond before the start is the previous day'
  );

  const cairoDay = api.dshDaySchedule(cairoMs, 'Africa/Cairo');
  assert.equal(cairoDay.dayStartMs, Date.parse('2026-04-23T22:00:00Z'));
  assert.equal(cairoDay.dayEndMs, Date.parse('2026-04-24T21:00:00Z'));
  assert.equal(cairoDay.dayEndMs - cairoDay.dayStartMs, 23 * 3600000);
  assertContiguous(cairoDay);
  const cairoPrevious = api.dshDaySchedule(cairo.dayStartMs - 1, 'Africa/Cairo');
  assert.equal(cairoPrevious.dayEndMs, cairoDay.dayStartMs, 'no overlap with the previous day');

  const havanaMs = Date.parse('2026-03-08T12:00:00Z');
  const havana = plain(api.dshParts(havanaMs, 'America/Havana'));
  assert.equal(havana.day, 8);
  assert.equal(havana.dayStartMs, Date.parse('2026-03-08T05:00:00Z'));
  assert.equal(plain(api.dshParts(havana.dayStartMs - 1, 'America/Havana')).day, 7);
  const havanaDay = api.dshDaySchedule(havanaMs, 'America/Havana');
  assert.equal(havanaDay.dayStartMs, Date.parse('2026-03-08T05:00:00Z'));
  assert.equal(havanaDay.dayEndMs, Date.parse('2026-03-09T04:00:00Z'));
  assert.equal(havanaDay.dayEndMs - havanaDay.dayStartMs, 23 * 3600000);
  assertContiguous(havanaDay);
});

test('dshStatus reads rate metadata from the loaded schedule', function () {
  const custom = JSON.parse(JSON.stringify(SCHEDULE_JSON));
  custom.rates = {
    peak: { multiplier: 3, label: 'Surge', short: '3x' },
    offPeak: { multiplier: 0.5, label: 'Saver', short: '0.5x' }
  };
  const customApi = loadApi({
    $file: fileWith(function () {
      return custom;
    })
  });
  const peak = customApi.dshStatus(MON_0700, 'Asia/Dhaka');
  assert.equal(peak.multiplier, 3);
  assert.equal(peak.label, 'Surge');
  assert.equal(peak.short, '3x');
  assert.equal(peak.nextRateLabel, '0.5x at 10 AM');
  assert.equal(peak.untilLabel, 'until 10 AM');
  const offPeak = customApi.dshStatus(MON_1000, 'Asia/Dhaka');
  assert.equal(offPeak.multiplier, 0.5);
  assert.equal(offPeak.label, 'Saver');
  assert.equal(offPeak.short, '0.5x');
  assert.equal(offPeak.nextRateLabel, '3x at 12 PM');
  assert.equal(offPeak.untilLabel, 'until 12 PM');
});

test('dshStatus and dshDaySchedule read schedule.json once per call', function () {
  let reads = 0;
  const counting = loadApi({
    $file: {
      exists: function () {
        return true;
      },
      read: function () {
        return '';
      },
      readJSON: function () {
        reads += 1;
        return JSON.parse(JSON.stringify(SCHEDULE_JSON));
      }
    }
  });
  reads = 0;
  counting.dshStatus(MON_0700, 'Asia/Dhaka');
  assert.equal(reads, 1, 'dshStatus reads the schedule once');
  reads = 0;
  counting.dshDaySchedule(MON_0700, 'Asia/Dhaka');
  assert.equal(reads, 1, 'dshDaySchedule reads the schedule once');
  reads = 0;
  counting.dshFormatNextRate(true, MON_1000, MON_0700, 'Asia/Dhaka');
  assert.equal(reads, 1, 'dshFormatNextRate reads the schedule once');
});

test('dshParseFixedOffset rejects malformed three-digit offsets and normalises zero', function () {
  assert.equal(api.dshParseFixedOffset('+123'), null);
  assert.equal(api.dshParseFixedOffset('-123'), null);
  assert.equal(api.dshParseFixedOffset('UTC+100'), null);
  assert.equal(api.dshParseFixedOffset('GMT-100'), null);
  assert.equal(api.dshParseFixedOffset('+0530'), 330);
  assert.equal(api.dshParseFixedOffset('-0400'), -240);
  assert.equal(api.dshParseFixedOffset('+0000'), 0);
  assert.equal(api.dshParseFixedOffset('-0000'), 0);
  assert.equal(Object.is(api.dshParseFixedOffset('-0'), 0), true);
  assert.equal(Object.is(api.dshParseFixedOffset('-00:00'), 0), true);
  assert.equal(api.dshParseFixedOffset('+12'), 720);
  assert.equal(api.dshParseFixedOffset('-12'), -720);
  assert.equal(api.dshParseFixedOffset('+1400'), 840);
  assert.equal(api.dshParseFixedOffset('+1260'), null);
  assert.equal(api.dshIsValidTimeZone('+123'), false);
  assert.equal(api.dshIsValidTimeZone('UTC+100'), false);
});

test('dshValidateUrl allows @ in paths and queries but not userinfo', function () {
  const accepted = [
    'https://example.com/@user',
    'https://example.com/path?email=a@b.com',
    'http://example.com/#a@b'
  ];
  for (const url of accepted) {
    assert.deepEqual(plain(api.dshParseParam('url=' + url)), { atMs: null, tz: null, url: url }, url + ' is accepted');
  }
  const rejected = ['https://user@example.com', 'https://user:pass@example.com/path'];
  for (const url of rejected) {
    assert.deepEqual(
      plain(api.dshParseParam('url=' + url)),
      { atMs: null, tz: null, url: null },
      url + ' is rejected'
    );
  }
});
