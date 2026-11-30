import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const MAIN = readFileSync('Scripts/deepseek-hours/main.jsx', 'utf8');
const MANIFEST = JSON.parse(readFileSync('Scripts/deepseek-hours/widget.json', 'utf8'));

test('main.jsx renders only the small layout', function () {
  const removed = [
    'dshMediumView',
    'dshLargeView',
    'dshAccessory',
    'dshPickView',
    'dshFamily',
    'dshStaleView',
    'dshPushLiveActivity',
    'dshTimetable',
    'dshScheduleRows',
    'dshRowIsCurrent',
    '$dynamic_island',
    'widget-size',
    'live-activity'
  ];
  for (const token of removed) {
    assert.equal(MAIN.includes(token), false, 'main.jsx must not contain ' + token);
  }
});

test('main.jsx renders once and fills the tile', function () {
  assert.equal((MAIN.match(/\$render\(/g) || []).length, 1, 'exactly one $render call');
  assert.ok((MAIN.match(/frame="max"/g) || []).length >= 2, 'small and error views fill the tile');
});

test('main.jsx has no all-caps eyebrow or emoji', function () {
  assert.equal(MAIN.includes('DEEPSEEK'), false, 'brand casing is DeepSeek');
  assert.equal(/\p{Extended_Pictographic}/u.test(MAIN), false, 'no emoji');
});

test('footer reads until <relative time>', function () {
  assert.ok(MAIN.includes("'until ' + status.nextLabel"), 'footer prefixes the phrase with until');
  assert.equal(MAIN.includes("' at '"), false, 'footer no longer says <state> at <time>');
  assert.equal(MAIN.includes('Peak at'), false, 'footer no longer names the next state');
});

test('manifest supports systemSmall only', function () {
  assert.deepEqual(MANIFEST.supportedFamilies, ['systemSmall']);
  assert.equal(MANIFEST.minimumRuntimeVersion, '1.3');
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
    /surface:\s*dark\s*\?\s*'#0A0A0B'\s*:\s*'#FAFAF9'/.test(MAIN),
    'dark surface is near-black and light surface is unchanged'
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
  assert.equal(
    (MAIN.match(/background=\{palette\.surface\}/g) || []).length,
    2,
    'small and error roots both use the palette surface'
  );
});

test('text and accent palette unchanged', function () {
  const colors = ['#FAFAF9', '#34D399', '#F87171', '#2D6A4F', '#C8102E'];
  for (const color of colors) {
    assert.ok(MAIN.includes(color), color + ' is still present');
  }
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

test('package.json declares the MIT license', function () {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.license, 'MIT');
});

test('package.json drops the pack script and matches the README hook', function () {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const readme = readFileSync('README.md', 'utf8');
  const hook = readme.split('\n')[2];
  assert.equal('sw:pack' in pkg.scripts, false, 'package.json has no sw:pack script');
  assert.equal(pkg.description, hook, 'package.json description matches line 3 of README.md');
});

test('README documents the schedule, setup, and license in order', function () {
  const readme = readFileSync('README.md', 'utf8');
  const hook =
    'Track DeepSeek peak and off-peak billing hours in Dhaka time from a small Mac Desktop widget and menu bar.';
  assert.equal(
    readme.startsWith('# DeepSeek Hours\n\n' + hook + '\n'),
    true,
    'README opens with the title and the one-sentence hook'
  );

  const sections = ['Schedule (Asia/Dhaka)', 'Setup', 'License'];
  let previous = -1;
  for (const section of sections) {
    const index = readme.indexOf('\n## ' + section + '\n');
    assert.ok(index > -1, 'README has the ' + section + ' section');
    assert.ok(index > previous, 'README places ' + section + ' after the previous section');
    previous = index;
  }

  const setup = readme.slice(readme.indexOf('\n## Setup\n'), readme.indexOf('\n## License\n'));
  const agentStart = setup.indexOf('\n### AI agent\n');
  const manualStart = setup.indexOf('\n### Manual\n');
  assert.ok(agentStart > -1, 'Setup has the AI agent section');
  assert.ok(manualStart > -1, 'Setup has the manual section');
  assert.ok(agentStart < manualStart, 'the AI agent section comes before the manual section');

  const agent = setup.slice(agentStart, manualStart);
  const fenceStart = agent.indexOf('```');
  const fenceEnd = fenceStart === -1 ? -1 : agent.indexOf('```', fenceStart + 3);
  assert.ok(
    fenceStart > -1 && fenceEnd > fenceStart + 3,
    'the AI agent section holds a fenced copy-pasteable prompt'
  );
  const prompt = agent.slice(fenceStart, fenceEnd);
  for (const token of [
    'https://github.com/beyourahi/deepseek-hours',
    'npm run install:mac',
    'npm run menubar:install',
    'deepseek-hours'
  ]) {
    assert.equal(prompt.includes(token), true, 'the AI prompt references ' + token);
  }

  const manual = setup.slice(manualStart).toLowerCase();
  for (const token of [
    'mac',
    'app store',
    'scriptwidget',
    'scripts/deepseek-hours',
    'small',
    'menu bar'
  ]) {
    assert.equal(manual.includes(token), true, 'manual setup covers ' + token);
  }

  const lines = readme.split('\n').length - 1;
  assert.ok(lines <= 60, 'README stays within 60 lines, found ' + lines);

  assert.equal(readme.includes('What you can do'), false, 'the retired overview is gone');
  assert.equal(readme.includes('For developers'), false, 'the retired developer section is gone');
  assert.equal(readme.includes('(./LICENSE)'), true, 'README links ./LICENSE');
  assert.equal(/\p{Extended_Pictographic}/u.test(readme), false, 'README has no emoji');
  assert.equal(readme.includes('[!['), false, 'README has no status badges');
  assert.equal(readme.includes('/Users/'), false, 'README has no personal absolute paths');

  const lower = readme.toLowerCase();
  const forbidden = [
    'medium',
    'large',
    'accessory',
    'lock screen',
    'live activity',
    'iphone',
    'sw:pack',
    '.swt',
    'home screen',
    ':00 am',
    ':00 pm',
    'peak at'
  ];
  for (const token of forbidden) {
    assert.equal(lower.includes(token), false, 'README must not mention ' + token);
  }
});
