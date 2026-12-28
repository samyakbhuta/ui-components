# `<market-sparkline>`

A small line chart of prices, for a ticker row or a watchlist: green when the price ended up, red when it ended down, with the previous close as a dashed line. Screen readers hear a one-line summary in its place, like "RELIANCE today: ₹2,945.10, up ₹23.40 (0.80%). Low ₹2,915.00, high ₹2,951.00."

It's built as a ui-sdk primitive, `sparkline` (in `sparkline.ts`), rendered as a custom element with ui-sdk's `createParts`. It draws an SVG and has no axes, labels or tooltips: it shows a shape, not exact figures.

```ts
import "@samyakbhuta/ui-components/market-sparkline"; // registers <market-sparkline>, and loads its CSS
```

```html
<market-sparkline label="RELIANCE today" values="2921 2930 2915 2938 2945.10" previous-close="2921.70"></market-sparkline>
```

```ts
const chart = document.querySelector("market-sparkline")!;
const prices = [2921, 2930, 2915, 2938];
feed.on("tick", ({ ltp }) => (chart.values = [...prices, ltp]));
```

Set `values` to a whole list again as prices come in; it redraws.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `values` | none | The prices, oldest first, separated by commas or spaces. It needs two to draw. |
| `previous-close` | none | Drawn as a dashed line, and what the change is measured from. Without it, the change is from the first price. |
| `label` | `Price trend` | What it shows, like "RELIANCE today". Said before the summary. |
| `currency` | `INR` | An ISO 4217 code. Empty for plain numbers, like an index's points. |
| `locale` | `en-IN` | How numbers are written in the summary. |
| `decimals` | `2` | Digits after the decimal point. |
| `trend` | set by the element | `up`, `down` or `flat`, for the colour. Style it; don't set it. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `values` | `number[] \| string` | The prices, as a list or as the attribute's text. |
| `previousClose` | `number \| string \| null` | The same as the attribute. |
| `label`, `currency`, `locale`, `decimals` | | The same as the attributes. |
| `strings` | `Partial<SparklineStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.getFacts()` | What the summary says, as numbers: `{ first, last, low, high, change, percent, direction }`, or `null` with fewer than two prices. |

`sparklinePoints(values, previousClose)` and `sparklineFacts(values, previousClose)`, exported beside the element, work them out without one, for a chart of your own.

## Translation

| String | Default |
| --- | --- |
| `label` | `Price trend`: used when there's no `label` attribute |
| `summary(facts, format)` | `₹2,945.10, up ₹23.40 (0.80%). Low ₹2,915.00, high ₹2,951.00.` |
| `empty` | `No prices yet.`: said with fewer than two prices |

## Accessibility

- It's an image (`role="img"`), named by its label and summary, so screen readers hear the facts the shape shows, once, instead of a drawing they can't see.
- The direction is in the words, not only the colour. The line is at least 3:1 against the page, in light and dark.
- Agents see it through ui-sdk's agent bridge as a `sparkline` component, named by the same summary, with the latest price as its `value`.

## Styling

The CSS sits in the `market-sparkline` cascade layer. It's 8rem by 2.5rem unless you size it.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it: rises use `--ui-success`, falls `--ui-destructive`, labels `--ui-muted-foreground`, borders `--ui-border`, focus rings `--ui-primary`.

**Custom properties:**
- `--market-up`, `--market-down`, `--market-muted`: the line's colours, shared by every market component; muted is also the dashed line
- `--market-sparkline-width`, `--market-sparkline-height`
- `--market-sparkline-stroke`: the line's width, 1.5px by default

**Parts:** the `svg`, with `[data-part="line"]`, `area` (the fill under the line) and `baseline` (the dashed previous close). The element carries `data-slot="sparkline"`; style by state with `market-sparkline[trend="down"]`.

## Tests

`market-sparkline.test.ts` covers the summary and colour for a rise, a fall and no change, the previous close, the drawing, numbers as text, fewer than two prices, and the primitive rendering on a server. `e2e/market.spec.ts` covers it on the demo page in a real browser.
