// DeepSeek Hours menu bar companion.
//
// A single-file AppKit app that mirrors Scripts/deepseek-hours/lib/schedule.js.
//
// Peak windows live as canonical UTC minutes since midnight, so peak detection
// and switch instants are identical in every display time zone; only the
// formatting helpers resolve the selected display zone. The shipped schedule is
// compiled in, so the running app needs no files.
//
// The binary also carries `--self-test`, which loads Scripts/deepseek-hours/
// schedule.json (or a --schedule-json override), verifies the built-in schedule
// and every shared test vector, and exits 0 only when every case matches.

import AppKit
import Darwin
import Foundation

// MARK: - Schedule contract

struct ScheduleRate: Codable, Equatable {
    let multiplier: Double
    let label: String
    let short: String
}

struct ScheduleRates: Codable, Equatable {
    let peak: ScheduleRate
    let offPeak: ScheduleRate
}

struct ScheduleTestVector: Codable, Equatable {
    let name: String
    let utc: String
    let timeZone: String
    let isPeak: Bool
    let multiplier: Double
    let nextSwitch: String
    let prevSwitch: String
    let windowStart: String
    let progress: Double
}

struct ScheduleFile: Codable {
    let version: Int
    let timezone: String
    let defaultDisplayTimeZone: String
    let weekdays: [Int]
    let peakWindowsUtc: [[Int]]
    let rates: ScheduleRates
    let testVectors: [ScheduleTestVector]

    /// Validate the schema invariants and copy the file into runtime data.
    func normalized() -> ScheduleData? {
        guard version == 1, timezone == "UTC" else {
            return nil
        }
        guard !defaultDisplayTimeZone.isEmpty,
              TimeZone(identifier: defaultDisplayTimeZone) != nil else {
            return nil
        }
        guard !weekdays.isEmpty else {
            return nil
        }
        var lastDay = -1
        for day in weekdays {
            guard day >= 0, day <= 6, day > lastDay else {
                return nil
            }
            lastDay = day
        }
        guard !peakWindowsUtc.isEmpty else {
            return nil
        }
        var windows: [Range<Int>] = []
        var lastEnd = 0
        for window in peakWindowsUtc {
            guard window.count == 2 else {
                return nil
            }
            let start = window[0]
            let end = window[1]
            guard start >= 0, end <= 1440, start < end, start >= lastEnd else {
                return nil
            }
            windows.append(start..<end)
            lastEnd = end
        }
        var boundaries: [Int] = []
        for window in windows {
            boundaries.append(window.lowerBound)
            boundaries.append(window.upperBound)
        }
        boundaries.sort()
        guard rates.peak.multiplier > 0, rates.offPeak.multiplier > 0,
              !rates.peak.label.isEmpty, !rates.offPeak.label.isEmpty,
              !rates.peak.short.isEmpty, !rates.offPeak.short.isEmpty else {
            return nil
        }
        guard !testVectors.isEmpty else {
            return nil
        }
        for vector in testVectors {
            guard !vector.name.isEmpty, !vector.timeZone.isEmpty,
                  TimeZone(identifier: vector.timeZone) != nil,
                  vector.progress >= 0, vector.progress <= 1,
                  parseInstant(vector.utc) != nil,
                  parseInstant(vector.nextSwitch) != nil,
                  parseInstant(vector.prevSwitch) != nil,
                  parseInstant(vector.windowStart) != nil else {
                return nil
            }
        }
        return ScheduleData(
            version: version,
            timezone: timezone,
            defaultDisplayTimeZone: defaultDisplayTimeZone,
            weekdays: weekdays,
            peakWindowsUtc: windows,
            peakBoundariesUtc: boundaries,
            rates: rates,
            testVectors: testVectors
        )
    }
}

struct ScheduleData {
    let version: Int
    let timezone: String
    let defaultDisplayTimeZone: String
    let weekdays: [Int]
    let peakWindowsUtc: [Range<Int>]
    let peakBoundariesUtc: [Int]
    let rates: ScheduleRates
    let testVectors: [ScheduleTestVector]

    /// Compiled-in copy of schedule.json for the running app and the self test.
    static let builtin = ScheduleData(
        version: 1,
        timezone: "UTC",
        defaultDisplayTimeZone: "Asia/Dhaka",
        weekdays: [1, 2, 3, 4, 5],
        peakWindowsUtc: [60..<240, 360..<600],
        peakBoundariesUtc: [60, 240, 360, 600],
        rates: ScheduleRates(
            peak: ScheduleRate(multiplier: 2, label: "Peak", short: "2x"),
            offPeak: ScheduleRate(multiplier: 1, label: "Off-Peak", short: "1x")
        ),
        testVectors: []
    )
}

let dayMs: Int64 = 86_400_000
let scheduleDefaultPath = "Scripts/deepseek-hours/schedule.json"

// MARK: - Epoch helpers

func floorDiv(_ value: Int64, _ divisor: Int64) -> Int64 {
    let quotient = value / divisor
    let remainder = value % divisor
    if remainder != 0 && ((remainder < 0) != (divisor < 0)) {
        return quotient - 1
    }
    return quotient
}

func parseInstant(_ text: String) -> Int64? {
    let plain = ISO8601DateFormatter()
    plain.formatOptions = [.withInternetDateTime]
    let fractional = ISO8601DateFormatter()
    fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = fractional.date(from: text) ?? plain.date(from: text) {
        return Int64((date.timeIntervalSince1970 * 1000).rounded())
    }
    return nil
}

func currentEpochMs() -> Int64 {
    return Int64((Date().timeIntervalSince1970 * 1000).rounded())
}

// MARK: - Canonical UTC schedule

struct UtcParts {
    let dow: Int
    let minute: Int
    let dayStartMs: Int64
}

var utcCalendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0)!
    return calendar
}

func utcParts(_ ms: Int64) -> UtcParts {
    let dayStartMs = floorDiv(ms, dayMs) * dayMs
    let date = Date(timeIntervalSince1970: Double(ms) / 1000)
    let components = utcCalendar.dateComponents([.weekday, .hour, .minute], from: date)
    let weekday = components.weekday ?? 1
    let hour = components.hour ?? 0
    let minute = components.minute ?? 0
    return UtcParts(dow: weekday - 1, minute: hour * 60 + minute, dayStartMs: dayStartMs)
}

func isWeekday(_ dow: Int, schedule: ScheduleData) -> Bool {
    return schedule.weekdays.contains(dow)
}

func isPeak(_ ms: Int64, schedule: ScheduleData) -> Bool {
    let parts = utcParts(ms)
    guard isWeekday(parts.dow, schedule: schedule) else {
        return false
    }
    for window in schedule.peakWindowsUtc where window.contains(parts.minute) {
        return true
    }
    return false
}

func nextSwitch(_ ms: Int64, schedule: ScheduleData) -> Int64 {
    let parts = utcParts(ms)
    for dayOffset in 0...8 {
        let dow = (parts.dow + dayOffset) % 7
        guard isWeekday(dow, schedule: schedule) else {
            continue
        }
        let dayStartMs = parts.dayStartMs + Int64(dayOffset) * dayMs
        for boundary in schedule.peakBoundariesUtc {
            let candidate = dayStartMs + Int64(boundary) * 60_000
            if candidate > ms {
                return candidate
            }
        }
    }
    preconditionFailure("deepseek-hours: no next switch found")
}

func prevSwitch(_ ms: Int64, schedule: ScheduleData) -> Int64 {
    let parts = utcParts(ms)
    for dayOffset in 0...8 {
        let dow = ((parts.dow - dayOffset) % 7 + 7) % 7
        guard isWeekday(dow, schedule: schedule) else {
            continue
        }
        let dayStartMs = parts.dayStartMs - Int64(dayOffset) * dayMs
        if schedule.peakBoundariesUtc.isEmpty {
            continue
        }
        for index in stride(from: schedule.peakBoundariesUtc.count - 1, through: 0, by: -1) {
            let candidate = dayStartMs + Int64(schedule.peakBoundariesUtc[index]) * 60_000
            if candidate <= ms {
                return candidate
            }
        }
    }
    preconditionFailure("deepseek-hours: no previous switch found")
}

func windowProgress(_ ms: Int64, schedule: ScheduleData) -> Double {
    let start = prevSwitch(ms, schedule: schedule)
    let next = nextSwitch(ms, schedule: schedule)
    guard next > start else {
        return 0
    }
    let raw = Double(ms - start) / Double(next - start)
    return min(1, max(0, raw))
}

// MARK: - Display time zone

func resolveDisplayTimeZone(identifier: String?) -> TimeZone {
    guard let identifier, !identifier.isEmpty, identifier != "system" else {
        return .autoupdatingCurrent
    }
    return TimeZone(identifier: identifier) ?? .autoupdatingCurrent
}

struct LocalParts {
    let year: Int
    let month: Int
    let day: Int
    let weekday: Int
    let hour: Int
    let minute: Int
    let dayStartMs: Int64
}

func civilDayOrdinal(year: Int, month: Int, day: Int) -> Int64 {
    var components = DateComponents()
    components.year = year
    components.month = month
    components.day = day
    guard let date = utcCalendar.date(from: components) else {
        return 0
    }
    return floorDiv(Int64((date.timeIntervalSince1970 * 1000).rounded()), dayMs)
}

func localParts(_ ms: Int64, in timeZone: TimeZone) -> LocalParts {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let date = Date(timeIntervalSince1970: Double(ms) / 1000)
    let components = calendar.dateComponents([.year, .month, .day, .weekday, .hour, .minute], from: date)
    let start = calendar.startOfDay(for: date)
    return LocalParts(
        year: components.year ?? 1970,
        month: components.month ?? 1,
        day: components.day ?? 1,
        weekday: (components.weekday ?? 1) - 1,
        hour: components.hour ?? 0,
        minute: components.minute ?? 0,
        dayStartMs: Int64((start.timeIntervalSince1970 * 1000).rounded())
    )
}

func formatClock(_ ms: Int64, in timeZone: TimeZone) -> String {
    let parts = localParts(ms, in: timeZone)
    let hour12 = parts.hour % 12 == 0 ? 12 : parts.hour % 12
    let period = parts.hour < 12 ? "AM" : "PM"
    if parts.minute == 0 {
        return "\(hour12) \(period)"
    }
    let minuteText = parts.minute < 10 ? "0\(parts.minute)" : "\(parts.minute)"
    return "\(hour12):\(minuteText) \(period)"
}

func civilDayDiff(_ nextMs: Int64, _ nowMs: Int64, in timeZone: TimeZone) -> Int64 {
    let next = localParts(nextMs, in: timeZone)
    let now = localParts(nowMs, in: timeZone)
    return civilDayOrdinal(year: next.year, month: next.month, day: next.day)
        - civilDayOrdinal(year: now.year, month: now.month, day: now.day)
}

func formatSwitch(_ nextMs: Int64, _ nowMs: Int64, in timeZone: TimeZone) -> String {
    let next = localParts(nextMs, in: timeZone)
    let clock = formatClock(nextMs, in: timeZone)
    let dayDiff = civilDayDiff(nextMs, nowMs, in: timeZone)
    if dayDiff <= 0 {
        return clock
    }
    if dayDiff == 1 {
        return "\(clock) tomorrow"
    }
    let names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    let name = names.indices.contains(next.weekday) ? names[next.weekday] : "Day"
    return "\(name) \(clock)"
}

func formatUntil(_ nextMs: Int64, _ nowMs: Int64, in timeZone: TimeZone) -> String {
    return "until \(formatSwitch(nextMs, nowMs, in: timeZone))"
}

func menuUntilText(_ nextMs: Int64, _ nowMs: Int64, in timeZone: TimeZone) -> String {
    let text = formatUntil(nextMs, nowMs, in: timeZone)
    guard let first = text.first else {
        return text
    }
    return String(first).uppercased() + String(text.dropFirst())
}

func formatNextRate(
    nextPeak: Bool,
    nextMs: Int64,
    nowMs: Int64,
    in timeZone: TimeZone,
    schedule: ScheduleData
) -> String {
    let rate = nextPeak ? schedule.rates.peak : schedule.rates.offPeak
    let connector = civilDayDiff(nextMs, nowMs, in: timeZone) >= 2 ? " " : " at "
    return "\(rate.short)\(connector)\(formatSwitch(nextMs, nowMs, in: timeZone))"
}

func formatDuration(_ remainingMs: Int64) -> String {
    if remainingMs <= 0 {
        return "0m"
    }
    let totalMinutes = Int((remainingMs + 59_999) / 60_000)
    if totalMinutes < 60 {
        return "\(totalMinutes)m"
    }
    let totalHours = totalMinutes / 60
    let minutes = totalMinutes % 60
    if totalHours < 24 {
        return minutes == 0 ? "\(totalHours)h" : "\(totalHours)h \(minutes)m"
    }
    let days = totalHours / 24
    let hours = totalHours % 24
    return hours == 0 ? "\(days)d" : "\(days)d \(hours)h"
}

func spokenDuration(_ remainingMs: Int64) -> String {
    if remainingMs <= 0 {
        return "0 minutes"
    }
    let totalMinutes = Int((remainingMs + 59_999) / 60_000)
    if totalMinutes < 60 {
        return "\(totalMinutes) \(totalMinutes == 1 ? "minute" : "minutes")"
    }
    let totalHours = totalMinutes / 60
    let minutes = totalMinutes % 60
    if totalHours < 24 {
        var text = "\(totalHours) \(totalHours == 1 ? "hour" : "hours")"
        if minutes > 0 {
            text += " \(minutes) \(minutes == 1 ? "minute" : "minutes")"
        }
        return text
    }
    let days = totalHours / 24
    let hours = totalHours % 24
    var text = "\(days) \(days == 1 ? "day" : "days")"
    if hours > 0 {
        text += " \(hours) \(hours == 1 ? "hour" : "hours")"
    }
    return text
}

// MARK: - Display modes

enum PillDisplayMode: String, CaseIterable, Equatable {
    case full
    case timeOnly
    case compact

    var menuTitle: String {
        switch self {
        case .full:
            return "Full"
        case .timeOnly:
            return "Time Only"
        case .compact:
            return "Compact"
        }
    }

    static func fromStored(_ value: String?) -> PillDisplayMode {
        guard let value, let mode = PillDisplayMode(rawValue: value) else {
            return .full
        }
        return mode
    }
}

func pillTextForMode(
    peak: Bool,
    remainingMs: Int64,
    mode: PillDisplayMode,
    schedule: ScheduleData
) -> String {
    let rate = peak ? schedule.rates.peak : schedule.rates.offPeak
    switch mode {
    case .full:
        return "\(rate.short) \(formatDuration(remainingMs))"
    case .timeOnly:
        return formatDuration(remainingMs)
    case .compact:
        return rate.short
    }
}

func tooltipText(
    peak: Bool,
    remainingMs: Int64,
    untilLabel: String,
    schedule: ScheduleData
) -> String {
    let rate = peak ? schedule.rates.peak : schedule.rates.offPeak
    return "\(rate.label) \(rate.short) \u{00B7} \(untilLabel)"
}

func accessibilityText(
    peak: Bool,
    remainingMs: Int64,
    untilLabel: String,
    schedule: ScheduleData
) -> String {
    let rate = peak ? schedule.rates.peak : schedule.rates.offPeak
    return "DeepSeek \(rate.label) \(rate.short), \(spokenDuration(remainingMs)) left, \(untilLabel)"
}

// MARK: - Day schedule

struct DaySegment {
    let startMs: Int64
    let endMs: Int64
    let peak: Bool
    let active: Bool
    let upcoming: Bool
}

struct DaySchedule {
    let timeZone: TimeZone
    let dayStartMs: Int64
    let dayEndMs: Int64
    let year: Int
    let month: Int
    let day: Int
    let segments: [DaySegment]
}

func daySchedule(_ nowMs: Int64, in timeZone: TimeZone, schedule: ScheduleData) -> DaySchedule {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let date = Date(timeIntervalSince1970: Double(nowMs) / 1000)
    let start = calendar.startOfDay(for: date)
    let end = calendar.date(byAdding: .day, value: 1, to: start)
        ?? start.addingTimeInterval(Double(dayMs) / 1000)
    let dayStartMs = Int64((start.timeIntervalSince1970 * 1000).rounded())
    let dayEndMs = Int64((end.timeIntervalSince1970 * 1000).rounded())
    let parts = localParts(nowMs, in: timeZone)
    var segments: [DaySegment] = []
    var cursor = dayStartMs
    while cursor < dayEndMs {
        var endMs = nextSwitch(cursor, schedule: schedule)
        if endMs > dayEndMs {
            endMs = dayEndMs
        }
        if endMs <= cursor {
            endMs = dayEndMs
        }
        segments.append(DaySegment(
            startMs: cursor,
            endMs: endMs,
            peak: isPeak(cursor, schedule: schedule),
            active: nowMs >= cursor && nowMs < endMs,
            upcoming: cursor > nowMs
        ))
        cursor = endMs
    }
    return DaySchedule(
        timeZone: timeZone,
        dayStartMs: dayStartMs,
        dayEndMs: dayEndMs,
        year: parts.year,
        month: parts.month,
        day: parts.day,
        segments: segments
    )
}

func upcomingTransitions(_ nowMs: Int64, count: Int, schedule: ScheduleData) -> [Int64] {
    var result: [Int64] = []
    var cursor = nowMs
    for _ in 0..<count {
        let next = nextSwitch(cursor, schedule: schedule)
        result.append(next)
        cursor = next
    }
    return result
}

// MARK: - Timer alignment

struct PillRenderKey: Equatable {
    let text: String
    let peak: Bool
    let mode: PillDisplayMode
}

func nextPillUpdateMs(nowMs: Int64, nextSwitchMs: Int64, mode: PillDisplayMode) -> Int64 {
    if mode == .compact {
        return nextSwitchMs + 50
    }
    let remaining = nextSwitchMs - nowMs
    if remaining <= 0 {
        return nextSwitchMs + 50
    }
    let totalMinutes = Int((remaining + 59_999) / 60_000)
    if totalMinutes < 24 * 60 {
        return nextSwitchMs - Int64(totalMinutes - 1) * 60_000 + 50
    }
    let totalHours = totalMinutes / 60
    return nextSwitchMs - Int64(totalHours * 60 - 1) * 60_000 + 50
}

// MARK: - Alerts

struct AlertEvent: Equatable {
    let key: String
    let fireMs: Int64
    let targetMs: Int64
    let title: String
    let subtitle: String
    let body: String
}

func nextAlertEvent(
    nowMs: Int64,
    leadMinutes: Int,
    notifyOffPeakStart: Bool,
    in timeZone: TimeZone,
    schedule: ScheduleData
) -> AlertEvent? {
    var best: AlertEvent?
    if leadMinutes > 0 {
        var target = nextSwitch(nowMs, schedule: schedule)
        for _ in 0..<16 {
            if isPeak(target, schedule: schedule) {
                let fireMs = target - Int64(leadMinutes) * 60_000
                if fireMs > nowMs {
                    let rate = schedule.rates.peak
                    best = AlertEvent(
                        key: "peak-lead-" + String(target),
                        fireMs: fireMs,
                        targetMs: target,
                        title: "DeepSeek Hours",
                        subtitle: "Peak in \(leadMinutes) min",
                        body: "\(rate.short) at \(formatSwitch(target, fireMs, in: timeZone))"
                    )
                    break
                }
            }
            target = nextSwitch(target, schedule: schedule)
        }
    }
    if notifyOffPeakStart {
        var target = nextSwitch(nowMs, schedule: schedule)
        for _ in 0..<16 {
            if !isPeak(target, schedule: schedule) {
                let rate = schedule.rates.offPeak
                let event = AlertEvent(
                    key: "off-peak-start-" + String(target),
                    fireMs: target,
                    targetMs: target,
                    title: "DeepSeek Hours",
                    subtitle: "Off-Peak starts",
                    body: "\(rate.short) at \(formatSwitch(target, target, in: timeZone))"
                )
                if let current = best {
                    if event.fireMs < current.fireMs {
                        best = event
                    }
                } else {
                    best = event
                }
                break
            }
            target = nextSwitch(target, schedule: schedule)
        }
    }
    return best
}

/// An alert whose fire instant is at most 60 seconds in the past and that has
/// not been delivered yet. A switch timer, wake, or menu open can refresh just
/// after a fire instant and cancel the scheduled alert timer, so the app
/// re-checks this before every reschedule and fires anything still due.
func dueAlertEvent(
    nowMs: Int64,
    leadMinutes: Int,
    notifyOffPeakStart: Bool,
    schedule: ScheduleData,
    timeZone: TimeZone,
    notified: Set<String> = []
) -> AlertEvent? {
    let grace: Int64 = 60_000
    var candidates: [AlertEvent] = []
    if leadMinutes > 0 {
        let leadMs = Int64(leadMinutes) * 60_000
        var cursor = nowMs - grace - 1
        for _ in 0..<8 {
            let target = nextSwitch(cursor, schedule: schedule)
            if target - leadMs > nowMs {
                break
            }
            if isPeak(target, schedule: schedule) {
                let fireMs = target - leadMs
                if fireMs <= nowMs, nowMs - fireMs <= grace {
                    let rate = schedule.rates.peak
                    candidates.append(AlertEvent(
                        key: "peak-lead-" + String(target),
                        fireMs: fireMs,
                        targetMs: target,
                        title: "DeepSeek Hours",
                        subtitle: "Peak in \(leadMinutes) min",
                        body: "\(rate.short) at \(formatSwitch(target, fireMs, in: timeZone))"
                    ))
                }
            }
            cursor = target
        }
    }
    if notifyOffPeakStart {
        let target = prevSwitch(nowMs, schedule: schedule)
        if !isPeak(target, schedule: schedule), nowMs - target <= grace {
            let rate = schedule.rates.offPeak
            candidates.append(AlertEvent(
                key: "off-peak-start-" + String(target),
                fireMs: target,
                targetMs: target,
                title: "DeepSeek Hours",
                subtitle: "Off-Peak starts",
                body: "\(rate.short) at \(formatSwitch(target, target, in: timeZone))"
            ))
        }
    }
    let due = candidates.filter { !notified.contains($0.key) }
    return due.min { $0.fireMs < $1.fireMs }
}

// MARK: - Launch at Login

let launchAgentLabel = "com.beyourahi.deepseek-hours.menubar"

func launchAgentPlistPath(home: String) -> String {
    return home + "/Library/LaunchAgents/" + launchAgentLabel + ".plist"
}

func xmlEscape(_ text: String) -> String {
    var escaped = text
    escaped = escaped.replacingOccurrences(of: "&", with: "&amp;")
    escaped = escaped.replacingOccurrences(of: "<", with: "&lt;")
    escaped = escaped.replacingOccurrences(of: ">", with: "&gt;")
    escaped = escaped.replacingOccurrences(of: "\"", with: "&quot;")
    escaped = escaped.replacingOccurrences(of: "'", with: "&apos;")
    return escaped
}

func launchAgentPlist(program: String) -> String {
    let escapedProgram = xmlEscape(program)
    return """
    <?xml version="1.0" encoding="UTF-8"?>
    <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
    <plist version="1.0">
    <dict>
      <key>Label</key>
      <string>\(launchAgentLabel)</string>
      <key>ProgramArguments</key>
      <array>
        <string>\(escapedProgram)</string>
      </array>
      <key>RunAtLoad</key>
      <true/>
      <key>KeepAlive</key>
      <dict>
        <key>SuccessfulExit</key>
        <false/>
      </dict>
      <key>ProcessType</key>
      <string>Interactive</string>
    </dict>
    </plist>
    """
}

// MARK: - Single instance lock

final class SingleInstanceLock {
    private let fd: Int32
    private let path: String
    private let removeOnRelease: Bool
    private var released = false

    private init(fd: Int32, path: String, removeOnRelease: Bool) {
        self.fd = fd
        self.path = path
        self.removeOnRelease = removeOnRelease
    }

    deinit {
        release()
    }

    static func acquire(path: String, removeOnRelease: Bool = false) -> SingleInstanceLock? {
        let fd = open(path, O_CREAT | O_RDWR, 0o600)
        if fd < 0 {
            return nil
        }
        if flock(fd, LOCK_EX | LOCK_NB) != 0 {
            close(fd)
            return nil
        }
        return SingleInstanceLock(fd: fd, path: path, removeOnRelease: removeOnRelease)
    }

    private static func acquireOrContend(path: String) -> (lock: SingleInstanceLock?, opened: Bool) {
        let fd = open(path, O_CREAT | O_RDWR, 0o600)
        if fd < 0 {
            return (lock: nil, opened: false)
        }
        if flock(fd, LOCK_EX | LOCK_NB) != 0 {
            close(fd)
            return (lock: nil, opened: true)
        }
        return (lock: SingleInstanceLock(fd: fd, path: path, removeOnRelease: false), opened: true)
    }

    /// Lock beside the app data, falling back to the temp directory when that
    /// folder cannot be created. Contention is authoritative: a second live
    /// instance returns nil instead of quietly taking the fallback lock.
    static func acquireDefault() -> SingleInstanceLock? {
        let manager = FileManager.default
        if let support = try? manager.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        ) {
            let directory = support.appendingPathComponent("deepseek-hours", isDirectory: true)
            let prepared = (try? manager.createDirectory(at: directory, withIntermediateDirectories: true)) != nil
            if prepared {
                let path = directory.appendingPathComponent("menubar.lock").path
                let result = acquireOrContend(path: path)
                if let lock = result.lock {
                    return lock
                }
                if result.opened {
                    return nil
                }
            }
        }
        return acquire(path: NSTemporaryDirectory() + "deepseek-hours-menubar.lock")
    }

    func release() {
        guard !released else {
            return
        }
        released = true
        close(fd)
        if removeOnRelease {
            unlink(path)
        }
    }
}

// MARK: - Colour

func color(hex: String) -> NSColor {
    var raw: UInt64 = 0
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    Scanner(string: digits).scanHexInt64(&raw)
    let red = CGFloat((raw >> 16) & 0xFF) / 255
    let green = CGFloat((raw >> 8) & 0xFF) / 255
    let blue = CGFloat(raw & 0xFF) / 255
    return NSColor(srgbRed: red, green: green, blue: blue, alpha: 1)
}

let peakPillHex = "#C8102E"
let offPeakPillHex = "#15803D"

func pillColor(peak: Bool) -> NSColor {
    return color(hex: peak ? peakPillHex : offPeakPillHex)
}

func hexString(_ color: NSColor) -> String {
    guard let rgb = color.usingColorSpace(.sRGB) else {
        return ""
    }
    let red = Int((rgb.redComponent * 255).rounded())
    let green = Int((rgb.greenComponent * 255).rounded())
    let blue = Int((rgb.blueComponent * 255).rounded())
    return String(format: "#%02X%02X%02X", red, green, blue)
}

func linearChannel(_ value: CGFloat) -> Double {
    let channel = Double(value)
    return channel <= 0.04045 ? channel / 12.92 : pow((channel + 0.055) / 1.055, 2.4)
}

func relativeLuminance(_ color: NSColor) -> Double {
    guard let rgb = color.usingColorSpace(.sRGB) else {
        return 0
    }
    return 0.2126 * linearChannel(rgb.redComponent)
        + 0.7152 * linearChannel(rgb.greenComponent)
        + 0.0722 * linearChannel(rgb.blueComponent)
}

func contrastRatio(_ first: NSColor, _ second: NSColor) -> Double {
    let a = relativeLuminance(first)
    let b = relativeLuminance(second)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)
}

// MARK: - Self test

var selfTestFailures = 0

func expect(_ condition: Bool, _ message: String) {
    if !condition {
        selfTestFailures += 1
        FileHandle.standardError.write(Data(("self-test: " + message + "\n").utf8))
    }
}

func instant(_ text: String) -> Int64 {
    guard let value = parseInstant(text) else {
        expect(false, "cannot parse instant \(text)")
        return 0
    }
    return value
}

func schedulePathArgument(_ arguments: [String]) -> String? {
    guard let index = arguments.firstIndex(of: "--schedule-json") else {
        return scheduleDefaultPath
    }
    let valueIndex = index + 1
    guard valueIndex < arguments.count else {
        return nil
    }
    return arguments[valueIndex]
}

func loadSchedule(atPath path: String) -> ScheduleData? {
    let url = URL(fileURLWithPath: path)
    guard let data = try? Data(contentsOf: url) else {
        return nil
    }
    guard let file = try? JSONDecoder().decode(ScheduleFile.self, from: data) else {
        return nil
    }
    return file.normalized()
}

func runSelfTest() -> Bool {
    selfTestFailures = 0
    guard let schedulePath = schedulePathArgument(CommandLine.arguments) else {
        FileHandle.standardError.write(Data("self-test: --schedule-json needs a file path\n".utf8))
        return false
    }
    guard let schedule = loadSchedule(atPath: schedulePath) else {
        FileHandle.standardError.write(Data("self-test: cannot load schedule at \(schedulePath)\n".utf8))
        return false
    }

    let builtin = ScheduleData.builtin
    expect(schedule.version == builtin.version, "schedule.json version matches the built-in schedule")
    expect(schedule.timezone == builtin.timezone, "schedule.json timezone matches the built-in schedule")
    expect(
        schedule.defaultDisplayTimeZone == builtin.defaultDisplayTimeZone,
        "schedule.json default display time zone matches the built-in schedule"
    )
    expect(schedule.weekdays == builtin.weekdays, "schedule.json weekdays match the built-in schedule")
    expect(
        schedule.peakWindowsUtc == builtin.peakWindowsUtc,
        "schedule.json peak windows match the built-in schedule"
    )
    expect(
        schedule.peakBoundariesUtc == builtin.peakBoundariesUtc,
        "schedule.json peak boundaries match the built-in schedule"
    )
    expect(schedule.rates == builtin.rates, "schedule.json rates match the built-in schedule")
    expect(schedule.testVectors.count == 13, "schedule.json carries 13 test vectors")

    for vector in schedule.testVectors {
        let at = instant(vector.utc)
        let nextMs = instant(vector.nextSwitch)
        let prevMs = instant(vector.prevSwitch)
        let windowStartMs = instant(vector.windowStart)
        let peak = isPeak(at, schedule: schedule)
        expect(peak == vector.isPeak, "\(vector.name): peak state")
        let rate = peak ? schedule.rates.peak : schedule.rates.offPeak
        expect(rate.multiplier == vector.multiplier, "\(vector.name): multiplier")
        expect(nextSwitch(at, schedule: schedule) == nextMs, "\(vector.name): next switch")
        expect(prevSwitch(at, schedule: schedule) == prevMs, "\(vector.name): previous switch")
        expect(prevSwitch(at, schedule: schedule) == windowStartMs, "\(vector.name): window start")
        let progress = windowProgress(at, schedule: schedule)
        expect(
            abs(progress - vector.progress) <= 0.00001,
            "\(vector.name): progress \(progress) vs \(vector.progress)"
        )
    }

    let utc = TimeZone(secondsFromGMT: 0)!
    let dhaka = TimeZone(identifier: "Asia/Dhaka")!
    let shanghai = TimeZone(identifier: "Asia/Shanghai")!
    let newYork = TimeZone(identifier: "America/New_York")!

    let durationCases: [(Int64, String)] = [
        (0, "0m"),
        (-5_000, "0m"),
        (1_000, "1m"),
        (45 * 60_000, "45m"),
        (3 * 3_600_000, "3h"),
        ((3 * 3_600_000) + (24 * 60_000), "3h 24m"),
        (24 * 3_600_000, "1d"),
        (2 * 24 * 3_600_000, "2d"),
        (63 * 3_600_000, "2d 15h")
    ]
    for durationCase in durationCases {
        let text = formatDuration(durationCase.0)
        expect(text == durationCase.1, "formatDuration(\(durationCase.0)) gave \(text), expected \(durationCase.1)")
    }

    expect(
        formatSwitch(instant("2026-11-30T04:00:00Z"), instant("2026-11-30T01:00:00Z"), in: utc) == "4 AM",
        "UTC same-day switch phrase"
    )
    expect(
        formatSwitch(instant("2026-11-30T14:00:00Z"), instant("2026-11-30T10:00:00Z"), in: dhaka) == "8 PM",
        "Dhaka same-day evening switch phrase"
    )
    expect(
        formatSwitch(instant("2026-12-01T01:00:00Z"), instant("2026-11-30T10:00:00Z"), in: dhaka) == "7 AM tomorrow",
        "Dhaka tomorrow switch phrase"
    )
    expect(
        formatSwitch(instant("2026-12-01T14:00:00Z"), instant("2026-11-30T10:00:00Z"), in: dhaka)
            == "8 PM tomorrow",
        "Dhaka tomorrow evening switch phrase"
    )
    expect(
        formatSwitch(instant("2026-12-01T01:30:00Z"), instant("2026-11-30T10:00:00Z"), in: dhaka)
            == "7:30 AM tomorrow",
        "Dhaka tomorrow switch keeps minutes"
    )
    expect(
        formatSwitch(instant("2026-12-07T01:00:00Z"), instant("2026-12-05T10:00:00Z"), in: dhaka)
            == "Mon 7 AM",
        "Dhaka weekend switch names the weekday"
    )
    expect(
        formatSwitch(instant("2026-11-30T06:00:00Z"), instant("2026-11-30T01:00:00Z"), in: shanghai) == "2 PM",
        "Shanghai same-day switch phrase"
    )
    expect(
        formatSwitch(instant("2026-12-07T04:00:00Z"), instant("2026-12-07T01:00:00Z"), in: newYork) == "11 PM",
        "New York EST switch phrase"
    )
    expect(
        formatSwitch(instant("2026-07-06T10:00:00Z"), instant("2026-07-06T09:30:00Z"), in: newYork) == "6 AM",
        "New York EDT switch phrase"
    )
    expect(
        formatSwitch(instant("2026-03-09T04:00:00Z"), instant("2026-03-08T05:00:00Z"), in: newYork)
            == "12 AM tomorrow",
        "New York spring-forward day count"
    )
    expect(
        formatSwitch(instant("2026-11-02T05:00:00Z"), instant("2026-11-01T04:00:00Z"), in: newYork)
            == "12 AM tomorrow",
        "New York fall-back day count"
    )

    expect(
        formatUntil(instant("2026-11-30T04:00:00Z"), instant("2026-11-30T01:00:00Z"), in: utc) == "until 4 AM",
        "UTC until phrase"
    )
    expect(
        formatUntil(instant("2026-12-01T01:00:00Z"), instant("2026-11-30T10:00:00Z"), in: dhaka)
            == "until 7 AM tomorrow",
        "Dhaka until phrase"
    )
    expect(
        formatUntil(instant("2026-12-07T01:00:00Z"), instant("2026-12-04T10:00:00Z"), in: dhaka)
            == "until Mon 7 AM",
        "weekday until phrase"
    )
    expect(
        menuUntilText(instant("2026-11-30T04:00:00Z"), instant("2026-11-30T01:00:00Z"), in: utc)
            == "Until 4 AM",
        "UTC menu until line"
    )
    expect(
        menuUntilText(instant("2026-12-01T01:00:00Z"), instant("2026-11-30T10:00:00Z"), in: dhaka)
            == "Until 7 AM tomorrow",
        "Dhaka menu until line"
    )
    expect(
        menuUntilText(instant("2026-12-07T01:00:00Z"), instant("2026-12-04T10:00:00Z"), in: dhaka)
            == "Until Mon 7 AM",
        "weekday menu until line"
    )

    expect(
        formatNextRate(
            nextPeak: false,
            nextMs: instant("2026-11-30T04:00:00Z"),
            nowMs: instant("2026-11-30T01:00:00Z"),
            in: dhaka,
            schedule: schedule
        ) == "1x at 10 AM",
        "next off-peak rate phrase"
    )
    expect(
        formatNextRate(
            nextPeak: true,
            nextMs: instant("2026-12-01T01:00:00Z"),
            nowMs: instant("2026-11-30T10:00:00Z"),
            in: dhaka,
            schedule: schedule
        ) == "2x at 7 AM tomorrow",
        "next peak rate phrase"
    )
    expect(
        formatNextRate(
            nextPeak: true,
            nextMs: instant("2026-12-07T01:00:00Z"),
            nowMs: instant("2026-12-04T10:00:00Z"),
            in: dhaka,
            schedule: schedule
        ) == "2x Mon 7 AM",
        "next weekday rate phrase"
    )
    expect(
        formatNextRate(
            nextPeak: true,
            nextMs: instant("2026-11-30T04:00:00Z"),
            nowMs: instant("2026-11-30T01:00:00Z"),
            in: shanghai,
            schedule: schedule
        ) == "2x at 12 PM",
        "next rate phrase in Shanghai"
    )

    expect(
        pillTextForMode(peak: true, remainingMs: 80 * 60_000, mode: .full, schedule: schedule) == "2x 1h 20m",
        "Full pill text"
    )
    expect(
        pillTextForMode(peak: true, remainingMs: 80 * 60_000, mode: .timeOnly, schedule: schedule) == "1h 20m",
        "Time Only pill text"
    )
    expect(
        pillTextForMode(peak: true, remainingMs: 80 * 60_000, mode: .compact, schedule: schedule) == "2x",
        "Compact pill text"
    )
    expect(
        pillTextForMode(peak: false, remainingMs: 63 * 3_600_000, mode: .full, schedule: schedule) == "1x 2d 15h",
        "Full off-peak pill text"
    )

    expect(
        tooltipText(
            peak: true,
            remainingMs: 80 * 60_000,
            untilLabel: "until 4 PM",
            schedule: schedule
        ) == "Peak 2x \u{00B7} until 4 PM",
        "tooltip text"
    )
    expect(
        tooltipText(
            peak: false,
            remainingMs: 63 * 3_600_000,
            untilLabel: "until 7 AM tomorrow",
            schedule: schedule
        ) == "Off-Peak 1x \u{00B7} until 7 AM tomorrow",
        "off-peak tooltip text"
    )
    expect(
        accessibilityText(
            peak: true,
            remainingMs: 80 * 60_000,
            untilLabel: "until 4 PM",
            schedule: schedule
        ) == "DeepSeek Peak 2x, 1 hour 20 minutes left, until 4 PM",
        "accessibility text"
    )

    let weekday = daySchedule(instant("2026-11-30T01:00:00Z"), in: dhaka, schedule: schedule)
    expect(weekday.segments.count == 5, "Dhaka weekday has five segments")
    expect(weekday.segments.first?.peak == false, "Dhaka weekday opens off-peak")
    expect(weekday.segments[1].peak == true, "Dhaka weekday first peak at 7 AM")
    expect(weekday.segments[1].active == true, "Dhaka weekday marks the active segment")
    expect(weekday.dayStartMs == instant("2026-11-29T18:00:00Z"), "Dhaka weekday day start")
    expect(weekday.dayEndMs == instant("2026-11-30T18:00:00Z"), "Dhaka weekday day end")
    var cursor = weekday.dayStartMs
    var activeSegments = 0
    for segment in weekday.segments {
        expect(segment.startMs == cursor, "Dhaka weekday segments stay contiguous")
        if segment.active {
            activeSegments += 1
        }
        cursor = segment.endMs
    }
    expect(cursor == weekday.dayEndMs, "Dhaka weekday segments cover the day")
    expect(activeSegments == 1, "Dhaka weekday marks one active segment")

    let weekend = daySchedule(instant("2026-12-05T06:00:00Z"), in: dhaka, schedule: schedule)
    expect(weekend.segments.count == 1, "Dhaka weekend is one segment")
    expect(weekend.segments.first?.peak == false, "Dhaka weekend stays off-peak")
    expect(weekend.dayStartMs == instant("2026-12-04T18:00:00Z"), "Dhaka weekend day start")
    expect(weekend.dayEndMs == instant("2026-12-05T18:00:00Z"), "Dhaka weekend day end")

    let transitions = upcomingTransitions(instant("2026-11-30T01:00:00Z"), count: 3, schedule: schedule)
    expect(transitions.count == 3, "three upcoming transitions")
    expect(transitions[0] == instant("2026-11-30T04:00:00Z"), "first upcoming transition")
    expect(transitions[1] == instant("2026-11-30T06:00:00Z"), "second upcoming transition")
    expect(transitions[2] == instant("2026-11-30T10:00:00Z"), "third upcoming transition")

    let hourAway = instant("2026-11-30T04:00:00Z")
    expect(
        nextPillUpdateMs(nowMs: hourAway - 180 * 60_000, nextSwitchMs: hourAway, mode: .full)
            == hourAway - 179 * 60_000 + 50,
        "minute boundary under 24h"
    )
    let weekendSwitch = instant("2026-12-07T01:00:00Z")
    let weekendNow = instant("2026-12-04T10:00:00Z")
    expect(
        nextPillUpdateMs(nowMs: weekendNow, nextSwitchMs: weekendSwitch, mode: .full)
            == weekendSwitch - 3779 * 60_000 + 50,
        "hour boundary at or over 24h"
    )
    expect(
        nextPillUpdateMs(nowMs: weekendSwitch - 1440 * 60_000, nextSwitchMs: weekendSwitch, mode: .timeOnly)
            == weekendSwitch - 1439 * 60_000 + 50,
        "24h crossover uses the hour boundary"
    )
    expect(
        nextPillUpdateMs(nowMs: weekendSwitch - 1439 * 60_000, nextSwitchMs: weekendSwitch, mode: .timeOnly)
            == weekendSwitch - 1438 * 60_000 + 50,
        "23h59m uses the minute boundary"
    )
    expect(
        nextPillUpdateMs(nowMs: hourAway - 180 * 60_000, nextSwitchMs: hourAway, mode: .compact) == hourAway + 50,
        "Compact mode waits for the switch"
    )

    let keyA = PillRenderKey(text: "2x 1h 20m", peak: true, mode: .full)
    let keyB = PillRenderKey(text: "2x 1h 20m", peak: true, mode: .full)
    let keyC = PillRenderKey(text: "1h 20m", peak: true, mode: .timeOnly)
    expect(keyA == keyB, "identical render keys deduplicate")
    expect(keyA != keyC, "different render keys redraw")

    let mondayMidnight = instant("2026-11-30T00:00:00Z")
    let firstPeak = instant("2026-11-30T01:00:00Z")
    let offPeakStart = instant("2026-11-30T04:00:00Z")
    expect(
        nextAlertEvent(
            nowMs: mondayMidnight,
            leadMinutes: 0,
            notifyOffPeakStart: false,
            in: dhaka,
            schedule: schedule
        ) == nil,
        "alerts off schedule nothing"
    )
    let fiveMinuteAlert = nextAlertEvent(
        nowMs: mondayMidnight,
        leadMinutes: 5,
        notifyOffPeakStart: false,
        in: dhaka,
        schedule: schedule
    )
    expect(fiveMinuteAlert?.key == "peak-lead-\(firstPeak)", "five minute alert key")
    expect(fiveMinuteAlert?.fireMs == firstPeak - 5 * 60_000, "five minute alert fires early")
    expect(fiveMinuteAlert?.targetMs == firstPeak, "five minute alert targets the peak")
    expect(fiveMinuteAlert?.subtitle == "Peak in 5 min", "five minute alert subtitle")
    let tenMinuteAlert = nextAlertEvent(
        nowMs: mondayMidnight,
        leadMinutes: 10,
        notifyOffPeakStart: false,
        in: dhaka,
        schedule: schedule
    )
    expect(tenMinuteAlert?.fireMs == firstPeak - 10 * 60_000, "ten minute alert fires early")
    let fifteenMinuteAlert = nextAlertEvent(
        nowMs: mondayMidnight,
        leadMinutes: 15,
        notifyOffPeakStart: false,
        in: dhaka,
        schedule: schedule
    )
    expect(fifteenMinuteAlert?.fireMs == firstPeak - 15 * 60_000, "fifteen minute alert fires early")
    let offPeakAlert = nextAlertEvent(
        nowMs: mondayMidnight,
        leadMinutes: 0,
        notifyOffPeakStart: true,
        in: dhaka,
        schedule: schedule
    )
    expect(offPeakAlert?.key == "off-peak-start-\(offPeakStart)", "off-peak start alert key")
    expect(offPeakAlert?.fireMs == offPeakStart, "off-peak start alert fires at the switch")
    let lateAlert = nextAlertEvent(
        nowMs: firstPeak - 2 * 60_000,
        leadMinutes: 5,
        notifyOffPeakStart: false,
        in: dhaka,
        schedule: schedule
    )
    expect(lateAlert?.targetMs == instant("2026-11-30T06:00:00Z"), "a missed lead rolls to the next peak")

    // Regression: a Friday afternoon peak-lead alert formats against its fire
    // instant, so a Monday 7 AM peak never reads as "Mon 7 AM" in the body.
    let fridayAfternoon = instant("2026-12-04T10:00:00Z")
    let mondayPeakAlert = nextAlertEvent(
        nowMs: fridayAfternoon,
        leadMinutes: 5,
        notifyOffPeakStart: false,
        in: dhaka,
        schedule: schedule
    )
    expect(
        mondayPeakAlert?.targetMs == instant("2026-12-07T01:00:00Z"),
        "Friday schedules the Monday peak"
    )
    expect(mondayPeakAlert?.body == "2x at 7 AM", "peak lead body formats against the fire instant")

    // Regression: an Off-Peak start at midnight EDT formats against its fire
    // instant, so it never reads as "tomorrow 12 AM".
    let lateEdt = instant("2026-07-06T03:59:00Z")
    let midnightAlert = nextAlertEvent(
        nowMs: lateEdt,
        leadMinutes: 0,
        notifyOffPeakStart: true,
        in: newYork,
        schedule: schedule
    )
    expect(
        midnightAlert?.targetMs == instant("2026-07-06T04:00:00Z"),
        "EDT schedules the midnight Off-Peak start"
    )
    expect(midnightAlert?.body == "1x at 12 AM", "off-peak start body formats against the fire instant")

    // Regression: a just-fired alert stays due through the 60 second grace
    // window even when a switch or wake refreshes before the timer ran.
    let dueOffPeak = dueAlertEvent(
        nowMs: offPeakStart + 50,
        leadMinutes: 0,
        notifyOffPeakStart: true,
        schedule: schedule,
        timeZone: dhaka
    )
    expect(dueOffPeak?.key == "off-peak-start-\(offPeakStart)", "a just-fired off-peak alert stays due")
    let peakFireMs = firstPeak - 5 * 60_000
    let duePeak = dueAlertEvent(
        nowMs: peakFireMs + 50,
        leadMinutes: 5,
        notifyOffPeakStart: false,
        schedule: schedule,
        timeZone: dhaka
    )
    expect(duePeak?.key == "peak-lead-\(firstPeak)", "a just-fired peak lead alert stays due")
    let staleOffPeak = dueAlertEvent(
        nowMs: offPeakStart + 60_001,
        leadMinutes: 0,
        notifyOffPeakStart: true,
        schedule: schedule,
        timeZone: dhaka
    )
    expect(staleOffPeak == nil, "a stale off-peak alert is not due")
    let dedupedOffPeak = dueAlertEvent(
        nowMs: offPeakStart + 50,
        leadMinutes: 0,
        notifyOffPeakStart: true,
        schedule: schedule,
        timeZone: dhaka,
        notified: ["off-peak-start-\(offPeakStart)"]
    )
    expect(dedupedOffPeak == nil, "a notified alert is not repeated")

    expect(
        xmlEscape("a&b<c>\"d\"'e'") == "a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;",
        "XML escaping"
    )
    expect(
        launchAgentPlistPath(home: "/Users/example")
            == "/Users/example/Library/LaunchAgents/\(launchAgentLabel).plist",
        "per-user LaunchAgent path"
    )
    let plist = launchAgentPlist(program: "/Users/a&b/Library/Application Support/deepseek-hours/menubar")
    expect(
        plist.contains("<string>/Users/a&amp;b/Library/Application Support/deepseek-hours/menubar</string>"),
        "plist escapes the program path"
    )
    expect(plist.contains("<key>Label</key>"), "plist carries the label key")
    expect(plist.contains(launchAgentLabel), "plist carries the label value")
    expect(plist.contains("<key>ProgramArguments</key>"), "plist carries the program arguments")
    expect(plist.contains("<key>RunAtLoad</key>"), "plist runs at load")
    expect(plist.contains("<key>SuccessfulExit</key>"), "plist keeps successful exits down")
    expect(plist.contains("<key>ProcessType</key>"), "plist sets the process type")

    let lockPath = NSTemporaryDirectory() + "deepseek-hours-lock-test-\(UUID().uuidString)"
    let firstLock = SingleInstanceLock.acquire(path: lockPath)
    expect(firstLock != nil, "single instance lock acquires a fresh file")
    let contendingLock = SingleInstanceLock.acquire(path: lockPath)
    expect(contendingLock == nil, "single instance lock excludes a second holder")
    firstLock?.release()
    let secondLock = SingleInstanceLock.acquire(path: lockPath)
    expect(secondLock != nil, "single instance lock is reacquirable after release")
    secondLock?.release()
    unlink(lockPath)

    expect(hexString(pillColor(peak: true)) == peakPillHex, "peak pill colour")
    expect(hexString(pillColor(peak: false)) == offPeakPillHex, "off-peak pill colour")
    for hex in [peakPillHex, offPeakPillHex] {
        expect(contrastRatio(NSColor.white, color(hex: hex)) >= 4.5, "white text on \(hex) contrast")
    }

    expect(
        schedulePathArgument(["--self-test"]) == scheduleDefaultPath,
        "the self test defaults to the shipped schedule"
    )
    expect(
        schedulePathArgument(["--self-test", "--schedule-json", "/tmp/schedule.json"]) == "/tmp/schedule.json",
        "the self test honours a schedule override"
    )
    expect(
        schedulePathArgument(["--self-test", "--schedule-json"]) == nil,
        "a trailing --schedule-json without a value is rejected"
    )

    if selfTestFailures == 0 {
        FileHandle.standardError.write(Data("self-test: all cases passed\n".utf8))
    }
    return selfTestFailures == 0
}

// MARK: - Menu bar app

struct TimeZoneChoice {
    let title: String
    let identifier: String?
}

let timeZoneChoices: [TimeZoneChoice] = [
    TimeZoneChoice(title: "System Local", identifier: nil),
    TimeZoneChoice(title: "Asia/Dhaka", identifier: "Asia/Dhaka"),
    TimeZoneChoice(title: "UTC", identifier: "UTC"),
    TimeZoneChoice(title: "Asia/Shanghai", identifier: "Asia/Shanghai"),
    TimeZoneChoice(title: "America/New_York", identifier: "America/New_York")
]

let alertOptions: [(title: String, minutes: Int)] = [
    ("Off", 0),
    ("5 min before Peak", 5),
    ("10 min before Peak", 10),
    ("15 min before Peak", 15)
]

final class AppController: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let defaults: UserDefaults
    private let schedule = ScheduleData.builtin
    private let statusItem: NSStatusItem
    private let menu = NSMenu()
    private var countdownTimer: Timer?
    private var switchTimer: Timer?
    private var alertTimer: Timer?
    private var pendingAlert: AlertEvent?
    private var notifiedKeys: Set<String> = []
    private var lastPillKey: PillRenderKey?

    override init() {
        defaults = UserDefaults(suiteName: "com.beyourahi.deepseek-hours.menubar") ?? .standard
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        super.init()
        menu.autoenablesItems = false
        menu.delegate = self
        statusItem.menu = menu
        refresh()
        scheduleTimers()
        observeSystemChanges()
    }

    private var displayMode: PillDisplayMode {
        return PillDisplayMode.fromStored(defaults.string(forKey: "pillDisplayMode"))
    }

    private var displayTimeZone: TimeZone {
        return resolveDisplayTimeZone(identifier: defaults.string(forKey: "displayTimeZone"))
    }

    private var currentTimeZoneChoice: String {
        guard let stored = defaults.string(forKey: "displayTimeZone"),
              !stored.isEmpty,
              stored != "system",
              TimeZone(identifier: stored) != nil else {
            return "system"
        }
        return stored
    }

    private var alertLeadMinutes: Int {
        return defaults.object(forKey: "alertLeadMinutes") as? Int ?? 0
    }

    private var notifyOffPeakStart: Bool {
        return defaults.object(forKey: "notifyOffPeakStart") as? Bool ?? false
    }

    private var launchAgentPath: String {
        return launchAgentPlistPath(home: NSHomeDirectory())
    }

    private var launchAgentInstalled: Bool {
        return FileManager.default.fileExists(atPath: launchAgentPath)
    }

    private func observeSystemChanges() {
        let workspaceCenter = NSWorkspace.shared.notificationCenter
        workspaceCenter.addObserver(
            self,
            selector: #selector(systemChanged),
            name: NSWorkspace.didWakeNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(systemChanged),
            name: NSNotification.Name.NSSystemClockDidChange,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(systemChanged),
            name: NSNotification.Name.NSSystemTimeZoneDidChange,
            object: nil
        )
    }

    private func pillImage(text: String, color: NSColor) -> NSImage {
        let font = NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .semibold)
        let attributes: [NSAttributedString.Key: Any] = [
            .font: font,
            .foregroundColor: NSColor.white
        ]
        let textSize = (text as NSString).size(withAttributes: attributes)
        let height: CGFloat = 18
        let padding: CGFloat = 7
        let width = ceil(textSize.width) + padding * 2
        let image = NSImage(size: NSSize(width: width, height: height), flipped: false) { rect in
            let path = NSBezierPath(roundedRect: rect, xRadius: 9, yRadius: 9)
            color.setFill()
            path.fill()
            (text as NSString).draw(
                at: NSPoint(x: padding, y: (height - textSize.height) / 2),
                withAttributes: attributes
            )
            return true
        }
        image.isTemplate = false
        return image
    }

    private func rateLabel(peak: Bool) -> String {
        let rate = peak ? schedule.rates.peak : schedule.rates.offPeak
        return "\(rate.label) \(rate.short)"
    }

    private func clockRange(_ startMs: Int64, _ endMs: Int64, in timeZone: TimeZone) -> String {
        return "\(formatClock(startMs, in: timeZone)) to \(formatClock(endMs, in: timeZone))"
    }

    private func refresh() {
        let now = currentEpochMs()
        let timeZone = displayTimeZone
        let mode = displayMode
        let peak = isPeak(now, schedule: schedule)
        let next = nextSwitch(now, schedule: schedule)
        let remaining = next - now
        let untilLabel = formatUntil(next, now, in: timeZone)
        let text = pillTextForMode(peak: peak, remainingMs: remaining, mode: mode, schedule: schedule)
        let key = PillRenderKey(text: text, peak: peak, mode: mode)
        if key != lastPillKey {
            if let button = statusItem.button {
                button.image = pillImage(text: text, color: pillColor(peak: peak))
            }
            lastPillKey = key
        }
        if let button = statusItem.button {
            button.imagePosition = .imageOnly
            button.toolTip = tooltipText(
                peak: peak,
                remainingMs: remaining,
                untilLabel: untilLabel,
                schedule: schedule
            )
            button.setAccessibilityLabel(accessibilityText(
                peak: peak,
                remainingMs: remaining,
                untilLabel: untilLabel,
                schedule: schedule
            ))
        }
        scheduleAlertTimer()
    }

    private func buildMenu() {
        menu.removeAllItems()
        let now = currentEpochMs()
        let timeZone = displayTimeZone
        let peak = isPeak(now, schedule: schedule)
        let next = nextSwitch(now, schedule: schedule)

        let statusLine = NSMenuItem(
            title: peak ? "Peak 2x" : "Off-Peak 1x",
            action: nil,
            keyEquivalent: ""
        )
        statusLine.isEnabled = false
        menu.addItem(statusLine)

        let untilLine = NSMenuItem(title: menuUntilText(next, now, in: timeZone), action: nil, keyEquivalent: "")
        untilLine.isEnabled = false
        menu.addItem(untilLine)
        menu.addItem(NSMenuItem.separator())

        let abbreviation = timeZone.abbreviation(for: Date(timeIntervalSince1970: Double(now) / 1000))
            ?? timeZone.identifier
        let todayLine = NSMenuItem(title: "Today (\(abbreviation))", action: nil, keyEquivalent: "")
        todayLine.isEnabled = false
        menu.addItem(todayLine)

        let day = daySchedule(now, in: timeZone, schedule: schedule)
        if day.segments.count == 1 && day.segments[0].peak == false {
            let row = NSMenuItem(title: "\u{25CF} All day  " + rateLabel(peak: false), action: nil, keyEquivalent: "")
            row.isEnabled = false
            menu.addItem(row)
        } else {
            for segment in day.segments {
                let prefix = segment.active ? "\u{25CF} " : "  "
                let title = prefix
                    + clockRange(segment.startMs, segment.endMs, in: timeZone)
                    + "  "
                    + rateLabel(peak: segment.peak)
                let row = NSMenuItem(title: title, action: nil, keyEquivalent: "")
                row.isEnabled = false
                menu.addItem(row)
            }
        }

        menu.addItem(NSMenuItem.separator())
        let upcomingLine = NSMenuItem(title: "Upcoming", action: nil, keyEquivalent: "")
        upcomingLine.isEnabled = false
        menu.addItem(upcomingLine)
        for transition in upcomingTransitions(now, count: 3, schedule: schedule) {
            let transitionPeak = isPeak(transition, schedule: schedule)
            let title = "\(formatSwitch(transition, now, in: timeZone))  \(rateLabel(peak: transitionPeak))"
            let row = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            row.isEnabled = false
            menu.addItem(row)
        }

        menu.addItem(NSMenuItem.separator())
        let displayItem = NSMenuItem(title: "Display", action: nil, keyEquivalent: "")
        let displayMenu = NSMenu(title: "Display")
        for mode in PillDisplayMode.allCases {
            let item = NSMenuItem(title: mode.menuTitle, action: #selector(selectDisplayMode(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = mode.rawValue
            item.state = displayMode == mode ? .on : .off
            item.isEnabled = true
            displayMenu.addItem(item)
        }
        displayItem.submenu = displayMenu
        menu.addItem(displayItem)

        let timeZoneItem = NSMenuItem(title: "Time Zone", action: nil, keyEquivalent: "")
        let timeZoneMenu = NSMenu(title: "Time Zone")
        let activeZone = currentTimeZoneChoice
        for choice in timeZoneChoices {
            let identifier = choice.identifier ?? "system"
            let item = NSMenuItem(title: choice.title, action: #selector(selectTimeZone(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = identifier
            item.state = identifier == activeZone ? .on : .off
            item.isEnabled = true
            timeZoneMenu.addItem(item)
        }
        timeZoneItem.submenu = timeZoneMenu
        menu.addItem(timeZoneItem)

        let alertsItem = NSMenuItem(title: "Alerts", action: nil, keyEquivalent: "")
        let alertsMenu = NSMenu(title: "Alerts")
        for option in alertOptions {
            let item = NSMenuItem(
                title: option.title,
                action: #selector(selectAlertLead(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = option.minutes
            item.state = alertLeadMinutes == option.minutes ? .on : .off
            item.isEnabled = true
            alertsMenu.addItem(item)
        }
        alertsMenu.addItem(NSMenuItem.separator())
        let offPeakItem = NSMenuItem(
            title: "Notify on Off-Peak start",
            action: #selector(toggleOffPeakAlert),
            keyEquivalent: ""
        )
        offPeakItem.target = self
        offPeakItem.state = notifyOffPeakStart ? .on : .off
        offPeakItem.isEnabled = true
        alertsMenu.addItem(offPeakItem)
        alertsItem.submenu = alertsMenu
        menu.addItem(alertsItem)

        let launchItem = NSMenuItem(
            title: "Launch at Login",
            action: #selector(toggleLaunchAtLogin),
            keyEquivalent: ""
        )
        launchItem.target = self
        launchItem.state = launchAgentInstalled ? .on : .off
        launchItem.isEnabled = true
        menu.addItem(launchItem)

        menu.addItem(NSMenuItem.separator())
        let refreshItem = NSMenuItem(title: "Refresh", action: #selector(refreshFromMenu), keyEquivalent: "r")
        refreshItem.target = self
        refreshItem.isEnabled = true
        menu.addItem(refreshItem)

        let quitItem = NSMenuItem(title: "Quit", action: #selector(quitFromMenu), keyEquivalent: "q")
        quitItem.target = self
        quitItem.isEnabled = true
        menu.addItem(quitItem)
    }

    private func scheduleTimers() {
        countdownTimer?.invalidate()
        switchTimer?.invalidate()
        let now = currentEpochMs()
        let next = nextSwitch(now, schedule: schedule)

        let pillFireMs = nextPillUpdateMs(nowMs: now, nextSwitchMs: next, mode: displayMode)
        let pillDelay = max(0.05, Double(pillFireMs - now) / 1000)
        let countdown = Timer(timeInterval: pillDelay, repeats: false) { [weak self] _ in
            guard let self else {
                return
            }
            self.refresh()
            self.scheduleTimers()
        }
        countdown.tolerance = 0.5
        RunLoop.main.add(countdown, forMode: .common)
        countdownTimer = countdown

        let switchFireMs = next + 50
        let switchDelay = max(0.05, Double(switchFireMs - now) / 1000)
        let preciseSwitch = Timer(timeInterval: switchDelay, repeats: false) { [weak self] _ in
            guard let self else {
                return
            }
            self.refresh()
            self.scheduleTimers()
        }
        preciseSwitch.tolerance = 0
        RunLoop.main.add(preciseSwitch, forMode: .common)
        switchTimer = preciseSwitch
    }

    private func scheduleAlertTimer() {
        alertTimer?.invalidate()
        alertTimer = nil
        let now = currentEpochMs()

        // A refresh can cancel a timer that was due a moment ago. Fire the
        // retained alert immediately when it is still inside the grace window.
        if let pending = pendingAlert,
           now >= pending.fireMs,
           now - pending.fireMs <= 60_000,
           !notifiedKeys.contains(pending.key) {
            fireAlert(pending)
        }
        pendingAlert = nil

        if let due = dueAlertEvent(
            nowMs: now,
            leadMinutes: alertLeadMinutes,
            notifyOffPeakStart: notifyOffPeakStart,
            schedule: schedule,
            timeZone: displayTimeZone,
            notified: notifiedKeys
        ) {
            fireAlert(due)
        }

        guard let event = nextAlertEvent(
            nowMs: now,
            leadMinutes: alertLeadMinutes,
            notifyOffPeakStart: notifyOffPeakStart,
            in: displayTimeZone,
            schedule: schedule
        ) else {
            return
        }
        pendingAlert = event
        let delay = max(0.05, Double(event.fireMs - now) / 1000)
        let timer = Timer(timeInterval: delay, repeats: false) { [weak self] _ in
            guard let self else {
                return
            }
            self.fireAlert(event)
            self.scheduleAlertTimer()
        }
        timer.tolerance = 0
        RunLoop.main.add(timer, forMode: .common)
        alertTimer = timer
    }

    private func fireAlert(_ event: AlertEvent) {
        if notifiedKeys.contains(event.key) {
            return
        }
        if currentEpochMs() > event.fireMs + 60_000 {
            return
        }
        notifiedKeys.insert(event.key)
        DispatchQueue.global(qos: .utility).async {
            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
            process.arguments = [
                "-e",
                "on run argv\n  display notification (item 1 of argv) with title (item 2 of argv) subtitle (item 3 of argv)\nend run",
                event.body,
                event.title,
                event.subtitle
            ]
            do {
                try process.run()
                process.waitUntilExit()
            } catch {
                return
            }
        }
    }

    private func resolveExecutablePath() -> String {
        let installed = NSHomeDirectory() + "/Library/Application Support/deepseek-hours/deepseek-hours-menubar"
        if FileManager.default.isExecutableFile(atPath: installed) {
            return installed
        }
        let argument = CommandLine.arguments.first ?? installed
        return URL(fileURLWithPath: argument).resolvingSymlinksInPath().path
    }

    private func runLaunchctl(_ arguments: [String]) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        process.arguments = arguments
        do {
            try process.run()
            process.waitUntilExit()
        } catch {
            return
        }
    }

    private func plistLints(_ path: String) -> Bool {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/plutil")
        process.arguments = ["-lint", path]
        do {
            try process.run()
        } catch {
            return false
        }
        process.waitUntilExit()
        return process.terminationStatus == 0
    }

    private func enableLaunchAtLogin() {
        let path = launchAgentPath
        let plist = launchAgentPlist(program: resolveExecutablePath())
        do {
            try FileManager.default.createDirectory(
                at: URL(fileURLWithPath: path).deletingLastPathComponent(),
                withIntermediateDirectories: true
            )
            try plist.write(toFile: path, atomically: true, encoding: .utf8)
        } catch {
            return
        }
        if !plistLints(path) {
            try? FileManager.default.removeItem(atPath: path)
            return
        }
        runLaunchctl(["enable", "gui/\(getuid())/\(launchAgentLabel)"])
    }

    private func disableLaunchAtLogin() {
        try? FileManager.default.removeItem(atPath: launchAgentPath)
        runLaunchctl(["disable", "gui/\(getuid())/\(launchAgentLabel)"])
    }

    @objc private func selectDisplayMode(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String else {
            return
        }
        defaults.set(raw, forKey: "pillDisplayMode")
        lastPillKey = nil
        refresh()
        scheduleTimers()
    }

    @objc private func selectTimeZone(_ sender: NSMenuItem) {
        guard let identifier = sender.representedObject as? String else {
            return
        }
        defaults.set(identifier, forKey: "displayTimeZone")
        lastPillKey = nil
        refresh()
        scheduleTimers()
    }

    @objc private func selectAlertLead(_ sender: NSMenuItem) {
        guard let minutes = sender.representedObject as? Int else {
            return
        }
        defaults.set(minutes, forKey: "alertLeadMinutes")
        scheduleAlertTimer()
    }

    @objc private func toggleOffPeakAlert() {
        defaults.set(!notifyOffPeakStart, forKey: "notifyOffPeakStart")
        scheduleAlertTimer()
    }

    @objc private func toggleLaunchAtLogin() {
        if launchAgentInstalled {
            disableLaunchAtLogin()
        } else {
            enableLaunchAtLogin()
        }
    }

    @objc private func refreshFromMenu() {
        lastPillKey = nil
        refresh()
        scheduleTimers()
    }

    @objc private func quitFromMenu() {
        NSApp.terminate(nil)
    }

    @objc private func systemChanged() {
        lastPillKey = nil
        refresh()
        scheduleTimers()
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        refresh()
        buildMenu()
    }
}

// MARK: - Entry point

if CommandLine.arguments.contains("--self-test") {
    exit(runSelfTest() ? 0 : 1)
}

guard let instanceLock = SingleInstanceLock.acquireDefault() else {
    FileHandle.standardError.write(Data("deepseek-hours: another menu bar instance is already running\n".utf8))
    exit(0)
}
_ = instanceLock

let application = NSApplication.shared
application.setActivationPolicy(.accessory)
let controller = AppController()
application.delegate = controller
application.run()
