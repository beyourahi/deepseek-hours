/**
 * DeepSeek peak and off-peak schedule in Dhaka time (UTC+6).
 *
 * Loaded by main.jsx through the runtime loader. This is a global ScriptWidget
 * script: top-level function declarations only, and every constant lives inside
 * a function so nothing depends on cross-file bindings.
 */

/**
 * @typedef {object} DshParts
 * @property {number} dow JavaScript weekday, 0 = Sunday.
 * @property {number} minute Minutes since Dhaka midnight.
 * @property {number} dayStartMs Dhaka midnight as a UTC epoch.
 */

/**
 * @typedef {object} DshStatus
 * @property {boolean} peak
 * @property {1 | 2} multiplier
 * @property {'Peak' | 'Off-Peak'} label
 * @property {'2x' | '1x'} short
 * @property {number} nextMs
 * @property {string} nextLabel
 * @property {boolean} nextPeak
 */

/**
 * @typedef {object} DshParam
 * @property {number | null} atMs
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
 * Split an instant into Dhaka calendar parts.
 *
 * @param {number} ms
 * @returns {DshParts}
 */
function dshParts(ms) {
  dshRequireFinite(ms);
  const offsetMs = 6 * 3600000;
  const shifted = ms + offsetMs;
  const shiftedDate = new Date(shifted);
  const dayStartMs = Math.floor(shifted / 86400000) * 86400000 - offsetMs;
  return {
    dow: shiftedDate.getUTCDay(),
    minute: shiftedDate.getUTCHours() * 60 + shiftedDate.getUTCMinutes(),
    dayStartMs: dayStartMs
  };
}

/**
 * Peak windows in minutes since Dhaka midnight, half-open [start, end).
 *
 * @returns {ReadonlyArray<readonly [number, number]>}
 */
function dshPeakWindows() {
  /** @type {ReadonlyArray<readonly [number, number]>} */
  const windows = [
    [420, 600],
    [720, 960]
  ];
  return windows;
}

/**
 * @param {number} ms
 * @returns {boolean}
 */
function dshIsPeak(ms) {
  const parts = dshParts(ms);
  if (parts.dow < 1 || parts.dow > 5) {
    return false;
  }
  const windows = dshPeakWindows();
  for (const window of windows) {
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
 * @returns {number}
 */
function dshNextSwitch(ms) {
  const parts = dshParts(ms);
  const boundaries = [420, 600, 720, 960];
  const dayMs = 86400000;
  for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
    const dow = (parts.dow + dayOffset) % 7;
    if (dow < 1 || dow > 5) {
      continue;
    }
    const dayStartMs = parts.dayStartMs + dayOffset * dayMs;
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
 * 12-hour clock text for an instant in Dhaka, e.g. "7 AM" or "12:05 AM".
 *
 * @param {number} ms
 * @returns {string}
 */
function dshFormatClock(ms) {
  const parts = dshParts(ms);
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
 * Clock text, prefixed with a relative day phrase or a weekday when needed.
 *
 * @param {number} nextMs
 * @param {number} nowMs
 * @returns {string}
 */
function dshFormatSwitch(nextMs, nowMs) {
  const next = dshParts(nextMs);
  const now = dshParts(nowMs);
  const clock = dshFormatClock(nextMs);
  const dayDiff = Math.round((next.dayStartMs - now.dayStartMs) / 86400000);
  const night = Math.floor(next.minute / 60) >= 18;
  if (dayDiff <= 0) {
    return night ? 'tonight ' + clock : clock;
  }
  if (dayDiff === 1) {
    return (night ? 'tomorrow night ' : 'tomorrow ') + clock;
  }
  if (dayDiff === 2) {
    return 'day after tomorrow ' + clock;
  }
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const name = names[next.dow] ?? 'Day';
  return name + ' ' + clock;
}

/**
 * Current state plus the next switch, all from the shipped schedule.
 *
 * @param {number} ms
 * @returns {DshStatus}
 */
function dshStatus(ms) {
  dshRequireFinite(ms);
  const peak = dshIsPeak(ms);
  const nextMs = dshNextSwitch(ms);
  return {
    peak: peak,
    multiplier: peak ? 2 : 1,
    label: peak ? 'Peak' : 'Off-Peak',
    short: peak ? '2x' : '1x',
    nextMs: nextMs,
    nextLabel: dshFormatSwitch(nextMs, ms),
    nextPeak: dshIsPeak(nextMs)
  };
}

/**
 * Preview override carried by the widget param environment value.
 *
 * @param {string} param Raw widget-param text.
 * @returns {DshParam}
 */
function dshParseParam(param) {
  /** @type {number | null} */
  let atMs = null;
  const instants =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  const tokens = param.split(/\s+/);
  for (const token of tokens) {
    if (!instants.test(token)) {
      continue;
    }
    const parsed = Date.parse(token);
    if (Number.isFinite(parsed)) {
      atMs = parsed;
    }
  }
  return { atMs: atMs };
}
