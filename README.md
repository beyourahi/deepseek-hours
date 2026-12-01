# DeepSeek Hours

Track DeepSeek peak and off-peak billing hours in your local time from Mac and Lock Screen widgets and a menu bar.

Peak windows are fixed in UTC, so the widget follows your Mac's clock and needs no account, network
request, or configuration.

## Schedule

| Window (UTC) | Rate |
| --- | --- |
| Mon - Fri 01:00 - 04:00 | Peak 2x |
| Mon - Fri 06:00 - 10:00 | Peak 2x |
| Mon - Fri all other times | Off-Peak 1x |
| Saturday and Sunday | Off-Peak 1x |

Peak changes land on the hour at 01:00, 04:00, 06:00, and 10:00 UTC. The widget refreshes on the same
UTC cadence and shows the local equivalent, such as 7 AM - 10 AM in Dhaka or 8 PM - 11 PM EST
in New York.

### Parameters

Append these optional values to the ScriptWidget widget parameter:

- `tz=Asia/Dhaka` pins a display zone instead of using the Mac's local zone.
- `url=https://platform.deepseek.com/usage` changes the tap destination; only http and https are accepted.

## Setup

### AI agent

Copy this prompt into Claude, ChatGPT, Cursor, Antigravity, or OpenCode. The agent sets up the
widget with you and explains each step.

```text
Install the deepseek-hours widget for me.

1. Clone https://github.com/beyourahi/deepseek-hours and open the folder.
2. Check whether ScriptWidget is installed. If it is missing, point me to the App Store page; do not install anything for me.
3. Run `npm run install:mac` to copy the widget into my ScriptWidget iCloud folder.
4. Optional: run `npm run menubar:install` to put the current DeepSeek rate in my menu bar.
5. Guide me through adding the Small or Medium widget and a Lock Screen widget, choosing "deepseek-hours".

Ask before changing anything outside the cloned folder. Do not ask for passwords, tokens, or personal files, and do not download or run remote shell installers.
```

### Manual

You need ScriptWidget 1.3 or newer from the App Store, plus the `Scripts/deepseek-hours` folder
from this repository.

Mac widget:

1. Open ScriptWidget once, then copy `Scripts/deepseek-hours` into iCloud Drive > ScriptWidget > Scripts.
2. Right-click the Desktop, choose Edit Widgets, and add ScriptWidget with the Small or Medium size.
3. Right-click the widget, choose Edit "ScriptWidget", and pick `deepseek-hours`.

Lock Screen (iPhone): add a ScriptWidget Lock Screen widget and pick the rectangular, circular, or
inline family; all three show the current rate and the next change.

Package export: run `npm run sw:pack` to write `artifacts/pack/DeepSeekHours.swt` for sharing or
archiving the widget package.

Menu bar (Mac): with Xcode Command Line Tools installed, run `npm run menubar:install` to show the
remaining time in a coloured pill, and `npm run menubar:uninstall` to remove it.

## License

MIT - see [LICENSE](./LICENSE).
