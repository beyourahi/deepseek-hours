#!/bin/sh
# Build, self-test, and install the DeepSeek Hours menu bar companion as a
# per-user LaunchAgent. Re-running this script replaces the running copy.
set -eu

LABEL=com.beyourahi.deepseek-hours.menubar
ROOT=$(cd "$(dirname "$0")/.." && pwd)
BIN_DIR="$HOME/Library/Application Support/deepseek-hours"
BIN="$BIN_DIR/deepseek-hours-menubar"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "deepseek-hours: the menu bar app needs macOS" >&2
  exit 1
fi

if [ ! -x /usr/bin/swiftc ]; then
  echo "deepseek-hours: install the Xcode Command Line Tools to get /usr/bin/swiftc" >&2
  exit 1
fi

cd "$ROOT"
npm run menubar:build
"$ROOT/artifacts/menubar/deepseek-hours-menubar" --self-test --schedule-json "$ROOT/Scripts/deepseek-hours/schedule.json"

mkdir -p "$BIN_DIR" "$HOME/Library/LaunchAgents"
install -m 755 "$ROOT/artifacts/menubar/deepseek-hours-menubar" "$BIN"

sed "s|__PROGRAM__|$BIN|" > "$PLIST" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.beyourahi.deepseek-hours.menubar</string>
  <key>ProgramArguments</key>
  <array>
    <string>__PROGRAM__</string>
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
PLIST

plutil -lint "$PLIST"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl enable "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
