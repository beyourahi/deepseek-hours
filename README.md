# DeepSeek Hours

Track DeepSeek peak and off-peak billing hours in Dhaka time from one small Home Screen widget.

The widget shows the current rate, a countdown to the next change, and the next change in plain
words such as "until tomorrow 7 AM". It needs no account and no internet connection, and the same
script runs on a Mac and an iPhone.

## Schedule (Asia/Dhaka)

| Window | Rate |
| --- | --- |
| Mon - Fri 07:00 - 10:00 | Peak 2x |
| Mon - Fri 10:00 - 12:00 | Off-Peak 1x |
| Mon - Fri 12:00 - 16:00 | Peak 2x |
| Mon - Fri 16:00 - 07:00 | Off-Peak 1x |
| Fri 16:00 - Mon 07:00 | Off-Peak 1x (weekend) |

Changes happen on the hour; weekends are 1x.

## Setup

### AI agent

Copy this prompt into Claude, ChatGPT, Cursor, Antigravity, or OpenCode. The agent sets up the
widget with you and explains each step.

```text
Install the deepseek-hours widget for me.

1. Clone https://github.com/beyourahi/deepseek-hours and open the folder.
2. Check whether ScriptWidget is installed. If it is missing, point me to the App Store page; do not install anything for me.
3. On a Mac, run `npm run install:mac` to copy the widget into my ScriptWidget iCloud folder. If I only have an iPhone, run `npm run sw:pack` and walk me through importing the .swt file in ScriptWidget.
4. Optional on a Mac: run `npm run menubar:install` to put the current DeepSeek rate in my menu bar.
5. Guide me through placing the small ScriptWidget widget and choosing "deepseek-hours".

Ask before changing anything outside the cloned folder. Do not ask for passwords, tokens, or personal files, and do not download or run remote shell installers.
```

### Manual

You need ScriptWidget 1.3 or newer from the App Store, plus the `Scripts/deepseek-hours` folder
from this repository.

Mac widget:

1. Open ScriptWidget once, then copy `Scripts/deepseek-hours` into iCloud Drive > ScriptWidget > Scripts.
2. Right-click the Desktop, choose Edit Widgets, and add ScriptWidget with the Small size.
3. Right-click the widget, choose Edit "ScriptWidget", and pick `deepseek-hours`.

iPhone: with iCloud Drive turned on, let `Scripts/deepseek-hours` sync and add ScriptWidget with
the Small size. Without a Mac, run `npm run sw:pack` and share the `.swt` file with ScriptWidget.

Menu bar (Mac): with Xcode Command Line Tools installed, run `npm run menubar:install` to show the
remaining time in a coloured pill, and `npm run menubar:uninstall` to remove it.

## License

MIT - see [LICENSE](./LICENSE).
