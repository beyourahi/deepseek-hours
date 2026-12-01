import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SWIFT = readFileSync('MenuBar/DeepSeekHours.swift', 'utf8');
const INSTALL = readFileSync('MenuBar/install.sh', 'utf8');
const UNINSTALL = readFileSync('MenuBar/uninstall.sh', 'utf8');
const SCHEDULE = readFileSync('Scripts/deepseek-hours/lib/schedule.js', 'utf8');
const PKG = JSON.parse(readFileSync('package.json', 'utf8'));

/**
 * @typedef {object} MenubarRate
 * @property {number} multiplier
 * @property {string} label
 * @property {string} short
 */

/**
 * @typedef {object} MenubarVector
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
 * @typedef {object} MenubarSchedule
 * @property {number} version
 * @property {string} timezone
 * @property {string} defaultDisplayTimeZone
 * @property {number[]} weekdays
 * @property {Array<[number, number]>} peakWindowsUtc
 * @property {{peak: MenubarRate, offPeak: MenubarRate}} rates
 * @property {MenubarVector[]} testVectors
 */

/** @type {MenubarSchedule} */
const SCHEDULE_JSON = JSON.parse(readFileSync('Scripts/deepseek-hours/schedule.json', 'utf8'));

test('the Swift port keeps the canonical UTC peak windows', function () {
  assert.deepEqual(SCHEDULE_JSON.peakWindowsUtc, [
    [60, 240],
    [360, 600]
  ]);
  assert.ok(/\[\s*\[\s*60\s*,\s*240\s*\]\s*,\s*\[\s*360\s*,\s*600\s*\]\s*\]/.test(SWIFT), 'embedded windows are the UTC windows');
  assert.equal(/420\s*\.\.<\s*600/.test(SWIFT), false, 'the old UTC+6 window is gone');
  assert.equal(/720\s*\.\.<\s*960/.test(SWIFT), false, 'the old UTC+6 window is gone');
  assert.equal(SWIFT.includes('6 * 3600'), false, 'the Swift port no longer shifts by a fixed Dhaka offset');
  assert.ok(/weekdays\.contains\(parts\.dow\)/.test(SWIFT), 'peak is gated to the schedule weekdays');
});

test('schedule.json stays the single source of truth for the Swift self test', function () {
  assert.deepEqual(SCHEDULE_JSON.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(SCHEDULE_JSON.version, 1);
  assert.equal(SCHEDULE_JSON.timezone, 'UTC');
  assert.equal(SCHEDULE_JSON.testVectors.length, 13);
  assert.deepEqual(SCHEDULE_JSON.rates.peak, { multiplier: 2, label: 'Peak', short: '2x' });
  assert.deepEqual(SCHEDULE_JSON.rates.offPeak, { multiplier: 1, label: 'Off-Peak', short: '1x' });
  assert.ok(SWIFT.includes('--schedule-json'), 'the binary accepts a schedule override');
  assert.ok(SWIFT.includes('JSONDecoder'), 'the override is parsed with JSONDecoder');
  assert.ok(SWIFT.includes('ScheduleJSON'), 'a Decodable schedule loader exists');
  assert.ok(SWIFT.includes('testVectors'), 'the self test walks the shipped vectors');
  assert.ok(SWIFT.includes('1e-5'), 'progress parity tolerance is 1e-5');
  assert.ok(SWIFT.includes('windowStart'), 'the self test checks windowStart');
  assert.ok(SWIFT.includes('prevSwitch'), 'the self test checks prevSwitch');
  assert.ok(SCHEDULE.includes("readJSON('schedule.json')"), 'schedule.js loads schedule.json');
  assert.ok(SCHEDULE.includes('peakWindowsUtc'), 'schedule.js mirrors the UTC windows');
  assert.ok(SCHEDULE.includes('dshBuiltinSchedule'), 'schedule.js carries the built-in fallback');
});

test('the Swift binary stays a menu bar only app', function () {
  assert.equal(SWIFT.includes('--self-test'), true, 'the binary exposes a self test');
  assert.equal(SWIFT.includes('setActivationPolicy(.accessory)'), true, 'no Dock icon');
  assert.equal(SWIFT.includes('isTemplate = false'), true, 'the pill keeps its colour');
  assert.ok(SWIFT.includes('NSStatusBar.system.statusItem'), 'uses a status item');
  assert.equal(SWIFT.includes('button.title ='), false, 'the pill title stays empty');
  assert.ok(SWIFT.includes('button.image'), 'the pill is drawn into an image');
  assert.ok(SWIFT.includes('monospacedDigitSystemFont(ofSize: 12, weight: .semibold)'), 'pill font is unchanged');
});

test('the Swift source carries the pill colours and contrast checks', function () {
  assert.ok(SWIFT.includes('C8102E'), 'peak pill colour is C8102E');
  assert.ok(SWIFT.includes('15803D'), 'off-peak pill colour is 15803D');
  assert.ok(SWIFT.includes('contrastRatio'), 'contrast is computed');
  assert.ok(SWIFT.includes('>= 4.5'), 'contrast is checked against 4.5:1');
});

test('the pill is colorblind safe in every display mode', function () {
  for (const token of ['enum PillDisplayMode', 'Full', 'Time Only', 'Compact', 'pillDisplayMode', 'UserDefaults(suiteName:']) {
    assert.equal(SWIFT.includes(token), true, 'pill source contains ' + token);
  }
  assert.ok(SWIFT.includes('pillText(remainingMs:'), 'pill text is derived from mode, rate and remaining time');
  assert.ok(SWIFT.includes('"2x 1h 20m"'), 'Full mode shows the explicit peak rate');
  assert.ok(SWIFT.includes('"1x 2d 15h"'), 'Full mode shows the explicit off-peak rate for day-plus durations');
  assert.ok(SWIFT.includes('"1h 20m"'), 'Time Only mode hides the rate');
  assert.ok(SWIFT.includes('"2x"') && SWIFT.includes('"1x"'), 'Compact mode shows only the rate');
});

test('the status button carries a live tooltip and a full accessibility label', function () {
  assert.ok(SWIFT.includes('button.toolTip'), 'the button has a tooltip');
  assert.ok(SWIFT.includes('setAccessibilityLabel'), 'the button has an accessibility label');
  assert.ok(SWIFT.includes('formatNextRate'), 'the tooltip and label share the next-rate formatter');
  assert.ok(SWIFT.includes('peak ? "Peak" : "Off-Peak"') || SWIFT.includes('rates.peak.label'), 'current rate is named');
  assert.ok(SWIFT.includes(' · '), 'tooltip separates current rate from the next change');
  assert.ok(SWIFT.includes('spokenDuration'), 'accessibility announces the remaining duration');
});

test('day-plus durations match schedule.js dshFormatDuration', function () {
  assert.ok(SWIFT.includes('formatDuration'), 'duration formatter exists');
  assert.ok(SWIFT.includes('"2d"'), '48h formats as 2d');
  assert.ok(SWIFT.includes('"2d 15h"'), '63h formats as 2d 15h');
  assert.ok(SWIFT.includes('"1d"'), '24h formats as 1d');
  assert.ok(SWIFT.includes('"0m"'), 'non-positive durations format as 0m');
  assert.ok(SWIFT.includes('"2 days 15 hours"'), 'spoken day-plus phrasing exists');
  assert.ok(/minuteMs\s*-\s*1/.test(SWIFT), 'sub-minute positive remainders round up to 1m');
});

test('the dropdown shows today, upcoming transitions and native submenus', function () {
  for (const token of [
    'Changes: ',
    'Display Mode',
    'Time Zone',
    'Alerts',
    'Launch at Login',
    'Refresh',
    'Quit',
    'System (Auto)',
    'Notify on Off-Peak start',
    'min before Peak',
    'daySchedule',
    'upcomingTransitions',
    'All day',
    '● '
  ]) {
    assert.equal(SWIFT.includes(token), true, 'menu source contains ' + token);
  }
  assert.ok(SWIFT.includes('keyEquivalent: "r"'), 'Refresh has the r key');
  assert.ok(SWIFT.includes('keyEquivalent: "q"'), 'Quit has the q key');
  assert.ok(SWIFT.includes('isEnabled = false'), 'info rows are disabled');
  assert.ok(SWIFT.includes('item.state =') && SWIFT.includes('.on'), 'native checkmarks mark selections');
  assert.ok(SWIFT.includes('menuNeedsUpdate'), 'the menu refreshes before display');
});

test('the time zone menu follows the system by default and persists overrides', function () {
  assert.ok(SWIFT.includes('TimeZone.autoupdatingCurrent'), 'defaults to the autoupdating system zone');
  assert.ok(SWIFT.includes('timeZoneOverride'), 'overrides have a UserDefaults key');
  assert.ok(SWIFT.includes('NSSystemTimeZoneDidChange'), 'time zone changes reschedule the app');
  assert.ok(SWIFT.includes('NSSystemClockDidChange'), 'clock changes reschedule the app');
  assert.ok(SWIFT.includes('didWakeNotification'), 'sleep/wake reschedules the app');
});

test('alerts go through osascript argv and never touch UNUserNotificationCenter', function () {
  assert.ok(SWIFT.includes('/usr/bin/osascript'), 'osascript is the notification channel');
  assert.ok(SWIFT.includes('on run argv'), 'the AppleScript handler takes argv');
  assert.ok(SWIFT.includes('item 1 of argv'), 'title is passed as argv');
  assert.ok(SWIFT.includes('item 3 of argv'), 'body is passed as argv');
  assert.ok(SWIFT.includes('notificationArguments'), 'argv construction is a pure function');
  assert.ok(SWIFT.includes('Process()'), 'delivery uses Foundation.Process');
  assert.equal(SWIFT.includes('UNUserNotificationCenter'), false, 'no user notification framework');
  assert.equal(SWIFT.includes('/bin/sh'), false, 'no shell is spawned');
  assert.equal(SWIFT.includes('do shell script'), false, 'no shell script is embedded');
  assert.ok(SWIFT.includes('lastNotifiedKey'), 'alerts are deduplicated per transition');
  assert.ok(SWIFT.includes('alertIsFresh'), 'stale post-sleep alerts are suppressed');
  assert.ok(/60_?000/.test(SWIFT), 'stale alerts have a 60s window');
});

test('the countdown timer targets the next visible text change and caches pill renders', function () {
  assert.ok(SWIFT.includes('nextPillUpdateMs'), 'the timer boundary is a pure function');
  assert.ok(/totalHours\s*>=\s*24/.test(SWIFT), 'day-plus mode aligns to the displayed hour');
  assert.ok(SWIFT.includes('minuteMs'), 'sub-day mode aligns to the minute');
  assert.ok(SWIFT.includes('PillRenderKey'), 'pill renders are keyed');
  assert.ok(SWIFT.includes('pillRenderKey'), 'the last render key is stored');
  assert.ok(SWIFT.includes('Timer(timeInterval:'), 'one countdown timer is scheduled');
});

test('a per-user LaunchAgent backs Launch at Login', function () {
  for (const token of [
    'LaunchAgentManager',
    'com.beyourahi.deepseek-hours.menubar',
    'PropertyListSerialization',
    'SuccessfulExit',
    'ProcessType',
    'Interactive',
    'launchctl',
    'defaultProgramPath',
    '.atomic'
  ]) {
    assert.equal(SWIFT.includes(token), true, 'launch source contains ' + token);
  }
  assert.ok(SWIFT.includes('~/Library/LaunchAgents') || SWIFT.includes('Library/LaunchAgents'), 'only the per-user LaunchAgents folder');
  assert.equal(SWIFT.includes('/Library/LaunchDaemons'), false, 'never touches system daemons');
  assert.equal(SWIFT.includes('bootout'), false, 'disabling does not terminate the running menu bar item');
});

test('a non-blocking flock guard prevents duplicate menu bar instances', function () {
  for (const token of ['SingleInstanceLock', 'flock', 'LOCK_EX', 'LOCK_NB', 'O_CREAT', 'menubar.lock', 'NSTemporaryDirectory()']) {
    assert.equal(SWIFT.includes(token), true, 'lock source contains ' + token);
  }
  assert.ok(SWIFT.includes('exit(0)'), 'a second instance exits cleanly instead of respawning');
  assert.ok(SWIFT.includes('isSelfTest'), 'the self test bypasses the lock');
});

test('a contended primary lock never falls back to the temporary lock', function () {
  for (const token of [
    'enum LockAttempt',
    'case acquired',
    'case contended',
    'case unavailable',
    'acquireWithFallback',
    'EWOULDBLOCK',
    'EAGAIN'
  ]) {
    assert.equal(SWIFT.includes(token), true, 'lock source contains ' + token);
  }
  assert.ok(
    /case\s+\.contended\s*:[\s\S]{0,80}?return nil/.test(SWIFT),
    'a contended primary returns nil instead of acquiring the fallback'
  );
  assert.ok(
    /acquireWithFallback\(\s*primaryPath:\s*defaultLockPath\(\)/.test(SWIFT),
    'the default lock is acquired through the fallback-aware helper'
  );
  assert.ok(
    SWIFT.includes('acquireWithFallback(primaryPath: primaryPath, fallbackPath: fallbackPath)'),
    'the self test covers the contended and unavailable fallback paths'
  );
});

test('a timer tick does not rebuild the dropdown while it is open', function () {
  for (const token of [
    'private var isMenuOpen = false',
    'private var menuRefreshPending = false',
    'func menuWillOpen(_ menu: NSMenu)',
    'func menuDidClose(_ menu: NSMenu)'
  ]) {
    assert.equal(SWIFT.includes(token), true, 'menu source contains ' + token);
  }
  assert.ok(
    /if\s+isMenuOpen\s*\{[\s\S]{0,200}?menuRefreshPending\s*=\s*true[\s\S]{0,80}?\}\s*else\s*\{[\s\S]{0,200}?rebuildMenu\(/.test(SWIFT),
    'refresh defers the rebuild while the menu is open'
  );
  const didCloseStart = SWIFT.indexOf('func menuDidClose(_ menu: NSMenu)');
  const needsUpdateStart = SWIFT.indexOf('func menuNeedsUpdate(_ menu: NSMenu)');
  assert.ok(didCloseStart > -1 && needsUpdateStart > didCloseStart, 'menu delegate callbacks are ordered');
  const closeHandler = SWIFT.slice(didCloseStart, needsUpdateStart);
  assert.ok(closeHandler.includes('isMenuOpen = false'), 'closing the menu clears the open flag');
  assert.ok(closeHandler.includes('menuRefreshPending'), 'closing the menu checks for a deferred refresh');
  assert.ok(closeHandler.includes('rebuildMenu('), 'closing the menu applies the deferred rebuild');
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

test('install.sh builds, self-tests against schedule.json, and bootstraps a user agent', function () {
  assert.equal(INSTALL.includes('set -eu'), true, 'install.sh runs with set -eu');
  assert.equal(INSTALL.includes('com.beyourahi.deepseek-hours.menubar'), true, 'install.sh names the label');
  assert.equal(INSTALL.includes('"$HOME/Library/LaunchAgents/'), true, 'the plist lives under $HOME/Library/LaunchAgents');
  assert.equal(INSTALL.includes('/Library/LaunchDaemons'), false, 'install.sh never writes a system daemon');
  assert.equal(INSTALL.includes('"/Library/LaunchAgents'), false, 'install.sh never writes a shared LaunchAgents folder');
  assert.equal(INSTALL.includes('plutil -lint'), true, 'the plist is linted');
  assert.equal(INSTALL.includes('launchctl bootstrap'), true, 'the agent is bootstrapped');
  assert.equal(INSTALL.includes('launchctl bootout'), true, 're-installs boot the old agent out');
  assert.ok(
    INSTALL.includes('--self-test --schedule-json "$ROOT/Scripts/deepseek-hours/schedule.json"'),
    'self test verifies the shipped schedule.json'
  );
  const enable = INSTALL.indexOf('launchctl enable "gui/$(id -u)/$LABEL"');
  const bootstrap = INSTALL.indexOf('launchctl bootstrap');
  assert.ok(enable > -1, 'install.sh re-enables a user-disabled agent');
  assert.ok(enable < bootstrap, 'enable runs before bootstrap');
  for (const key of ['RunAtLoad', 'KeepAlive', 'SuccessfulExit', 'ProcessType', 'Interactive']) {
    assert.equal(INSTALL.includes(key), true, 'the plist sets ' + key);
  }
  assert.equal(INSTALL.includes('eval '), false, 'install.sh never evals');
});

test('uninstall.sh removes only the deepseek-hours agent and preferences', function () {
  assert.equal(UNINSTALL.includes('set -eu'), true, 'uninstall.sh runs with set -eu');
  assert.equal(UNINSTALL.includes('com.beyourahi.deepseek-hours.menubar'), true, 'uninstall.sh names the label');
  assert.equal(UNINSTALL.includes('"$HOME/Library/LaunchAgents/'), true, 'uninstall.sh removes the user plist');
  assert.equal(UNINSTALL.includes('launchctl bootout'), true, 'uninstall.sh boots the agent out');
  assert.ok(UNINSTALL.includes('defaults delete "$LABEL"'), 'uninstall.sh clears UserDefaults');
  assert.equal(UNINSTALL.includes('/Library/LaunchDaemons'), false, 'uninstall.sh never touches system daemons');
  assert.equal(UNINSTALL.includes('eval '), false, 'uninstall.sh never evals');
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
