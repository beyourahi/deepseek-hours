$import('lib/schedule.js');

/**
 * @typedef {object} DshPalette
 * @property {string} surface
 * @property {string} text
 * @property {string} accent
 */

/**
 * @typedef {object} DshScheduleRow
 * @property {string} label
 * @property {number} start Minutes since Dhaka midnight.
 * @property {number} end Minutes since Dhaka midnight, may pass 1440.
 * @property {boolean} peak
 * @property {boolean} weekend
 */

/**
 * @param {boolean} dark
 * @param {boolean} peak
 * @returns {DshPalette}
 */
function dshPalette(dark, peak) {
  return {
    surface: dark ? '#1C1917' : '#FAFAF9',
    text: dark ? '#FAFAF9' : '#1C1917',
    accent: peak
      ? dark
        ? '#F87171'
        : '#C8102E'
      : dark
        ? '#34D399'
        : '#2D6A4F'
  };
}

/**
 * @param {string} value
 * @returns {'small' | 'medium' | 'large' | 'accessoryCircular' | 'accessoryRectangular' | 'accessoryInline'}
 */
function dshFamily(value) {
  if (value === 'medium' || value === 'large') {
    return value;
  }
  if (
    value === 'accessoryCircular' ||
    value === 'accessoryRectangular' ||
    value === 'accessoryInline'
  ) {
    return value;
  }
  return 'small';
}

/**
 * @param {number} minutes
 * @returns {string}
 */
function dshClockLabel(minutes) {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  return (hour < 10 ? '0' + hour : String(hour)) + ':' + (minute < 10 ? '0' + minute : String(minute));
}

/**
 * @param {number} start
 * @param {number} end
 * @returns {string}
 */
function dshTimeRange(start, end) {
  return dshClockLabel(start) + '-' + dshClockLabel(end);
}

/**
 * Weekday timetable rows derived from the shipped peak windows.
 *
 * @returns {DshScheduleRow[]}
 */
function dshScheduleRows() {
  const windows = dshPeakWindows();
  const first = windows[0];
  /** @type {DshScheduleRow[]} */
  const rows = [];
  for (let index = 0; index < windows.length; index += 1) {
    const window = windows[index];
    if (!window) {
      continue;
    }
    const start = window[0];
    const end = window[1];
    const nextWindow = windows[index + 1];
    rows.push({
      label: dshTimeRange(start, end) + ' Peak 2x',
      start: start,
      end: end,
      peak: true,
      weekend: false
    });
    const wrapEnd = first ? first[0] + 1440 : end + 1440;
    const gapEnd = nextWindow ? nextWindow[0] : wrapEnd;
    rows.push({
      label: dshTimeRange(end, gapEnd) + ' Off-Peak 1x',
      start: end,
      end: gapEnd,
      peak: false,
      weekend: false
    });
  }
  rows.push({
    label: 'Fri 4:00 PM - Mon 7:00 AM Off-Peak 1x',
    start: 960,
    end: 1860,
    peak: false,
    weekend: true
  });
  return rows;
}

/**
 * @param {DshScheduleRow} row
 * @param {{ dow: number, minute: number }} parts
 * @returns {boolean}
 */
function dshRowIsCurrent(row, parts) {
  if (row.weekend) {
    if (parts.dow === 0 || parts.dow === 6) {
      return true;
    }
    if (parts.dow === 5 && parts.minute >= 960) {
      return true;
    }
    if (parts.dow === 1 && parts.minute < 420) {
      return true;
    }
    return false;
  }
  if (parts.dow < 1 || parts.dow > 5) {
    return false;
  }
  if (row.end > 1440) {
    if (parts.dow === 5 && parts.minute >= row.start) {
      return false;
    }
    if (parts.dow === 1 && parts.minute < row.end - 1440) {
      return false;
    }
    return parts.minute >= row.start || parts.minute < row.end - 1440;
  }
  return parts.minute >= row.start && parts.minute < row.end;
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshStatusColumn(palette, status) {
  return (
    <vstack alignment="leading" spacing={2}>
      <text font="caption2" opacity={0.68}>DEEPSEEK</text>
      <text font="title" fontWeight="bold" color={palette.accent} widgetAccentable>{status.short}</text>
      <text font="headline" color={palette.text}>{status.label}</text>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshNextColumn(palette, status) {
  return (
    <vstack alignment="trailing" spacing={2}>
      <text font="caption2" opacity={0.68}>Next</text>
      <date date={status.nextMs} style="timer" font="title2" fontDesign="monospaced" color={palette.text} widgetAccentable />
      <text font="caption" opacity={0.68}>{status.nextPeak ? 'Peak' : 'Off-Peak'} at {status.nextLabel}</text>
      <button action="reload" color={palette.text}>
        <hstack spacing={4}>
          <icon systemName="arrow.clockwise" size={12} color={palette.text} />
          <text font="caption" color={palette.text}>Refresh</text>
        </hstack>
      </button>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshMediumBody(palette, status) {
  return (
    <hstack alignment="center" spacing={12}>
      {dshStatusColumn(palette, status)}
      <spacer />
      {dshNextColumn(palette, status)}
    </hstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshSmallView(palette, status) {
  return (
    <vstack alignment="leading" spacing={4} padding="12" background={palette.surface} color={palette.text}>
      <text font="caption2" opacity={0.68}>DEEPSEEK</text>
      <text font="title" fontWeight="bold" color={palette.accent} widgetAccentable>{status.short}</text>
      <text font="headline">{status.label}</text>
      <date date={status.nextMs} style="timer" font="title3" fontDesign="monospaced" color={palette.accent} widgetAccentable />
      <text font="caption" opacity={0.68}>until {status.nextLabel}</text>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshMediumView(palette, status) {
  return (
    <vstack padding="16" background={palette.surface} color={palette.text}>
      {dshMediumBody(palette, status)}
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {number} nowMs
 * @returns {JSX.Element}
 */
function dshTimetable(palette, nowMs) {
  const rows = dshScheduleRows();
  const parts = dshParts(nowMs);
  return (
    <vstack alignment="leading" spacing={3}>
      {rows.map(function (row) {
        const current = dshRowIsCurrent(row, parts);
        return (
          <text
            font="caption2"
            fontWeight={current ? 'semibold' : 'regular'}
            color={current ? palette.accent : palette.text}
            opacity={current ? 1 : 0.68}
          >
            {row.label}
          </text>
        );
      })}
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @param {number} nowMs
 * @returns {JSX.Element}
 */
function dshLargeView(palette, status, nowMs) {
  return (
    <vstack alignment="leading" spacing={8} padding="16" background={palette.surface} color={palette.text}>
      {dshMediumBody(palette, status)}
      <divider />
      {dshTimetable(palette, nowMs)}
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshAccessoryCircularView(palette, status) {
  return (
    <vstack alignment="center" spacing={1} padding="2">
      <text font="headline" fontWeight="bold" color={palette.accent} widgetAccentable>{status.short}</text>
      <date date={status.nextMs} style="timer" font="caption2" fontDesign="monospaced" color={palette.accent} widgetAccentable />
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshAccessoryRectangularView(palette, status) {
  return (
    <vstack alignment="leading" spacing={1} padding="4">
      <text font="headline" color={palette.accent} widgetAccentable>{status.label} {status.short}</text>
      <date date={status.nextMs} style="timer" font="body" fontDesign="monospaced" color={palette.text} widgetAccentable />
      <text font="caption" opacity={0.68}>{'-> ' + status.nextLabel}</text>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshAccessoryInlineView(palette, status) {
  return <text font="caption">{status.short} until {status.nextLabel}</text>;
}

/**
 * @param {string} family
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @param {number} nowMs
 * @returns {JSX.Element}
 */
function dshPickView(family, palette, status, nowMs) {
  if (family === 'medium') {
    return dshMediumView(palette, status);
  }
  if (family === 'large') {
    return dshLargeView(palette, status, nowMs);
  }
  if (family === 'accessoryCircular') {
    return dshAccessoryCircularView(palette, status);
  }
  if (family === 'accessoryRectangular') {
    return dshAccessoryRectangularView(palette, status);
  }
  if (family === 'accessoryInline') {
    return dshAccessoryInlineView(palette, status);
  }
  return dshSmallView(palette, status);
}

/**
 * @param {DshPalette} palette
 * @returns {JSX.Element}
 */
function dshErrorView(palette) {
  return (
    <vstack alignment="leading" spacing={6} padding="12" background={palette.surface} color={palette.text}>
      <text font="headline">Schedule error</text>
      <text font="caption" opacity={0.68}>The schedule could not be read.</text>
      <button action="reload">
        <text font="caption">Reload</text>
      </button>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshStaleView(palette, status) {
  return (
    <vstack alignment="leading" spacing={4} padding="12" background={palette.surface} color={palette.text}>
      <text font="caption2" opacity={0.68}>DEEPSEEK</text>
      <text font="headline" color={palette.text}>{status.label} {status.short}</text>
      <text font="caption" opacity={0.68}>Open to refresh</text>
    </vstack>
  );
}

/**
 * Unverified Dynamic Island payload; the CLI does not render this surface.
 *
 * @param {ReturnType<typeof dshStatus>} status
 * @param {boolean} stale
 * @returns {void}
 */
function dshPushLiveActivity(status, stale) {
  $dynamic_island({
    expanded: {
      leading: <text font="headline">{status.short}</text>,
      trailing: <date date={status.nextMs} style="timer" fontDesign="monospaced" />,
      center: <text font="caption">{status.label}</text>,
      bottom: <text font="caption">{stale ? 'Open to refresh' : 'Next ' + status.nextLabel}</text>
    },
    compactLeading: <text font="caption2">{status.short}</text>,
    compactTrailing: <date date={status.nextMs} style="timer" font="caption2" fontDesign="monospaced" />,
    minimal: <text font="caption2">{status.short}</text>
  });
}

/** @type {{ family: string | null, atMs: number | null }} */
const param = dshParseParam($getenv('widget-param'));
const nowMs = param.atMs ?? dshResolveNow($getenv('timeline-date'), Date.now());
const family = dshFamily(param.family ?? $getenv('widget-size'));
const dark = $device.isdarkmode();
const stale = $getenv('live-activity-is-stale') === 'true';
const liveSurface = $getenv('live-activity-surface') !== '';
const errorPalette = dshPalette(dark, false);

/** @type {JSX.Element} */
let view = dshErrorView(errorPalette);

try {
  const status = dshStatus(nowMs);
  const palette = dshPalette(dark, status.peak);
  if (liveSurface && typeof $dynamic_island === 'function') {
    dshPushLiveActivity(status, stale);
  }
  view = stale ? dshStaleView(palette, status) : dshPickView(family, palette, status, nowMs);
} catch (error) {
  view = dshErrorView(errorPalette);
}

$render(view);
