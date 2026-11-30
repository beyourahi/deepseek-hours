// DeepSeek Hours menu bar companion.
//
// A single-file AppKit app that mirrors Scripts/deepseek-hours/lib/schedule.js.
// Dhaka is a fixed UTC+6 zone, so every instant is shifted by a constant and
// read with a UTC Gregorian calendar. Nothing consults the system time zone.
//
// The binary also carries `--self-test`, which runs the schedule table without
// touching NSApplication and exits 0 only when every case matches.

import AppKit
import Foundation

// MARK: - Schedule

let dhakaOffsetSeconds: Int = 6 * 3600
let dhakaOffsetMs: Int64 = Int64(dhakaOffsetSeconds) * 1000
let dayMs: Int64 = 86_400_000

let peakWindows: [Range<Int>] = [420..<600, 720..<960]
let peakBoundaries: [Int] = [420, 600, 720, 960]

struct DhakaParts {
    let dow: Int
    let minute: Int
    let dayStartMs: Int64
}

func dhakaParts(_ ms: Int64) -> DhakaParts {
    let shifted = ms + dhakaOffsetMs
    let shiftedDay = shifted >= 0 ? shifted / dayMs : (shifted - dayMs + 1) / dayMs
    let dayStartMs = shiftedDay * dayMs - dhakaOffsetMs
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0)!
    let date = Date(timeIntervalSince1970: Double(shifted) / 1000)
    let components = calendar.dateComponents([.weekday, .hour, .minute], from: date)
    let weekday = components.weekday ?? 1
    let hour = components.hour ?? 0
    let minute = components.minute ?? 0
    return DhakaParts(dow: weekday - 1, minute: hour * 60 + minute, dayStartMs: dayStartMs)
}

func isPeak(_ ms: Int64) -> Bool {
    let parts = dhakaParts(ms)
    guard parts.dow >= 1 && parts.dow <= 5 else {
        return false
    }
    for window in peakWindows where window.contains(parts.minute) {
        return true
    }
    return false
}

func nextSwitch(_ ms: Int64) -> Int64 {
    let parts = dhakaParts(ms)
    for dayOffset in 0...7 {
        let dow = (parts.dow + dayOffset) % 7
        if dow < 1 || dow > 5 {
            continue
        }
        let dayStartMs = parts.dayStartMs + Int64(dayOffset) * dayMs
        for boundary in peakBoundaries {
            let candidate = dayStartMs + Int64(boundary) * 60_000
            if candidate > ms {
                return candidate
            }
        }
    }
    preconditionFailure("deepseek-hours: no next switch found")
}

func formatClock(_ ms: Int64) -> String {
    let parts = dhakaParts(ms)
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

func formatSwitch(_ nextMs: Int64, _ nowMs: Int64) -> String {
    let next = dhakaParts(nextMs)
    let now = dhakaParts(nowMs)
    let clock = formatClock(nextMs)
    let dayDiff = Int(((next.dayStartMs - now.dayStartMs) / dayMs))
    let night = next.minute / 60 >= 18
    if dayDiff <= 0 {
        return night ? "tonight \(clock)" : clock
    }
    if dayDiff == 1 {
        return night ? "tomorrow night \(clock)" : "tomorrow \(clock)"
    }
    if dayDiff == 2 {
        return "day after tomorrow \(clock)"
    }
    let names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    return "\(names[next.dow]) \(clock)"
}

func pillText(_ remainingMs: Int64) -> String {
    let minutes = max(1, Int((Double(remainingMs) / 60_000).rounded(.up)))
    if minutes < 60 {
        return "\(minutes)m"
    }
    let hours = minutes / 60
    let rest = minutes % 60
    if rest == 0 {
        return "\(hours)h"
    }
    return "\(hours)h \(rest)m"
}

func spokenDuration(_ remainingMs: Int64) -> String {
    let minutes = max(1, Int((Double(remainingMs) / 60_000).rounded(.up)))
    if minutes < 60 {
        return "\(minutes) \(minutes == 1 ? "minute" : "minutes")"
    }
    let hours = minutes / 60
    let rest = minutes % 60
    var text = "\(hours) \(hours == 1 ? "hour" : "hours")"
    if rest > 0 {
        text += " \(rest) \(rest == 1 ? "minute" : "minutes")"
    }
    return text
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

// MARK: - Clock

func currentEpochMs() -> Int64 {
    return Int64((Date().timeIntervalSince1970 * 1000).rounded())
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
    let plain = ISO8601DateFormatter()
    plain.formatOptions = [.withInternetDateTime]
    let fractional = ISO8601DateFormatter()
    fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = fractional.date(from: text) ?? plain.date(from: text) {
        return Int64((date.timeIntervalSince1970 * 1000).rounded())
    }
    return 0
}

struct SwitchCase {
    let name: String
    let at: String
    let peak: Bool
    let next: String
}

func runSelfTest() -> Bool {
    let switchCases: [SwitchCase] = [
        SwitchCase(name: "Mon 06:59:59.999", at: "2026-11-30T00:59:59.999Z", peak: false, next: "2026-11-30T01:00:00Z"),
        SwitchCase(name: "Mon 07:00", at: "2026-11-30T01:00:00Z", peak: true, next: "2026-11-30T04:00:00Z"),
        SwitchCase(name: "Mon 09:59", at: "2026-11-30T03:59:00Z", peak: true, next: "2026-11-30T04:00:00Z"),
        SwitchCase(name: "Mon 10:00", at: "2026-11-30T04:00:00Z", peak: false, next: "2026-11-30T06:00:00Z"),
        SwitchCase(name: "Mon 12:00", at: "2026-11-30T06:00:00Z", peak: true, next: "2026-11-30T10:00:00Z"),
        SwitchCase(name: "Mon 16:00", at: "2026-11-30T10:00:00Z", peak: false, next: "2026-12-01T01:00:00Z"),
        SwitchCase(name: "Fri 16:00", at: "2026-12-04T10:00:00Z", peak: false, next: "2026-12-07T01:00:00Z"),
        SwitchCase(name: "Sat 12:00", at: "2026-12-05T06:00:00Z", peak: false, next: "2026-12-07T01:00:00Z"),
        SwitchCase(name: "Sun 23:59", at: "2026-12-06T17:59:00Z", peak: false, next: "2026-12-07T01:00:00Z")
    ]

    for testCase in switchCases {
        let at = instant(testCase.at)
        expect(isPeak(at) == testCase.peak, "\(testCase.name) peak state")
        expect(nextSwitch(at) == instant(testCase.next), "\(testCase.name) next switch")
    }

    let pillCases: [(ms: Int64, expected: String)] = [
        (1_000, "1m"),
        (0, "1m"),
        (45 * 60_000, "45m"),
        (3 * 3_600_000, "3h"),
        ((3 * 3_600_000) + (24 * 60_000), "3h 24m"),
        (63 * 3_600_000, "63h")
    ]
    for pillCase in pillCases {
        let text = pillText(pillCase.ms)
        expect(text == pillCase.expected, "pillText(\(pillCase.ms)) gave \(text)")
    }

    expect(formatSwitch(instant("2026-12-01T01:00:00Z"), instant("2026-11-30T10:00:00Z")) == "tomorrow 7 AM",
           "Mon 16:00 phrase")
    expect(formatSwitch(instant("2026-12-07T01:00:00Z"), instant("2026-12-04T10:00:00Z")) == "Mon 7 AM",
           "Fri 16:00 phrase")
    let fridayRemaining = instant("2026-12-07T01:00:00Z") - instant("2026-12-04T10:00:00Z")
    expect(pillText(fridayRemaining) == "63h", "Fri 16:00 pill shows 63h")
    expect(formatSwitch(instant("2026-11-30T04:00:00Z"), instant("2026-11-30T01:00:00Z")) == "10 AM",
           "same day phrase")
    expect(formatSwitch(instant("2026-11-30T06:00:00Z"), instant("2026-11-30T04:00:00Z")) == "12 PM",
           "noon phrase")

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

final class AppController: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let statusItem: NSStatusItem
    private let menu = NSMenu()
    private let statusLine = NSMenuItem(title: "Off-Peak 1x", action: nil, keyEquivalent: "")
    private let upcomingLine = NSMenuItem(title: "Changes 7 AM", action: nil, keyEquivalent: "")
    private var minuteTimer: Timer?
    private var switchTimer: Timer?

    override init() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        super.init()
        configureMenu()
        refresh()
        scheduleTimers()
        observeSystemChanges()
    }

    private func configureMenu() {
        menu.autoenablesItems = false
        statusLine.isEnabled = false
        upcomingLine.isEnabled = false
        menu.addItem(statusLine)
        menu.addItem(upcomingLine)
        menu.addItem(NSMenuItem.separator())
        let refreshItem = NSMenuItem(title: "Refresh", action: #selector(refreshFromMenu), keyEquivalent: "r")
        refreshItem.target = self
        refreshItem.isEnabled = true
        menu.addItem(refreshItem)
        let quitItem = NSMenuItem(title: "Quit", action: #selector(quitFromMenu), keyEquivalent: "q")
        quitItem.target = self
        quitItem.isEnabled = true
        menu.addItem(quitItem)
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
        let peak = isPeak(now)
        let next = nextSwitch(now)
        let remaining = next - now
        if let button = statusItem.button {
            button.image = pillImage(text: pillText(remaining), color: pillColor(peak: peak))
            button.imagePosition = .imageOnly
            let label = peak ? "Peak" : "Off-Peak"
            button.setAccessibilityLabel("DeepSeek \(label), \(spokenDuration(remaining)) left")
        }
        statusLine.title = peak ? "Peak 2x" : "Off-Peak 1x"
        upcomingLine.title = "Changes " + formatSwitch(next, now)
    }

    private func scheduleTimers() {
        minuteTimer?.invalidate()
        let minute = Timer(timeInterval: 60, repeats: true) { [weak self] _ in
            self?.refresh()
        }
        minute.tolerance = 5
        RunLoop.main.add(minute, forMode: .common)
        minuteTimer = minute

        switchTimer?.invalidate()
        let now = currentEpochMs()
        let fireAt = nextSwitch(now) + 50
        let delay = max(0.05, Double(fireAt - now) / 1000)
        let oneShot = Timer(timeInterval: delay, repeats: false) { [weak self] _ in
            guard let self else {
                return
            }
            self.refresh()
            self.scheduleTimers()
        }
        oneShot.tolerance = 0
        RunLoop.main.add(oneShot, forMode: .common)
        switchTimer = oneShot
    }

    @objc private func refreshFromMenu() {
        refresh()
    }

    @objc private func quitFromMenu() {
        NSApp.terminate(nil)
    }

    @objc private func systemChanged() {
        refresh()
        scheduleTimers()
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        refresh()
    }
}

// MARK: - Entry point

if CommandLine.arguments.contains("--self-test") {
    exit(runSelfTest() ? 0 : 1)
}

let application = NSApplication.shared
application.setActivationPolicy(.accessory)
let controller = AppController()
application.delegate = controller
application.run()
