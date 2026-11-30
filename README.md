# deepseek-hours

ScriptWidget tracker for DeepSeek V4.1 Flash 1017 peak/off-peak hours in Dhaka time (UTC+6).

The widget shows the current billing state (Peak 2x or Off-Peak 1x), a monospaced
countdown to the next switch, and the next-switch clock time. The large size adds the
weekday timetable, the medium and large sizes carry a reload button, and the Lock Screen
families (circular, rectangular, inline) show compact previews of the same state.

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

WidgetKit pre-renders entries at 07:00, 10:00, 12:00 and 16:00 Dhaka time, so the state
flips exactly on the boundary; between entries the countdown ticks natively.

## Install

- **Mac:** `npm run install:mac` syncs the package into
  `~/Library/Mobile Documents/iCloud~ScriptWidget/Documents/Scripts/deepseek-hours/`.
  Then add the "DeepSeek Hours" widget from ScriptWidget.app.
- **iPhone via iCloud:** enable ScriptWidget's iCloud folder on the Mac and let the same
  `Scripts/deepseek-hours` folder sync, then pick the widget on the phone.
- **iPhone via file import:** run `npm run sw:pack` and import `artifacts/deepseek-hours.swt`
  in ScriptWidget.
- **Lock Screen and Live Activity** are started manually: add a Lock Screen widget from the
  iOS widget gallery, and start a Live Activity from iOS Settings where the system offers it.
  The package never starts either one itself.

The package declares no permissions and no network domains: it reads no network, storage or
personal data. The only inputs are the ScriptWidget environment values.

## Preview overrides

The `widget-param` environment value lets the CLI render fixed states and Lock Screen
layouts. Tokens are order-independent: a family token
(`small`, `medium`, `large`, `accessoryCircular`, `accessoryRectangular`, `accessoryInline`)
picks the layout, an ISO-8601 timestamp pins the instant, and unknown tokens are ignored.

```sh
# Fixed peak state, Tuesday 08:00 Dhaka
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/preview --param '2026-12-01T02:00:00Z'

# Lock Screen rectangular layout at a peak time
scriptwidget render Scripts/deepseek-hours --family small --appearance both \
  --output artifacts/render/preview --param 'accessoryRectangular 2026-12-01T02:00:00Z'
```

Accessory previews render on the small-family canvas, so they are a SwiftUI approximation of
the layout, not proof of the WidgetKit Lock Screen presentation.

## Verify

```sh
npm run verify          # manifest + zero-dependency assertions, tsc, unit tests, native check
npm run sw:render       # small, medium and large renders (light + dark)
npm run sw:pack         # artifacts/deepseek-hours.swt
```

`npm run verify` runs `verify:manifest`, `verify:nodeps`, `typecheck`, `test` and `sw:check`
in order. Renders and packs write only to the gitignored `artifacts/` folder.
