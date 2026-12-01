import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const MAIN = readFileSync('Scripts/deepseek-hours/main.jsx', 'utf8');
const MANIFEST = JSON.parse(readFileSync('Scripts/deepseek-hours/widget.json', 'utf8'));
const PKG = JSON.parse(readFileSync('package.json', 'utf8'));
const README = readFileSync('README.md', 'utf8');

const FAMILIES = [
  'systemSmall',
  'systemMedium',
  'accessoryRectangular',
  'accessoryCircular',
  'accessoryInline'
];

/**
 * Slice one top-level function out of main.jsx.
 *
 * @param {string} name
 * @returns {string}
 */
function sourceOf(name) {
  const pattern = new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}');
  const match = pattern.exec(MAIN);
  assert.ok(match, name + ' exists in main.jsx');
  if (match === null) {
    throw new Error(name + ' is missing from main.jsx');
  }
  return match[0];
}

test('manifest declares five families on the canonical UTC refresh schedule', function () {
  assert.equal(MANIFEST.formatVersion, 2);
  assert.equal(MANIFEST.minimumRuntimeVersion, '1.3');
  assert.deepEqual(MANIFEST.permissions, []);
  assert.deepEqual(MANIFEST.networkDomains, []);
  assert.deepEqual(MANIFEST.supportedFamilies, FAMILIES);
  assert.deepEqual(MANIFEST.timeline, {
    dailyTimes: ['01:00', '04:00', '06:00', '10:00'],
    timeZone: 'UTC'
  });
});

test('verify:manifest checks every family and the UTC timeline', function () {
  const script = PKG.scripts['verify:manifest'];
  assert.equal(typeof script, 'string');
  for (const family of FAMILIES) {
    assert.equal(script.includes(family), true, 'verify:manifest checks ' + family);
  }
  for (const time of ['01:00', '04:00', '06:00', '10:00']) {
    assert.equal(script.includes(time), true, 'verify:manifest checks ' + time);
  }
  assert.equal(script.includes("timeZone: 'UTC'"), true, 'verify:manifest pins the UTC timeline');
});

test('main.jsx renders once per entry', function () {
  assert.equal((MAIN.match(/\$render\(/g) || []).length, 1, 'exactly one $render call');
});

test('main.jsx has no all-caps brand, emoji, or retired families', function () {
  assert.equal(MAIN.includes('DEEPSEEK'), false, 'brand casing is DeepSeek');
  assert.equal(/\p{Extended_Pictographic}/u.test(MAIN), false, 'no emoji');
  for (const token of ['dshLargeView', 'dshPickView', '$dynamic_island', 'live-activity']) {
    assert.equal(MAIN.includes(token), false, 'main.jsx must not contain ' + token);
  }
});

test('timer subtitles use the until copy in small, medium, and lock screen views', function () {
  assert.equal(MAIN.includes('status.nextRateLabel'), false, 'the redundant rate prefix is gone');
  assert.equal(
    (MAIN.match(/status\.untilLabel/g) || []).length,
    4,
    'exactly the four timer views render the until copy'
  );
  for (const name of ['dshSmallView', 'dshMediumView', 'dshAccessoryRectangularView', 'dshAccessoryInlineView']) {
    const view = sourceOf(name);
    assert.equal(view.includes('status.untilLabel'), true, name + ' renders the until subtitle');
    assert.equal(view.includes('status.nextRateLabel'), false, name + ' drops the rate prefix');
  }
  for (const name of ['dshSmallView', 'dshMediumView', 'dshAccessoryRectangularView']) {
    assert.equal(sourceOf(name).includes('{status.untilLabel}'), true, name + ' binds the until copy');
  }
  const inline = sourceOf('dshAccessoryInlineView');
  assert.equal(
    inline.includes("'DeepSeek ' + status.short + ' - ' + status.untilLabel"),
    true,
    'inline keeps the compact DeepSeek prefix'
  );
  assert.equal(MAIN.includes('dshNextText'), false, 'the old footer helper is gone');
});

test('circular lock screen shows the invariant next-switch clock instead of a stale duration', function () {
  const circular = sourceOf('dshAccessoryCircularView');
  assert.equal(
    circular.includes('dshFormatClock(status.nextMs, status.timeZone)'),
    true,
    'circular renders the next switch clock so projected entries stay accurate'
  );
  assert.equal(
    circular.includes('status.remainingLabel'),
    false,
    'circular does not freeze a duration computed at render time'
  );
});

test('timeline slots sample the slot midpoint so half-hour offsets paint exact peak hours', function () {
  const slot = sourceOf('dshSlotPeak');
  assert.equal(slot.includes('midMs'), true, 'each slot samples one midpoint instant');
  assert.equal(slot.includes('(endMs - startMs) / 2'), true, 'the midpoint is the slot centre');
  assert.equal(
    slot.includes('midMs >= segment.startMs && midMs < segment.endMs'),
    true,
    'the midpoint decides the peak state of the whole slot'
  );
});

test('README states the real New York local peak hours', function () {
  assert.equal(README.includes('5 PM - 8 PM in New York'), false, 'the shifted New York peak hours are gone');
  assert.equal(
    README.includes('8 PM - 11 PM EST'),
    true,
    'README maps 01:00 - 04:00 UTC to 8 PM - 11 PM EST'
  );
});

test('small and medium use the native progress bar and lock screen uses the ring', function () {
  assert.equal(MAIN.includes('<progress'), true, 'main.jsx renders a progress bar');
  assert.equal(MAIN.includes('<ring'), true, 'main.jsx renders a ring');
  assert.ok(/<progress[^>]*value=\{status\.progress\}/.test(MAIN), 'progress follows the window progress');
  assert.ok(/<ring[^>]*value=\{status\.progress\}/.test(MAIN), 'ring follows the window progress');
});

test('medium renders the 24-hour day schedule with a current-time marker', function () {
  const medium = sourceOf('dshMediumView');
  assert.equal(medium.includes('dshTimelineBars'), true, 'medium draws schedule bars');
  assert.equal(medium.includes('dshTimelineMarker'), true, 'medium draws the now marker');
  assert.equal(medium.includes('clip="capsule"'), true, 'the timeline is clipped to a capsule');
  assert.equal(medium.includes('dshPeakSummary'), true, 'medium labels the peak windows');
  assert.equal(MAIN.includes('dshDaySchedule(nowMs, displayTimeZone)'), true, 'the day comes from dshDaySchedule');

  const bars = sourceOf('dshTimelineBars');
  assert.equal(bars.includes('i < 24'), true, 'the bar has 24 intrinsic slots');
  assert.equal(bars.includes('frame="max,6"'), true, 'each bar slice is equally flexible');
  assert.equal(bars.includes('dshSlotPeak'), true, 'bar slices read the peak state from the day');
  assert.equal(sourceOf('dshSlotPeak').includes('segment.peak'), true, 'peak slices come from the day segments');
  assert.equal(bars.includes('widgetAccentable={peak}'), true, 'peak slices join the accent layer');

  const marker = sourceOf('dshTimelineMarker');
  assert.equal(marker.includes('i < 24'), true, 'the marker layer has 24 slots');
  assert.equal(marker.includes('i === nowSlot'), true, 'only the current slot is painted');
  assert.equal(marker.includes('frame="max,12"'), true, 'the marker is taller than the bar');
  assert.equal(marker.includes('corner={1}'), true, 'the current slot keeps a crisp edge');

  const summary = sourceOf('dshPeakSummary');
  assert.equal(summary.includes('dshFormatClock(window.startMs, status.timeZone)'), true, 'peak starts use local clock text');
  assert.equal(summary.includes('dshFormatClock(window.endMs, status.timeZone)'), true, 'peak ends use local clock text');
  assert.equal(summary.includes('Off-peak all day'), true, 'weekends get the all-day off-peak label');

  for (const tick of ['12a', '6a', '12p', '6p']) {
    assert.equal(MAIN.includes('>' + tick + '<'), true, 'the axis shows ' + tick);
  }
});

test('widget-size normalisation accepts short and WidgetKit family names', function () {
  const family = sourceOf('dshFamily');
  assert.equal(family.includes('.trim()'), true, 'family input is trimmed');
  assert.equal(family.includes('.toLowerCase()'), true, 'family input is case-insensitive');
  const pairs = [
    ['medium', 'systemMedium'],
    ['systemmedium', 'systemMedium'],
    ['rectangular', 'accessoryRectangular'],
    ['accessoryrectangular', 'accessoryRectangular'],
    ['circular', 'accessoryCircular'],
    ['accessorycircular', 'accessoryCircular'],
    ['inline', 'accessoryInline'],
    ['accessoryinline', 'accessoryInline'],
    ['small', 'systemSmall'],
    ['systemsmall', 'systemSmall']
  ];
  for (const pair of pairs) {
    assert.equal(family.includes("'" + pair[0] + "'"), true, 'normalises ' + pair[0]);
    assert.equal(family.includes("'" + pair[1] + "'"), true, 'maps to ' + pair[1]);
  }
  assert.equal(family.includes("return 'systemSmall'"), true, 'empty and unknown values fall back to small');
});

test('rendering mode omits the opaque surface outside full colour', function () {
  const mode = sourceOf('dshRenderingMode');
  assert.equal(mode.includes('.toLowerCase()'), true, 'rendering mode is case-insensitive');
  for (const token of ["'accented'", "'vibrant'", "'fullColor'"]) {
    assert.equal(mode.includes(token), true, 'rendering mode recognises ' + token);
  }

  const palette = sourceOf('dshPalette');
  assert.equal(palette.includes("renderingMode === 'fullColor'"), true, 'surface depends on the rendering mode');
  assert.equal(palette.includes('undefined'), true, 'accented and vibrant omit the surface');
  assert.equal(palette.includes("surface: renderingMode === 'fullColor' ? (dark ? '#0A0A0B' : '#FAFAF9') : undefined"), true);
  assert.equal(palette.includes("track: dark ? '#27272A' : '#E7E5E4'"), true, 'the track keeps the shared palette');

  for (const name of ['dshAccessoryRectangularView', 'dshAccessoryCircularView', 'dshAccessoryInlineView']) {
    assert.equal(sourceOf(name).includes('background='), false, name + ' never paints an opaque box');
  }

  assert.ok((MAIN.match(/widgetAccentable/g) || []).length >= 6, 'key status elements join the accent layer');
});

test('tap links default to the DeepSeek usage page and accept a safe override', function () {
  assert.equal(MAIN.includes("param.url ?? 'https://platform.deepseek.com/usage'"), true);
  const links = MAIN.match(/linkurl=\{tapUrl\}/g) || [];
  assert.ok(links.length >= 5, 'each family opens the tap target');
});

test('display time zone follows the parameter, system, Intl, then Dhaka', function () {
  const body = sourceOf('dshDisplayTimeZone');
  const param = body.indexOf('dshIsValidTimeZone(');
  const system = body.indexOf('dshSystemTimeZone()');
  const intl = body.indexOf('dshIntlTimeZone()');
  assert.ok(param > -1, 'a valid tz parameter wins');
  assert.ok(system > param, 'the system zone follows the parameter');
  assert.ok(intl > system, 'the Intl zone follows the system zone');
  assert.ok(body.indexOf("return 'Asia/Dhaka'") > intl, 'Dhaka is the final fallback');
  assert.equal(MAIN.includes('timeline-time-zone'), false, 'the UTC refresh schedule never overrides the display clock');
});

/**
 * WCAG 2.x linearised channel value for an 8-bit sRGB channel.
 *
 * @param {number} channel
 * @returns {number}
 */
function linearChannel(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

/**
 * WCAG 2.x relative luminance for a #RRGGBB colour.
 *
 * @param {string} hex
 * @returns {number}
 */
function relativeLuminance(hex) {
  const r = linearChannel(parseInt(hex.slice(1, 3), 16));
  const g = linearChannel(parseInt(hex.slice(3, 5), 16));
  const b = linearChannel(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.x contrast ratio between two #RRGGBB colours.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('dark surface is near-black and light surface stays off-white', function () {
  assert.ok(
    /surface:\s*renderingMode === 'fullColor' \? \(dark \? '#0A0A0B' : '#FAFAF9'\) : undefined/.test(MAIN),
    'full colour keeps the near-black and off-white surfaces'
  );
  assert.equal(MAIN.includes('#1C1C1E'), false, 'Apple charcoal dark surface is gone');
});

test('dark palette keeps AAA contrast on the near-black surface', function () {
  for (const color of ['#FAFAF9', '#F87171', '#34D399']) {
    const ratio = contrastRatio(color, '#0A0A0B');
    assert.ok(ratio >= 7, color + ' reaches ' + ratio.toFixed(2) + ':1 on #0A0A0B');
  }
});

test('no local material or inner border', function () {
  assert.equal(MAIN.includes('backgroundMaterial'), false, 'no local material');
  assert.equal(MAIN.includes('stroke='), false, 'no inner stroke');
  assert.equal(MAIN.includes('borderColor'), false, 'no border color');
  assert.equal((MAIN.match(/background=\{palette\.surface\}/g) || []).length >= 2, true, 'full tile roots use the palette surface');
});

test('text and accent palette unchanged', function () {
  const colors = ['#FAFAF9', '#34D399', '#F87171', '#2D6A4F', '#C8102E'];
  for (const color of colors) {
    assert.ok(MAIN.includes(color), color + ' is still present');
  }
});

test('package scripts render both families and pack the archive', function () {
  const render = PKG.scripts['sw:render'];
  assert.equal(typeof render, 'string');
  assert.equal(render.includes('--family small'), true, 'sw:render covers small');
  assert.equal(render.includes('--family medium'), true, 'sw:render covers medium');
  assert.equal(render.includes('artifacts/render/small'), true, 'small PNGs land in artifacts/render/small');
  assert.equal(render.includes('artifacts/render/medium'), true, 'medium PNGs land in artifacts/render/medium');
  assert.equal(render.includes('--appearance both'), true, 'light and dark are rendered');
  assert.equal(render.includes('--fail-on-warning'), true, 'render fails on warnings');

  const pack = PKG.scripts['sw:pack'];
  assert.equal(typeof pack, 'string');
  assert.equal(pack.includes('scriptwidget pack Scripts/deepseek-hours'), true, 'sw:pack packages the widget');
  assert.equal(pack.includes('--output artifacts/pack/DeepSeekHours.swt'), true, 'sw:pack writes the .swt archive');
  assert.equal(pack.includes('--format json'), true, 'sw:pack reports as JSON');

  assert.equal(PKG.scripts.verify.includes('sw:check'), true, 'verify checks the package');
  assert.equal(PKG.scripts.verify.includes('sw:render'), true, 'verify renders both families');
  assert.equal(PKG.scripts.verify.includes('sw:pack'), true, 'verify packs the archive');
  assert.equal(PKG.scripts.verify.endsWith('menubar:test'), true, 'verify still ends with the menu bar self test');
});

test('LICENSE carries the MIT grant and warranty disclaimer', function () {
  const license = readFileSync('LICENSE', 'utf8');
  const flat = license.replace(/\s+/g, ' ');
  assert.equal(license.startsWith('MIT License'), true, 'LICENSE starts with the MIT title');
  assert.equal(
    license.includes('Copyright (c) 2026 beyourahi'),
    true,
    'LICENSE keeps the copyright line'
  );
  const clauses = [
    'Permission is hereby granted, free of charge',
    'to deal in the Software without restriction',
    'The above copyright notice and this permission notice shall be included',
    'THE SOFTWARE IS PROVIDED "AS IS"',
    'WITHOUT WARRANTY OF ANY KIND',
    'IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE',
    'ACTION OF CONTRACT, TORT OR OTHERWISE'
  ];
  for (const clause of clauses) {
    assert.equal(flat.includes(clause), true, 'LICENSE contains ' + clause);
  }
});

test('package.json declares the MIT license and matches the README hook', function () {
  assert.equal(PKG.license, 'MIT');
  const hook = README.split('\n')[2];
  assert.equal(PKG.description, hook, 'package.json description matches line 3 of README.md');
});

test('README documents the UTC schedule, parameters, families, pack, and menu bar', function () {
  const hook = README.split('\n')[2];
  assert.equal(
    README.startsWith('# DeepSeek Hours\n\n' + hook + '\n'),
    true,
    'README opens with the title and the one-sentence hook'
  );

  const sections = ['Schedule', 'Setup', 'License'];
  let previous = -1;
  for (const section of sections) {
    const index = README.indexOf('\n## ' + section);
    assert.ok(index > -1, 'README has the ' + section + ' section');
    assert.ok(index > previous, 'README places ' + section + ' after the previous section');
    previous = index;
  }

  assert.equal(README.includes('UTC'), true, 'README explains the canonical UTC schedule');
  assert.equal(README.toLowerCase().includes('local time'), true, 'README explains local time display');
  assert.equal(README.includes('tz='), true, 'README documents the tz parameter');
  assert.equal(README.includes('url='), true, 'README documents the url parameter');
  for (const family of ['Small', 'Medium', 'Lock Screen']) {
    assert.equal(README.includes(family), true, 'README names the ' + family + ' family');
  }
  assert.equal(README.includes('npm run sw:pack'), true, 'README documents the pack script');
  assert.equal(README.includes('.swt'), true, 'README documents the .swt export');
  assert.equal(README.includes('npm run menubar:install'), true, 'README documents the menu bar install');
  assert.equal(README.includes('npm run menubar:uninstall'), true, 'README documents the menu bar uninstall');
  assert.equal(README.includes('npm run install:mac'), true, 'README keeps the widget install command');
  assert.equal(README.includes('Scripts/deepseek-hours'), true, 'README names the package folder');
  assert.equal(README.includes('(./LICENSE)'), true, 'README links ./LICENSE');

  const lines = README.split('\n').length - 1;
  assert.ok(lines <= 75, 'README stays within 75 lines, found ' + lines);
  assert.equal(/\p{Extended_Pictographic}/u.test(README), false, 'README has no emoji');
  assert.equal(README.includes('[!['), false, 'README has no status badges');
  assert.equal(README.includes('/Users/'), false, 'README has no personal absolute paths');
});
