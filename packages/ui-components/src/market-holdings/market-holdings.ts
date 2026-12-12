import "@ui-sdk/web/button";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import { directionOf, formatCount, formatMoney, formatPercent, marketFormat, type MarketFormat } from "../market.ts";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import {
  holdingColumns,
  holdings,
  sortRows,
  toSort,
  type Holding,
  type HoldingAction,
  type HoldingActionValue,
  type HoldingColumn,
  type HoldingRow,
  type HoldingSort,
  type HoldingsStrings,
  type HoldingTotals,
} from "./holdings.ts";
import styles from "./market-holdings.css?inline";

export { defaultHoldingsStrings, holdingColumns, holdingRow, holdings, holdingTotals, sortRows, toSort } from "./holdings.ts";
export type { Holding, HoldingAction, HoldingActionValue, HoldingColumn, HoldingRow, HoldingSort, HoldingsOptions, HoldingsStrings, HoldingTotals } from "./holdings.ts";

/** What `sortchange` carries in `event.detail`. */
export type HoldingsSortChangeDetail = { value: HoldingSort; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** What `holdingaction` carries in `event.detail`: the action's `value` and the holding's `symbol`. */
export type HoldingActionDetail = { value: HoldingActionValue; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type HoldingsEvents = {
  sortchange: CustomEvent<HoldingsSortChangeDetail>;
  holdingaction: CustomEvent<HoldingActionDetail>;
};

/** Every event `<market-holdings>` takes listeners for: its own and the usual HTML ones. */
export interface HoldingsElementEventMap extends HTMLElementEventMap, HoldingsEvents {}

/**
 * `<market-holdings>`: a table of positions, with quantity, average cost, last price, invested and
 * current value, profit and loss, and the day's change, sortable by any column, with a totals row
 * and optional buttons on each row, like Buy and Sell. It's the `holdings` primitive
 * (`holdings.ts`) rendered as a custom element. See README.md beside this file.
 */
export interface MarketHoldingsElement extends HTMLElement {
  holdings: Holding[];
  actions: HoldingAction[];
  caption: string;
  currency: string;
  locale: string;
  decimals: number;
  strings: Partial<HoldingsStrings> | undefined;
  /** Controls the sort: what was set, an object or text like `"pnl descending"`. `api.getSort()` reads the sort in use. Setting it doesn't fire `sortchange`. */
  sort: HoldingSort | string | undefined;
  api: {
    setSort(sort: HoldingColumn | Exclude<HoldingSort, null> | null, direction?: "ascending" | "descending"): boolean;
    getSort(): HoldingSort;
    act(action: string, symbol: string): boolean;
    getRows(): HoldingRow[];
    getTotals(): HoldingTotals;
  };
  addEventListener<K extends keyof HoldingsElementEventMap>(
    type: K,
    listener: (this: MarketHoldingsElement, event: HoldingsElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof HoldingsElementEventMap>(
    type: K,
    listener: (this: MarketHoldingsElement, event: HoldingsElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof holdings>;

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, part?: string) => {
  const element = document.createElement(name);
  if (part) element.dataset.part = part;
  return element;
};

/** Which columns are numbers, right-aligned. */
const numeric = (column: HoldingColumn) => column !== "instrument";

/** A money cell with its percent beneath, coloured by which way it went. */
function changeCell(cell: HTMLElement, amount: number | null, percent: number | null, format: MarketFormat) {
  cell.dataset.direction = directionOf(amount, format.decimals);
  const [money, fraction] = cell.children as unknown as [HTMLElement, HTMLElement];
  money.textContent = formatMoney(amount, format, { sign: true });
  fraction.textContent = formatPercent(percent, format, { sign: true });
}

function moneyCells(td: HTMLTableCellElement) {
  td.append(tag("span", "amount"), tag("span", "percent"));
  return td;
}

/** One row's cells, built once and filled by `fillRow`. */
function buildRow(symbol: string) {
  const tr = tag("tr");
  tr.dataset.symbol = symbol;
  for (const column of holdingColumns) {
    const cell = column === "instrument" ? tag("th") : tag("td");
    cell.dataset.column = column;
    if (column === "instrument") {
      (cell as HTMLTableCellElement).scope = "row";
      cell.append(tag("span", "symbol"), tag("span", "name"));
    }
    if (column === "pnl" || column === "dayChange") moneyCells(cell as HTMLTableCellElement);
    tr.append(cell);
  }
  return tr;
}

function fillRow(tr: HTMLTableRowElement, row: HoldingRow, format: MarketFormat) {
  const cell = (column: HoldingColumn) => tr.querySelector<HTMLElement>(`:scope > [data-column='${column}']`)!;
  cell("instrument").querySelector("[data-part='symbol']")!.textContent = row.symbol;
  const name = cell("instrument").querySelector<HTMLElement>("[data-part='name']")!;
  name.textContent = row.name ?? "";
  name.hidden = !row.name;
  cell("quantity").textContent = formatCount(row.quantity, format);
  cell("averagePrice").textContent = formatMoney(row.averagePrice, format);
  cell("lastPrice").textContent = formatMoney(row.lastPrice, format);
  cell("invested").textContent = formatMoney(row.invested, format);
  cell("current").textContent = formatMoney(row.current, format);
  changeCell(cell("pnl"), row.pnl, row.pnlPercent, format);
  changeCell(cell("dayChange"), row.dayChange, row.dayPercent, format);
}

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > [data-part='scroller']")) {
    // The sort is an object, so it isn't an attribute ui-sdk reflects; the attributes give its words.
    const host = el as MarketHoldingsElement & { defaultSort?: unknown };
    const written = el.getAttribute("sort");
    if (written !== null && host.sort === undefined) host.sort = written;
    const start = el.getAttribute("default-sort");
    if (start !== null && host.defaultSort === undefined) instance.api.startSort(toSort(start));
    const scroller = tag("div", "scroller");
    const table = tag("table", "table");
    const head = tag("thead");
    const headRow = tag("tr");
    for (const column of holdingColumns) {
      const th = tag("th");
      th.scope = "col";
      th.dataset.column = column;
      const wrapper = tag("ui-button" as "span", "sort");
      const button = tag("button");
      button.type = "button";
      button.append(tag("span", "heading"), tag("span", "arrow"));
      button.lastElementChild!.setAttribute("aria-hidden", "true");
      wrapper.append(button);
      wrapper.addEventListener("action", (event) => instance.api.setSort(column, undefined, { source: (event as CustomEvent<UiActionDetail>).detail.source }));
      th.append(wrapper);
      headRow.append(th);
    }
    const actionsHead = tag("th", "actions-heading");
    actionsHead.scope = "col";
    headRow.append(actionsHead);
    head.append(headRow);

    const foot = tag("tfoot");
    const totals = buildRow("");
    delete totals.dataset.symbol;
    totals.dataset.part = "totals";
    totals.append(tag("td"));
    foot.append(totals);

    const emptyRow = tag("tr", "empty");
    const emptyCell = tag("td");
    emptyCell.colSpan = holdingColumns.length + 1;
    emptyRow.append(emptyCell);

    table.append(tag("caption", "caption"), head, tag("tbody", "body"), foot);
    scroller.append(table);
    el.replaceChildren(scroller);
    remember(el, () => ({ rows: new Map<string, HTMLTableRowElement>(), actions: "", emptyRow }));
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;
  const memory = remember(el, () => ({ rows: new Map<string, HTMLTableRowElement>(), actions: "", emptyRow: tag("tr") }));

  const actionButtons = (actions: HoldingAction[], holding: Holding, strings: HoldingsStrings) => {
    const group = tag("td", "actions");
    for (const action of actions) {
      const wrapper = tag("ui-button" as "span", "action");
      wrapper.dataset.value = action.value;
      needsPerson(wrapper, action.confirm ?? "");
      const button = tag("button");
      button.type = "button";
      button.textContent = action.label;
      button.setAttribute("aria-label", strings.actionLabel(action, holding));
      wrapper.append(button);
      wrapper.addEventListener("action", (event) => instance.api.act(action.value, holding.symbol, { source: (event as CustomEvent<UiActionDetail>).detail.source }));
      group.append(wrapper);
    }
    return group;
  };

  const sync = () => {
    const { rows, totals, actions, caption, sort, strings, currency, locale, decimals } = instance.get();
    const format = marketFormat({ currency, locale, decimals });
    part("caption").textContent = caption;

    for (const th of el.querySelectorAll<HTMLTableCellElement>(":scope thead th[data-column]")) {
      const column = th.dataset.column as HoldingColumn;
      th.toggleAttribute("data-numeric", numeric(column));
      th.querySelector("[data-part='heading']")!.textContent = strings.columns[column];
      const sorted = sort?.column === column ? sort.direction : null;
      if (sorted) th.setAttribute("aria-sort", sorted);
      else th.removeAttribute("aria-sort");
      th.querySelector("[data-part='arrow']")!.textContent = sorted === "ascending" ? "▲" : sorted === "descending" ? "▼" : "";
    }
    const actionsHead = part("actions-heading");
    actionsHead.hidden = actions.length === 0;
    actionsHead.textContent = strings.actions;

    // Rows are kept by symbol, so a new price doesn't rebuild a row or lose focus on its buttons.
    const actionsKey = JSON.stringify([actions, strings.actionLabel.toString()]);
    const rebuildActions = actionsKey !== memory.actions;
    memory.actions = actionsKey;
    const body = part("body");
    const seen = new Set<string>();
    const ordered = sortRows(rows, sort).map((row) => {
      seen.add(row.symbol);
      let tr = memory.rows.get(row.symbol);
      if (!tr) {
        tr = buildRow(row.symbol);
        memory.rows.set(row.symbol, tr);
      }
      fillRow(tr, row, format);
      const existing = tr.querySelector(":scope > [data-part='actions']");
      if (rebuildActions || !existing) {
        const next = actionButtons(actions, row, strings);
        if (existing) existing.replaceWith(next);
        else tr.append(next);
      }
      (tr.querySelector(":scope > [data-part='actions']") as HTMLElement).hidden = actions.length === 0;
      return tr;
    });
    for (const symbol of [...memory.rows.keys()]) if (!seen.has(symbol)) memory.rows.delete(symbol);
    if (ordered.length) {
      // Moving a row that holds focus would lose it, so only rows out of place are moved.
      ordered.forEach((tr, index) => {
        if (body.children[index] !== tr) body.insertBefore(tr, body.children[index] ?? null);
      });
      while (body.children.length > ordered.length) body.lastElementChild!.remove();
    } else {
      memory.emptyRow.firstElementChild!.textContent = strings.empty;
      body.replaceChildren(memory.emptyRow);
    }

    const foot = part<HTMLTableRowElement>("totals");
    foot.parentElement!.hidden = rows.length === 0;
    const cell = (column: HoldingColumn) => foot.querySelector<HTMLElement>(`:scope > [data-column='${column}']`)!;
    cell("instrument").querySelector("[data-part='symbol']")!.textContent = strings.total;
    (cell("instrument").querySelector("[data-part='name']") as HTMLElement).hidden = true;
    cell("invested").textContent = formatMoney(totals.invested, format);
    cell("current").textContent = formatMoney(totals.current, format);
    changeCell(cell("pnl"), totals.pnl, totals.pnlPercent, format);
    changeCell(cell("dayChange"), totals.dayChange, totals.dayPercent, format);
    (foot.lastElementChild as HTMLElement).hidden = actions.length === 0;
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(holdings, {
  root: {
    tag: "market-holdings",
    display: "block",
    events: { onAction: "holdingaction", onSortChange: "sortchange" },
    api: ["setSort", "getSort", "act", "getRows", "getTotals"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const MarketHoldingsElement = parts.Root as unknown as { new (): MarketHoldingsElement; prototype: MarketHoldingsElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "market-holdings": MarketHoldingsElement;
  }
}
