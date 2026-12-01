import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SWIFT = readFileSync('MenuBar/DeepSeekHours.swift', 'utf8');
const INSTALL = readFileSync('MenuBar/install.sh', 'utf8');
const UNINSTALL = readFileSync('MenuBar/uninstall.sh', 'utf8');
const SCHEDULE = readFileSync('Scripts/deepseek-hours/lib/schedule.js', 'utf8');
const PKG = JSON.parse(readFileSync('package.json', 'utf8'));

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
 * @typedef {object} DshScheduleFile
 * @property {number} version
 * @property {string} timezone
 * @property {string} defaultDisplayTimeZone
 * @property {number[]} weekdays
 * @property {Array<[number, number]>} peakWindowsUtc
 * @property {{peak: DshRate, offPeak: DshRate}} rates
 * @property {DshTestVector[]} testVectors
 */

/** @type {DshScheduleFile} */
const SCHEDULE_JSON = JSON.parse(readFileSync('Scripts/deepseek-hours/schedule.json', 'utf8'));

test('the Swift port carries the canonical UTC peak windows', function () {
  const windows = SCHEDULE_JSON.peakWindowsUtc;
  assert.equal(windows.length, 2, 'schedule.json ships two peak windows');
  const first = windows[0];
  const second = windows[1];
  if (!first || !second) {
    throw new Error('schedule.json is missing a peak window');
  }
  assert.ok(
    new RegExp(String(first[0]) + '\\s*\\.\\.<\\s*' + String(first[1])).test(SWIFT),
    'the first Swift peak window is ' + String(first[0]) + '..<' + String(first[1])
  );
  assert.ok(
    new RegExp(String(second[0]) + '\\s*\\.\\.<\\s*' + String(second[1])).test(SWIFT),
    'the second Swift peak window is ' + String(second[0]) + '..<' + String(second[1])
  );
  assert.ok(/\[\s*60\s*,\s*240\s*,\s*360\s*,\s*600\s*\]/.test(SWIFT), 'boundaries are [60, 240, 360, 600]');
  assert.ok(SWIFT.includes('weekdays.contains('), 'peak is gated by the schedule weekdays');
  assert.ok(/func utcParts\(/.test(SWIFT), 'peak math reads canonical UTC parts');
  assert.equal(/dhakaOffset/.test(SWIFT), false, 'no hardcoded Dhaka offset');
  assert.equal(/6\s*\*\s*3600/.test(SWIFT), false, 'no hardcoded Dhaka offset');
  assert.equal(/420\s*\.\.<\s*600/.test(SWIFT), false, 'no legacy shifted peak window');
  assert.equal(/720\s*\.\.<\s*960/.test(SWIFT), false, 'no legacy shifted peak window');
});

test('schedule.json keeps the canonical UTC contract', function () {
  assert.equal(SCHEDULE_JSON.version, 1);
  assert.equal(SCHEDULE_JSON.timezone, 'UTC');
  assert.deepEqual(SCHEDULE_JSON.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(SCHEDULE_JSON.defaultDisplayTimeZone, 'Asia/Dhaka');
  assert.ok(SCHEDULE.includes("readJSON('schedule.json')"), 'schedule.js loads schedule.json');
  assert.ok(SCHEDULE.includes('peakWindowsUtc'), 'schedule.js mirrors the UTC windows');
  assert.ok(SCHEDULE.includes('dshBuiltinSchedule'), 'schedule.js carries the built-in fallback');
  assert.ok(/function dshIsWeekday\(dow,\s*schedule\)/.test(SCHEDULE), 'schedule.js gates weekdays from the schedule');
  assert.ok(/if \(!dshIsWeekday\(dow, data\)\)/.test(SCHEDULE), 'peak detection gates weekdays from the schedule');
});

test('the Swift binary stays a menu bar only app with a tooltip', function () {
  assert.equal(SWIFT.includes('--self-test'), true, 'the binary exposes a self test');
  assert.equal(SWIFT.includes('setActivationPolicy(.accessory)'), true, 'no Dock icon');
  assert.equal(SWIFT.includes('isTemplate = false'), true, 'the pill keeps its colour');
  assert.ok(SWIFT.includes('NSStatusBar.system.statusItem'), 'uses a status item');
  assert.ok(SWIFT.includes('NSStatusItem.variableLength'), 'the pill sizes to its text');
  assert.equal(SWIFT.includes('button.title ='), false, 'the pill title stays empty');
  assert.ok(SWIFT.includes('button.image'), 'the pill is drawn into an image');
  assert.ok(SWIFT.includes('button.toolTip'), 'the pill carries a tooltip');
  assert.ok(SWIFT.includes('setAccessibilityLabel'), 'the pill carries a VoiceOver label');
  assert.ok(
    SWIFT.includes('NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .semibold)'),
    'the pill uses the monospaced digit font'
  );
});

test('the Swift source carries the WCAG pill colours', function () {
  assert.ok(SWIFT.includes('C8102E'), 'peak pill colour is C8102E');
  assert.ok(SWIFT.includes('15803D'), 'off-peak pill colour is 15803D');
  assert.ok(SWIFT.includes('NSColor.white'), 'the pill text stays white');
  assert.ok(SWIFT.includes('contrastRatio'), 'the self test checks contrast');
});

test('the Swift menu holds the schedule lines and actions', function () {
  for (const token of ['Refresh', 'Quit', 'menuUntilText', 'Peak 2x', 'Off-Peak 1x']) {
    assert.equal(SWIFT.includes(token), true, 'menu source contains ' + token);
  }
  assert.ok(SWIFT.includes('keyEquivalent: "r"'), 'Refresh has the r key');
  assert.ok(SWIFT.includes('keyEquivalent: "q"'), 'Quit has the q key');
  assert.ok(SWIFT.includes('isEnabled = false'), 'info lines are disabled');
  assert.ok(SWIFT.includes('"Today ('), 'the menu names the local day');
  assert.ok(SWIFT.includes('"Upcoming"'), 'the menu lists upcoming transitions');
});

test('the Swift menu offers display, time zone, and alert modes', function () {
  assert.ok(SWIFT.includes('PillDisplayMode'), 'the pill has persisted display modes');
  assert.ok(/case\s+full/.test(SWIFT), 'Full mode exists');
  assert.ok(/case\s+timeOnly/.test(SWIFT), 'Time Only mode exists');
  assert.ok(/case\s+compact/.test(SWIFT), 'Compact mode exists');
  for (const token of ['"Full"', '"Time Only"', '"Compact"']) {
    assert.ok(SWIFT.includes(token), 'display submenu contains ' + token);
  }
  for (const token of [
    '"Display"',
    '"Time Zone"',
    '"System Local"',
    '"Asia/Dhaka"',
    '"Asia/Shanghai"',
    '"America/New_York"',
    '"Alerts"',
    '"5 min before Peak"',
    '"10 min before Peak"',
    '"15 min before Peak"',
    '"Notify on Off-Peak start"',
    '"Launch at Login"'
  ]) {
    assert.ok(SWIFT.includes(token), 'menu source contains ' + token);
  }
  assert.ok(SWIFT.includes('pillTextForMode'), 'the pill text is mode aware');
  assert.ok(SWIFT.includes('displayTimeZone'), 'the display zone is persisted');
});

test('the Swift self test loads schedule.json and checks every vector', function () {
  assert.ok(SWIFT.includes('--schedule-json'), 'the self test accepts a schedule override');
  assert.ok(SWIFT.includes('Scripts/deepseek-hours/schedule.json'), 'the self test defaults to the shipped schedule');
  assert.ok(SWIFT.includes('testVectors'), 'the self test reads the shared vectors');
  assert.ok(SWIFT.includes('testVectors.count == 13'), 'the self test insists on all 13 vectors');
  assert.ok(SWIFT.includes('ScheduleFile'), 'the schedule is decoded from JSON');
  assert.ok(SWIFT.includes('ScheduleData'), 'the schedule is normalised into runtime data');
  assert.ok(SWIFT.includes('windowProgress'), 'the self test checks window progress');
  assert.ok(SWIFT.includes('formatDuration'), 'the self test checks durations');
  assert.ok(SWIFT.includes('formatSwitch'), 'the self test checks switch phrases');
  assert.ok(SWIFT.includes('formatUntil'), 'the self test checks until phrases');
  assert.ok(SWIFT.includes('formatNextRate'), 'the self test checks next-rate phrases');
  assert.ok(SWIFT.includes('daySchedule'), 'the self test checks the day schedule');
  assert.ok(SWIFT.includes('nextPillUpdateMs'), 'the self test checks timer alignment');
  assert.ok(SWIFT.includes('nextAlertEvent'), 'the self test checks alert scheduling');
  assert.ok(SWIFT.includes('tooltipText'), 'the self test checks the tooltip');
});

test('the Swift app delivers alerts through osascript only', function () {
  assert.ok(SWIFT.includes('/usr/bin/osascript'), 'alerts run osascript directly');
  assert.ok(SWIFT.includes('display notification (item 1 of argv)'), 'alerts use the argv AppleScript');
  assert.ok(SWIFT.includes('DispatchQueue.global(qos: .utility)'), 'alerts dispatch off the main thread');
  assert.ok(SWIFT.includes('notifiedKeys'), 'alerts deduplicate by key');
  assert.ok(SWIFT.includes('"peak-lead-"'), 'peak alerts carry a stable key');
  assert.ok(SWIFT.includes('"off-peak-start-"'), 'off-peak alerts carry a stable key');
  assert.equal(SWIFT.includes('UNUserNotificationCenter'), false, 'no unbundled UserNotifications crash');
  assert.equal(SWIFT.includes('NSUserNotification'), false, 'no deprecated user notifications');
});

test('the Swift app guards a single instance and a per-user login item', function () {
  assert.ok(SWIFT.includes('SingleInstanceLock'), 'the app holds a single-instance lock');
  assert.ok(SWIFT.includes('flock'), 'the lock uses flock');
  assert.ok(SWIFT.includes('LOCK_EX'), 'the lock is exclusive');
  assert.ok(SWIFT.includes('LOCK_NB'), 'the lock is non-blocking');
  assert.ok(SWIFT.includes('O_CREAT'), 'the lock file is created on demand');
  assert.ok(SWIFT.includes('menubar.lock'), 'the lock names the menu bar process');
  assert.ok(SWIFT.includes('launchAgentPlistPath'), 'the login item has a plist helper');
  assert.ok(SWIFT.includes('Library/LaunchAgents/'), 'the plist lives in the per-user LaunchAgents folder');
  assert.ok(SWIFT.includes('NSHomeDirectory'), 'the plist path starts at home');
  assert.ok(SWIFT.includes('com.beyourahi.deepseek-hours.menubar'), 'the login item names its label');
  assert.ok(SWIFT.includes('plutil'), 'the plist is linted before use');
  assert.ok(SWIFT.includes('launchctl'), 'the login item is enabled and disabled');
  assert.equal(SWIFT.includes('bootout'), false, 'disabling never boots out the running app');
  assert.equal(SWIFT.includes('/Library/LaunchDaemons'), false, 'never writes a system daemon');
});

test('transition alerts survive a refresh and format against the fire instant', function () {
  assert.ok(SWIFT.includes('pendingAlert'), 'a pending alert is retained across refreshes');
  assert.ok(SWIFT.includes('dueAlertEvent'), 'a due alert is re-detected after a switch or wake');
  assert.ok(SWIFT.includes('notified: notifiedKeys'), 'the due alert check deduplicates by key');
  assert.ok(
    SWIFT.includes('formatSwitch(target, fireMs, in: timeZone)'),
    'alert bodies format against the fire instant'
  );
  assert.ok(SWIFT.includes('timer.tolerance = 0'), 'the alert timer fires exactly');
});

test('the CLI rejects a trailing --schedule-json flag', function () {
  assert.ok(
    SWIFT.includes('func schedulePathArgument(_ arguments: [String]) -> String?'),
    'the schedule path parser can fail'
  );
});

test('the Swift app aligns its timers and caches the pill', function () {
  assert.ok(SWIFT.includes('PillRenderKey'), 'the pill render key is cached');
  assert.ok(SWIFT.includes('lastPillKey'), 'the last render key is stored');
  assert.ok(SWIFT.includes('didWakeNotification'), 'the timers follow wake notifications');
  assert.ok(SWIFT.includes('NSSystemClockDidChange'), 'the timers follow clock changes');
  assert.ok(SWIFT.includes('NSSystemTimeZoneDidChange'), 'the timers follow time zone changes');
  assert.ok(SWIFT.includes('tolerance = 0'), 'the switch timer fires exactly');
  assert.ok(SWIFT.includes('tolerance = 0.5'), 'the countdown timer tolerates half a second');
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

test('install.sh builds, self-tests with the canonical schedule, and bootstraps a user agent', function () {
  assert.equal(INSTALL.includes('set -eu'), true, 'install.sh runs with set -eu');
  assert.equal(INSTALL.includes('com.beyourahi.deepseek-hours.menubar'), true, 'install.sh names the label');
  assert.equal(INSTALL.includes('"$HOME/Library/LaunchAgents/'), true, 'the plist lives under $HOME/Library/LaunchAgents');
  assert.equal(INSTALL.includes('/Library/LaunchDaemons'), false, 'install.sh never writes a system daemon');
  assert.equal(INSTALL.includes('"/Library/LaunchAgents'), false, 'install.sh never writes a shared LaunchAgents folder');
  assert.equal(INSTALL.includes('plutil -lint'), true, 'the plist is linted');
  assert.equal(INSTALL.includes('launchctl enable'), true, 're-installs re-enable the agent');
  assert.equal(INSTALL.includes('launchctl bootstrap'), true, 'the agent is bootstrapped');
  assert.equal(INSTALL.includes('launchctl bootout'), true, 're-installs boot the old agent out');
  for (const key of ['RunAtLoad', 'KeepAlive', 'SuccessfulExit', 'ProcessType', 'Interactive']) {
    assert.equal(INSTALL.includes(key), true, 'the plist sets ' + key);
  }
  assert.equal(INSTALL.includes('--self-test'), true, 'install.sh self-tests before installing');
  assert.ok(INSTALL.includes('--self-test --schedule-json'), 'install.sh passes the schedule override');
  assert.ok(
    INSTALL.includes('"$ROOT/Scripts/deepseek-hours/schedule.json"'),
    'install.sh points the self test at the shipped schedule'
  );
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
