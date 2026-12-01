import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SWIFT = readFileSync('MenuBar/DeepSeekHours.swift', 'utf8');
const INSTALL = readFileSync('MenuBar/install.sh', 'utf8');
const UNINSTALL = readFileSync('MenuBar/uninstall.sh', 'utf8');
const SCHEDULE = readFileSync('Scripts/deepseek-hours/lib/schedule.js', 'utf8');
const PKG = JSON.parse(readFileSync('package.json', 'utf8'));

/** @type {{weekdays: number[], peakWindowsUtc: Array<[number, number]>, defaultDisplayTimeZone: string}} */
const SCHEDULE_JSON = JSON.parse(readFileSync('Scripts/deepseek-hours/schedule.json', 'utf8'));

test('the Swift port keeps the shipped peak windows and boundaries', function () {
  assert.ok(/420\s*\.\.<\s*600/.test(SWIFT), 'first peak window is 420..<600');
  assert.ok(/720\s*\.\.<\s*960/.test(SWIFT), 'second peak window is 720..<960');
  assert.ok(/\[\s*420\s*,\s*600\s*,\s*720\s*,\s*960\s*\]/.test(SWIFT), 'boundaries are [420, 600, 720, 960]');
  assert.ok(/6\s*\*\s*3600/.test(SWIFT), 'Dhaka offset is 6 * 3600 seconds');
  assert.ok(
    /dow\s*>=\s*1\s*&&\s*(?:parts\.)?dow\s*<=\s*5/.test(SWIFT),
    'peak is gated to Mon-Fri'
  );
});

test('schedule.json canonical UTC windows match the UTC+6 Swift port', function () {
  assert.deepEqual(SCHEDULE_JSON.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(SCHEDULE_JSON.defaultDisplayTimeZone, 'Asia/Dhaka');
  const shifted = SCHEDULE_JSON.peakWindowsUtc.map(function (window) {
    return [window[0] + 6 * 60, window[1] + 6 * 60];
  });
  assert.deepEqual(shifted, [
    [420, 600],
    [720, 960]
  ]);
  assert.ok(SCHEDULE.includes("readJSON('schedule.json')"), 'schedule.js loads schedule.json');
  assert.ok(SCHEDULE.includes('peakWindowsUtc'), 'schedule.js mirrors the UTC windows');
  assert.ok(SCHEDULE.includes('dshBuiltinSchedule'), 'schedule.js carries the built-in fallback');
  assert.ok(/function dshIsWeekday\(dow,\s*schedule\)/.test(SCHEDULE), 'schedule.js gates weekdays from the schedule');
  assert.ok(/if \(!dshIsWeekday\(dow, data\)\)/.test(SCHEDULE), 'peak detection gates weekdays from the schedule');
});

test('the Swift binary stays a menu bar only app', function () {
  assert.equal(SWIFT.includes('--self-test'), true, 'the binary exposes a self test');
  assert.equal(SWIFT.includes('setActivationPolicy(.accessory)'), true, 'no Dock icon');
  assert.equal(SWIFT.includes('isTemplate = false'), true, 'the pill keeps its colour');
  assert.ok(SWIFT.includes('NSStatusBar.system.statusItem'), 'uses a status item');
  assert.equal(SWIFT.includes('button.title ='), false, 'the pill title stays empty');
  assert.ok(SWIFT.includes('button.image'), 'the pill is drawn into an image');
});

test('the Swift source carries the pill colours', function () {
  assert.ok(SWIFT.includes('C8102E'), 'peak pill colour is C8102E');
  assert.ok(SWIFT.includes('15803D'), 'off-peak pill colour is 15803D');
});

test('the Swift menu holds the schedule lines and actions', function () {
  for (const token of ['Refresh', 'Quit', 'Changes', 'Peak 2x', 'Off-Peak 1x']) {
    assert.equal(SWIFT.includes(token), true, 'menu source contains ' + token);
  }
  assert.ok(SWIFT.includes('keyEquivalent: "r"'), 'Refresh has the r key');
  assert.ok(SWIFT.includes('keyEquivalent: "q"'), 'Quit has the q key');
  assert.ok(SWIFT.includes('isEnabled = false'), 'info lines are disabled');
});

test('Swift and shell sources carry no emoji', function () {
  const sources = [
    { name: 'DeepSeekHours.swift', source: SWIFT },
    { name: 'install.sh', source: INSTALL },
    { name: 'uninstall.sh', source: UNINSTALL }
  ];
  for (const entry of sources) {
    assert.equal(/\p{Extended_Pictographic}/u.test(entry.source), false, entry.name + ' has no emoji');
  }
});

test('install.sh builds, self-tests, and bootstraps a user agent', function () {
  assert.equal(INSTALL.includes('set -eu'), true, 'install.sh runs with set -eu');
  assert.equal(INSTALL.includes('com.beyourahi.deepseek-hours.menubar'), true, 'install.sh names the label');
  assert.equal(INSTALL.includes('"$HOME/Library/LaunchAgents/'), true, 'the plist lives under $HOME/Library/LaunchAgents');
  assert.equal(INSTALL.includes('/Library/LaunchDaemons'), false, 'install.sh never writes a system daemon');
  assert.equal(INSTALL.includes('"/Library/LaunchAgents'), false, 'install.sh never writes a shared LaunchAgents folder');
  assert.equal(INSTALL.includes('plutil -lint'), true, 'the plist is linted');
  assert.equal(INSTALL.includes('launchctl bootstrap'), true, 'the agent is bootstrapped');
  assert.equal(INSTALL.includes('launchctl bootout'), true, 're-installs boot the old agent out');
  for (const key of ['RunAtLoad', 'KeepAlive', 'SuccessfulExit', 'ProcessType', 'Interactive']) {
    assert.equal(INSTALL.includes(key), true, 'the plist sets ' + key);
  }
  assert.equal(INSTALL.includes('--self-test'), true, 'install.sh self-tests before installing');
});

test('uninstall.sh removes only the deepseek-hours agent and folder', function () {
  assert.equal(UNINSTALL.includes('set -eu'), true, 'uninstall.sh runs with set -eu');
  assert.equal(UNINSTALL.includes('com.beyourahi.deepseek-hours.menubar'), true, 'uninstall.sh names the label');
  assert.equal(UNINSTALL.includes('"$HOME/Library/LaunchAgents/'), true, 'uninstall.sh removes the user plist');
  assert.equal(UNINSTALL.includes('launchctl bootout'), true, 'uninstall.sh boots the agent out');
  assert.ok(
    UNINSTALL.includes('"$HOME/Library/Application Support/deepseek-hours"'),
    'uninstall.sh removes the deepseek-hours folder'
  );
  const removals = UNINSTALL.split('\n').filter(function (line) {
    return line.trimStart().startsWith('rm -rf');
  });
  assert.ok(removals.length > 0, 'uninstall.sh removes the installed folder');
  for (const line of removals) {
    assert.ok(
      line.trimEnd().endsWith('/deepseek-hours"'),
      'uninstall.sh removes only the deepseek-hours folder: ' + line.trim()
    );
  }
});

test('package.json wires the menu bar scripts into verify and test', function () {
  const scripts = PKG.scripts;
  assert.ok(scripts['menubar:build'].includes('/usr/bin/swiftc'), 'menubar:build uses swiftc');
  assert.ok(scripts['menubar:build'].includes('-warnings-as-errors'), 'menubar:build treats warnings as errors');
  assert.ok(scripts['menubar:test'].includes('--self-test'), 'menubar:test runs the self test');
  assert.equal(scripts['menubar:install'], 'sh MenuBar/install.sh');
  assert.equal(scripts['menubar:uninstall'], 'sh MenuBar/uninstall.sh');
  assert.equal(scripts.test.includes('tests/menubar.test.js'), true, 'test runs the menu bar suite');
  assert.ok(scripts.verify.endsWith('menubar:test'), 'verify ends with the menu bar self test');
});
