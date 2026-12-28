# `<market-price>`

The latest price of a stock, fund, ETF or index, with its change and percent change since the previous close: green and ▲ when it's up, red and ▼ when it's down. It flashes briefly each time the price moves.

It's built as a ui-sdk primitive, `price` (in `price.ts`), rendered as a custom element with ui-sdk's `createParts`. It fetches nothing: your app passes the prices in, from whatever feed it uses.

```ts
import "@samyakbhuta/ui-components/market-price"; // registers <market-price>, and loads its CSS
```

```html
<market-price symbol="RELIANCE" name="Reliance Industries" price="2945.10" previous-close="2921.70"></market-price>
```

It shows **₹2,945.10** and **▲ +₹23.40 (+0.80%)**. Set `price` again whenever a new price comes in:

```ts
const ticker = document.querySelector("market-price")!;
feed.on("tick", ({ ltp }) => (ticker.price = ltp));
```

## Numbers and currency

It writes Indian rupees in `en-IN` by default, which groups digits in lakhs and crores: ₹1,23,45,678.90. Change either:

```html
<market-price symbol="AAPL" price="229.87" previous-close="227.52" currency="USD" locale="en-US"></market-price>
<!-- An index is in points, not money: an empty currency writes plain numbers. -->
<market-price symbol="NIFTY 50" price="24320.55" previous-close="24180.80" currency=""></market-price>
```

Every market component takes the same `currency`, `locale` and `decimals`.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `symbol` | none | The ticker, like `RELIANCE` or `NIFTY 50`. Shown in bold, and part of its name. |
| `name` | none | The full name, like "Reliance Industries", shown beside the symbol. |
| `price` | none | The latest price. Until it's set, it shows "—". |
| `previous-close` | none | What the change is measured from. Without it, no change shows. |
| `currency` | `INR` | An ISO 4217 code, like `USD`. Empty for plain numbers. An unknown code shows beside the number. |
| `locale` | `en-IN` | How numbers are written, like `en-US`. |
| `decimals` | `2` | Digits after the decimal point, from 0 to 6. |
| `direction` | set by the element | `up`, `down` or `flat`: which way the price moved since the previous close. Style it; don't set it. |
| `tick` | set by the element | `up` or `down`: which way the latest new price moved, for the flash. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `symbol`, `name`, `currency`, `locale`, `decimals` | | The same as the attributes. |
| `price`, `previousClose` | `number \| string \| null` | The same as the attributes. Numeric text works too. |
| `strings` | `Partial<PriceStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.getPrice()` | The latest price, or `null`. |
| `api.getChange()` | `{ change, percent }` since the previous close, with `percent` as a fraction (0.008 for 0.80%), or nulls. |

It fires no events: it only shows what it's given.

## Translation

| String | Default |
| --- | --- |
| `label(symbol, name)` | `Reliance Industries (RELIANCE)`: its name for screen readers and agents |
| `empty` | `—`: shown before there's a price |

## Accessibility

- It's a group named by the instrument, like "Reliance Industries (RELIANCE)". Screen readers read the price and the change as text, with the sign: "+₹23.40 (+0.80%)". The arrow is hidden from them, and the colour is never the only sign of the direction.
- A new price isn't announced: a ticker that talks on every tick would drown out everything else. If someone asks for alerts, announce them yourself.
- The flash is a short change of background, and doesn't run when the person prefers reduced motion.
- Up and down colours are at least 4.5:1 against the page, in light and dark.
- Agents see it through ui-sdk's agent bridge as a `price` component, with the latest price as its `value`.

## Styling

The CSS sits in the `market-price` cascade layer. Set its custom properties on `market-price`, or once on an element around it, like `:root`.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it: rises use `--ui-success`, falls `--ui-destructive`, labels `--ui-muted-foreground`, borders `--ui-border`, focus rings `--ui-primary`.

**Custom properties:**
- `--market-up`, `--market-down`: the colours of a rise and a fall, shared by every market component
- `--market-muted`: the name, and an unchanged price
- `--market-price-flash`: how long the flash lasts, 900ms by default

**Parts:** `[data-part="head"]` (holding `symbol` and `name`), `price`, `change` (holding `arrow`, `amount` and `percent`). The element carries `data-slot="price"`. Style by state with `market-price[direction="down"]` or `market-price[tick="up"]`.

## Tests

`market-price.test.ts` covers the price, change and percent in rupees with lakh grouping, other currencies and plain numbers, the direction and the tick, a missing price or close, its name, agent reading, and the primitive rendering on a server. `e2e/market.spec.ts` covers the demo page in a real browser, including contrast in light and dark.
