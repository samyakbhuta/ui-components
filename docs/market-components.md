# Building a portfolio page with the market components

This guide puts the five market components together into a page like a broker's holdings screen: a watchlist, a holdings table, and an order ticket that opens from a holding's Sell button. It's what the [live demo](https://uisdk-components.netlify.app/experiments/market.html) does, on sample data.

- [`<market-price>`](../packages/ui-components/src/market-price/README.md): a price with its change since the close
- [`<market-sparkline>`](../packages/ui-components/src/market-sparkline/README.md): a small chart of the day's prices
- [`<market-range>`](../packages/ui-components/src/market-range/README.md): where the price sits in the day's or the 52-week range
- [`<market-holdings>`](../packages/ui-components/src/market-holdings/README.md): holdings with P&L, totals and sorting
- [`<market-order>`](../packages/ui-components/src/market-order/README.md): an order ticket

They're in the same package as the chat components, so [Using the components](using-the-components.md) covers installing them. They fetch nothing and place nothing: your app passes prices in from its own feed, and sends orders to its own broker. So they need no API keys, and work with any market data you have.

## Rupees, lakhs and crores

Every market component writes Indian rupees in `en-IN` unless you say otherwise, which groups digits in lakhs and crores: ₹1,23,45,678.90. Each takes the same three attributes to change that:

| Attribute | Default | For example |
| --- | --- | --- |
| `currency` | `INR` | `USD`, or empty for an index's points |
| `locale` | `en-IN` | `en-US` writes $1,234,567.00 |
| `decimals` | `2` | `0` for whole numbers |

## 1. The page

```html
<section class="watchlist" aria-label="Watchlist">
  <div class="row">
    <market-price symbol="NIFTY 50" currency=""></market-price>
    <market-sparkline label="NIFTY 50 today" currency=""></market-sparkline>
  </div>
  <div class="row">
    <market-price symbol="TCS" name="Tata Consultancy Services"></market-price>
    <market-sparkline label="TCS today"></market-sparkline>
    <market-range></market-range>
  </div>
</section>

<market-holdings caption="Holdings" default-sort="current descending"></market-holdings>

<market-order hidden></market-order>

<script type="module">
  import "@samyakbhuta/ui-components/market-price";
  import "@samyakbhuta/ui-components/market-sparkline";
  import "@samyakbhuta/ui-components/market-range";
  import "@samyakbhuta/ui-components/market-holdings";
  import "@samyakbhuta/ui-components/market-order";
</script>
```

## 2. Prices from your feed

Each component shows what it's given, so a tick from your feed sets a few properties. Here `feed` stands for whatever your app uses: a WebSocket, polling, or a broker's SDK.

```ts
const today = new Map<string, number[]>(); // each symbol's prices so far today

feed.on("tick", ({ symbol, ltp, close, low, high }) => {
  const prices = [...(today.get(symbol) ?? []), ltp];
  today.set(symbol, prices);

  const row = document.querySelector(`.row:has(market-price[symbol="${symbol}"])`);
  if (!row) return;
  Object.assign(row.querySelector("market-price"), { price: ltp, previousClose: close });
  Object.assign(row.querySelector("market-sparkline"), { values: prices, previousClose: close });
  const range = row.querySelector("market-range");
  if (range) Object.assign(range, { low, high, value: ltp });
});
```

The ticker flashes green or red as each new price comes in, except for people who prefer reduced motion. It isn't read out on every tick, which would drown out everything else; if you offer price alerts, announce them yourself.

## 3. Holdings

Give the table your positions, with their latest prices, and set it again when prices change. It works out invested and current value, P&L and the day's change, and keeps each row by its symbol, so focus stays on a row's button while its numbers change.

```ts
const table = document.querySelector("market-holdings");
const positions = await api.holdings(); // [{ symbol, name, quantity, averagePrice }]

function showHoldings(prices) {
  table.holdings = positions.map((position) => ({
    ...position,
    lastPrice: prices[position.symbol].ltp,
    previousClose: prices[position.symbol].close,
  }));
}

table.actions = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
];
```

## 4. An order ticket from a holding

A holding's buttons fire `holdingaction` with the action and the symbol. Open the ticket for it, capped at what's held for a sell:

```ts
const ticket = document.querySelector("market-order");

table.addEventListener("holdingaction", (event) => {
  const { action, symbol } = event.detail.value;
  const held = positions.find((position) => position.symbol === symbol);
  Object.assign(ticket, {
    symbol,
    lastPrice: latest[symbol].ltp,
    maxQuantity: action === "sell" ? held.quantity : null,
    hidden: false,
  });
  ticket.api.setValue({ side: action, type: "market", quantity: action === "sell" ? held.quantity : 1 });
});

ticket.addEventListener("ordersubmit", async (event) => {
  const order = event.detail.value; // { symbol, side, type, quantity, price }
  await api.placeOrder(order);
  ticket.hidden = true;
});
```

The ticket checks the quantity against `lot-size` and a limit price against `tick-size` (₹0.05 by default) before `ordersubmit` fires, and says what's wrong if they don't fit. For futures and options, set `lot-size` to the contract's lot.

## 5. AI agents

Every market component joins ui-sdk's agent bridge, so an agent on the page can read prices, sort the holdings and fill in the ticket, with no tools to write:

```ts
import { createAgent } from "@ui-sdk/web/agent";

const agent = createAgent({
  // Ask the person before anything marked for them, like placing an order.
  allow: (step) => !step.confirm || confirm(step.confirm),
});
```

The ticket's submit button carries `data-agent-confirm` with what it'll do, like "Places an order to sell 12 TCS at the market price", so an agent can't place an order without the person saying yes. Give a holding's buttons a `confirm` sentence for the same. Your app should still confirm orders however it confirms them for people.
