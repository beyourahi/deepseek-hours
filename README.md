# DeepSeek Hours

Track DeepSeek peak and off-peak billing hours in Dhaka time from one small Home Screen widget.

DeepSeek bills 2x during its peak windows and 1x for the rest of the day. This widget keeps the
answer in view: the current rate, a countdown to the next change, and the next change in plain
words such as "until tomorrow 7 AM". It lives in a single small tile on your Home Screen, on a Mac
or an iPhone, and it needs no account and no internet connection.

## What you can do

- See at a glance whether you are billed at 2x Peak or 1x Off-Peak right now.
- Follow a live countdown to the next change.
- Read the next change in plain words, for example "until tomorrow 7 AM".
- Tap the corner button to refresh the widget on demand.
- Use the same widget on a Mac and an iPhone. It works offline, with no account and no tracking.

## Schedule (Asia/Dhaka)

| Window | Rate |
| --- | --- |
| Mon - Fri 07:00 - 10:00 | Peak 2x |
| Mon - Fri 10:00 - 12:00 | Off-Peak 1x |
| Mon - Fri 12:00 - 16:00 | Peak 2x |
| Mon - Fri 16:00 - 07:00 | Off-Peak 1x |
| Fri 16:00 - Mon 07:00 | Off-Peak 1x (weekend) |

Changes happen on the hour: 10:00 is already Off-Peak and 12:00 is already Peak. Weekends are
1x Off-Peak all day, so Friday 16:00 runs straight through to Monday 07:00.

## Setup

### Option 1: Automatic setup with an AI agent

Copy this prompt into Claude, ChatGPT, Cursor, Antigravity, or OpenCode. The agent sets up the
widget with you and explains each step.

```text
Install the deepseek-hours widget for me.

1. Clone https://github.com/beyourahi/deepseek-hours and open the folder.
2. Check whether ScriptWidget is installed. If it is missing, point me to the App Store page; do not install anything for me.
3. On a Mac, run `npm run install:mac` to copy the widget into my ScriptWidget iCloud folder. If I only have an iPhone, run `npm run sw:pack` and walk me through importing the .swt file in ScriptWidget.
4. Guide me through placing the small ScriptWidget widget and choosing "deepseek-hours".

Ask before changing anything outside the cloned folder. Do not ask for passwords, tokens, or personal files, and do not download or run remote shell installers.
```

### Option 2: Manual setup

What you need:

- ScriptWidget from the App Store, on a Mac, an iPhone, or both. Version 1.3 or newer is required.
- The widget folder from this repository: `Scripts/deepseek-hours`.

#### Mac

1. Open ScriptWidget once. This creates its ScriptWidget folder in iCloud Drive.
2. Download this repository and copy the `Scripts/deepseek-hours` folder into
   iCloud Drive > ScriptWidget > Scripts.
3. Right-click an empty spot on the Desktop and choose Edit Widgets.
4. Pick ScriptWidget in the list, then add the Small size.
5. Right-click the new widget, choose Edit "ScriptWidget", and select `deepseek-hours`.

#### iPhone

With iCloud Drive:

1. Turn on iCloud Drive for ScriptWidget on the Mac, and let the `Scripts/deepseek-hours` folder
   sync.
2. Touch and hold an empty spot on the Home Screen and choose Edit, then Add Widget.
3. Pick ScriptWidget, add the Small size, then Edit Widget and choose `deepseek-hours`.

Without a Mac (file import):

1. On any computer, run `npm run sw:pack` to build `artifacts/deepseek-hours.swt`.
2. Send the file to the iPhone, open it in the Files app, and share it with ScriptWidget.
3. Touch and hold an empty spot on the Home Screen and choose Edit, then Add Widget.
4. Pick ScriptWidget, add the Small size, then Edit Widget and choose `deepseek-hours`.

The widget asks for no permissions and makes no network requests. It reads nothing from your
account or your files: it only shows the schedule above.

## For developers

Prerequisites: Node.js, `tsc` on your PATH, and the `scriptwidget` command line tool.

```sh
npm run verify    # manifest + zero-dependency checks, tsc, unit tests, native check
npm run sw:render # small renders in light and dark
npm run sw:pack   # artifacts/deepseek-hours.swt
```

`npm run verify` runs `verify:manifest`, `verify:nodeps`, `typecheck`, `test`, and `sw:check`
in that order. Renders and packs write only to the gitignored `artifacts/` folder.

Preview a specific instant with `--param` and a strict ISO-8601 timestamp. Any other words are
ignored, so `small 2026-12-01T02:00:00Z` and `bogus 2026-12-01T02:00:00Z` pin the same moment.

```sh
# Peak, Tuesday 08:00 in Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/peak --format json --fail-on-warning \
  --param '2026-12-01T02:00:00Z'

# Off-Peak on a weekday, Tuesday 10:30 in Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/off-peak --format json --fail-on-warning \
  --param '2026-12-01T04:30:00Z'

# Weekend, Saturday 12:00 in Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/weekend --format json --fail-on-warning \
  --param '2026-12-05T06:00:00Z'
```

## License

MIT — see [LICENSE](./LICENSE).
