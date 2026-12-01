// DeepSeek Hours menu bar companion.
//
// A single-file AppKit app that mirrors Scripts/deepseek-hours/lib/schedule.js.
// The schedule is canonical UTC: peak windows are minutes since UTC midnight and
// only formatting resolves a display time zone. The binary also carries
// `--self-test`, which verifies the shipped schedule vectors without touching
// NSApplication and exits 0 only when every case matches.

import AppKit
import Darwin
import Foundation

// MARK: - Constants

let dayMs: Int64 = 86_400_000
let hourMs: Int64 = 3_600_000
let minuteMs: Int64 = 60_000
let preferencesSuite = "com.beyourahi.deepseek-hours.menubar"

let peakPillHex = "#C8102E"
let offPeakPillHex = "#15803D"

let timeZoneChoices: [String] = [
    "UTC",
    "Asia/Dhaka",
    "Asia/Kolkata",
    "Asia/Shanghai",
    "Asia/Tokyo",
    "Europe/London",
    "Europe/Berlin",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "Australia/Sydney"
]

// MARK: - Schedule

struct RateInfo: Codable, Equatable {
    let multiplier: Double
    let label: String
    let short: String
}

struct RatesInfo: Codable, Equatable {
    let peak: RateInfo
    let offPeak: RateInfo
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

struct ScheduleConfig: Equatable {
    let version: Int
    let timezone: String
    let defaultDisplayTimeZone: String
    let weekdays: [Int]
    let peakWindowsUtc: [[Int]]
    let rates: RatesInfo
    let testVectors: [ScheduleTestVector]
}

struct ScheduleJSON: Decodable {
    let version: Int
    let timezone: String
    let defaultDisplayTimeZone: String
    let weekdays: [Int]
    let peakWindowsUtc: [[Int]]
    let rates: RatesInfo
    let testVectors: [ScheduleTestVector]
}

enum ScheduleError: Error, CustomStringConvertible {
    case invalid(String)

    var description: String {
        switch self {
        case .invalid(let reason):
            return reason
        }
    }
}

struct UtcParts {
    let dow: Int
    let minute: Int
    let dayStartMs: Int64
}

struct LocalParts {
    let dow: Int
    let minute: Int
    let dayStartMs: Int64
    let year: Int
    let month: Int
    let day: Int
    let offsetMinutes: Int
}

struct ScheduleSegment {
    let startMs: Int64
    let endMs: Int64
    let peak: Bool
    let active: Bool
    let upcoming: Bool
}

struct UpcomingTransition {
    let atMs: Int64
    let peak: Bool
}

struct DaySchedule {
    let timeZone: TimeZone
    let dayStartMs: Int64
    let dayEndMs: Int64
    let year: Int
    let month: Int
    let day: Int
    let segments: [ScheduleSegment]
    let peakWindows: [ScheduleSegment]
}

func utcParts(_ ms: Int64) -> UtcParts {
    let dayStartMs = floorDiv(ms, dayMs) * dayMs
    let ordinal = floorDiv(ms, dayMs)
    let dow = Int(((ordinal + 4) % 7 + 7) % 7)
    let minute = Int((ms - dayStartMs) / minuteMs)
    return UtcParts(dow: dow, minute: minute, dayStartMs: dayStartMs)
}

func floorDiv(_ value: Int64, _ divisor: Int64) -> Int64 {
    let quotient = value / divisor
    let remainder = value % divisor
    if remainder != 0 && ((remainder < 0) != (divisor < 0)) {
        return quotient - 1
    }
    return quotient
}

func scheduleBoundaries(_ schedule: ScheduleConfig) -> [Int] {
    var boundaries: [Int] = []
    for window in schedule.peakWindowsUtc {
        for boundary in window {
            boundaries.append(boundary)
        }
    }
    return boundaries.sorted()
}

func isPeak(_ ms: Int64, schedule: ScheduleConfig) -> Bool {
    let parts = utcParts(ms)
    guard schedule.weekdays.contains(parts.dow) else {
        return false
    }
    for window in schedule.peakWindowsUtc where window.count == 2 {
        if parts.minute >= window[0] && parts.minute < window[1] {
            return true
        }
    }
    return false
}

func nextSwitch(_ ms: Int64, schedule: ScheduleConfig) -> Int64 {
    let parts = utcParts(ms)
    let boundaries = scheduleBoundaries(schedule)
    for dayOffset in 0...8 {
        let dow = (parts.dow + dayOffset) % 7
        guard schedule.weekdays.contains(dow) else {
            continue
        }
        let dayStartMs = parts.dayStartMs + Int64(dayOffset) * dayMs
        for boundary in boundaries {
            let candidate = dayStartMs + Int64(boundary) * minuteMs
            if candidate > ms {
                return candidate
            }
        }
    }
    preconditionFailure("deepseek-hours: no next switch found")
}

func prevSwitch(_ ms: Int64, schedule: ScheduleConfig) -> Int64 {
    let parts = utcParts(ms)
    let boundaries = scheduleBoundaries(schedule)
    for dayOffset in 0...8 {
        let dow = ((parts.dow - dayOffset) % 7 + 7) % 7
        guard schedule.weekdays.contains(dow) else {
            continue
        }
        let dayStartMs = parts.dayStartMs - Int64(dayOffset) * dayMs
        for boundary in boundaries.reversed() {
            let candidate = dayStartMs + Int64(boundary) * minuteMs
            if candidate <= ms {
                return candidate
            }
        }
    }
    preconditionFailure("deepseek-hours: no previous switch found")
}

func windowProgress(_ ms: Int64, schedule: ScheduleConfig) -> Double {
    let start = prevSwitch(ms, schedule: schedule)
    let end = nextSwitch(ms, schedule: schedule)
    let duration = end - start
    guard duration > 0 else {
        return 0
    }
    let raw = Double(ms - start) / Double(duration)
    return min(1, max(0, raw))
}

func civilDayOrdinal(year: Int, month: Int, day: Int) -> Int {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0)!
    guard let date = calendar.date(from: DateComponents(year: year, month: month, day: day)) else {
        return 0
    }
    let epoch = Date(timeIntervalSince1970: 0)
    return calendar.dateComponents([.day], from: epoch, to: date).day ?? 0
}

func dayDifference(_ next: LocalParts, _ now: LocalParts) -> Int {
    return civilDayOrdinal(year: next.year, month: next.month, day: next.day)
        - civilDayOrdinal(year: now.year, month: now.month, day: now.day)
}

func localParts(_ ms: Int64, timeZone: TimeZone) -> LocalParts {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let date = Date(timeIntervalSince1970: Double(ms) / 1000)
    let components = calendar.dateComponents([.year, .month, .day, .weekday, .hour, .minute], from: date)
    let year = components.year ?? 1970
    let month = components.month ?? 1
    let day = components.day ?? 1
    let weekday = components.weekday ?? 1
    let hour = components.hour ?? 0
    let minute = components.minute ?? 0
    let start = calendar.startOfDay(for: date)
    let offsetMinutes = timeZone.secondsFromGMT(for: date) / 60
    return LocalParts(
        dow: weekday - 1,
        minute: hour * 60 + minute,
        dayStartMs: Int64((start.timeIntervalSince1970 * 1000).rounded()),
        year: year,
        month: month,
        day: day,
        offsetMinutes: offsetMinutes
    )
}

func localDayStartMs(year: Int, month: Int, day: Int, timeZone: TimeZone) -> Int64? {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    guard let date = calendar.date(from: DateComponents(year: year, month: month, day: day)) else {
        return nil
    }
    let start = calendar.startOfDay(for: date)
    return Int64((start.timeIntervalSince1970 * 1000).rounded())
}

func nextCivilDay(year: Int, month: Int, day: Int) -> (year: Int, month: Int, day: Int)? {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0)!
    guard let date = calendar.date(from: DateComponents(year: year, month: month, day: day)),
          let next = calendar.date(byAdding: .day, value: 1, to: date) else {
        return nil
    }
    let components = calendar.dateComponents([.year, .month, .day], from: next)
    guard let nextYear = components.year, let nextMonth = components.month, let nextDay = components.day else {
        return nil
    }
    return (nextYear, nextMonth, nextDay)
}

func daySchedule(_ ms: Int64, timeZone: TimeZone, schedule: ScheduleConfig) -> DaySchedule {
    let parts = localParts(ms, timeZone: timeZone)
    let dayStartMs = parts.dayStartMs
    var dayEndMs = dayStartMs + dayMs
    if let next = nextCivilDay(year: parts.year, month: parts.month, day: parts.day),
       let nextStart = localDayStartMs(year: next.year, month: next.month, day: next.day, timeZone: timeZone) {
        dayEndMs = nextStart
    }
    var segments: [ScheduleSegment] = []
    var cursor = dayStartMs
    var guardCount = 0
    while cursor < dayEndMs && guardCount < 64 {
        guardCount += 1
        var endMs = nextSwitch(cursor, schedule: schedule)
        if endMs > dayEndMs {
            endMs = dayEndMs
        }
        if endMs <= cursor {
            break
        }
        segments.append(
            ScheduleSegment(
                startMs: cursor,
                endMs: endMs,
                peak: isPeak(cursor, schedule: schedule),
                active: ms >= cursor && ms < endMs,
                upcoming: cursor > ms
            )
        )
        cursor = endMs
    }
    let peakWindows = segments.filter { $0.peak }
    return DaySchedule(
        timeZone: timeZone,
        dayStartMs: dayStartMs,
        dayEndMs: dayEndMs,
        year: parts.year,
        month: parts.month,
        day: parts.day,
        segments: segments,
        peakWindows: peakWindows
    )
}

func upcomingTransitions(_ ms: Int64, count: Int, schedule: ScheduleConfig) -> [UpcomingTransition] {
    var transitions: [UpcomingTransition] = []
    guard count > 0 else {
        return transitions
    }
    var cursor = ms
    for _ in 0..<count {
        let atMs = nextSwitch(cursor, schedule: schedule)
        transitions.append(UpcomingTransition(atMs: atMs, peak: isPeak(atMs, schedule: schedule)))
        cursor = atMs
    }
    return transitions
}

func parseInstant(_ text: String) -> Int64? {
    let fractional = ISO8601DateFormatter()
    fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = fractional.date(from: text) {
        return Int64((date.timeIntervalSince1970 * 1000).rounded())
    }
    let plain = ISO8601DateFormatter()
    plain.formatOptions = [.withInternetDateTime]
    if let date = plain.date(from: text) {
        return Int64((date.timeIntervalSince1970 * 1000).rounded())
    }
    return nil
}

func validateSchedule(_ raw: ScheduleJSON) throws -> ScheduleConfig {
    guard raw.version == 1 else {
        throw ScheduleError.invalid("schedule version must be 1")
    }
    guard raw.timezone == "UTC" else {
        throw ScheduleError.invalid("schedule timezone must be UTC")
    }
    guard TimeZone(identifier: raw.defaultDisplayTimeZone) != nil else {
        throw ScheduleError.invalid("defaultDisplayTimeZone is not a known time zone")
    }
    guard !raw.weekdays.isEmpty else {
        throw ScheduleError.invalid("weekdays must not be empty")
    }
    var lastDay = -1
    for day in raw.weekdays {
        guard day >= 0 && day <= 6 && day > lastDay else {
            throw ScheduleError.invalid("weekdays must be ascending days 0...6")
        }
        lastDay = day
    }
    guard !raw.peakWindowsUtc.isEmpty else {
        throw ScheduleError.invalid("peakWindowsUtc must not be empty")
    }
    var lastEnd = 0
    for window in raw.peakWindowsUtc {
        guard window.count == 2 else {
            throw ScheduleError.invalid("peak windows need two boundaries")
        }
        let start = window[0]
        let end = window[1]
        guard start >= 0 && end <= 1440 && start < end && start >= lastEnd else {
            throw ScheduleError.invalid("peak windows must be ordered half-open ranges")
        }
        lastEnd = end
    }
    guard raw.rates.peak.multiplier > 0 && raw.rates.offPeak.multiplier > 0 else {
        throw ScheduleError.invalid("rate multipliers must be positive")
    }
    guard !raw.rates.peak.label.isEmpty && !raw.rates.peak.short.isEmpty else {
        throw ScheduleError.invalid("peak rate label is empty")
    }
    guard !raw.rates.offPeak.label.isEmpty && !raw.rates.offPeak.short.isEmpty else {
        throw ScheduleError.invalid("off-peak rate label is empty")
    }
    guard !raw.testVectors.isEmpty else {
        throw ScheduleError.invalid("testVectors must not be empty")
    }
    for vector in raw.testVectors {
        guard parseInstant(vector.utc) != nil,
              parseInstant(vector.nextSwitch) != nil,
              parseInstant(vector.prevSwitch) != nil,
              parseInstant(vector.windowStart) != nil,
              TimeZone(identifier: vector.timeZone) != nil,
              vector.progress >= 0 && vector.progress <= 1 else {
            throw ScheduleError.invalid("test vector \(vector.name) is malformed")
        }
    }
    return ScheduleConfig(
        version: raw.version,
        timezone: raw.timezone,
        defaultDisplayTimeZone: raw.defaultDisplayTimeZone,
        weekdays: raw.weekdays,
        peakWindowsUtc: raw.peakWindowsUtc,
        rates: raw.rates,
        testVectors: raw.testVectors
    )
}

func loadSchedule(path: String) throws -> ScheduleConfig {
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    let raw = try JSONDecoder().decode(ScheduleJSON.self, from: data)
    return try validateSchedule(raw)
}

let builtinTestVectors: [ScheduleTestVector] = [
    ScheduleTestVector(
        name: "utc-monday-before-peak",
        utc: "2026-11-30T00:30:00.000Z",
        timeZone: "UTC",
        isPeak: false,
        multiplier: 1,
        nextSwitch: "2026-11-30T01:00:00.000Z",
        prevSwitch: "2026-11-27T10:00:00.000Z",
        windowStart: "2026-11-27T10:00:00.000Z",
        progress: 0.992063
    ),
    ScheduleTestVector(
        name: "utc-monday-peak-start",
        utc: "2026-11-30T01:00:00.000Z",
        timeZone: "UTC",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-11-30T04:00:00.000Z",
        prevSwitch: "2026-11-30T01:00:00.000Z",
        windowStart: "2026-11-30T01:00:00.000Z",
        progress: 0
    ),
    ScheduleTestVector(
        name: "utc-monday-mid-peak",
        utc: "2026-11-30T02:30:00.000Z",
        timeZone: "UTC",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-11-30T04:00:00.000Z",
        prevSwitch: "2026-11-30T01:00:00.000Z",
        windowStart: "2026-11-30T01:00:00.000Z",
        progress: 0.5
    ),
    ScheduleTestVector(
        name: "dhaka-monday-0700-peak",
        utc: "2026-11-30T01:00:00.000Z",
        timeZone: "Asia/Dhaka",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-11-30T04:00:00.000Z",
        prevSwitch: "2026-11-30T01:00:00.000Z",
        windowStart: "2026-11-30T01:00:00.000Z",
        progress: 0
    ),
    ScheduleTestVector(
        name: "dhaka-monday-1300-peak",
        utc: "2026-11-30T07:00:00.000Z",
        timeZone: "Asia/Dhaka",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-11-30T10:00:00.000Z",
        prevSwitch: "2026-11-30T06:00:00.000Z",
        windowStart: "2026-11-30T06:00:00.000Z",
        progress: 0.25
    ),
    ScheduleTestVector(
        name: "shanghai-monday-0900-peak",
        utc: "2026-11-30T01:00:00.000Z",
        timeZone: "Asia/Shanghai",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-11-30T04:00:00.000Z",
        prevSwitch: "2026-11-30T01:00:00.000Z",
        windowStart: "2026-11-30T01:00:00.000Z",
        progress: 0
    ),
    ScheduleTestVector(
        name: "shanghai-monday-1700-peak",
        utc: "2026-11-30T09:00:00.000Z",
        timeZone: "Asia/Shanghai",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-11-30T10:00:00.000Z",
        prevSwitch: "2026-11-30T06:00:00.000Z",
        windowStart: "2026-11-30T06:00:00.000Z",
        progress: 0.75
    ),
    ScheduleTestVector(
        name: "new-york-est-sunday-2000-peak",
        utc: "2026-12-07T01:00:00.000Z",
        timeZone: "America/New_York",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-12-07T04:00:00.000Z",
        prevSwitch: "2026-12-07T01:00:00.000Z",
        windowStart: "2026-12-07T01:00:00.000Z",
        progress: 0
    ),
    ScheduleTestVector(
        name: "new-york-est-monday-0600-off-peak",
        utc: "2026-12-07T11:00:00.000Z",
        timeZone: "America/New_York",
        isPeak: false,
        multiplier: 1,
        nextSwitch: "2026-12-08T01:00:00.000Z",
        prevSwitch: "2026-12-07T10:00:00.000Z",
        windowStart: "2026-12-07T10:00:00.000Z",
        progress: 0.066667
    ),
    ScheduleTestVector(
        name: "new-york-edt-monday-0530-peak",
        utc: "2026-07-06T09:30:00.000Z",
        timeZone: "America/New_York",
        isPeak: true,
        multiplier: 2,
        nextSwitch: "2026-07-06T10:00:00.000Z",
        prevSwitch: "2026-07-06T06:00:00.000Z",
        windowStart: "2026-07-06T06:00:00.000Z",
        progress: 0.875
    ),
    ScheduleTestVector(
        name: "new-york-edt-monday-0100-off-peak",
        utc: "2026-07-06T05:00:00.000Z",
        timeZone: "America/New_York",
        isPeak: false,
        multiplier: 1,
        nextSwitch: "2026-07-06T06:00:00.000Z",
        prevSwitch: "2026-07-06T04:00:00.000Z",
        windowStart: "2026-07-06T04:00:00.000Z",
        progress: 0.5
    ),
    ScheduleTestVector(
        name: "year-rollover-thursday-1600-off-peak",
        utc: "2026-12-31T10:00:00.000Z",
        timeZone: "UTC",
        isPeak: false,
        multiplier: 1,
        nextSwitch: "2027-01-01T01:00:00.000Z",
        prevSwitch: "2026-12-31T10:00:00.000Z",
        windowStart: "2026-12-31T10:00:00.000Z",
        progress: 0
    ),
    ScheduleTestVector(
        name: "utc-saturday-weekend",
        utc: "2026-12-05T12:00:00.000Z",
        timeZone: "UTC",
        isPeak: false,
        multiplier: 1,
        nextSwitch: "2026-12-07T01:00:00.000Z",
        prevSwitch: "2026-12-04T10:00:00.000Z",
        windowStart: "2026-12-04T10:00:00.000Z",
        progress: 0.412698
    )
]

let builtinSchedule = ScheduleConfig(
    version: 1,
    timezone: "UTC",
    defaultDisplayTimeZone: "Asia/Dhaka",
    weekdays: [1, 2, 3, 4, 5],
    peakWindowsUtc: [[60, 240], [360, 600]],
    rates: RatesInfo(
        peak: RateInfo(multiplier: 2, label: "Peak", short: "2x"),
        offPeak: RateInfo(multiplier: 1, label: "Off-Peak", short: "1x")
    ),
    testVectors: builtinTestVectors
)

// MARK: - Formatting

func formatClock(_ ms: Int64, timeZone: TimeZone) -> String {
    let parts = localParts(ms, timeZone: timeZone)
    let hour = parts.minute / 60
    let minute = parts.minute % 60
    let hour12 = hour % 12 == 0 ? 12 : hour % 12
    let period = hour < 12 ? "AM" : "PM"
    if minute == 0 {
        return "\(hour12) \(period)"
    }
    let minuteText = minute < 10 ? "0\(minute)" : "\(minute)"
    return "\(hour12):\(minuteText) \(period)"
}

func formatSwitch(_ nextMs: Int64, _ nowMs: Int64, timeZone: TimeZone) -> String {
    let next = localParts(nextMs, timeZone: timeZone)
    let now = localParts(nowMs, timeZone: timeZone)
    let clock = formatClock(nextMs, timeZone: timeZone)
    let difference = dayDifference(next, now)
    let night = next.minute / 60 >= 18
    if difference <= 0 {
        return night ? "tonight \(clock)" : clock
    }
    if difference == 1 {
        return night ? "tomorrow night \(clock)" : "tomorrow \(clock)"
    }
    if difference == 2 {
        return "day after tomorrow \(clock)"
    }
    let names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    let name = next.dow >= 0 && next.dow < names.count ? names[next.dow] : "Day"
    return "\(name) \(clock)"
}

func formatNextRate(
    _ nextPeak: Bool,
    _ nextMs: Int64,
    _ nowMs: Int64,
    timeZone: TimeZone,
    schedule: ScheduleConfig
) -> String {
    let rate = nextPeak ? schedule.rates.peak : schedule.rates.offPeak
    return "\(rate.short) at \(formatSwitch(nextMs, nowMs, timeZone: timeZone))"
}

func formatDuration(_ remainingMs: Int64) -> String {
    if remainingMs <= 0 {
        return "0m"
    }
    let totalMinutes = Int((remainingMs + minuteMs - 1) / minuteMs)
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
    let totalMinutes = Int((remainingMs + minuteMs - 1) / minuteMs)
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

enum PillDisplayMode: String, CaseIterable {
    case full = "full"
    case timeOnly = "timeOnly"
    case compact = "compact"

    var title: String {
        switch self {
        case .full:
            return "Full"
        case .timeOnly:
            return "Time Only"
        case .compact:
            return "Compact"
        }
    }
}

func pillText(remainingMs: Int64, peak: Bool, mode: PillDisplayMode, schedule: ScheduleConfig) -> String {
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

// MARK: - Timer & Alerts

func nextPillUpdateMs(nowMs: Int64, nextSwitchMs: Int64, mode: PillDisplayMode) -> Int64 {
    if mode == .compact {
        return nextSwitchMs
    }
    let remaining = nextSwitchMs - nowMs
    let totalMinutes = (remaining + minuteMs - 1) / minuteMs
    let totalHours = totalMinutes / 60
    if totalHours >= 24 {
        // Day-plus text ignores minutes, so it changes when the displayed hour
        // drops: one minute before the hour boundary, because durations round up.
        let changeMs = nextSwitchMs - (totalHours * 60 - 1) * minuteMs
        return min(max(changeMs, nowMs + 1), nextSwitchMs)
    }
    let nextMinute = (floorDiv(nowMs, minuteMs) + 1) * minuteMs
    return min(nextMinute, nextSwitchMs)
}

enum AlertKind: String {
    case peakStart = "peak-start"
    case offPeakStart = "off-peak-start"
}

struct AlertEvent: Equatable {
    let fireMs: Int64
    let transitionMs: Int64
    let kind: AlertKind
    let leadMinutes: Int
    let title: String
    let subtitle: String
    let body: String

    var key: String {
        return "\(kind.rawValue)-\(transitionMs)"
    }
}

func nextAlertSchedule(
    nowMs: Int64,
    schedule: ScheduleConfig,
    peakLeadMinutes: Int,
    notifyOffPeakStart: Bool
) -> [AlertEvent] {
    var events: [AlertEvent] = []
    var transitionMs = prevSwitch(nowMs, schedule: schedule)
    for _ in 0..<4 {
        if isPeak(transitionMs, schedule: schedule) {
            if peakLeadMinutes > 0 {
                let peakRate = schedule.rates.peak
                events.append(
                    AlertEvent(
                        fireMs: transitionMs - Int64(peakLeadMinutes) * minuteMs,
                        transitionMs: transitionMs,
                        kind: .peakStart,
                        leadMinutes: peakLeadMinutes,
                        title: "DeepSeek Hours",
                        subtitle: "Peak \(peakRate.short) starts in \(peakLeadMinutes) min",
                        body: "Peak billing is about to start"
                    )
                )
            }
        } else if notifyOffPeakStart {
            let offPeakRate = schedule.rates.offPeak
            events.append(
                AlertEvent(
                    fireMs: transitionMs,
                    transitionMs: transitionMs,
                    kind: .offPeakStart,
                    leadMinutes: 0,
                    title: "DeepSeek Hours",
                    subtitle: "Off-Peak \(offPeakRate.short) has started",
                    body: "Off-peak billing is active now"
                )
            )
        }
        transitionMs = nextSwitch(transitionMs, schedule: schedule)
    }
    return events.sorted { $0.fireMs < $1.fireMs }
}

func alertIsFresh(_ event: AlertEvent, nowMs: Int64) -> Bool {
    let elapsed = nowMs - event.fireMs
    guard elapsed >= 0 else {
        return false
    }
    switch event.kind {
    case .peakStart:
        return elapsed <= Int64(event.leadMinutes) * minuteMs + 5_000
    case .offPeakStart:
        return elapsed <= 60_000
    }
}

let alertScript = """
on run argv
  display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv)
end run
"""

func notificationArguments(title: String, subtitle: String, body: String) -> [String] {
    return ["/usr/bin/osascript", "-e", alertScript, title, subtitle, body]
}

func deliverNotification(title: String, subtitle: String, body: String) async {
    let arguments = notificationArguments(title: title, subtitle: subtitle, body: body)
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
        DispatchQueue.global(qos: .utility).async {
            let process = Process()
            process.executableURL = URL(fileURLWithPath: arguments[0])
            process.arguments = Array(arguments.dropFirst())
            do {
                try process.run()
                process.waitUntilExit()
            } catch {
                // A failed notification must never take down the menu bar app.
            }
            continuation.resume()
        }
    }
}

// MARK: - Single-Instance Lock

enum LockAttempt {
    case acquired(SingleInstanceLock)
    case contended
    case unavailable
}

final class SingleInstanceLock {
    private let fd: Int32
    let path: String
    private var released = false

    private init(fd: Int32, path: String) {
        self.fd = fd
        self.path = path
    }

    deinit {
        release()
    }

    static func defaultLockPath() -> String {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let directory = home.appendingPathComponent("Library/Application Support/deepseek-hours", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            return directory.appendingPathComponent("menubar.lock").path
        } catch {
            return NSTemporaryDirectory() + "com.beyourahi.deepseek-hours.menubar.lock"
        }
    }

    static func acquire(path: String) -> LockAttempt {
        let fd = Darwin.open(path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
        guard fd >= 0 else {
            return .unavailable
        }
        if flock(fd, LOCK_EX | LOCK_NB) != 0 {
            let code = errno
            Darwin.close(fd)
            if code == EWOULDBLOCK || code == EAGAIN {
                return .contended
            }
            return .unavailable
        }
        return .acquired(SingleInstanceLock(fd: fd, path: path))
    }

    static func acquireWithFallback(primaryPath: String, fallbackPath: String) -> SingleInstanceLock? {
        switch acquire(path: primaryPath) {
        case .acquired(let lock):
            return lock
        case .contended:
            return nil
        case .unavailable:
            return acquireFallback(path: fallbackPath)
        }
    }

    private static func acquireFallback(path: String) -> SingleInstanceLock? {
        if case .acquired(let lock) = acquire(path: path) {
            return lock
        }
        return nil
    }

    static func acquireDefault() -> SingleInstanceLock? {
        return acquireWithFallback(
            primaryPath: defaultLockPath(),
            fallbackPath: NSTemporaryDirectory() + "com.beyourahi.deepseek-hours.menubar.lock"
        )
    }

    func release() {
        guard !released else {
            return
        }
        released = true
        _ = flock(fd, LOCK_UN)
        Darwin.close(fd)
    }
}

// MARK: - Launch at Login

struct LaunchAgentManager {
    static let label = "com.beyourahi.deepseek-hours.menubar"

    static func plistURL() -> URL {
        return FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/LaunchAgents/\(label).plist")
    }

    static func defaultProgramPath() -> String {
        let installed = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/deepseek-hours/deepseek-hours-menubar")
        if FileManager.default.isExecutableFile(atPath: installed.path) {
            return installed.path
        }
        if let executable = Bundle.main.executablePath, !executable.isEmpty {
            return executable
        }
        let argument = CommandLine.arguments.first ?? installed.path
        return URL(fileURLWithPath: argument).resolvingSymlinksInPath().path
    }

    static func plistDictionary(programPath: String) -> [String: Any] {
        return [
            "Label": label,
            "ProgramArguments": [programPath],
            "RunAtLoad": true,
            "KeepAlive": ["SuccessfulExit": false],
            "ProcessType": "Interactive"
        ]
    }

    static func plistData(programPath: String) throws -> Data {
        return try PropertyListSerialization.data(
            fromPropertyList: plistDictionary(programPath: programPath),
            format: .xml,
            options: 0
        )
    }

    static func isEnabled() -> Bool {
        return FileManager.default.fileExists(atPath: plistURL().path)
    }

    static func enable(programPath: String) throws {
        let url = plistURL()
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        let data = try plistData(programPath: programPath)
        try data.write(to: url, options: .atomic)
        _ = runLaunchctl(["enable", "gui/\(getuid())/\(label)"])
    }

    static func disable() throws {
        let url = plistURL()
        if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
        _ = runLaunchctl(["disable", "gui/\(getuid())/\(label)"])
    }

    @discardableResult
    static func runLaunchctl(_ arguments: [String]) -> Bool {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        process.arguments = arguments
        do {
            try process.run()
            process.waitUntilExit()
            return process.terminationStatus == 0
        } catch {
            return false
        }
    }
}

// MARK: - Preferences

func preferencesDefaults() -> UserDefaults {
    return UserDefaults(suiteName: preferencesSuite) ?? .standard
}

func storedPillMode(_ defaults: UserDefaults) -> PillDisplayMode {
    guard let raw = defaults.string(forKey: "pillDisplayMode"),
          let mode = PillDisplayMode(rawValue: raw) else {
        return .full
    }
    return mode
}

func storedLeadMinutes(_ defaults: UserDefaults) -> Int {
    let value = defaults.object(forKey: "peakLeadMinutes") as? Int ?? 0
    return [0, 5, 10, 15].contains(value) ? value : 0
}

func storedNotifyOffPeak(_ defaults: UserDefaults) -> Bool {
    return defaults.bool(forKey: "notifyOffPeakStart")
}

func storedTimeZoneIdentifier(_ defaults: UserDefaults) -> String? {
    guard let identifier = defaults.string(forKey: "timeZoneOverride"),
          TimeZone(identifier: identifier) != nil else {
        return nil
    }
    return identifier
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

// MARK: - Clock

func currentEpochMs() -> Int64 {
    return Int64((Date().timeIntervalSince1970 * 1000).rounded())
}

// MARK: - Self Test

var selfTestFailures = 0

func expect(_ condition: Bool, _ message: String) {
    if !condition {
        selfTestFailures += 1
        FileHandle.standardError.write(Data(("self-test: " + message + "\n").utf8))
    }
}

func instant(_ text: String) -> Int64 {
    return parseInstant(text) ?? 0
}

func verifyVectors(_ schedule: ScheduleConfig, label: String) {
    for vector in schedule.testVectors {
        let at = instant(vector.utc)
        let expectedNext = instant(vector.nextSwitch)
        let expectedPrev = instant(vector.prevSwitch)
        let expectedWindowStart = instant(vector.windowStart)
        expect(isPeak(at, schedule: schedule) == vector.isPeak, "\(label) \(vector.name) isPeak")
        let rate = vector.isPeak ? schedule.rates.peak : schedule.rates.offPeak
        expect(abs(rate.multiplier - vector.multiplier) < 1e-9, "\(label) \(vector.name) multiplier")
        expect(nextSwitch(at, schedule: schedule) == expectedNext, "\(label) \(vector.name) nextSwitch")
        let prev = prevSwitch(at, schedule: schedule)
        expect(prev == expectedPrev, "\(label) \(vector.name) prevSwitch")
        expect(prev == expectedWindowStart, "\(label) \(vector.name) windowStart")
        let progress = windowProgress(at, schedule: schedule)
        expect(abs(progress - vector.progress) <= 1e-5, "\(label) \(vector.name) progress")
    }
}

func loadSelfTestSchedule() -> ScheduleConfig? {
    let arguments = CommandLine.arguments
    if let index = arguments.firstIndex(of: "--schedule-json") {
        guard index + 1 < arguments.count else {
            FileHandle.standardError.write(Data("self-test: --schedule-json needs a path\n".utf8))
            return nil
        }
        let path = arguments[index + 1]
        do {
            let schedule = try loadSchedule(path: path)
            expect(schedule.testVectors.count == 13, "schedule.json carries 13 test vectors")
            return schedule
        } catch {
            FileHandle.standardError.write(Data("self-test: cannot load \(path): \(error)\n".utf8))
            return nil
        }
    }
    let defaultPath = "Scripts/deepseek-hours/schedule.json"
    if FileManager.default.fileExists(atPath: defaultPath) {
        do {
            let schedule = try loadSchedule(path: defaultPath)
            expect(schedule.testVectors.count == 13, "schedule.json carries 13 test vectors")
            return schedule
        } catch {
            FileHandle.standardError.write(Data("self-test: cannot load \(defaultPath): \(error)\n".utf8))
            return nil
        }
    }
    return builtinSchedule
}

func runSelfTest() -> Bool {
    selfTestFailures = 0
    guard let schedule = loadSelfTestSchedule() else {
        return false
    }
    if !schedule.testVectors.isEmpty && schedule.testVectors.count != 13 {
        expect(false, "schedule must carry 13 test vectors")
    }
    expect(schedule.version == 1, "schedule version")
    expect(schedule.timezone == "UTC", "schedule timezone")
    expect(schedule.weekdays == builtinSchedule.weekdays, "schedule.json weekdays match builtin")
    expect(schedule.peakWindowsUtc == builtinSchedule.peakWindowsUtc, "schedule.json windows match builtin")
    expect(schedule.rates == builtinSchedule.rates, "schedule.json rates match builtin")

    verifyVectors(schedule, label: "schedule.json")
    verifyVectors(builtinSchedule, label: "builtin")

    let utc = TimeZone(secondsFromGMT: 0)!
    let dhaka = TimeZone(identifier: "Asia/Dhaka")!
    let newYork = TimeZone(identifier: "America/New_York")!
    let santiago = TimeZone(identifier: "America/Santiago")!

    expect(formatClock(instant("2026-11-30T10:00:00Z"), timeZone: dhaka) == "4 PM", "4 PM clock")
    expect(formatClock(instant("2026-11-30T00:00:00Z"), timeZone: utc) == "12 AM", "midnight clock")
    expect(
        formatNextRate(false, instant("2026-11-30T10:00:00Z"), instant("2026-11-30T03:00:00Z"), timeZone: dhaka, schedule: schedule) == "1x at 4 PM",
        "explicit next off-peak rate"
    )
    expect(
        formatNextRate(true, instant("2026-12-01T01:00:00Z"), instant("2026-11-30T10:00:00Z"), timeZone: dhaka, schedule: schedule) == "2x at tomorrow 7 AM",
        "explicit next peak rate"
    )

    let springDay = daySchedule(instant("2026-03-08T17:00:00Z"), timeZone: newYork, schedule: schedule)
    expect(springDay.dayEndMs - springDay.dayStartMs == 23 * hourMs, "New York spring forward day is 23h")
    let fallDay = daySchedule(instant("2026-11-01T17:00:00Z"), timeZone: newYork, schedule: schedule)
    expect(fallDay.dayEndMs - fallDay.dayStartMs == 25 * hourMs, "New York fall back day is 25h")
    let santiagoDay = daySchedule(instant("2026-09-06T15:00:00Z"), timeZone: santiago, schedule: schedule)
    expect(santiagoDay.dayStartMs == instant("2026-09-06T04:00:00Z"), "Santiago starts the day at the first valid instant")
    expect(santiagoDay.dayEndMs - santiagoDay.dayStartMs == 23 * hourMs, "Santiago spring forward day is 23h")
    let santiagoMidnight = localParts(instant("2026-09-06T04:00:00Z"), timeZone: santiago)
    expect(santiagoMidnight.minute == 60, "Santiago midnight skips to 01:00")
    let springBefore = localParts(instant("2026-03-08T17:00:00Z"), timeZone: newYork)
    let springAfter = localParts(instant("2026-03-09T16:00:00Z"), timeZone: newYork)
    expect(dayDifference(springAfter, springBefore) == 1, "spring forward dayDiff")
    let fallBefore = localParts(instant("2026-11-01T15:00:00Z"), timeZone: newYork)
    let fallAfter = localParts(instant("2026-11-02T15:00:00Z"), timeZone: newYork)
    expect(dayDifference(fallAfter, fallBefore) == 1, "fall back dayDiff")

    expect(formatDuration(0) == "0m", "zero duration")
    expect(formatDuration(1_000) == "1m", "minimum positive duration")
    expect(formatDuration(45 * minuteMs) == "45m", "minute duration")
    expect(formatDuration(3 * hourMs) == "3h", "hour duration")
    expect(formatDuration(3 * hourMs + 24 * minuteMs) == "3h 24m", "hour minute duration")
    expect(formatDuration(24 * hourMs) == "1d", "24h is one day")
    expect(formatDuration(48 * hourMs) == "2d", "48h is two days")
    expect(formatDuration(63 * hourMs) == "2d 15h", "63h is two days fifteen hours")
    expect(formatDuration(24 * hourMs + minuteMs) == "1d", "day rounding matches schedule.js")
    expect(formatDuration(25 * hourMs) == "1d 1h", "day plus hour duration")
    expect(spokenDuration(0) == "0 minutes", "spoken zero")
    expect(spokenDuration(1_000) == "1 minute", "spoken single minute")
    expect(spokenDuration(45 * minuteMs) == "45 minutes", "spoken minutes")
    expect(spokenDuration(3 * hourMs) == "3 hours", "spoken hours")
    expect(spokenDuration(3 * hourMs + 24 * minuteMs) == "3 hours 24 minutes", "spoken hours minutes")
    expect(spokenDuration(48 * hourMs) == "2 days", "spoken days")
    expect(spokenDuration(63 * hourMs) == "2 days 15 hours", "spoken days hours")

    let eightyMinutes = 80 * minuteMs
    expect(pillText(remainingMs: eightyMinutes, peak: true, mode: .full, schedule: schedule) == "2x 1h 20m", "full peak pill")
    expect(pillText(remainingMs: eightyMinutes, peak: true, mode: .timeOnly, schedule: schedule) == "1h 20m", "time only peak pill")
    expect(pillText(remainingMs: eightyMinutes, peak: true, mode: .compact, schedule: schedule) == "2x", "compact peak pill")
    expect(pillText(remainingMs: 63 * hourMs, peak: false, mode: .full, schedule: schedule) == "1x 2d 15h", "full off-peak day pill")
    expect(pillText(remainingMs: 63 * hourMs, peak: false, mode: .timeOnly, schedule: schedule) == "2d 15h", "time only day pill")
    expect(pillText(remainingMs: 63 * hourMs, peak: false, mode: .compact, schedule: schedule) == "1x", "compact off-peak pill")
    expect(PillDisplayMode.allCases.count == 3, "three display modes")
    for mode in PillDisplayMode.allCases {
        expect(!mode.title.isEmpty, "display mode has a title")
    }

    let minuteNow = instant("2026-11-30T02:30:20.000Z")
    let minuteSwitch = instant("2026-11-30T04:00:00.000Z")
    expect(
        nextPillUpdateMs(nowMs: minuteNow, nextSwitchMs: minuteSwitch, mode: .full) == instant("2026-11-30T02:31:00.000Z"),
        "full mode aligns to the next minute"
    )
    expect(
        nextPillUpdateMs(nowMs: minuteNow, nextSwitchMs: minuteSwitch, mode: .timeOnly) == instant("2026-11-30T02:31:00.000Z"),
        "time only mode aligns to the next minute"
    )
    expect(
        nextPillUpdateMs(nowMs: minuteNow, nextSwitchMs: minuteSwitch, mode: .compact) == minuteSwitch,
        "compact mode aligns to the switch"
    )
    let hourNow = instant("2026-12-04T10:30:20.000Z")
    let hourSwitch = instant("2026-12-07T01:00:00.000Z")
    expect(
        nextPillUpdateMs(nowMs: hourNow, nextSwitchMs: hourSwitch, mode: .full) == instant("2026-12-04T11:01:00.000Z"),
        "day-plus mode aligns to the minute the displayed hour changes"
    )
    let dayBoundaryNow = instant("2026-12-04T01:00:00.000Z")
    expect(
        nextPillUpdateMs(nowMs: dayBoundaryNow, nextSwitchMs: hourSwitch, mode: .full) == instant("2026-12-04T01:01:00.000Z"),
        "exactly 24h left still changes one minute later"
    )

    let alertNow = instant("2026-11-30T00:00:00.000Z")
    let events = nextAlertSchedule(nowMs: alertNow, schedule: schedule, peakLeadMinutes: 10, notifyOffPeakStart: true)
    let peakEvents = events.filter { $0.kind == .peakStart }
    let offPeakEvents = events.filter { $0.kind == .offPeakStart }
    expect(peakEvents.count == 2, "two upcoming pre-peak alerts")
    expect(offPeakEvents.count == 2, "two upcoming off-peak alerts")
    if let firstPeak = peakEvents.first {
        expect(firstPeak.fireMs == instant("2026-11-30T00:50:00.000Z"), "pre-peak alert fires ten minutes early")
        expect(firstPeak.key == "peak-start-\(instant("2026-11-30T01:00:00.000Z"))", "pre-peak alert key is per transition")
    }
    let noEvents = nextAlertSchedule(nowMs: alertNow, schedule: schedule, peakLeadMinutes: 0, notifyOffPeakStart: false)
    expect(noEvents.isEmpty, "alerts off schedules nothing")
    if let firstPeak = peakEvents.first {
        expect(alertIsFresh(firstPeak, nowMs: instant("2026-11-30T00:50:04.000Z")), "fresh pre-peak alert")
        expect(!alertIsFresh(firstPeak, nowMs: instant("2026-11-30T01:10:06.000Z")), "stale pre-peak alert")
    }
    if let firstOffPeak = offPeakEvents.first {
        expect(alertIsFresh(firstOffPeak, nowMs: firstOffPeak.fireMs + 30_000), "fresh off-peak alert")
        expect(!alertIsFresh(firstOffPeak, nowMs: firstOffPeak.fireMs + 90_000), "stale off-peak alert")
    }

    let arguments = notificationArguments(title: "Title", subtitle: "Subtitle", body: "Body")
    expect(arguments.count == 6, "notification argv length")
    expect(arguments[0] == "/usr/bin/osascript", "notification argv uses osascript")
    expect(arguments[1] == "-e", "notification argv passes a script")
    expect(arguments[2] == alertScript, "notification script is constant")
    expect(arguments[2].contains("on run argv"), "notification script reads argv")
    expect(arguments[2].contains("item 1 of argv"), "notification title comes from argv")
    expect(arguments[2].contains("item 2 of argv"), "notification subtitle comes from argv")
    expect(arguments[2].contains("item 3 of argv"), "notification body comes from argv")
    expect(arguments[3] == "Title" && arguments[4] == "Subtitle" && arguments[5] == "Body", "notification values are separate argv entries")
    let hostile = "\" & (do " + "shell script \"touch /tmp/deepseek-hours-pwned\") & \""
    let hostileArguments = notificationArguments(title: hostile, subtitle: "s", body: "b")
    expect(hostileArguments[2] == alertScript, "hostile title never reaches the script")
    expect(hostileArguments[3] == hostile, "hostile title stays one argv entry")
    expect(!hostileArguments[2].contains("do " + "shell script"), "script has no shell interpolation")

    do {
        let data = try LaunchAgentManager.plistData(programPath: "/tmp/deepseek-hours-menubar")
        let parsed = try PropertyListSerialization.propertyList(from: data, options: [], format: nil)
        if let dictionary = parsed as? [String: Any] {
            expect(dictionary["Label"] as? String == LaunchAgentManager.label, "plist label")
            let programArguments = dictionary["ProgramArguments"] as? [String]
            expect(programArguments == ["/tmp/deepseek-hours-menubar"], "plist program arguments")
            expect(dictionary["RunAtLoad"] as? Bool == true, "plist run at load")
            let keepAlive = dictionary["KeepAlive"] as? [String: Any]
            expect(keepAlive?["SuccessfulExit"] as? Bool == false, "plist keep alive only on failure")
            expect(dictionary["ProcessType"] as? String == "Interactive", "plist process type")
        } else {
            expect(false, "plist parses as a dictionary")
        }
        expect(String(data: data, encoding: .utf8)?.contains("<plist version=\"1.0\">") == true, "plist is XML")
    } catch {
        expect(false, "plist serialization failed: \(error)")
    }

    let lockPath = NSTemporaryDirectory() + "deepseek-hours-self-test-\(UUID().uuidString).lock"
    if case .acquired(let first) = SingleInstanceLock.acquire(path: lockPath) {
        if case .contended = SingleInstanceLock.acquire(path: lockPath) {
            expect(true, "second lock is refused")
        } else {
            expect(false, "second lock is refused")
        }
        first.release()
        if case .acquired(let second) = SingleInstanceLock.acquire(path: lockPath) {
            second.release()
            expect(true, "released lock can be reacquired")
        } else {
            expect(false, "released lock can be reacquired")
        }
    } else {
        expect(false, "temp lock acquired")
    }
    _ = try? FileManager.default.removeItem(atPath: lockPath)

    let primaryPath = NSTemporaryDirectory() + "deepseek-hours-self-test-primary-\(UUID().uuidString).lock"
    let fallbackPath = NSTemporaryDirectory() + "deepseek-hours-self-test-fallback-\(UUID().uuidString).lock"
    if case .acquired(let primary) = SingleInstanceLock.acquire(path: primaryPath) {
        expect(
            SingleInstanceLock.acquireWithFallback(primaryPath: primaryPath, fallbackPath: fallbackPath) == nil,
            "contended primary does not fall back"
        )
        if case .acquired(let fallbackProbe) = SingleInstanceLock.acquire(path: fallbackPath) {
            fallbackProbe.release()
            expect(true, "fallback stays free while the primary is contended")
        } else {
            expect(false, "fallback stays free while the primary is contended")
        }
        primary.release()
    } else {
        expect(false, "primary lock acquired for the fallback test")
    }
    let missingDirectory = NSTemporaryDirectory() + "deepseek-hours-missing-\(UUID().uuidString)/menubar.lock"
    if case .unavailable = SingleInstanceLock.acquire(path: missingDirectory) {
        expect(true, "an unopenable primary lock path is unavailable")
    } else {
        expect(false, "an unopenable primary lock path is unavailable")
    }
    let recoverPath = NSTemporaryDirectory() + "deepseek-hours-self-test-recover-\(UUID().uuidString).lock"
    if let recovered = SingleInstanceLock.acquireWithFallback(primaryPath: missingDirectory, fallbackPath: recoverPath) {
        recovered.release()
        expect(true, "unavailable primary falls back")
    } else {
        expect(false, "unavailable primary falls back")
    }
    _ = try? FileManager.default.removeItem(atPath: primaryPath)
    _ = try? FileManager.default.removeItem(atPath: fallbackPath)
    _ = try? FileManager.default.removeItem(atPath: recoverPath)

    expect(hexString(pillColor(peak: true)) == peakPillHex, "peak pill colour")
    expect(hexString(pillColor(peak: false)) == offPeakPillHex, "off-peak pill colour")
    for hex in [peakPillHex, offPeakPillHex] {
        expect(contrastRatio(NSColor.white, color(hex: hex)) >= 4.5, "white text on \(hex) contrast")
    }

    if selfTestFailures == 0 {
        FileHandle.standardError.write(Data("self-test: all cases passed\n".utf8))
    }
    return selfTestFailures == 0
}

// MARK: - Menu bar app

struct PillRenderKey: Equatable {
    let text: String
    let peak: Bool
    let mode: PillDisplayMode
}

final class AppController: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let statusItem: NSStatusItem
    private let menu = NSMenu()
    private let defaults: UserDefaults
    private var timer: Timer?
    private var pillRenderKey: PillRenderKey?
    private var lastNotifiedKey: String?
    private var isMenuOpen = false
    private var menuRefreshPending = false

    private let schedule = builtinSchedule

    override init() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        defaults = preferencesDefaults()
        super.init()
        configureMenu()
        refresh()
        scheduleTimer()
        observeSystemChanges()
    }

    private var mode: PillDisplayMode {
        return storedPillMode(defaults)
    }

    private var timeZone: TimeZone {
        if let identifier = storedTimeZoneIdentifier(defaults), let zone = TimeZone(identifier: identifier) {
            return zone
        }
        return TimeZone.autoupdatingCurrent
    }

    private var leadMinutes: Int {
        return storedLeadMinutes(defaults)
    }

    private var notifyOffPeak: Bool {
        return storedNotifyOffPeak(defaults)
    }

    private func configureMenu() {
        menu.autoenablesItems = false
        menu.delegate = self
        statusItem.menu = menu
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

    private func refresh() {
        let now = currentEpochMs()
        let peak = isPeak(now, schedule: schedule)
        let next = nextSwitch(now, schedule: schedule)
        let remaining = next - now
        let nextPeak = isPeak(next, schedule: schedule)
        let zone = timeZone
        let displayMode = mode
        let rate = peak ? schedule.rates.peak : schedule.rates.offPeak
        let text = pillText(remainingMs: remaining, peak: peak, mode: displayMode, schedule: schedule)
        let key = PillRenderKey(text: text, peak: peak, mode: displayMode)
        if pillRenderKey != key, let button = statusItem.button {
            button.image = pillImage(text: text, color: pillColor(peak: peak))
            button.imagePosition = .imageOnly
            pillRenderKey = key
        }
        if let button = statusItem.button {
            let nextRate = formatNextRate(nextPeak, next, now, timeZone: zone, schedule: schedule)
            // Examples: "Peak 2x · 1x at 4 PM" and "Off-Peak 1x · 2x at tomorrow 7 AM".
            button.toolTip = "\(rate.label) \(rate.short) · \(nextRate)"
            button.setAccessibilityLabel(
                "DeepSeek \(rate.label) \(rate.short), \(spokenDuration(remaining)) remaining, next \(nextRate)"
            )
        }
        if isMenuOpen {
            menuRefreshPending = true
        } else {
            rebuildMenu(now: now, peak: peak, next: next, nextPeak: nextPeak, zone: zone)
        }
    }

    private func rebuildMenu(now: Int64, peak: Bool, next: Int64, nextPeak: Bool, zone: TimeZone) {
        menu.removeAllItems()
        let rate = peak ? schedule.rates.peak : schedule.rates.offPeak

        let statusLine = NSMenuItem(title: "\(rate.label) \(rate.short)", action: nil, keyEquivalent: "")
        statusLine.isEnabled = false
        menu.addItem(statusLine)

        let nextRateLine = NSMenuItem(
            // Example: "Changes: 1x at 4 PM".
            title: "Changes: \(formatNextRate(nextPeak, next, now, timeZone: zone, schedule: schedule))",
            action: nil,
            keyEquivalent: ""
        )
        nextRateLine.isEnabled = false
        menu.addItem(nextRateLine)
        menu.addItem(NSMenuItem.separator())

        let day = daySchedule(now, timeZone: zone, schedule: schedule)
        let header = NSMenuItem(
            title: "Today \(day.month)/\(day.day) · \(zone.identifier)",
            action: nil,
            keyEquivalent: ""
        )
        header.isEnabled = false
        menu.addItem(header)

        if day.segments.count == 1 && !day.segments[0].peak {
            let segment = day.segments[0]
            let marker = segment.active ? "● " : "  "
            let row = NSMenuItem(
                title: "\(marker)All day · \(schedule.rates.offPeak.label) \(schedule.rates.offPeak.short)",
                action: nil,
                keyEquivalent: ""
            )
            row.isEnabled = false
            menu.addItem(row)
        } else {
            for segment in day.segments {
                let segmentRate = segment.peak ? schedule.rates.peak : schedule.rates.offPeak
                let marker = segment.active ? "● " : "  "
                let title = "\(marker)\(formatClock(segment.startMs, timeZone: zone)) – \(formatClock(segment.endMs, timeZone: zone)) · \(segmentRate.label) \(segmentRate.short)"
                let row = NSMenuItem(title: title, action: nil, keyEquivalent: "")
                row.isEnabled = false
                menu.addItem(row)
            }
        }
        menu.addItem(NSMenuItem.separator())

        for transition in upcomingTransitions(now, count: 3, schedule: schedule) {
            let transitionRate = transition.peak ? schedule.rates.peak : schedule.rates.offPeak
            let title = "Next: \(transitionRate.label) \(transitionRate.short) at \(formatSwitch(transition.atMs, now, timeZone: zone))"
            let row = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            row.isEnabled = false
            menu.addItem(row)
        }
        menu.addItem(NSMenuItem.separator())

        let displayItem = NSMenuItem(title: "Display Mode", action: nil, keyEquivalent: "")
        displayItem.isEnabled = true
        let displayMenu = NSMenu(title: "Display Mode")
        for candidate in PillDisplayMode.allCases {
            let item = NSMenuItem(
                title: candidate.title,
                action: #selector(selectDisplayMode(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = candidate.rawValue
            item.state = candidate == mode ? .on : .off
            displayMenu.addItem(item)
        }
        displayItem.submenu = displayMenu
        menu.addItem(displayItem)

        let timeZoneItem = NSMenuItem(title: "Time Zone", action: nil, keyEquivalent: "")
        timeZoneItem.isEnabled = true
        let timeZoneMenu = NSMenu(title: "Time Zone")
        let selectedIdentifier = storedTimeZoneIdentifier(defaults)
        let autoItem = NSMenuItem(
            title: "System (Auto) · \(TimeZone.autoupdatingCurrent.identifier)",
            action: #selector(selectTimeZone(_:)),
            keyEquivalent: ""
        )
        autoItem.target = self
        autoItem.representedObject = nil
        autoItem.state = selectedIdentifier == nil ? .on : .off
        timeZoneMenu.addItem(autoItem)
        var identifiers = timeZoneChoices
        if let selectedIdentifier, !identifiers.contains(selectedIdentifier) {
            identifiers.insert(selectedIdentifier, at: 0)
        }
        for identifier in identifiers {
            let item = NSMenuItem(
                title: identifier,
                action: #selector(selectTimeZone(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = identifier
            item.state = selectedIdentifier == identifier ? .on : .off
            timeZoneMenu.addItem(item)
        }
        timeZoneItem.submenu = timeZoneMenu
        menu.addItem(timeZoneItem)

        let alertsItem = NSMenuItem(title: "Alerts", action: nil, keyEquivalent: "")
        alertsItem.isEnabled = true
        let alertsMenu = NSMenu(title: "Alerts")
        let offItem = NSMenuItem(title: "Off", action: #selector(selectLeadMinutes(_:)), keyEquivalent: "")
        offItem.target = self
        offItem.tag = 0
        offItem.state = leadMinutes == 0 ? .on : .off
        alertsMenu.addItem(offItem)
        for minutes in [5, 10, 15] {
            let item = NSMenuItem(
                title: "\(minutes) min before Peak",
                action: #selector(selectLeadMinutes(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.tag = minutes
            item.state = leadMinutes == minutes ? .on : .off
            alertsMenu.addItem(item)
        }
        alertsMenu.addItem(NSMenuItem.separator())
        let offPeakItem = NSMenuItem(
            title: "Notify on Off-Peak start",
            action: #selector(toggleNotifyOffPeak(_:)),
            keyEquivalent: ""
        )
        offPeakItem.target = self
        offPeakItem.state = notifyOffPeak ? .on : .off
        alertsMenu.addItem(offPeakItem)
        alertsItem.submenu = alertsMenu
        menu.addItem(alertsItem)

        let launchItem = NSMenuItem(
            title: "Launch at Login",
            action: #selector(toggleLaunchAtLogin(_:)),
            keyEquivalent: ""
        )
        launchItem.target = self
        launchItem.state = LaunchAgentManager.isEnabled() ? .on : .off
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

    private func scheduleTimer() {
        timer?.invalidate()
        let now = currentEpochMs()
        let next = nextSwitch(now, schedule: schedule)
        var fireAt = nextPillUpdateMs(nowMs: now, nextSwitchMs: next, mode: mode)
        let events = nextAlertSchedule(
            nowMs: now,
            schedule: schedule,
            peakLeadMinutes: leadMinutes,
            notifyOffPeakStart: notifyOffPeak
        )
        for event in events where event.fireMs > now && event.fireMs < fireAt {
            fireAt = event.fireMs
        }
        let delay = max(0.05, Double(fireAt - now) / 1000)
        let oneShot = Timer(timeInterval: delay, repeats: false) { [weak self] _ in
            guard let self else {
                return
            }
            self.tick()
        }
        oneShot.tolerance = 0
        RunLoop.main.add(oneShot, forMode: .common)
        timer = oneShot
    }

    private func tick() {
        let now = currentEpochMs()
        deliverDueAlerts(now: now)
        refresh()
        scheduleTimer()
    }

    private func deliverDueAlerts(now: Int64) {
        let events = nextAlertSchedule(
            nowMs: now,
            schedule: schedule,
            peakLeadMinutes: leadMinutes,
            notifyOffPeakStart: notifyOffPeak
        )
        for event in events {
            guard event.key != lastNotifiedKey, alertIsFresh(event, nowMs: now) else {
                continue
            }
            lastNotifiedKey = event.key
            let title = event.title
            let subtitle = event.subtitle
            let body = event.body
            Task {
                await deliverNotification(title: title, subtitle: subtitle, body: body)
            }
        }
    }

    @objc private func refreshFromMenu() {
        refresh()
        scheduleTimer()
    }

    @objc private func quitFromMenu() {
        NSApp.terminate(nil)
    }

    @objc private func selectDisplayMode(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String,
              let mode = PillDisplayMode(rawValue: raw) else {
            return
        }
        defaults.set(mode.rawValue, forKey: "pillDisplayMode")
        refresh()
        scheduleTimer()
    }

    @objc private func selectTimeZone(_ sender: NSMenuItem) {
        if let identifier = sender.representedObject as? String, TimeZone(identifier: identifier) != nil {
            defaults.set(identifier, forKey: "timeZoneOverride")
        } else {
            defaults.removeObject(forKey: "timeZoneOverride")
        }
        refresh()
        scheduleTimer()
    }

    @objc private func selectLeadMinutes(_ sender: NSMenuItem) {
        let minutes = sender.tag
        defaults.set(minutes, forKey: "peakLeadMinutes")
        refresh()
        scheduleTimer()
    }

    @objc private func toggleNotifyOffPeak(_ sender: NSMenuItem) {
        defaults.set(!notifyOffPeak, forKey: "notifyOffPeakStart")
        refresh()
        scheduleTimer()
    }

    @objc private func toggleLaunchAtLogin(_ sender: NSMenuItem) {
        do {
            if LaunchAgentManager.isEnabled() {
                try LaunchAgentManager.disable()
            } else {
                try LaunchAgentManager.enable(programPath: LaunchAgentManager.defaultProgramPath())
            }
        } catch {
            NSSound.beep()
        }
        refresh()
    }

    @objc private func systemChanged() {
        let now = currentEpochMs()
        deliverDueAlerts(now: now)
        refresh()
        scheduleTimer()
    }

    func menuWillOpen(_ menu: NSMenu) {
        isMenuOpen = true
    }

    func menuDidClose(_ menu: NSMenu) {
        isMenuOpen = false
        guard menuRefreshPending else {
            return
        }
        menuRefreshPending = false
        let now = currentEpochMs()
        let peak = isPeak(now, schedule: schedule)
        let next = nextSwitch(now, schedule: schedule)
        rebuildMenu(now: now, peak: peak, next: next, nextPeak: isPeak(next, schedule: schedule), zone: timeZone)
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        refresh()
    }
}

// MARK: - Entry point

let isSelfTest = CommandLine.arguments.contains("--self-test")

if isSelfTest {
    exit(runSelfTest() ? 0 : 1)
}

let instanceLock = SingleInstanceLock.acquireDefault()
if instanceLock == nil {
    FileHandle.standardError.write(Data("deepseek-hours: another menu bar instance is running\n".utf8))
    exit(0)
}

let application = NSApplication.shared
application.setActivationPolicy(.accessory)
let controller = AppController()
application.delegate = controller
application.run()
