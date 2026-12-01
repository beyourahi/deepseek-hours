$import('lib/schedule.js');

/**
 * @typedef {'systemSmall' | 'systemMedium' | 'accessoryRectangular' | 'accessoryCircular' | 'accessoryInline'} DshFamily
 */

/**
 * @typedef {'accented' | 'vibrant' | 'fullColor'} DshRenderingMode
 */

/**
 * @typedef {object} DshPalette
 * @property {string | undefined} surface
 * @property {string} text
 * @property {string} accent
 * @property {string} peakBar
 * @property {string} offPeakBar
 * @property {string} track
 */

/**
 * @param {string} raw
 * @returns {DshFamily}
 */
function dshFamily(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'medium' || value === 'systemmedium') {
    return 'systemMedium';
  }
  if (value === 'rectangular' || value === 'accessoryrectangular') {
    return 'accessoryRectangular';
  }
  if (value === 'circular' || value === 'accessorycircular') {
    return 'accessoryCircular';
  }
  if (value === 'inline' || value === 'accessoryinline') {
    return 'accessoryInline';
  }
  if (value === 'small' || value === 'systemsmall') {
    return 'systemSmall';
  }
  return 'systemSmall';
}

/**
 * @param {string} raw
 * @returns {DshRenderingMode}
 */
function dshRenderingMode(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'accented') {
    return 'accented';
  }
  if (value === 'vibrant') {
    return 'vibrant';
  }
  return 'fullColor';
}

/**
 * @param {boolean} dark
 * @param {boolean} peak
 * @param {DshRenderingMode} renderingMode
 * @returns {DshPalette}
 */
function dshPalette(dark, peak, renderingMode) {
  const peakBar = dark ? '#F87171' : '#C8102E';
  const offPeakBar = dark ? '#34D399' : '#2D6A4F';
  return {
    surface: renderingMode === 'fullColor' ? (dark ? '#0A0A0B' : '#FAFAF9') : undefined,
    text: dark ? '#FAFAF9' : '#1C1917',
    accent: peak ? peakBar : offPeakBar,
    peakBar: peakBar,
    offPeakBar: offPeakBar,
    track: dark ? '#27272A' : '#E7E5E4'
  };
}

/**
 * Resolve the display time zone without letting the UTC refresh schedule win.
 *
 * @param {string | null} rawTz
 * @returns {string}
 */
function dshDisplayTimeZone(rawTz) {
  const requested = typeof rawTz === 'string' ? rawTz.trim() : '';
  if (dshIsValidTimeZone(requested)) {
    return requested;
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
 * @param {DshPalette} palette
 * @returns {JSX.Element}
 */
function dshHeader(palette) {
  return (
    <hstack alignment="center" spacing={6}>
      <icon systemName="circle.fill" size={8} color={palette.accent} widgetAccentable />
      <text font="caption" fontWeight="semibold" opacity={0.68}>DeepSeek</text>
      <spacer />
      <button action="reload" color={palette.text}>
        <icon systemName="arrow.clockwise" size={13} color={palette.text} opacity={0.68} />
      </button>
    </hstack>
  );
}

/**
 * @param {DshDaySchedule} daySchedule
 * @param {number} startMs
 * @param {number} endMs
 * @returns {boolean}
 */
function dshSlotPeak(daySchedule, startMs, endMs) {
  const midMs = startMs + (endMs - startMs) / 2;
  for (const segment of daySchedule.segments) {
    if (segment.peak && midMs >= segment.startMs && midMs < segment.endMs) {
      return true;
    }
  }
  return false;
}

/**
 * @param {DshDaySchedule} daySchedule
 * @param {DshPalette} palette
 * @returns {JSX.Element[]}
 */
function dshTimelineBars(daySchedule, palette) {
  const span = daySchedule.dayEndMs - daySchedule.dayStartMs;
  /** @type {JSX.Element[]} */
  const bars = [];
  for (let i = 0; i < 24; i += 1) {
    const startMs = daySchedule.dayStartMs + (i / 24) * span;
    const endMs = daySchedule.dayStartMs + ((i + 1) / 24) * span;
    const peak = dshSlotPeak(daySchedule, startMs, endMs);
    bars.push(
      <rect frame="max,6" color={peak ? palette.peakBar : palette.offPeakBar} widgetAccentable={peak} />
    );
  }
  return bars;
}

/**
 * @param {DshDaySchedule} daySchedule
 * @param {number} nowMs
 * @returns {number}
 */
function dshNowSlot(daySchedule, nowMs) {
  const span = daySchedule.dayEndMs - daySchedule.dayStartMs;
  const raw = span > 0 ? Math.floor(((nowMs - daySchedule.dayStartMs) / span) * 24) : 0;
  if (raw < 0) {
    return 0;
  }
  if (raw > 23) {
    return 23;
  }
  return raw;
}

/**
 * @param {DshDaySchedule} daySchedule
 * @param {number} nowMs
 * @param {DshPalette} palette
 * @returns {JSX.Element[]}
 */
function dshTimelineMarker(daySchedule, nowMs, palette) {
  const nowSlot = dshNowSlot(daySchedule, nowMs);
  /** @type {JSX.Element[]} */
  const cells = [];
  for (let i = 0; i < 24; i += 1) {
    if (i === nowSlot) {
      cells.push(<rect frame="max,12" color={palette.text} corner={1} opacity={1} />);
    } else {
      cells.push(<rect frame="max,12" opacity={0} />);
    }
  }
  return cells;
}

/**
 * @param {DshDaySchedule} daySchedule
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {string}
 */
function dshPeakSummary(daySchedule, status) {
  if (daySchedule.peakWindows.length === 0) {
    return 'Off-peak all day';
  }
  /** @type {string[]} */
  const parts = [];
  for (const window of daySchedule.peakWindows) {
    parts.push(
      dshFormatClock(window.startMs, status.timeZone) + '-' + dshFormatClock(window.endMs, status.timeZone)
    );
  }
  return 'Peak: ' + parts.join(', ');
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @param {string} tapUrl
 * @returns {JSX.Element}
 */
function dshSmallView(palette, status, tapUrl) {
  return (
    <vstack alignment="leading" spacing={0} frame="max" padding="14" background={palette.surface} color={palette.text} linkurl={tapUrl}>
      {dshHeader(palette)}
      <spacer />
      <hstack alignment="firstTextBaseline" spacing={6}>
        <text font="largeTitle" fontWeight="bold" fontDesign="rounded" color={palette.accent} widgetAccentable>{status.short}</text>
        <text font="headline" color={palette.accent} widgetAccentable>{status.label}</text>
      </hstack>
      <spacer />
      <progress value={status.progress} total={1} style="linear" color={palette.accent} trackColor={palette.track} thickness={4} widgetAccentable />
      <spacer />
      <date date={status.nextMs} style="timer" font="title2" fontWeight="semibold" fontDesign="monospaced" color={palette.text} />
      <text font="caption" opacity={0.68}>{status.nextRateLabel}</text>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @param {DshDaySchedule} daySchedule
 * @param {number} nowMs
 * @param {string} tapUrl
 * @returns {JSX.Element}
 */
function dshMediumView(palette, status, daySchedule, nowMs, tapUrl) {
  return (
    <vstack alignment="leading" spacing={4} frame="max" padding="12" background={palette.surface} color={palette.text} linkurl={tapUrl}>
      {dshHeader(palette)}
      <hstack alignment="center" spacing={8}>
        <hstack alignment="firstTextBaseline" spacing={6}>
          <text font="largeTitle" fontWeight="bold" fontDesign="rounded" color={palette.accent} widgetAccentable>{status.short}</text>
          <text font="headline" color={palette.accent} widgetAccentable>{status.label}</text>
        </hstack>
        <spacer />
        <vstack alignment="trailing" spacing={0}>
          <date date={status.nextMs} style="timer" font="title3" fontWeight="semibold" fontDesign="monospaced" color={palette.text} />
          <text font="caption2" opacity={0.68}>{status.nextRateLabel}</text>
        </vstack>
      </hstack>
      <progress value={status.progress} total={1} style="linear" color={palette.accent} trackColor={palette.track} thickness={4} widgetAccentable />
      <vstack alignment="leading" spacing={2}>
        <zstack alignment="center" frame="max,12">
          <hstack spacing={1} frame="max,6" clip="capsule">
            {dshTimelineBars(daySchedule, palette)}
          </hstack>
          <hstack spacing={1} frame="max,12">
            {dshTimelineMarker(daySchedule, nowMs, palette)}
          </hstack>
        </zstack>
        <hstack alignment="center" spacing={0} frame="max">
          <text font="caption2" opacity={0.68}>12a</text>
          <spacer />
          <text font="caption2" opacity={0.68}>6a</text>
          <spacer />
          <text font="caption2" opacity={0.68}>12p</text>
          <spacer />
          <text font="caption2" opacity={0.68}>6p</text>
          <spacer />
          <text font="caption2" opacity={0.68}>12a</text>
        </hstack>
        <text font="caption2" opacity={0.68}>{dshPeakSummary(daySchedule, status)}</text>
      </vstack>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @param {string} tapUrl
 * @returns {JSX.Element}
 */
function dshAccessoryRectangularView(palette, status, tapUrl) {
  return (
    <vstack alignment="leading" spacing={3} frame="max" linkurl={tapUrl}>
      <hstack alignment="center" spacing={4}>
        <text font="headline" fontWeight="bold" color={palette.accent} widgetAccentable>{status.short}</text>
        <text font="caption" color={palette.text}>{status.label}</text>
        <spacer />
        <date date={status.nextMs} style="timer" font="caption" fontDesign="monospaced" color={palette.text} />
      </hstack>
      <progress value={status.progress} total={1} style="linear" color={palette.accent} trackColor={palette.track} thickness={3} widgetAccentable />
      <text font="caption2" color={palette.text}>{status.nextRateLabel}</text>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @param {string} tapUrl
 * @returns {JSX.Element}
 */
function dshAccessoryCircularView(palette, status, tapUrl) {
  return (
    <zstack alignment="center" frame="max" linkurl={tapUrl}>
      <ring value={status.progress} thickness={5} color={palette.accent} trackColor={palette.track} widgetAccentable />
      <vstack alignment="center" spacing={0}>
        <text font="headline" fontWeight="bold" color={palette.accent} widgetAccentable>{status.short}</text>
        <text font="caption2" color={palette.text}>{dshFormatClock(status.nextMs, status.timeZone)}</text>
      </vstack>
    </zstack>
  );
}

/**
 * @param {ReturnType<typeof dshStatus>} status
 * @param {string} tapUrl
 * @returns {JSX.Element}
 */
function dshAccessoryInlineView(status, tapUrl) {
  return <text linkurl={tapUrl}>{'DeepSeek ' + status.short + ' - ' + status.nextRateLabel}</text>;
}

/**
 * @param {DshPalette} palette
 * @param {DshFamily} family
 * @param {string} tapUrl
 * @returns {JSX.Element}
 */
function dshErrorView(palette, family, tapUrl) {
  if (family === 'accessoryInline') {
    return <text linkurl={tapUrl}>DeepSeek - schedule unavailable</text>;
  }
  if (family === 'accessoryCircular') {
    return <text font="caption2" linkurl={tapUrl}>DeepSeek error</text>;
  }
  if (family === 'accessoryRectangular') {
    return (
      <vstack alignment="leading" spacing={2} frame="max" linkurl={tapUrl}>
        <text font="caption" fontWeight="semibold">DeepSeek</text>
        <text font="caption2">Schedule unavailable</text>
      </vstack>
    );
  }
  return (
    <vstack alignment="leading" spacing={0} frame="max" padding="14" background={palette.surface} color={palette.text} linkurl={tapUrl}>
      {dshHeader(palette)}
      <spacer />
      <text font="headline">Schedule error</text>
      <text font="caption" opacity={0.68}>Tap refresh to try again.</text>
    </vstack>
  );
}

const param = dshParseParam($getenv('widget-param'));
const nowMs = param.atMs ?? dshResolveNow($getenv('timeline-date'), Date.now());
const family = dshFamily($getenv('widget-size'));
const renderingMode = dshRenderingMode($getenv('widget-rendering-mode'));
const dark = $device.isdarkmode();
const tapUrl = param.url ?? 'https://platform.deepseek.com/usage';
const displayTimeZone = dshDisplayTimeZone(param.tz);
const errorPalette = dshPalette(dark, false, renderingMode);

/** @type {JSX.Element} */
let view = dshErrorView(errorPalette, family, tapUrl);

try {
  const status = dshStatus(nowMs, displayTimeZone);
  const palette = dshPalette(dark, status.peak, renderingMode);
  if (family === 'systemMedium') {
    const daySchedule = dshDaySchedule(nowMs, displayTimeZone);
    view = dshMediumView(palette, status, daySchedule, nowMs, tapUrl);
  } else if (family === 'accessoryRectangular') {
    view = dshAccessoryRectangularView(palette, status, tapUrl);
  } else if (family === 'accessoryCircular') {
    view = dshAccessoryCircularView(palette, status, tapUrl);
  } else if (family === 'accessoryInline') {
    view = dshAccessoryInlineView(status, tapUrl);
  } else {
    view = dshSmallView(palette, status, tapUrl);
  }
} catch (error) {
  view = dshErrorView(errorPalette, family, tapUrl);
}

$render(view);
