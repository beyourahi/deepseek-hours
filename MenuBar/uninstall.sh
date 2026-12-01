#!/bin/sh
# Remove the DeepSeek Hours menu bar companion and its per-user LaunchAgent.
# Safe to run when nothing is installed.
set -eu

LABEL=com.beyourahi.deepseek-hours.menubar
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$PLIST"
rm -rf "$HOME/Library/Application Support/deepseek-hours"
defaults delete "$LABEL" 2>/dev/null || true
