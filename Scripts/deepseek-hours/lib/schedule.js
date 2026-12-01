/**
 * DeepSeek peak and off-peak schedule.
 *
 * Peak windows live as canonical UTC minutes since midnight. Peak detection and
 * switch instants are therefore identical in every display time zone; only the
 * formatting helpers resolve an IANA zone or a bounded fixed UTC offset.
 *
 * This is a global ScriptWidget script: top-level function declarations only,
 * and every constant lives inside a function so nothing depends on
 * cross-file bindings.
 */

/**
 * @typedef {object} DshRate
 * @property {number} multiplier
 * @property {string} label
 * @property {string} short
 */

/**
 * @typedef {object} DshTestVector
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
 * @typedef {object} DshSchedule
 * @property {number} version
 * @property {string} timezone
 * @property {string} defaultDisplayTimeZone
 * @property {number[]} weekdays
 * @property {Array<[number, number]>} peakWindowsUtc
 * @property {{peak: DshRate, offPeak: DshRate}} rates
 * @property {DshTestVector[]} testVectors
 */

/**
 * @typedef {object} DshParts
 * @property {number} dow JavaScript weekday, 0 = Sunday.
 * @property {number} minute Minutes since local midnight.
 * @property {number} dayStartMs Local midnight as a UTC epoch.
 * @property {number} year Local civil year.
 * @property {number} month Local civil month, 1 = January.
 * @property {number} day Local civil day of month.
 * @property {number} offsetMinutes Offset from UTC in minutes at this instant.
 * @property {string} timeZone Resolved display time zone.
 */

/**
 * @typedef {object} DshStatus
 * @property {boolean} peak
 * @property {number} multiplier
 * @property {string} label
 * @property {string} short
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
 * @typedef {object} DshParam
 * @property {number | null} atMs
 * @property {string | null} tz
 * @property {string | null} url
 */

/**
 * @typedef {object} DshSegment
 * @property {number} startMs
 * @property {number} endMs
 * @property {boolean} peak
 * @property {boolean} active
 * @property {boolean} upcoming
 */

/**
 * @typedef {object} DshPeakWindowInfo
 * @property {number} startMs
 * @property {number} endMs
 * @property {boolean} active
 * @property {boolean} upcoming
 */

/**
 * @typedef {object} DshDaySchedule
 * @property {string} timeZone
 * @property {number} dayStartMs
 * @property {number} dayEndMs
 * @property {number} year
 * @property {number} month
 * @property {number} day
 * @property {DshSegment[]} segments
 * @property {DshPeakWindowInfo[]} peakWindows
 */

/**
 * @param {number} ms
 * @returns {void}
 */
function dshRequireFinite(ms) {
  if (!Number.isFinite(ms)) {
    throw new RangeError('deepseek-hours: instant must be finite');
  }
}

/**
 * Resolve the instant an entry should show.
 *
 * @param {string} envDate Raw timeline-date environment value.
 * @param {number} fallbackMs Device clock to use when envDate is unusable.
 * @returns {number}
 */
function dshResolveNow(envDate, fallbackMs) {
  dshRequireFinite(fallbackMs);
  const parsed = Date.parse(envDate);
  if (Number.isFinite(parsed)) {
    return parsed;
  }
  return fallbackMs;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function dshIsRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is unknown[]}
 */
function dshIsArray(value) {
  return Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function dshFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Parse a fixed UTC offset such as "UTC", "GMT+6", "+05:30" or "-04:00".
 *
 * @param {unknown} tz
 * @returns {number | null} Offset in minutes, or null when the text is not a bounded offset.
 */
function dshParseFixedOffset(tz) {
  if (typeof tz !== 'string') {
    return null;
  }
  const value = tz.trim();
  if (value === '' || value.length > 32) {
    return null;
  }
  if (/^(?:UTC|GMT|Z)$/i.test(value)) {
    return 0;
  }
  const match = /^(?:UTC|GMT)?([+-])(?:(\d{1,2}):(\d{2})|(\d{2})(\d{2})|(\d{1,2}))$/i.exec(value);
  if (!match) {
    return null;
  }
  const hoursText = match[2] !== undefined ? match[2] : match[4] !== undefined ? match[4] : match[6];
  const minutesText = match[3] !== undefined ? match[3] : match[5] !== undefined ? match[5] : '0';
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes > 59 || hours > 14) {
    return null;
  }
  const total = (match[1] === '-' ? -1 : 1) * (hours * 60 + minutes);
  if (total < -720 || total > 840) {
    return null;
  }
  return total === 0 ? 0 : total;
}

/**
 * @param {unknown} tz
 * @returns {boolean}
 */
function dshIsValidTimeZone(tz) {
  if (typeof tz !== 'string') {
    return false;
  }
  const value = tz.trim();
  if (value === '' || value.length > 64) {
    return false;
  }
  if (dshParseFixedOffset(value) !== null) {
    return true;
  }
  if (/^(?:UTC|GMT)?[+-]\d{1,2}(?::?\d{2})?$/i.test(value)) {
    return false;
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: value });
    return typeof formatter.resolvedOptions().timeZone === 'string';
  } catch (error) {
    return false;
  }
}

/**
 * @param {SWEnvKey} key
 * @returns {string}
 */
function dshEnv(key) {
  if (typeof $getenv !== 'function') {
    return '';
  }
  const value = $getenv(key);
  return typeof value === 'string' ? value : '';
}

/**
 * Render a bounded offset in minutes as a fixed UTC zone, e.g. -300 -> "-05:00".
 *
 * @param {number} totalMinutes
 * @returns {string}
 */
function dshFormatOffsetMinutes(totalMinutes) {
  const sign = totalMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(totalMinutes);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  const hourText = hours < 10 ? '0' + hours : String(hours);
  const minuteText = minutes < 10 ? '0' + minutes : String(minutes);
  return sign + hourText + ':' + minuteText;
}

/**
 * Read the device time zone. Runtime 0.2.1+ exposes `$system.timeZone()` as a
 * method returning `{ identifier, abbreviation, offsetSeconds }`; older
 * runtimes and test doubles may expose a plain string.
 *
 * @returns {string}
 */
function dshSystemTimeZone() {
  if (typeof $system === 'undefined' || $system === null) {
    return '';
  }
  let value;
  try {
    const source = $system.timeZone;
    value = typeof source === 'function' ? source() : source;
  } catch (error) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (dshIsRecord(value)) {
    const identifier = value.identifier;
    if (typeof identifier === 'string' && identifier.trim() !== '') {
      return identifier;
    }
    const offsetSeconds = dshFiniteNumber(value.offsetSeconds);
    if (offsetSeconds !== null) {
      const totalMinutes = Math.round(offsetSeconds / 60);
      if (totalMinutes >= -720 && totalMinutes <= 840) {
        return dshFormatOffsetMinutes(totalMinutes);
      }
    }
  }
  return '';
}

/**
 * @returns {string}
 */
function dshIntlTimeZone() {
  try {
    const value = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof value === 'string' ? value : '';
  } catch (error) {
    return '';
  }
}

/**
 * Resolve the display time zone: override, timeline environment, device system,
 * then the Intl default, then Dhaka.
 *
 * @param {unknown} [overrideTz]
 * @returns {string}
 */
function dshResolveTimeZone(overrideTz) {
  if (typeof overrideTz === 'string' && overrideTz.trim() !== '' && dshIsValidTimeZone(overrideTz)) {
    return overrideTz.trim();
  }
  const env = dshEnv('timeline-time-zone');
  if (dshIsValidTimeZone(env)) {
    return env.trim();
  }
  const system = dshSystemTimeZone();
  if (dshIsValidTimeZone(system)) {
    return system.trim();
  }
  const intl = dshIntlTimeZone();
  if (dshIsValidTimeZone(intl)) {
    return intl.trim();
  }
  return 'Asia/Dhaka';
}

/**
 * @param {unknown} value
 * @returns {DshRate | null}
 */
function dshNormalizeRate(value) {
  if (!dshIsRecord(value)) {
    return null;
  }
  const multiplier = dshFiniteNumber(value.multiplier);
  const label = value.label;
  const short = value.short;
  if (multiplier === null || multiplier <= 0) {
    return null;
  }
  if (typeof label !== 'string' || label.length === 0) {
    return null;
  }
  if (typeof short !== 'string' || short.length === 0) {
    return null;
  }
  return { multiplier: multiplier, label: label, short: short };
}

/**
 * @param {unknown} value
 * @returns {DshTestVector | null}
 */
function dshNormalizeVector(value) {
  if (!dshIsRecord(value)) {
    return null;
  }
  const name = value.name;
  const utc = value.utc;
  const timeZone = value.timeZone;
  const isPeak = value.isPeak;
  const multiplier = dshFiniteNumber(value.multiplier);
  const nextSwitch = value.nextSwitch;
  const prevSwitch = value.prevSwitch;
  const windowStart = value.windowStart;
  const progress = dshFiniteNumber(value.progress);
  if (typeof name !== 'string' || name.length === 0) {
    return null;
  }
  if (typeof utc !== 'string' || !Number.isFinite(Date.parse(utc))) {
    return null;
  }
  if (typeof timeZone !== 'string' || timeZone.length === 0) {
    return null;
  }
  if (typeof isPeak !== 'boolean' || multiplier === null) {
    return null;
  }
  if (typeof nextSwitch !== 'string' || !Number.isFinite(Date.parse(nextSwitch))) {
    return null;
  }
  if (typeof prevSwitch !== 'string' || !Number.isFinite(Date.parse(prevSwitch))) {
    return null;
  }
  if (typeof windowStart !== 'string' || !Number.isFinite(Date.parse(windowStart))) {
    return null;
  }
  if (progress === null || progress < 0 || progress > 1) {
    return null;
  }
  return {
    name: name,
    utc: utc,
    timeZone: timeZone,
    isPeak: isPeak,
    multiplier: multiplier,
    nextSwitch: nextSwitch,
    prevSwitch: prevSwitch,
    windowStart: windowStart,
    progress: progress
  };
}

/**
 * Validate an external schedule description and copy it into the known shape.
 *
 * @param {unknown} value
 * @returns {DshSchedule | null}
 */
function dshNormalizeSchedule(value) {
  if (!dshIsRecord(value)) {
    return null;
  }
  if (value.version !== 1 || value.timezone !== 'UTC') {
    return null;
  }
  const defaultDisplayTimeZone = value.defaultDisplayTimeZone;
  if (typeof defaultDisplayTimeZone !== 'string' || !dshIsValidTimeZone(defaultDisplayTimeZone)) {
    return null;
  }

  if (!dshIsArray(value.weekdays)) {
    return null;
  }
  /** @type {number[]} */
  const weekdays = [];
  let lastDay = -1;
  for (const entry of value.weekdays) {
    const day = dshFiniteNumber(entry);
    if (day === null || !Number.isInteger(day) || day < 0 || day > 6 || day <= lastDay) {
      return null;
    }
    weekdays.push(day);
    lastDay = day;
  }
  if (weekdays.length === 0) {
    return null;
  }

  if (!dshIsArray(value.peakWindowsUtc)) {
    return null;
  }
  /** @type {Array<[number, number]>} */
  const peakWindowsUtc = [];
  let lastEnd = 0;
  for (const entry of value.peakWindowsUtc) {
    if (!dshIsArray(entry) || entry.length !== 2) {
      return null;
    }
    const start = dshFiniteNumber(entry[0]);
    const end = dshFiniteNumber(entry[1]);
    if (start === null || end === null || !Number.isInteger(start) || !Number.isInteger(end)) {
      return null;
    }
    if (start < 0 || end > 1440 || start >= end || start < lastEnd) {
      return null;
    }
    peakWindowsUtc.push([start, end]);
    lastEnd = end;
  }
  if (peakWindowsUtc.length === 0) {
    return null;
  }

  const rates = value.rates;
  if (!dshIsRecord(rates)) {
    return null;
  }
  const peak = dshNormalizeRate(rates.peak);
  const offPeak = dshNormalizeRate(rates.offPeak);
  if (peak === null || offPeak === null) {
    return null;
  }

  if (!dshIsArray(value.testVectors)) {
    return null;
  }
  /** @type {DshTestVector[]} */
  const testVectors = [];
  for (const entry of value.testVectors) {
    const vector = dshNormalizeVector(entry);
    if (vector === null) {
      return null;
    }
    testVectors.push(vector);
  }
  if (testVectors.length === 0) {
    return null;
  }

  return {
    version: 1,
    timezone: 'UTC',
    defaultDisplayTimeZone: defaultDisplayTimeZone,
    weekdays: weekdays,
    peakWindowsUtc: peakWindowsUtc,
    rates: { peak: peak, offPeak: offPeak },
    testVectors: testVectors
  };
}

/**
 * Built-in copy of schedule.json, used when the runtime has no readable file.
 *
 * @returns {DshSchedule}
 */
function dshBuiltinSchedule() {
  /** @type {Array<[number, number]>} */
  const peakWindowsUtc = [
    [60, 240],
    [360, 600]
  ];
  /** @type {DshTestVector[]} */
  const testVectors = [
    {
      name: 'utc-monday-before-peak',
      utc: '2026-11-30T00:30:00.000Z',
      timeZone: 'UTC',
      isPeak: false,
      multiplier: 1,
      nextSwitch: '2026-11-30T01:00:00.000Z',
      prevSwitch: '2026-11-27T10:00:00.000Z',
      windowStart: '2026-11-27T10:00:00.000Z',
      progress: 0.992063
    },
    {
      name: 'utc-monday-peak-start',
      utc: '2026-11-30T01:00:00.000Z',
      timeZone: 'UTC',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-11-30T04:00:00.000Z',
      prevSwitch: '2026-11-30T01:00:00.000Z',
      windowStart: '2026-11-30T01:00:00.000Z',
      progress: 0
    },
    {
      name: 'utc-monday-mid-peak',
      utc: '2026-11-30T02:30:00.000Z',
      timeZone: 'UTC',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-11-30T04:00:00.000Z',
      prevSwitch: '2026-11-30T01:00:00.000Z',
      windowStart: '2026-11-30T01:00:00.000Z',
      progress: 0.5
    },
    {
      name: 'dhaka-monday-0700-peak',
      utc: '2026-11-30T01:00:00.000Z',
      timeZone: 'Asia/Dhaka',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-11-30T04:00:00.000Z',
      prevSwitch: '2026-11-30T01:00:00.000Z',
      windowStart: '2026-11-30T01:00:00.000Z',
      progress: 0
    },
    {
      name: 'dhaka-monday-1300-peak',
      utc: '2026-11-30T07:00:00.000Z',
      timeZone: 'Asia/Dhaka',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-11-30T10:00:00.000Z',
      prevSwitch: '2026-11-30T06:00:00.000Z',
      windowStart: '2026-11-30T06:00:00.000Z',
      progress: 0.25
    },
    {
      name: 'shanghai-monday-0900-peak',
      utc: '2026-11-30T01:00:00.000Z',
      timeZone: 'Asia/Shanghai',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-11-30T04:00:00.000Z',
      prevSwitch: '2026-11-30T01:00:00.000Z',
      windowStart: '2026-11-30T01:00:00.000Z',
      progress: 0
    },
    {
      name: 'shanghai-monday-1700-peak',
      utc: '2026-11-30T09:00:00.000Z',
      timeZone: 'Asia/Shanghai',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-11-30T10:00:00.000Z',
      prevSwitch: '2026-11-30T06:00:00.000Z',
      windowStart: '2026-11-30T06:00:00.000Z',
      progress: 0.75
    },
    {
      name: 'new-york-est-sunday-2000-peak',
      utc: '2026-12-07T01:00:00.000Z',
      timeZone: 'America/New_York',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-12-07T04:00:00.000Z',
      prevSwitch: '2026-12-07T01:00:00.000Z',
      windowStart: '2026-12-07T01:00:00.000Z',
      progress: 0
    },
    {
      name: 'new-york-est-monday-0600-off-peak',
      utc: '2026-12-07T11:00:00.000Z',
      timeZone: 'America/New_York',
      isPeak: false,
      multiplier: 1,
      nextSwitch: '2026-12-08T01:00:00.000Z',
      prevSwitch: '2026-12-07T10:00:00.000Z',
      windowStart: '2026-12-07T10:00:00.000Z',
      progress: 0.066667
    },
    {
      name: 'new-york-edt-monday-0530-peak',
      utc: '2026-07-06T09:30:00.000Z',
      timeZone: 'America/New_York',
      isPeak: true,
      multiplier: 2,
      nextSwitch: '2026-07-06T10:00:00.000Z',
      prevSwitch: '2026-07-06T06:00:00.000Z',
      windowStart: '2026-07-06T06:00:00.000Z',
      progress: 0.875
    },
    {
      name: 'new-york-edt-monday-0100-off-peak',
      utc: '2026-07-06T05:00:00.000Z',
      timeZone: 'America/New_York',
      isPeak: false,
      multiplier: 1,
      nextSwitch: '2026-07-06T06:00:00.000Z',
      prevSwitch: '2026-07-06T04:00:00.000Z',
      windowStart: '2026-07-06T04:00:00.000Z',
      progress: 0.5
    },
    {
      name: 'year-rollover-thursday-1600-off-peak',
      utc: '2026-12-31T10:00:00.000Z',
      timeZone: 'UTC',
      isPeak: false,
      multiplier: 1,
      nextSwitch: '2027-01-01T01:00:00.000Z',
      prevSwitch: '2026-12-31T10:00:00.000Z',
      windowStart: '2026-12-31T10:00:00.000Z',
      progress: 0
    },
    {
      name: 'utc-saturday-weekend',
      utc: '2026-12-05T12:00:00.000Z',
      timeZone: 'UTC',
      isPeak: false,
      multiplier: 1,
      nextSwitch: '2026-12-07T01:00:00.000Z',
      prevSwitch: '2026-12-04T10:00:00.000Z',
      windowStart: '2026-12-04T10:00:00.000Z',
      progress: 0.412698
    }
  ];
  return {
    version: 1,
    timezone: 'UTC',
    defaultDisplayTimeZone: 'Asia/Dhaka',
    weekdays: [1, 2, 3, 4, 5],
    peakWindowsUtc: peakWindowsUtc,
    rates: {
      peak: { multiplier: 2, label: 'Peak', short: '2x' },
      offPeak: { multiplier: 1, label: 'Off-Peak', short: '1x' }
    },
    testVectors: testVectors
  };
}

/**
 * Read the shipped schedule through the runtime file API, with a built-in copy
 * when the file is absent, unreadable or structurally invalid.
 *
 * @returns {DshSchedule}
 */
function dshScheduleData() {
  if (typeof $file !== 'undefined' && typeof $file.readJSON === 'function') {
    try {
      const loaded = dshNormalizeSchedule($file.readJSON('schedule.json'));
      if (loaded !== null) {
        return loaded;
      }
    } catch (error) {
      return dshBuiltinSchedule();
    }
  }
  return dshBuiltinSchedule();
}

/**
 * Canonical UTC peak windows in minutes since UTC midnight, half-open [start, end).
 *
 * @returns {ReadonlyArray<readonly [number, number]>}
 */
function dshPeakWindows() {
  return dshScheduleData().peakWindowsUtc;
}

/**
 * @param {DshSchedule} [schedule]
 * @returns {number[]}
 */
function dshBoundaries(schedule) {
  const data = schedule === undefined ? dshScheduleData() : schedule;
  /** @type {number[]} */
  const boundaries = [];
  for (const window of data.peakWindowsUtc) {
    boundaries.push(window[0]);
    boundaries.push(window[1]);
  }
  boundaries.sort(function (a, b) {
    return a - b;
  });
  return boundaries;
}

/**
 * @param {number} dow
 * @param {DshSchedule} [schedule]
 * @returns {boolean}
 */
function dshIsWeekday(dow, schedule) {
  const data = schedule === undefined ? dshScheduleData() : schedule;
  return data.weekdays.indexOf(dow) !== -1;
}

/**
 * Split an instant into canonical UTC calendar parts.
 *
 * @param {number} ms
 * @returns {{dow: number, minute: number, dayStartMs: number}}
 */
function dshUtcParts(ms) {
  dshRequireFinite(ms);
  const date = new Date(ms);
  return {
    dow: date.getUTCDay(),
    minute: date.getUTCHours() * 60 + date.getUTCMinutes(),
    dayStartMs: Math.floor(ms / 86400000) * 86400000
  };
}

/**
 * @param {number} ms
 * @param {number} offsetMinutes
 * @param {string} timeZone
 * @returns {DshParts}
 */
function dshFixedParts(ms, offsetMinutes, timeZone) {
  const shifted = ms + offsetMinutes * 60000;
  const date = new Date(shifted);
  return {
    dow: date.getUTCDay(),
    minute: date.getUTCHours() * 60 + date.getUTCMinutes(),
    dayStartMs: Math.floor(shifted / 86400000) * 86400000 - offsetMinutes * 60000,
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    offsetMinutes: offsetMinutes,
    timeZone: timeZone
  };
}

/**
 * @param {string} timeZone
 * @returns {Intl.DateTimeFormat}
 */
function dshIntlFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/**
 * @param {Intl.DateTimeFormat} formatter
 * @param {number} ms
 * @returns {{year: number, month: number, day: number, minute: number, offsetMinutes: number}}
 */
function dshIntlReadParts(formatter, ms) {
  const formatted = formatter.formatToParts(new Date(ms));
  let year = NaN;
  let month = NaN;
  let day = NaN;
  let hour = NaN;
  let minute = NaN;
  for (const part of formatted) {
    if (part.type === 'year') {
      year = Number(part.value);
    } else if (part.type === 'month') {
      month = Number(part.value);
    } else if (part.type === 'day') {
      day = Number(part.value);
    } else if (part.type === 'hour') {
      hour = Number(part.value);
    } else if (part.type === 'minute') {
      minute = Number(part.value);
    }
  }
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    throw new RangeError('deepseek-hours: unsupported time zone');
  }
  const hour24 = hour === 24 ? 0 : hour;
  const civilMs = Date.UTC(year, month - 1, day, hour24, minute);
  const flooredMs = Math.floor(ms / 60000) * 60000;
  return {
    year: year,
    month: month,
    day: day,
    minute: hour24 * 60 + minute,
    offsetMinutes: Math.round((civilMs - flooredMs) / 60000)
  };
}

/**
 * @param {number} ms
 * @param {string} timeZone
 * @returns {{year: number, month: number, day: number, minute: number, offsetMinutes: number}}
 */
function dshIntlLocalParts(ms, timeZone) {
  return dshIntlReadParts(dshIntlFormatter(timeZone), ms);
}

/**
 * Civil day ordinal (days since the Unix epoch) for an instant in an IANA zone.
 *
 * @param {Intl.DateTimeFormat} formatter
 * @param {number} ms
 * @returns {number}
 */
function dshIntlCivilDay(formatter, ms) {
  const parts = dshIntlReadParts(formatter, ms);
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86400000);
}

/**
 * Earliest instant whose civil date is (year, month, day) in an IANA zone.
 *
 * A plain local-midnight probe oscillates when DST skips midnight (00:00 ->
 * 01:00), so narrow down the first millisecond with the target civil day with a
 * monotonic binary search over a window that always brackets the boundary.
 *
 * @param {Intl.DateTimeFormat} formatter
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @returns {number}
 */
function dshIntlDayStartMs(formatter, year, month, day) {
  const civilDayMs = Date.UTC(year, month - 1, day);
  const target = Math.floor(civilDayMs / 86400000);
  const probe = dshIntlReadParts(formatter, civilDayMs + 12 * 3600000);
  const approximate = civilDayMs - probe.offsetMinutes * 60000;
  let lo = approximate - 36 * 3600000;
  let hi = approximate + 36 * 3600000;
  while (dshIntlCivilDay(formatter, lo) >= target) {
    lo -= 24 * 3600000;
  }
  while (dshIntlCivilDay(formatter, hi) < target) {
    hi += 24 * 3600000;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dshIntlCivilDay(formatter, mid) >= target) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return hi;
}

/**
 * Earliest instant of a civil day in any supported display zone.
 *
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @param {string} timeZone
 * @returns {number}
 */
function dshCivilDayStartMs(year, month, day, timeZone) {
  const civilDayMs = Date.UTC(year, month - 1, day);
  const fixed = dshParseFixedOffset(timeZone);
  if (fixed !== null) {
    return civilDayMs - fixed * 60000;
  }
  return dshIntlDayStartMs(dshIntlFormatter(timeZone), year, month, day);
}

/**
 * @param {number} ms
 * @param {string} timeZone
 * @returns {DshParts}
 */
function dshIntlParts(ms, timeZone) {
  const formatter = dshIntlFormatter(timeZone);
  const local = dshIntlReadParts(formatter, ms);
  const dayStartMs = dshIntlDayStartMs(formatter, local.year, local.month, local.day);
  return {
    dow: new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay(),
    minute: local.minute,
    dayStartMs: dayStartMs,
    year: local.year,
    month: local.month,
    day: local.day,
    offsetMinutes: local.offsetMinutes,
    timeZone: timeZone
  };
}

/**
 * Split an instant into civil parts for the resolved display time zone.
 *
 * @param {number} ms
 * @param {string} [timeZone]
 * @returns {DshParts}
 */
function dshParts(ms, timeZone) {
  dshRequireFinite(ms);
  const zone = dshResolveTimeZone(timeZone);
  const fixed = dshParseFixedOffset(zone);
  if (fixed !== null) {
    return dshFixedParts(ms, fixed, zone);
  }
  return dshIntlParts(ms, zone);
}

/**
 * @param {number} ms
 * @param {DshSchedule} [schedule]
 * @returns {boolean}
 */
function dshIsPeak(ms, schedule) {
  dshRequireFinite(ms);
  const data = schedule === undefined ? dshScheduleData() : schedule;
  const parts = dshUtcParts(ms);
  if (!dshIsWeekday(parts.dow, data)) {
    return false;
  }
  for (const window of data.peakWindowsUtc) {
    if (parts.minute >= window[0] && parts.minute < window[1]) {
      return true;
    }
  }
  return false;
}

/**
 * First weekday boundary strictly later than ms.
 *
 * @param {number} ms
 * @param {DshSchedule} [schedule]
 * @returns {number}
 */
function dshNextSwitch(ms, schedule) {
  dshRequireFinite(ms);
  const data = schedule === undefined ? dshScheduleData() : schedule;
  const parts = dshUtcParts(ms);
  const boundaries = dshBoundaries(data);
  for (let dayOffset = 0; dayOffset <= 8; dayOffset += 1) {
    const dow = (parts.dow + dayOffset) % 7;
    if (!dshIsWeekday(dow, data)) {
      continue;
    }
    const dayStartMs = parts.dayStartMs + dayOffset * 86400000;
    for (const boundary of boundaries) {
      const candidate = dayStartMs + boundary * 60000;
      if (candidate > ms) {
        return candidate;
      }
    }
  }
  throw new Error('deepseek-hours: no next switch found');
}

/**
 * Last weekday boundary at or before ms.
 *
 * @param {number} ms
 * @param {DshSchedule} [schedule]
 * @returns {number}
 */
function dshPrevSwitch(ms, schedule) {
  dshRequireFinite(ms);
  const data = schedule === undefined ? dshScheduleData() : schedule;
  const parts = dshUtcParts(ms);
  const boundaries = dshBoundaries(data);
  for (let dayOffset = 0; dayOffset <= 8; dayOffset += 1) {
    const dow = ((parts.dow - dayOffset) % 7 + 7) % 7;
    if (!dshIsWeekday(dow, data)) {
      continue;
    }
    const dayStartMs = parts.dayStartMs - dayOffset * 86400000;
    for (let index = boundaries.length - 1; index >= 0; index -= 1) {
      const boundary = boundaries[index];
      if (boundary === undefined) {
        continue;
      }
      const candidate = dayStartMs + boundary * 60000;
      if (candidate <= ms) {
        return candidate;
      }
    }
  }
  throw new Error('deepseek-hours: no previous switch found');
}

/**
 * 12-hour clock text for an instant in the display zone, e.g. "7 AM" or "12:05 AM".
 *
 * @param {number} ms
 * @param {string} [timeZone]
 * @returns {string}
 */
function dshFormatClock(ms, timeZone) {
  const zone = dshResolveTimeZone(timeZone);
  const parts = dshParts(ms, zone);
  const hour = Math.floor(parts.minute / 60);
  const minute = parts.minute % 60;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const period = hour < 12 ? 'AM' : 'PM';
  if (minute === 0) {
    return hour12 + ' ' + period;
  }
  const minuteText = minute < 10 ? '0' + minute : String(minute);
  return hour12 + ':' + minuteText + ' ' + period;
}

/**
 * Whole civil days from now to next in the display zone, from UTC civil dates so
 * 23h and 25h DST days still count as one day.
 *
 * @param {DshParts} next
 * @param {DshParts} now
 * @returns {number}
 */
function dshDayDiffParts(next, now) {
  return Math.round(
    (Date.UTC(next.year, next.month - 1, next.day) - Date.UTC(now.year, now.month - 1, now.day)) / 86400000
  );
}

/**
 * Concise switch-time text: "10 AM", "7 AM tomorrow", or "Mon 7 AM".
 *
 * @param {number} nextMs
 * @param {number} nowMs
 * @param {string} [timeZone]
 * @returns {string}
 */
function dshFormatSwitch(nextMs, nowMs, timeZone) {
  dshRequireFinite(nextMs);
  dshRequireFinite(nowMs);
  const zone = dshResolveTimeZone(timeZone);
  const next = dshParts(nextMs, zone);
  const now = dshParts(nowMs, zone);
  const clock = dshFormatClock(nextMs, zone);
  const dayDiff = dshDayDiffParts(next, now);
  if (dayDiff <= 0) {
    return clock;
  }
  if (dayDiff === 1) {
    return clock + ' tomorrow';
  }
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const name = names[next.dow] ?? 'Day';
  return name + ' ' + clock;
}

/**
 * Window-end subtitle, e.g. "until 10 AM" or "until 7 AM tomorrow".
 *
 * @param {number} nextMs
 * @param {number} nowMs
 * @param {string} [timeZone]
 * @returns {string}
 */
function dshFormatUntil(nextMs, nowMs, timeZone) {
  dshRequireFinite(nextMs);
  dshRequireFinite(nowMs);
  return 'until ' + dshFormatSwitch(nextMs, nowMs, timeZone);
}

/**
 * Explicit next-rate phrase, e.g. "1x at 4 PM", "2x at 7 AM tomorrow" or
 * "2x Mon 7 AM" for a weekend gap.
 *
 * @param {boolean} nextPeak
 * @param {number} nextMs
 * @param {number} nowMs
 * @param {string} [timeZone]
 * @param {DshSchedule} [schedule]
 * @returns {string}
 */
function dshFormatNextRate(nextPeak, nextMs, nowMs, timeZone, schedule) {
  dshRequireFinite(nextMs);
  dshRequireFinite(nowMs);
  const data = schedule === undefined ? dshScheduleData() : schedule;
  const rates = data.rates;
  const rate = nextPeak ? rates.peak : rates.offPeak;
  const zone = dshResolveTimeZone(timeZone);
  const dayDiff = dshDayDiffParts(dshParts(nextMs, zone), dshParts(nowMs, zone));
  const connector = dayDiff >= 2 ? ' ' : ' at ';
  return rate.short + connector + dshFormatSwitch(nextMs, nowMs, zone);
}

/**
 * Human duration: "0m", "1m", "45m", "3h", "3h 24m", "2d", "2d 15h".
 *
 * @param {number} remainingMs
 * @returns {string}
 */
function dshFormatDuration(remainingMs) {
  dshRequireFinite(remainingMs);
  if (remainingMs <= 0) {
    return '0m';
  }
  const totalMinutes = Math.ceil(remainingMs / 60000);
  if (totalMinutes < 60) {
    return totalMinutes + 'm';
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) {
    return minutes === 0 ? totalHours + 'h' : totalHours + 'h ' + minutes + 'm';
  }
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours === 0 ? days + 'd' : days + 'd ' + hours + 'h';
}

/**
 * Current state plus the next switch, all from the shipped schedule.
 *
 * @param {number} ms
 * @param {string} [timeZone]
 * @returns {DshStatus}
 */
function dshStatus(ms, timeZone) {
  dshRequireFinite(ms);
  const schedule = dshScheduleData();
  const zone = dshResolveTimeZone(timeZone);
  const peak = dshIsPeak(ms, schedule);
  const rate = peak ? schedule.rates.peak : schedule.rates.offPeak;
  const nextMs = dshNextSwitch(ms, schedule);
  const windowStartMs = dshPrevSwitch(ms, schedule);
  const windowDurationMs = nextMs - windowStartMs;
  const rawProgress = windowDurationMs > 0 ? (ms - windowStartMs) / windowDurationMs : 0;
  const progress = rawProgress < 0 ? 0 : rawProgress > 1 ? 1 : rawProgress;
  const nextPeak = dshIsPeak(nextMs, schedule);
  return {
    peak: peak,
    multiplier: rate.multiplier,
    label: rate.label,
    short: rate.short,
    nextMs: nextMs,
    nextLabel: dshFormatSwitch(nextMs, ms, zone),
    nextPeak: nextPeak,
    windowStartMs: windowStartMs,
    windowDurationMs: windowDurationMs,
    progress: progress,
    nextRateLabel: dshFormatNextRate(nextPeak, nextMs, ms, zone, schedule),
    untilLabel: dshFormatUntil(nextMs, ms, zone),
    remainingMs: nextMs - ms,
    remainingLabel: dshFormatDuration(nextMs - ms),
    timeZone: zone
  };
}

/**
 * Instant of the next local civil midnight.
 *
 * @param {DshParts} parts
 * @param {string} timeZone
 * @returns {number}
 */
function dshNextDayStartMs(parts, timeZone) {
  const target = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return dshCivilDayStartMs(target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate(), timeZone);
}

/**
 * Contiguous segments and peak windows for one local civil day.
 *
 * @param {number} ms
 * @param {string} [timeZone]
 * @returns {DshDaySchedule}
 */
function dshDaySchedule(ms, timeZone) {
  dshRequireFinite(ms);
  const schedule = dshScheduleData();
  const zone = dshResolveTimeZone(timeZone);
  const parts = dshParts(ms, zone);
  const dayStartMs = parts.dayStartMs;
  const dayEndMs = dshNextDayStartMs(parts, zone);
  if (dayEndMs <= dayStartMs) {
    throw new RangeError('deepseek-hours: invalid local day');
  }
  /** @type {DshSegment[]} */
  const segments = [];
  let cursor = dayStartMs;
  while (cursor < dayEndMs) {
    let endMs = dshNextSwitch(cursor, schedule);
    if (endMs > dayEndMs) {
      endMs = dayEndMs;
    }
    if (endMs <= cursor) {
      throw new RangeError('deepseek-hours: segment did not advance');
    }
    const peak = dshIsPeak(cursor, schedule);
    segments.push({
      startMs: cursor,
      endMs: endMs,
      peak: peak,
      active: ms >= cursor && ms < endMs,
      upcoming: cursor > ms
    });
    cursor = endMs;
  }
  /** @type {DshPeakWindowInfo[]} */
  const peakWindows = [];
  for (const segment of segments) {
    if (!segment.peak) {
      continue;
    }
    peakWindows.push({
      startMs: segment.startMs,
      endMs: segment.endMs,
      active: segment.active,
      upcoming: segment.upcoming
    });
  }
  return {
    timeZone: zone,
    dayStartMs: dayStartMs,
    dayEndMs: dayEndMs,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    segments: segments,
    peakWindows: peakWindows
  };
}

/**
 * Validate a web URL with bounded, pure string checks.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
function dshValidateUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    return null;
  }
  if (/[\s\u0000-\u001F\u007F\\]/.test(value)) {
    return null;
  }
  const match = /^(https?):\/\/([^/?#@:\\\s]+)(?::(\d{1,5}))?([/?#]\S*)?$/i.exec(value);
  if (!match) {
    return null;
  }
  const host = match[2];
  if (host === undefined || host.length === 0) {
    return null;
  }
  if (
    !/^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$/.test(
      host
    )
  ) {
    return null;
  }
  const portText = match[3];
  if (portText !== undefined) {
    const port = Number(portText);
    if (!(port >= 1 && port <= 65535)) {
      return null;
    }
  }
  return value;
}

/**
 * Preview override carried by the widget param environment value.
 *
 * @param {unknown} param Raw widget-param text.
 * @returns {DshParam}
 */
function dshParseParam(param) {
  /** @type {DshParam} */
  const result = { atMs: null, tz: null, url: null };
  if (typeof param !== 'string' || param.length === 0 || param.length > 2048) {
    return result;
  }
  const instants =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  const tokens = param.split(/\s+/);
  for (const token of tokens) {
    if (token.indexOf('tz=') === 0) {
      const value = token.slice(3);
      if (dshIsValidTimeZone(value)) {
        result.tz = value.trim();
      }
      continue;
    }
    if (token.indexOf('url=') === 0) {
      const url = dshValidateUrl(token.slice(4));
      if (url !== null) {
        result.url = url;
      }
      continue;
    }
    if (!instants.test(token)) {
      continue;
    }
    const parsed = Date.parse(token);
    if (Number.isFinite(parsed)) {
      result.atMs = parsed;
    }
  }
  return result;
}
