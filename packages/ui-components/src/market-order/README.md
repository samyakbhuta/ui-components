# `<market-order>`

An order ticket: **Buy** or **Sell**, **Market** or **Limit**, a quantity and a limit price, with an estimate of the order's value and a button that says exactly what it'll do, like **Buy 10 TCS**. It checks the quantity against the lot size and the price against the tick size before it lets the order go.

It's built as a ui-sdk primitive, `order` (in `order.ts`), rendered as a custom element with ui-sdk's `createParts`, from ui-sdk's Segmented Control, Number Input, Field and Button. It places nothing itself: it fires `ordersubmit` with the order, and your app sends it to the broker.

```ts
import "@samyakbhuta/ui-components/market-order"; // registers <market-order>, and loads its CSS
```

```html
<market-order symbol="TCS" last-price="3895.20"></market-order>
```

```ts
const ticket = document.querySelector("market-order")!;
ticket.addEventListener("ordersubmit", async (event) => {
  const { symbol, side, type, quantity, price } = event.detail.value;
  await placeOrder({ symbol, side, type, quantity, price }); // your broker's API
});
```

Open it on a holding's Sell button by setting the draft: `ticket.defaultValue = { side: "sell", quantity: 12 }` before it's shown, or `ticket.api.setValue({ side: "sell" })` after.

## How it behaves

- **Side and type** are Segmented Controls. Sell turns the ticket red, Buy green.
- **Quantity** steps by `lot-size`, and can't go above `max-quantity` when there is one, like the shares held for a sell.
- **Limit price** shows only for a limit order, written in the ticket's currency, and steps by `tick-size` (₹0.05 by default, as on NSE and BSE). It's kept while you switch to Market, so switching back finds it.
- **The estimate** is quantity × limit price, or × `last-price` at market: "Approx. ₹46,742.40".
- **Submit** checks the order. If something's wrong, like a quantity that isn't a whole number of lots, it says so under the fields, announces it, and doesn't fire. Once shown, the message updates as the fields change and goes as soon as they're right. Enter in a field doesn't submit, so an order only goes on purpose.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `symbol` | none | The ticker the order is for, like `TCS`. On the submit button and in the ticket's name. |
| `last-price` | none | The latest price, for the estimate at market. |
| `lot-size` | `1` | The quantity must be a whole number of these: 1 for shares, the lot size for futures and options. Also the starting quantity. |
| `tick-size` | `0.05` | A limit price must be a whole number of these. |
| `max-quantity` | none | The most it may order. |
| `disabled` | off | Turns every control off, like while the market is closed. |
| `currency` | `INR` | An ISO 4217 code. Empty for plain numbers. |
| `locale` | `en-IN` | How numbers are written and read; `en-IN` groups in lakhs and crores. |
| `decimals` | `2` | Digits after the decimal point, for the price and the estimate. |
| `side`, `type` | set by the element | The draft's `buy` or `sell`, and `market` or `limit`. Style them; don't set them. |
| `invalid` | set by the element | Present while it's showing why the order can't go. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `value` | `{ side?, type?, quantity?, price? }` | Controls the draft: set it, and set it again from `valuechange`. Fields you leave out keep the draft's. Setting it doesn't fire `valuechange`. |
| `defaultValue` | `{ side?, type?, quantity?, price? }` | The draft it starts with, read once. It starts as Buy, Market, one lot. |
| `symbol`, `lastPrice`, `lotSize`, `tickSize`, `maxQuantity`, `disabled`, `currency`, `locale`, `decimals` | | The same as the attributes. |
| `strings` | `Partial<OrderStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.setSide(side)`, `api.setType(type)`, `api.setQuantity(n)`, `api.setPrice(n)` | Changes one field, as its control does, and fires `valuechange`. A side or type it doesn't know throws. |
| `api.setValue(draft)` | Changes any of them at once. |
| `api.getValue()` | The draft: `{ side, type, quantity, price }`. |
| `api.validate()` | Why it can't go yet, or `null`. Shows nothing. |
| `api.submit()` | Submits, as the button does. Returns whether `ordersubmit` fired and wasn't cancelled. |

`orderError()`, `orderEstimate()` and `orderOf()`, exported beside the element, do the same checks and sums without one.

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `valuechange` | `{ value, reason, source }` | The draft is changing. `value` is the whole draft; `reason` is the control's own, like `"item-press"` for a side, `"input-change"` for typing or `"step-key"` for an arrow key, or `"imperative"` for the `api` and agents. `preventDefault()` keeps the draft. |
| `ordersubmit` | `{ value, reason, source }` | The order passed its checks and was submitted. `value` is `{ symbol, side, type, quantity, price }`, with `price` null at market. `reason` is `"press"` for the button, `"imperative"` for `api.submit()`. Cancel it to say it didn't go. |

Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

## Agents

An AI agent fills in the ticket through its controls, which ui-sdk's agent bridge already knows: the Side and Order type Segmented Controls (`setValue`), and the Quantity and Limit price Number Inputs. It sees the ticket itself as an `order` component, named "Order TCS", whose `value` is the draft.

The submit button carries `data-agent-confirm` with what it'll do, like "Places an order to buy 10 TCS at ₹3,890.00 or better", so the bridge asks the person through the app's `allow` before an agent can press it. Your app should still confirm orders however it confirms them for people.

## Translation

| String | Default |
| --- | --- |
| `label(symbol)` | `Order TCS`: its name for screen readers and agents |
| `side`, `buy`, `sell` | `Side`, `Buy`, `Sell` |
| `type`, `market`, `limit` | `Order type`, `Market`, `Limit` |
| `quantity`, `price` | `Quantity`, `Limit price` |
| `estimate(value)` | `Approx. ₹46,742.40` |
| `noEstimate` | empty: shown when there's nothing to estimate from |
| `submit({ side, quantity, symbol })` | `Buy 10 TCS` |
| `confirm(order, format)` | `Places an order to buy 10 TCS at the market price`: what an agent's press is asked as |
| `errors` | `{ quantity, lot(lotSize), max(maxQuantity), price, tick(tickSize) }`, like `Quantity must be a multiple of 50.`; set only the ones to change |

## Accessibility

- It's a group named "Order TCS". Each control is named by its visible label through ui-sdk's Field.
- Side and type are radio groups: Tab moves in, arrow keys choose.
- Buy and Sell differ in words, not only colour; the button says which.
- An error is announced through ui-sdk's shared live region, and describes the submit button while it shows.
- Colours meet 4.5:1 for the button's text and 3:1 for borders and focus rings, in light and dark.

## Styling

The CSS sits in the `market-order` cascade layer.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal and Paper presets in `themes/`) restyles it: rises use `--ui-success`, falls `--ui-destructive`, labels `--ui-muted-foreground`, borders `--ui-border`, focus rings `--ui-primary`.

**Custom properties:**
- `--market-order-buy`, `--market-order-sell`: the side's colour, on the top border, the checked side and the submit button (by default `--ui-success` and `--ui-destructive`)
- `--market-order-tone-text`: the text on that colour (by default `--ui-background`, else `Canvas`, since the tones are dark in light mode and light in dark mode)
- `--market-down`, `--market-muted`: the error and the labels, shared by every market component
- `--market-order-border` (by default `--ui-input`), `--market-order-accent` (focus rings), `--market-order-radius`

**Parts:** `[data-part="fields"]`, `side-field`, `side`, `type-field`, `type`, `quantity-field`, `quantity`, `price-field`, `price`, each `…-label`, `footer`, `estimate`, `error` and `submit`. The element carries `data-slot="order"`; style by state with `market-order[side="sell"]`, `[type="limit"]` or `[invalid]`.

## Tests

`market-order.test.ts` covers choosing a side and type, typing a quantity and price, the estimate, lot, tick and maximum checks, the message clearing, what each event reports, cancelling, a controlled draft, `disabled`, translation, agent use (filling it in, and the person being asked before it's placed), and the primitive rendering on a server. `e2e/market.spec.ts` covers the ticket on the demo page in a real browser, with the keyboard, and contrast in light and dark.
