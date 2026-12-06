import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, test } from "vitest";
import "./market-holdings.ts";
import { type Holding, holdingRow, holdings as holdingsPrimitive, holdingTotals, type MarketHoldingsElement } from "./market-holdings.ts";

const sample: Holding[] = [
  { symbol: "TCS", name: "Tata Consultancy Services", quantity: 12, averagePrice: 3421.5, lastPrice: 3895.2, previousClose: 3871.05 },
  { symbol: "HDFCBANK", name: "HDFC Bank", quantity: 400, averagePrice: 1812.6, lastPrice: 1708.9, previousClose: 1719.4 },
  { symbol: "PPFAS", quantity: 1520.347, averagePrice: 62.18, lastPrice: 88.92 },
];

async function mount(markup = `<market-holdings></market-holdings>`, setup?: (table: MarketHoldingsElement) => void) {
  document.body.innerHTML = markup;
  const table = document.querySelector("market-holdings")!;
  table.holdings = sample;
  setup?.(table);
  await settle();
  const events: string[] = [];
  table.addEventListener("sortchange", (event) => events.push(`sort ${JSON.stringify(event.detail.value)} ${event.detail.reason}`));
  table.addEventListener("holdingaction", (event) => events.push(`action ${event.detail.value.action} ${event.detail.value.symbol} ${event.detail.reason}`));
  return { table, events, view: within(table) };
}

const symbols = (table: Element) => [...table.querySelectorAll("tbody tr")].map((row) => row.getAttribute("data-symbol"));
const cell = (table: Element, symbol: string, column: string) => table.querySelector(`tr[data-symbol='${symbol}'] [data-column='${column}']`)!;

test("each row works out invested, current value, P&L and the day's change, written in lakhs", async () => {
  const { table, view } = await mount();
  expect(within(document.body).getByRole("table", { name: "Holdings" })).toBeTruthy();
  expect(view.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Instrument", "Qty.", "Avg. cost", "LTP", "Invested", "Cur. value", "P&L", "Day's chg."]);
  expect(view.getByRole("rowheader", { name: /HDFCBANK/ }).textContent).toBe("HDFCBANKHDFC Bank");
  expect(cell(table, "HDFCBANK", "invested").textContent).toBe("₹7,25,040.00");
  expect(cell(table, "HDFCBANK", "current").textContent).toBe("₹6,83,560.00");
  expect(cell(table, "HDFCBANK", "pnl").textContent).toBe("-₹41,480.00-5.72%");
  expect(cell(table, "HDFCBANK", "pnl").getAttribute("data-direction")).toBe("down");
  expect(cell(table, "HDFCBANK", "dayChange").textContent).toBe("-₹4,200.00-0.61%");
  expect(cell(table, "TCS", "pnl").getAttribute("data-direction")).toBe("up");
  // Fund units can be fractional, and without a previous close the day's cell stays empty.
  expect(cell(table, "PPFAS", "quantity").textContent).toBe("1,520.347");
  expect(cell(table, "PPFAS", "dayChange").textContent).toBe("");
});

test("the totals row adds up every row, and the day's percent is of the rows that have a close", async () => {
  const { table } = await mount();
  const totals = table.querySelector("[data-part='totals']")!;
  expect(totals.querySelector("[data-column='instrument']")!.textContent).toBe("Total");
  const sums = holdingTotals(sample.map(holdingRow));
  expect(table.api.getTotals()).toEqual(sums);
  expect(sums.invested).toBeCloseTo(12 * 3421.5 + 400 * 1812.6 + 1520.347 * 62.18, 2);
  expect(sums.dayChange).toBeCloseTo(12 * (3895.2 - 3871.05) + 400 * (1708.9 - 1719.4), 4);
  expect(sums.dayPercent).toBeCloseTo(sums.dayChange! / (12 * 3871.05 + 400 * 1719.4), 6);
  expect(totals.querySelector("[data-column='invested']")!.textContent).toBe("₹8,60,633.18");
});

test("a column heading sorts, biggest first, then flips; aria-sort says which", async () => {
  const user = userEvent.setup();
  const { table, events, view } = await mount();
  expect(symbols(table)).toEqual(["TCS", "HDFCBANK", "PPFAS"]);
  await user.click(view.getByRole("button", { name: "P&L" }));
  expect(symbols(table)).toEqual(["PPFAS", "TCS", "HDFCBANK"]);
  expect(view.getByRole("columnheader", { name: /P&L/ }).getAttribute("aria-sort")).toBe("descending");
  await user.click(view.getByRole("button", { name: "P&L" }));
  expect(symbols(table)).toEqual(["HDFCBANK", "TCS", "PPFAS"]);
  expect(view.getByRole("columnheader", { name: /P&L/ }).getAttribute("aria-sort")).toBe("ascending");
  // The instrument starts A to Z, and rows without a value go last.
  await user.click(view.getByRole("button", { name: "Instrument" }));
  expect(symbols(table)).toEqual(["HDFCBANK", "PPFAS", "TCS"]);
  table.api.setSort("dayChange", "ascending");
  await settle();
  expect(symbols(table)).toEqual(["HDFCBANK", "TCS", "PPFAS"]);
  expect(events).toEqual([
    'sort {"column":"pnl","direction":"descending"} press',
    'sort {"column":"pnl","direction":"ascending"} press',
    'sort {"column":"instrument","direction":"ascending"} press',
    'sort {"column":"dayChange","direction":"ascending"} imperative',
  ]);
  expect(view.getAllByRole("columnheader").filter((header) => header.hasAttribute("aria-sort"))).toHaveLength(1);
});

test("a controlled sort follows the attribute, and a cancelled sortchange keeps the order", async () => {
  const user = userEvent.setup();
  const { table, view } = await mount(`<market-holdings sort="current descending"></market-holdings>`);
  expect(symbols(table)).toEqual(["HDFCBANK", "PPFAS", "TCS"]);
  // Controlled, so a press asks and the app decides.
  await user.click(view.getByRole("button", { name: "Qty." }));
  expect(symbols(table)).toEqual(["HDFCBANK", "PPFAS", "TCS"]);
  table.sort = "quantity ascending";
  await settle();
  expect(symbols(table)).toEqual(["TCS", "HDFCBANK", "PPFAS"]);

  const free = document.createElement("market-holdings");
  free.holdings = sample;
  document.body.append(free);
  await settle();
  free.addEventListener("sortchange", (event) => event.preventDefault());
  expect(free.api.setSort("pnl")).toBe(false);
  expect(free.api.getSort()).toBeNull();
  expect(() => free.api.setSort("nope" as "pnl")).toThrow('No column "nope"');
});

test("row buttons say which holding they're for, and report the action and symbol", async () => {
  const user = userEvent.setup();
  const { table, events, view } = await mount(undefined, (t) => {
    t.actions = [
      { value: "buy", label: "Buy" },
      { value: "sell", label: "Sell", confirm: "Opens a sell order" },
    ];
  });
  await user.click(view.getByRole("button", { name: "Sell HDFCBANK" }));
  expect(table.api.act("buy", "TCS")).toBe(true);
  expect(events).toEqual(["action sell HDFCBANK press", "action buy TCS imperative"]);
  expect(view.getByRole("button", { name: "Sell TCS" }).closest("ui-button")!.getAttribute("data-agent-confirm")).toBe("Opens a sell order");
  expect(() => table.api.act("buy", "WIPRO")).toThrow('No holding "WIPRO"');
  expect(() => table.api.act("hold", "TCS")).toThrow('No action "hold"');
});

test("new prices keep each row and its buttons, so focus stays put", async () => {
  const { table, view } = await mount(undefined, (t) => (t.actions = [{ value: "sell", label: "Sell" }]));
  const button = view.getByRole("button", { name: "Sell TCS" });
  const row = button.closest("tr");
  button.focus();
  table.holdings = sample.map((holding) => (holding.symbol === "TCS" ? { ...holding, lastPrice: 4000 } : holding));
  await settle();
  expect(view.getByRole("button", { name: "Sell TCS" })).toBe(button);
  expect(button.closest("tr")).toBe(row);
  expect(document.activeElement).toBe(button);
  expect(cell(table, "TCS", "lastPrice").textContent).toBe("₹4,000.00");
  // A holding that's gone loses its row.
  table.holdings = sample.slice(1);
  await settle();
  expect(symbols(table)).toEqual(["HDFCBANK", "PPFAS"]);
});

test("without actions there's no actions column; without holdings it says so", async () => {
  const { table, view } = await mount();
  expect(view.queryByRole("columnheader", { name: "Actions" })).toBeNull();
  table.holdings = [];
  await settle();
  expect(table.hasAttribute("empty")).toBe(true);
  expect(table.querySelector("tbody")!.textContent).toBe("No holdings yet.");
  expect(table.querySelector("tfoot")!.hidden).toBe(true);
});

test("strings and caption replace its words", async () => {
  const { table, view } = await mount(`<market-holdings caption="Equity"></market-holdings>`);
  expect(within(document.body).getByRole("group", { name: "Equity" })).toBe(table);
  table.strings = { columns: { lastPrice: "Last" } as never, total: "All" };
  await settle();
  expect(view.getByRole("button", { name: "Last" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Avg. cost" })).toBeTruthy();
  expect(table.querySelector("[data-part='totals'] [data-part='symbol']")!.textContent).toBe("All");
});

test("an agent sorts by name, and is asked before pressing a marked button", async () => {
  const { table, events } = await mount(undefined, (t) => (t.actions = [{ value: "sell", label: "Sell", confirm: "Opens a sell order" }]));
  const asked: string[] = [];
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm;
    },
  });
  const sorted = await agent.act({ steps: [{ ref: "Holdings", action: "setSort", args: [{ column: "pnl", direction: "descending" }] }] });
  expect(sorted.ok, sorted.error?.message).toBe(true);
  expect(table.api.getSort()).toEqual({ column: "pnl", direction: "descending" });
  const sold = await agent.act({ steps: [{ ref: "Sell TCS", action: "press" }] });
  expect(sold.ok).toBe(false);
  expect(asked).toEqual(["Opens a sell order"]);
  expect(events).toEqual(['sort {"column":"pnl","direction":"descending"} imperative']);
});

test("the primitive renders on a server", () => {
  checkServer(holdingsPrimitive, { holdings: sample, caption: "Mine" }, "<root></root>");
  const view = mountPrimitive(holdingsPrimitive, { holdings: [] }, "<root></root>");
  try {
    expect(view.part("root")!.getAttribute("aria-label")).toBe("Holdings");
    expect(view.part("root")!.hasAttribute("empty")).toBe(true);
    expect(view.api.setSort("pnl")).toBe(true);
    expect(view.changes.at(-1)).toMatchObject({ key: "sort", value: { column: "pnl", direction: "descending" }, reason: "imperative" });
  } finally {
    view.unmount();
  }
});

test("default-sort sets where it starts, without an event, and a controlled sort takes the event's value back", async () => {
  const user = userEvent.setup();
  const { table, events, view } = await mount(`<market-holdings default-sort="invested ascending"></market-holdings>`);
  expect(symbols(table)).toEqual(["TCS", "PPFAS", "HDFCBANK"]);
  expect(events).toEqual([]);
  // An app that controls the sort sets it from each sortchange, as an object.
  table.addEventListener("sortchange", (event) => (table.sort = event.detail.value ?? ""));
  table.sort = { column: "pnl", direction: "descending" };
  await settle();
  await user.click(view.getByRole("button", { name: "Instrument" }));
  expect(table.api.getSort()).toEqual({ column: "instrument", direction: "ascending" });
  expect(symbols(table)).toEqual(["HDFCBANK", "PPFAS", "TCS"]);
});
