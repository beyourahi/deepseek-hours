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

test('dark surface matches Apple native dark widget', function () {
  assert.ok(
    /surface:\s*dark\s*\?\s*'#1C1C1E'\s*:\s*'#FAFAF9'/.test(MAIN),
    'dark surface is Apple charcoal and light surface is unchanged'
  );
  assert.equal(
    /surface:\s*dark\s*\?\s*'#1C1917'/.test(MAIN),
    false,
    'warm-stone dark surface is gone'
  );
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

test('README opens with the hook and avoids retired widget wording', function () {
  const readme = readFileSync('README.md', 'utf8');
  const hook =
    'Track DeepSeek peak and off-peak billing hours in Dhaka time from one small Home Screen widget.';
  assert.equal(
    readme.startsWith('# DeepSeek Hours\n\n' + hook + '\n'),
    true,
    'README opens with the title and the one-sentence hook'
  );

  for (const section of [
    'What you can do',
    'Schedule (Asia/Dhaka)',
    'Requirements',
    'Install',
    'Verify',
    'License'
  ]) {
    assert.equal(readme.includes('\n## ' + section + '\n'), true, 'README has the ' + section + ' section');
  }

  assert.equal(readme.includes('(./LICENSE)'), true, 'README links ./LICENSE');
  assert.equal(/\p{Extended_Pictographic}/u.test(readme), false, 'README has no emoji');

  const lower = readme.toLowerCase();
  const forbidden = [
    'medium',
    'large',
    'accessory',
    'lock screen',
    'live activity',
    ':00 am',
    ':00 pm',
    'peak at'
  ];
  for (const token of forbidden) {
    assert.equal(lower.includes(token), false, 'README must not mention ' + token);
  }
});
