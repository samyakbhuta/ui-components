# `<market-holdings>`

A table of what you hold: each instrument's quantity, average cost, last traded price (LTP), what you invested, what it's worth now, the profit or loss, and the day's change, with a totals row. Any column sorts, and each row can have buttons, like **Buy** and **Sell**.

It's built as a ui-sdk primitive, `holdings` (in `holdings.ts`), rendered as a custom element with ui-sdk's `createParts`, so its changes report a reason and a source like ui-sdk's own components. It works out every value from the holdings you give it, and fetches nothing.

```ts
import "@samyakbhuta/ui-components/market-holdings"; // registers <market-holdings>, and loads its CSS
```

```html
<market-holdings caption="Equity holdings" sort="pnl descending"></market-holdings>
```

```ts
const table = document.querySelector("market-holdings")!;
table.holdings = [
  { symbol: "TCS", name: "Tata Consultancy Services", quantity: 12, averagePrice: 3421.5, lastPrice: 3895.2, previousClose: 3871.05 },
  { symbol: "HDFCBANK", name: "HDFC Bank", quantity: 40, averagePrice: 1612.35, lastPrice: 1708.9, previousClose: 1719.4 },
  { symbol: "NIFTYBEES", name: "Nippon India ETF Nifty 50 BeES", quantity: 150, averagePrice: 241.12, lastPrice: 268.45, previousClose: 267.1 },
];
table.actions = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell", confirm: "Opens a sell order" },
];
table.addEventListener("holdingaction", (event) => {
  const { action, symbol } = event.detail.value;
  openOrderTicket(symbol, action); // like a <market-order>
});
```

When prices change, set `holdings` again with the new `lastPrice`s. Rows are kept by symbol, so focus stays on a row's button while its numbers change.

## What each column shows

| Column | Worked out as |
| --- | --- |
| Instrument | The symbol, with the name under it. |
| Qty. | `quantity`. Fund units may be fractional. |
| Avg. cost | `averagePrice`. |
| LTP | `lastPrice`. |
| Invested | quantity × average cost. |
| Cur. value | quantity × LTP. |
| P&L | current value − invested, with the percent of what was invested under it. |
| Day's chg. | quantity × (LTP − previous close), with the day's percent under it. Empty without `previousClose`. |

The totals row adds up Invested, Cur. value, P&L and Day's chg. The day's percent is of what the rows with a previous close were worth at that close.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `caption` | `Holdings` | The table's caption, and its name. |
| `sort` | none | Controls the sort, as a column and a direction, like `pnl descending`. Columns: `instrument`, `quantity`, `averagePrice`, `lastPrice`, `invested`, `current`, `pnl`, `dayChange`. Read as the table starts; after that, set the `sort` property. |
| `default-sort` | none | The sort it starts with, read once, in the same words. Without either, the rows keep your order. |
| `currency` | `INR` | An ISO 4217 code. Empty for plain numbers. |
| `locale` | `en-IN` | How numbers are written; `en-IN` groups in lakhs and crores. |
| `decimals` | `2` | Digits after the decimal point, for money. |
| `empty` | set by the element | Present while there are no holdings. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `holdings` | `{ symbol, name?, quantity, averagePrice, lastPrice, previousClose? }[]` | The positions, keyed by `symbol`. |
| `actions` | `{ value, label, confirm? }[]` | The buttons on every row, in order. Each is named with its holding, like "Sell TCS". A `value` of `buy` or `sell` takes that colour. `confirm` is the sentence the person is asked before an agent presses it. |
| `sort` | `{ column, direction } \| string \| null` | Controls the sort, as an object or the attribute's words. Set it again from `sortchange`, like `table.sort = event.detail.value`. Setting it doesn't fire `sortchange`. |
| `defaultSort` | `{ column, direction } \| string` | The sort it starts with, read once. |
| `caption`, `currency`, `locale`, `decimals` | | The same as the attributes. |
| `strings` | `Partial<HoldingsStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.setSort(column, direction?)` | Sorts, as a column heading does, and fires `sortchange`. Without a direction, a new column starts biggest first (A to Z for the instrument) and the same column flips. `null` goes back to your order. Also takes `{ column, direction }`. |
| `api.getSort()` | The sort in use, or `null`. |
| `api.act(action, symbol)` | Presses a row's button, and fires `holdingaction`. Throws for an action or symbol it doesn't have. Returns `false` when a listener cancelled it. |
| `api.getRows()` | The rows in the order shown, with every value worked out. |
| `api.getTotals()` | `{ invested, current, pnl, pnlPercent, dayChange, dayPercent }`. |

`holdingRow()`, `holdingTotals()` and `sortRows()`, exported beside the element, do the same sums without one.

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `sortchange` | `{ value, reason, source }` | The sort is changing. `value` is `{ column, direction }`, or `null`. `reason` is `"press"` for a column heading, `"imperative"` for `api.setSort()` and agents; `source` says how: `"mouse"`, `"keyboard"`, `"agent"`… `preventDefault()` keeps the sort as it was. |
| `holdingaction` | `{ value: { action, symbol }, reason, source }` | A row's button was pressed (`"press"`), or `api.act()` was called (`"imperative"`). Cancelable. |

Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

## Translation

| String | Default |
| --- | --- |
| `caption` | `Holdings`: used when there's no `caption` attribute |
| `columns` | `{ instrument: "Instrument", quantity: "Qty.", averagePrice: "Avg. cost", lastPrice: "LTP", invested: "Invested", current: "Cur. value", pnl: "P&L", dayChange: "Day's chg." }`; set only the ones to change |
| `total` | `Total`: the totals row's first cell |
| `empty` | `No holdings yet.` |
| `actions` | `Actions`: the heading of the buttons' column |
| `actionLabel(action, holding)` | `Sell TCS`: each row button's name |

## Accessibility

- It's a native `<table>` with a caption, column headers, and each row headed by its instrument, so screen readers say which holding and which column a number belongs to.
- Each column heading is a button that sorts. The sorted column carries `aria-sort`; the arrow beside it is hidden from screen readers.
- Rise and fall show by sign as well as colour (+₹4,000.00, −6.25%). Both colours are at least 4.5:1 against the page, in light and dark.
- Row buttons are named with their holding, like "Buy INFY", so neither a screen reader nor an agent has to guess which row a "Buy" is in.
- Agents see the table through ui-sdk's agent bridge as a `holdings` component that can `setSort`, and press the row buttons, which are ui-sdk Buttons. A button with `confirm` carries `data-agent-confirm`, so the bridge asks the person first.
- On a narrow screen the table scrolls sideways inside its border.

## Styling

The CSS sits in the `market-holdings` cascade layer.

Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it: rises use `--ui-success`, falls `--ui-destructive`, labels `--ui-muted-foreground`, borders `--ui-border`, focus rings `--ui-primary`.

**Custom properties:**
- `--market-up`, `--market-down`, `--market-muted`: shared by every market component
- `--market-holdings-border`: the border and row lines
- `--market-holdings-accent`: focus rings
- `--market-holdings-radius`

**Parts:** `[data-part="scroller"]`, `table`, `caption`, each `th[data-column]` with its `sort` button (holding `heading` and `arrow`), the rows `tr[data-symbol]` with a cell per `[data-column]` and `actions` holding each `action` (with `data-value`), `symbol`, `name`, `amount` and `percent` in cells, `totals` and `empty`. A P&L or day's change cell carries `data-direction="up"`, `"down"` or `"flat"`.

## Tests

`market-holdings.test.ts` covers the worked-out values and totals in lakhs, sorting by heading, by `sort` and by `api.setSort()`, cancelling a sort, row buttons and what they report, rows kept while prices change, no holdings, translation, agent use (sorting, and a button that asks the person first), and the primitive rendering on a server. `e2e/market.spec.ts` covers the table on the demo page in a real browser: sorting with the keyboard, contrast in light and dark, and phone width.
