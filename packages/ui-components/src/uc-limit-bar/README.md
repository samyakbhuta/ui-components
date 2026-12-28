# `<uc-limit-bar>`

How much of an amount is used, like a month's spending limit. An optional mark shows where an even pace would be today, and a line of words under the bar says how it's going.

It's built as a ui-sdk primitive, `limitBar` (in `limit-bar.ts`), rendered as a custom element with ui-sdk's `createParts`. The bar is ui-sdk's [Meter](https://ui-sdk.dev/docs/components/meter).

```ts
import "@samyakbhuta/ui-components/uc-limit-bar"; // registers <uc-limit-bar>, and loads its CSS
```

```html
<uc-limit-bar label="December so far" value="1.65" max="1.80" mark="1.63"
  words="Heading for about $1.83, over your $1.80"
  detail="To stay within it, keep to $0.05 a day for the last 3 days."></uc-limit-bar>
```

```ts
bar.format = { style: "currency", currency: "USD" };
bar.mark = (bar.max * dayOfMonth) / daysInMonth; // an even pace
```

It works on its own, or as `content` in [`<uc-settings>`](../uc-settings/README.md) with `layout: "bare"`. [`<uc-daily-bars>`](../uc-daily-bars/README.md) shows which days it went on.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `value` | `0` | How much is used. |
| `max` | none | The limit. Without one above zero, nothing shows. |
| `mark` | none | Where an even pace would be today, on the same scale as `value`. Leave it out while it's too early to say. |
| `mark-label` | none | What the mark is, like `An even pace today`, shown under the bar beside a picture of it. |
| `label` | `Used` | Its name, shown above the bar. |
| `no-header` | off | Hides the name and figures above the bar, for a page that shows them its own way. Screen readers still hear them. |
| `status` | worked out | `within`, `heading-over` or `over`. See [How it's going](#how-its-going). |
| `words` | what's left, or how far over | The line under the bar. |
| `detail` | none | A quieter second line, like what to do about it. |
| `locale` | the page's language | How numbers are written. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `value`, `max`, `mark` | `number \| string \| null` | The same as the attributes. |
| `format` | `Intl.NumberFormatOptions \| (value: number) => string` | How an amount is written, like `{ style: "currency", currency: "USD" }`. A plain number by default. |
| `label`, `markLabel`, `noHeader`, `status`, `words`, `detail`, `locale` | | The same as the attributes. |
| `strings` | `Partial<LimitBarStrings>` | Words to replace; see [Translation](#translation). |

## How it's going

| Status | When | Look |
| --- | --- | --- |
| `within` | up to the mark, or below the maximum without one | calm, in `--ui-primary` |
| `heading-over` | past the mark | `--ui-warning`, with an icon beside the words |
| `over` | at the maximum or past it | the same as `heading-over` |

Set `status` when your own forecast knows better. If you do, set `words` too, so they agree. `limitStatus(value, max, mark)` is the same rule as a function.

## Methods

| Method | What it does |
| --- | --- |
| `api.getStatus()` | How it's going: `within`, `heading-over` or `over`. |

## Translation

Each function gets the amounts already written: `{ value, max, left, over }`.

| String | Default |
| --- | --- |
| `label` | `Used`: used when there's no `label` attribute |
| `amount(amounts)` | `$1.65 of $1.80` |
| `mark(mark, words)` | `Even pace today: $1.63`, or `mark-label` in place of the first words: what screen readers hear about the mark |
| `within(amounts)` | `$0.15 left` |
| `headingOver(amounts)` | `Heading over $1.80` |
| `reached(amounts)` | `Reached $1.80` |
| `over(amounts)` | `$0.20 over $1.80` |

## Accessibility

- The bar is a `meter`, named by the label. Its value text has the figures and the mark: "$1.65 of $1.80. Even pace today: $1.63".
- The heading over look never depends on colour alone: it always has an icon and words.
- The words aren't announced when they change. Tell people in your app when it matters, for example with an [`<ai-notice>`](../ai-notice/README.md).
- Agents see the Meter through ui-sdk's agent bridge, with its `value`, `min` and `max`.

## Styling

The CSS sits in the `uc-limit-bar` cascade layer.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it.

**Custom properties:**
- `--uc-limit-bar-fill`: the used part, and a tint of it for the rest (`--ui-primary`)
- `--uc-limit-bar-warning`: the same, and the icon, when heading over (`--ui-warning`)
- `--uc-limit-bar-mark`: the mark (`--ui-foreground`)
- `--uc-limit-bar-muted`: the quieter words (`--ui-muted-foreground`)
- `--uc-limit-bar-height`: how thick the bar is, `0.5rem` by default

**Parts**, each with its `data-slot`: `limit-bar` (`<uc-limit-bar>`, with `data-status`), `limit-bar-header`, `limit-bar-amount`, `limit-bar-mark`, `limit-bar-key`, `limit-bar-words` and `limit-bar-detail`, around ui-sdk's `meter`, `meter-label`, `meter-track` and `meter-indicator`.

## Tests

`uc-limit-bar.test.ts` covers each status and its words, the mark, your own words and status, no limit, new figures, an agent reading it and the primitive on a server. `e2e/usage.spec.ts` covers it in a real browser: where the mark sits, a 320px phone, ui-sdk's stylesheet, inside `<uc-settings>`, and contrast in every theme.
