# DeepSeek Hours

Track DeepSeek peak and off-peak billing hours in Dhaka time from one small Home Screen widget.

The widget is a single small Home Screen tile: the current billing state as a 2x Peak or 1x
Off-Peak hero, a monospaced countdown to the next switch, and how long the state lasts in the
footer, for example `until tomorrow 7 AM`. An icon-only reload button sits in the top trailing
corner, and the layout reflows inside any systemSmall size.

## What you can do

- See at a glance whether DeepSeek bills at 2x peak or 1x off-peak right now.
- Follow a monospaced countdown to the next switch.
- Read how long the current state lasts, in plain words such as `until tomorrow 7 AM`.
- Refresh on demand from the icon-only button in the corner.
- Run the same package on a Mac or an iPhone; it reads no account, network or personal data.

## Schedule (Asia/Dhaka)

| Window | State |
| --- | --- |
| Mon-Fri 07:00-10:00 | Peak 2x |
| Mon-Fri 10:00-12:00 | Off-Peak 1x |
| Mon-Fri 12:00-16:00 | Peak 2x |
| Mon-Fri 16:00-07:00 | Off-Peak 1x |
| Fri 16:00 - Mon 07:00 | Off-Peak 1x (weekend) |

Windows are half-open: 10:00 is already off-peak and 12:00 is already peak. Weekends are
off-peak for the whole day, so Friday 16:00 leads straight to Monday 07:00.

WidgetKit pre-renders entries at 07:00, 10:00, 12:00 and 16:00 Dhaka time, so the state flips
exactly on the boundary; between entries the countdown ticks natively.

### Footer wording

The footer reads `until <next switch>`. Round hours drop their minutes, so it says `until 10 AM`
rather than a minute-qualified clock; other times keep zero-padded minutes, as in
`until 12:05 AM`. The day phrase is relative wherever a relative word applies:

| Dhaka calendar day difference | Footer phrase |
| --- | --- |
| Same day | clock only, e.g. `until 4 PM` |
| Tomorrow | `tomorrow`, e.g. `until tomorrow 7 AM` |
| In two days | `day after tomorrow`, e.g. `until day after tomorrow 7 AM` |
| Three or more days | the weekday short name, e.g. `until Mon 7 AM` |

At 18:00 Dhaka or later the same-day phrase becomes `tonight` and the next-day phrase becomes
`tomorrow night`, e.g. `until tonight 8 PM` or `until tomorrow night 8:30 PM`. With the shipped
07:00/10:00/12:00/16:00 boundaries those two forms never appear; they exist so the wording stays
correct if a boundary ever moves past 18:00.

## Requirements

- ScriptWidget on a Mac or an iPhone, with runtime 1.3 or newer.
- For local checks: Node.js, `tsc` on the PATH, and the `scriptwidget` CLI.

## Install

- **Mac:** `npm run install:mac` syncs the package into
  `~/Library/Mobile Documents/iCloud~ScriptWidget/Documents/Scripts/deepseek-hours/`, then add
  the "DeepSeek Hours" widget from ScriptWidget.app.
- **iPhone via iCloud:** enable ScriptWidget's iCloud folder on the Mac, let the same
  `Scripts/deepseek-hours` folder sync, then pick the widget on the phone.
- **iPhone via file import:** run `npm run sw:pack` and import `artifacts/deepseek-hours.swt`
  in ScriptWidget.

The package declares no permissions and no network domains: it reads no network, storage or
personal data. The only inputs are the ScriptWidget environment values.

## Verify

```sh
npm run verify          # manifest + zero-dependency assertions, tsc, unit tests, native check
npm run sw:render       # small renders (light + dark)
npm run sw:pack         # artifacts/deepseek-hours.swt
```

`npm run verify` runs `verify:manifest`, `verify:nodeps`, `typecheck`, `test` and `sw:check` in
order. Renders and packs write only to the gitignored `artifacts/` folder.

The `widget-param` environment value pins the instant for previews. Only strict ISO-8601
timestamps are accepted, for example `2026-12-01T02:00:00Z`; family tokens and other words are
ignored, so `small 2026-12-01T02:00:00Z` and `bogus 2026-12-01T02:00:00Z` both pin the same
instant.

```sh
# Peak, Tuesday 08:00 Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/peak --format json --fail-on-warning \
  --param '2026-12-01T02:00:00Z'

# Off-peak weekday, Tuesday 10:30 Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/off-peak --format json --fail-on-warning \
  --param '2026-12-01T04:30:00Z'

# Weekend, Saturday 12:00 Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/weekend --format json --fail-on-warning \
  --param '2026-12-05T06:00:00Z'
```

## License

MIT — see [LICENSE](./LICENSE).
