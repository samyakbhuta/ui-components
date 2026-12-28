# `<market-range>`

Where a price sits between a low and a high, like the day's range or the 52-week range: a bar with a marker at the price, and the two ends written under it.

It's built as a ui-sdk primitive, `range` (in `range.ts`), rendered as a custom element with ui-sdk's `createParts`. The bar is ui-sdk's [Meter](https://ui-sdk.dev/docs/components/meter), so screen readers and agents read the price in its range.

```ts
import "@samyakbhuta/ui-components/market-range"; // registers <market-range>, and loads its CSS
```

```html
<market-range low="2915" high="2951" value="2945.10"></market-range>
<market-range label="52-week range" low="2220.30" high="3217.90" value="2945.10"></market-range>
```

Set `value`, `low` and `high` again as the day goes on.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `low` | none | The lowest price in the range. If it's above `high`, the two swap. |
| `high` | none | The highest price in the range. |
| `value` | none | Where the price is now. Without all three, nothing shows and the element gets `empty`. |
| `label` | `Day's range` | Its name, shown above the bar. |
| `currency` | `INR` | An ISO 4217 code. Empty for plain numbers, like an index's points. |
| `locale` | `en-IN` | How numbers are written. |
| `decimals` | `2` | Digits after the decimal point. |
| `empty` | set by the element | Present while it can't place the price. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `low`, `high`, `value` | `number \| string \| null` | The same as the attributes. |
| `label`, `currency`, `locale`, `decimals` | | The same as the attributes. |
| `strings` | `Partial<RangeStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.getPosition()` | Where the price sits, from 0 at the low to 1 at the high, or `null`. A price outside the range is held at the end. |

## Translation

| String | Default |
| --- | --- |
| `label` | `Day's range`: used when there's no `label` attribute |
| `valueLabel(value, low, high, format)` | `₹2,945.10, between ₹2,915.00 and ₹2,951.00`: what screen readers hear for the meter |

## Accessibility

- The bar is a `meter`, named by the label, with the price as its value and the whole range in its value text.
- The two ends under the bar are hidden from screen readers, since the value text already says them.
- The track and the marker are at least 3:1 against the page, in light and dark.
- Agents see the Meter through ui-sdk's agent bridge, named by the label, with its `value`, `min` and `max`. The range itself stays out of the snapshot, so the price isn't listed twice.

## Styling

The CSS sits in the `market-range` cascade layer.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it: the track uses `--ui-border`, the fill and labels `--ui-muted-foreground`, the marker `--ui-foreground`.

**Custom properties:**
- `--market-range-track`: the bar's background
- `--market-range-fill`: the part of the bar up to the price
- `--market-range-marker`: the marker at the price
- `--market-muted`: the label, shared by every market component

**Parts:** `[data-part="meter"]` (ui-sdk's `ui-meter`), `label`, `track`, `indicator`, `marker`, and `ends` (holding `low` and `high`). The meter sets `--meter-value`, where the price sits as a percentage, which places the marker.

## Tests

`market-range.test.ts` covers the meter's name, value and value text, the ends, a range that hasn't moved, swapped ends, a price outside the range, a missing value, and the primitive rendering on a server. `e2e/market.spec.ts` covers it on the demo page in a real browser.
