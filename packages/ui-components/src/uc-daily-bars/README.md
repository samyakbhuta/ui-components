# `<uc-daily-bars>`

One bar a day, for up to 31 days, like what each day cost. Point at a bar, tap it, or use the arrow keys to read that day in words. **Show as a list** gives the same figures as a table.

It's built as a ui-sdk primitive, `dailyBars` (in `daily-bars.ts`), rendered as a custom element with ui-sdk's `createParts`. ui-sdk's [Slider](https://ui-sdk.dev/docs/components/slider) moves between the days, and its [Collapsible](https://ui-sdk.dev/docs/components/collapsible) holds the table.

```ts
import "@samyakbhuta/ui-components/uc-daily-bars"; // registers <uc-daily-bars>, and loads its CSS
```

```html
<uc-daily-bars label="Cost each day" reference="0.0645" reference-label="$0.06 a day fits $2.00"></uc-daily-bars>
```

```ts
bars.days = [
  { day: "2026-12-01", value: 0.03, note: "6 messages" },
  { day: "2026-12-02", value: 0, note: "2 messages" },
  // …one for each day
];
bars.format = { style: "currency", currency: "USD" };
```

Set `days` again when the figures change. The day being read stays the same one.

It works on its own, or as `content` in [`<uc-settings>`](../uc-settings/README.md) with `layout: "bare"`, often under a [`<uc-limit-bar>`](../uc-limit-bar/README.md).

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `label` | `Each day` | Its name, shown above the bars. |
| `reference` | none | A value drawn as a dashed line across the days. Zero or less draws none. |
| `reference-label` | the value | What the line means, like `$0.06 a day fits $2.00`. It shows as "Dashed line: $0.06 a day fits $2.00". |
| `locale` | the page's language | How dates and numbers are written. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `days` | `DailyBar[]` | The days in order, the earliest first. |
| `format` | `Intl.NumberFormatOptions \| (value: number) => string` | How a value is written, like `{ style: "currency", currency: "USD" }`. A plain number by default. |
| `label`, `reference`, `referenceLabel`, `locale` | | The same as the attributes. |
| `strings` | `Partial<DailyBarsStrings>` | Words to replace; see [Translation](#translation). |

Each day:

| Field | What it is |
| --- | --- |
| `day` | A date like `"2026-12-28"`, written in the page's language ("28 Dec"). The last day says "Today" when it is. Any other text is shown as it is. |
| `value` | How much. Zero, nothing or a negative number draws no bar, and the day keeps its place. |
| `note` | More words, like `17 messages`, said after the figure and in a column of its own in the list. |

Give every day, also the ones with nothing: a day that isn't in the list isn't drawn.

## Methods

| Method | What it does |
| --- | --- |
| `api.getReading()` | The day being read, in words, or an empty string. |

## Translation

| String | Default |
| --- | --- |
| `label` | `Each day`: used when there's no `label` attribute |
| `today` | `Today` |
| `reading({ day, value, note })` | `18 Dec: $0.18, 17 messages` |
| `reference(words)` | `Dashed line: $0.06 a day fits $2.00` |
| `most(value)` | `Most in a day: $0.18`: without a reference line |
| `nothing` | `Nothing on these days`: when every day is zero |
| `empty` | `No days yet.`: in place of the bars, without `days` |
| `showList` | `Show as a list` |
| `dayHeading`, `valueHeading`, `noteHeading` | `Day`, `Amount`, `Note`: the list's headings. Say what your figures are, like `Cost` and `Messages`. |

## Accessibility

- The bars are one Tab stop: a `slider` named by the label. Its value is the day in words, so screen readers say "18 Dec: $0.18, 17 messages" at each step. It starts on the last day.
- Left and Right move a day, Page Up and Page Down a week, and Home and End go to the ends. In a right-to-left page the first day is on the right, and the arrows follow.
- The slider is described by the line above the bars, so the dashed line isn't only visual.
- The day being read is marked by a line under it as well as by its colour.
- On a phone, tap a bar or slide along them. Sliding up or down still scrolls the page.
- The list is a table with the latest day first.
- Agents read each day in words, as this component's items, through ui-sdk's agent bridge. The slider is hidden from them, since to them it's only a number.

## Styling

The CSS sits in the `uc-daily-bars` cascade layer.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it.

**Custom properties:**
- `--uc-daily-bars-fill`: the bars (`--ui-primary`)
- `--uc-daily-bars-reference`: the dashed line (`--ui-foreground`)
- `--uc-daily-bars-muted`: the quieter words, and the mark a day with nothing keeps (`--ui-muted-foreground`)
- `--uc-daily-bars-border`: the line under the bars and between rows (`--ui-border`)
- `--uc-daily-bars-ring`: the focus ring (`--ui-ring`)
- `--uc-daily-bars-height`: how tall the bars can be, `7rem` by default

**Parts**, each with its `data-slot`: `daily-bars` (`<uc-daily-bars>`), `daily-bars-label`, `daily-bars-about`, `daily-bars-summary` (`data-idle` while a day is read), `daily-bars-reading`, `daily-bars-plot` (`data-reading`), `daily-bars-bars`, `daily-bars-bar` (`data-zero`, `data-reading`), `daily-bars-reference`, `daily-bars-ends`, `daily-bars-empty`, `daily-bars-table`, `daily-bars-head`, `daily-bars-head-row`, `daily-bars-heading`, `daily-bars-body`, `daily-bars-row`, `daily-bars-row-heading` and `daily-bars-cell`, around ui-sdk's `slider-*` and `collapsible-*`.

## Tests

`uc-daily-bars.test.ts` covers the words, dates, the keyboard, the list, days with nothing, no days, new figures, an agent reading it and the primitive on a server. `e2e/usage.spec.ts` covers it in a real browser: pointing, tapping, right to left, a 320px phone, ui-sdk's stylesheet, inside `<uc-settings>`, and contrast in every theme.
