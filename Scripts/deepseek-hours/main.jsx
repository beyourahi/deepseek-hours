$import('lib/schedule.js');

/**
 * @typedef {object} DshPalette
 * @property {string} surface
 * @property {string} text
 * @property {string} accent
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
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {string}
 */
function dshNextText(status) {
  return (status.nextPeak ? 'Peak' : 'Off-Peak') + ' at ' + status.nextLabel;
}

/**
 * @param {DshPalette} palette
 * @param {ReturnType<typeof dshStatus>} status
 * @returns {JSX.Element}
 */
function dshSmallView(palette, status) {
  return (
    <vstack alignment="leading" spacing={0} frame="max" padding="14" background={palette.surface} color={palette.text}>
      <hstack alignment="center" spacing={6}>
        <icon systemName="circle.fill" size={8} color={palette.accent} widgetAccentable />
        <text font="caption" fontWeight="semibold" opacity={0.68}>DeepSeek</text>
        <spacer />
        <button action="reload" color={palette.text}>
          <icon systemName="arrow.clockwise" size={13} color={palette.text} opacity={0.68} />
        </button>
      </hstack>
      <spacer />
      <hstack alignment="firstTextBaseline" spacing={6}>
        <text font="largeTitle" fontWeight="bold" fontDesign="rounded" color={palette.accent} widgetAccentable>{status.short}</text>
        <text font="headline" color={palette.accent} widgetAccentable>{status.label}</text>
      </hstack>
      <spacer />
      <date date={status.nextMs} style="timer" font="title2" fontWeight="semibold" fontDesign="monospaced" color={palette.text} />
      <text font="caption" opacity={0.68}>{dshNextText(status)}</text>
    </vstack>
  );
}

/**
 * @param {DshPalette} palette
 * @returns {JSX.Element}
 */
function dshErrorView(palette) {
  return (
    <vstack alignment="leading" spacing={0} frame="max" padding="14" background={palette.surface} color={palette.text}>
      <hstack alignment="center" spacing={6}>
        <text font="caption" fontWeight="semibold" opacity={0.68}>DeepSeek</text>
        <spacer />
        <button action="reload" color={palette.text}>
          <icon systemName="arrow.clockwise" size={13} color={palette.text} opacity={0.68} />
        </button>
      </hstack>
      <spacer />
      <text font="headline">Schedule error</text>
      <text font="caption" opacity={0.68}>Tap refresh to try again.</text>
    </vstack>
  );
}

const param = dshParseParam($getenv('widget-param'));
const nowMs = param.atMs ?? dshResolveNow($getenv('timeline-date'), Date.now());
const dark = $device.isdarkmode();
const errorPalette = dshPalette(dark, false);

/** @type {JSX.Element} */
let view = dshErrorView(errorPalette);

try {
  const status = dshStatus(nowMs);
  view = dshSmallView(dshPalette(dark, status.peak), status);
} catch (error) {
  view = dshErrorView(errorPalette);
}

$render(view);
