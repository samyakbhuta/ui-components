import { createChange, definePrimitive, dispatch, type ChangeSource } from "@ui-sdk/core";
import { changeOf, toNumber } from "../market.ts";

/** One position: what you hold of an instrument, and what it cost. */
export type Holding = {
  /** The ticker, like `TCS`. Each holding's symbol is its key, so keep them unique. */
  symbol: string;
  /** The full name, like "Tata Consultancy Services". */
  name?: string;
  /** How many units: shares, or fund units, which may be fractional. */
  quantity: number;
  /** The average price paid for each unit. */
  averagePrice: number;
  /** The latest price (LTP). */
  lastPrice: number;
  /** The previous close, for the day's change. Without it, that cell stays empty. */
  previousClose?: number | null;
};

/** A holding with what it's worth worked out. */
export type HoldingRow = Holding & {
  invested: number;
  current: number;
  /** Profit or loss: current value less what was invested. */
  pnl: number;
  /** The same as a fraction of what was invested, or null when nothing was. */
  pnlPercent: number | null;
  /** The day's change on the whole position, or null without a previous close. */
  dayChange: number | null;
  dayPercent: number | null;
};

/** The sums of every row. */
export type HoldingTotals = {
  invested: number;
  current: number;
  pnl: number;
  pnlPercent: number | null;
  /** The day's change of the rows that have a previous close, or null when none do. */
  dayChange: number | null;
  dayPercent: number | null;
};

/** The columns, in order. Each sorts by its own number; `instrument` by symbol. */
export const holdingColumns = ["instrument", "quantity", "averagePrice", "lastPrice", "invested", "current", "pnl", "dayChange"] as const;
export type HoldingColumn = (typeof holdingColumns)[number];

export type HoldingSort = { column: HoldingColumn; direction: "ascending" | "descending" } | null;

/** A button on every row, like Buy or Sell. */
export type HoldingAction = {
  value: string;
  label: string;
  /**
   * What pressing it does, asked of the person before an AI agent may press it
   * (`data-agent-confirm`), like "Opens an order to sell". Without it, agents press freely.
   */
  confirm?: string;
};

/** What `holdingaction` reports: which action, on which holding. */
export type HoldingActionValue = { action: string; symbol: string };

/** Every word `<market-holdings>` shows. Override any of them through `strings`. */
export type HoldingsStrings = {
  caption: string;
  columns: Record<HoldingColumn, string>;
  /** The totals row's first cell. */
  total: string;
  /** Shown when there are no holdings. */
  empty: string;
  /** The heading of the actions column, for screen readers. */
  actions: string;
  /** A row button's name, so each says which holding it's for: "Sell TCS". */
  actionLabel: (action: HoldingAction, holding: Holding) => string;
};

export const defaultHoldingsStrings: HoldingsStrings = {
  caption: "Holdings",
  columns: {
    instrument: "Instrument",
    quantity: "Qty.",
    averagePrice: "Avg. cost",
    lastPrice: "LTP",
    invested: "Invested",
    current: "Cur. value",
    pnl: "P&L",
    dayChange: "Day's chg.",
  },
  total: "Total",
  empty: "No holdings yet.",
  actions: "Actions",
  actionLabel: (action, holding) => `${action.label} ${holding.symbol}`,
};

/** A holding's row, with its values worked out. */
export function holdingRow(holding: Holding): HoldingRow {
  const quantity = toNumber(holding.quantity) ?? 0;
  const averagePrice = toNumber(holding.averagePrice) ?? 0;
  const lastPrice = toNumber(holding.lastPrice) ?? 0;
  const previousClose = toNumber(holding.previousClose);
  const invested = quantity * averagePrice;
  const current = quantity * lastPrice;
  const day = changeOf(lastPrice, previousClose);
  return {
    ...holding,
    quantity,
    averagePrice,
    lastPrice,
    previousClose,
    invested,
    current,
    pnl: current - invested,
    pnlPercent: invested === 0 ? null : (current - invested) / invested,
    dayChange: day.change === null ? null : day.change * quantity,
    dayPercent: day.percent,
  };
}

/** The sums of the rows. */
export function holdingTotals(rows: HoldingRow[]): HoldingTotals {
  const invested = rows.reduce((sum, row) => sum + row.invested, 0);
  const current = rows.reduce((sum, row) => sum + row.current, 0);
  const withDay = rows.filter((row) => row.dayChange !== null);
  const dayChange = withDay.length ? withDay.reduce((sum, row) => sum + row.dayChange!, 0) : null;
  // The day's change as a fraction of what those rows were worth at the previous close.
  const before = withDay.reduce((sum, row) => sum + row.current - row.dayChange!, 0);
  return {
    invested,
    current,
    pnl: current - invested,
    pnlPercent: invested === 0 ? null : (current - invested) / invested,
    dayChange,
    dayPercent: dayChange === null || before === 0 ? null : dayChange / before,
  };
}

/** The rows in the order of `sort`, or as given without one. Rows without the value go last. */
export function sortRows(rows: HoldingRow[], sort: HoldingSort): HoldingRow[] {
  if (!sort) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sort.column === "instrument") return sign * a.symbol.localeCompare(b.symbol);
    const x = a[sort.column];
    const y = b[sort.column];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * (x - y);
  });
}

const isColumn = (value: unknown): value is HoldingColumn => holdingColumns.includes(value as HoldingColumn);

/** A sort from what was set: an object, or text like `"pnl descending"`. */
export function toSort(value: unknown): HoldingSort {
  if (value === null || value === undefined || value === "") return null;
  const [column, direction] = typeof value === "string" ? value.trim().split(/\s+/) : [(value as { column?: unknown }).column, (value as { direction?: unknown }).direction];
  if (!isColumn(column)) return null;
  return { column, direction: direction === "descending" ? "descending" : "ascending" };
}

export type HoldingsOptions = {
  holdings?: Holding[];
  /** The buttons on every row, in order, like Buy and Sell. */
  actions?: HoldingAction[];
  /** The table's caption, "Holdings" by default. */
  caption?: string;
  currency?: string;
  locale?: string;
  decimals?: number;
  strings?: Partial<HoldingsStrings>;
  /** The column the rows are sorted by, and which way; null keeps them as given. */
  sort?: HoldingSort | string;
  defaultSort?: HoldingSort | string;
  onSortChange?: (sort: HoldingSort, details: { reason: "press" | "imperative"; source: ChangeSource }) => void;
  onAction?: (value: HoldingActionValue, details: { reason: "press" | "imperative"; source: ChangeSource }) => void;
};

function shown(options: HoldingsOptions) {
  const strings = { ...defaultHoldingsStrings, ...options.strings, columns: { ...defaultHoldingsStrings.columns, ...options.strings?.columns } } as HoldingsStrings;
  const rows = (Array.isArray(options.holdings) ? options.holdings : []).map(holdingRow);
  return {
    rows,
    totals: holdingTotals(rows),
    actions: Array.isArray(options.actions) ? options.actions : [],
    caption: options.caption || strings.caption,
    currency: options.currency,
    locale: options.locale,
    decimals: options.decimals,
    strings,
  };
}

export const holdings = definePrimitive({
  name: "holdings",
  options: {
    holdings: "value",
    actions: "value",
    caption: "string",
    currency: "string",
    locale: "string",
    decimals: "number",
    strings: "value",
    sort: "value",
    defaultSort: "value",
    onSortChange: "callback",
    onAction: "callback",
  },
  controlled: ["sort"],
  state: (options: HoldingsOptions) => ({
    ...shown(options),
    sort: toSort(options.sort ?? options.defaultSort),
  }),
  sync: (options) => ({ ...shown(options), ...(options.sort === undefined ? {} : { sort: toSort(options.sort) }) }),
  api: (context) => {
    const change = createChange(context);
    const symbols = () => context.store.get().rows.map((row) => row.symbol);
    return {
      /**
       * Sorts by a column, or by a whole sort like `{ column: "pnl", direction: "descending" }`.
       * Without a direction, a new column starts with the biggest first (A to Z for the
       * instrument) and the same column flips. Null goes back to the order given. Returns false
       * when it was cancelled.
       */
      setSort(sort: HoldingColumn | Exclude<HoldingSort, null> | null, direction?: "ascending" | "descending", options: { event?: Event; source?: ChangeSource } = {}) {
        const reason = options.event || options.source ? "press" : "imperative";
        if (sort === null) return change("sort", null, { reason, event: options.event, source: options.source });
        // An agent's step sends the whole sort, as the state holds it.
        const column = typeof sort === "object" ? sort.column : sort;
        direction = typeof sort === "object" ? (sort.direction ?? direction) : direction;
        if (!isColumn(column)) throw new Error(`No column "${column}". Columns: ${holdingColumns.join(", ")}.`);
        const current = context.store.get().sort;
        const first = column === "instrument" ? "ascending" : "descending";
        const next = direction ?? (current?.column === column ? (current.direction === "ascending" ? "descending" : "ascending") : first);
        return change("sort", { column, direction: next }, { reason, event: options.event, source: options.source });
      },
      getSort: () => context.store.get().sort,
      /** Sets the sort it starts with, from the `default-sort` attribute, without an event. */
      startSort: (sort: HoldingSort) => {
        if (context.store.get().sort === null) context.store.set({ sort });
      },
      /** Presses an action on a holding, as its button does. Returns false when nothing happened. */
      act(action: string, symbol: string, options: { event?: Event; source?: ChangeSource } = {}) {
        if (!context.store.get().actions.some((item) => item.value === action)) {
          throw new Error(`No action "${action}". Actions: ${context.store.get().actions.map((item) => item.value).join(", ") || "none"}.`);
        }
        if (!symbols().includes(symbol)) throw new Error(`No holding "${symbol}". Holdings: ${symbols().join(", ") || "none"}.`);
        const reason = options.event || options.source ? "press" : "imperative";
        return !dispatch(context, "onAction", { action, symbol }, { reason, event: options.event, source: options.source });
      },
      /** The rows in the order shown, with their values worked out. */
      getRows: () => sortRows(context.store.get().rows, context.store.get().sort),
      getTotals: () => context.store.get().totals,
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state) => ({ "aria-label": state.caption, empty: state.rows.length ? undefined : "" }),
    }),
  }),
  // An agent sorts by name, and presses each row's buttons, which ask the person when marked.
  agent: { actions: ["setSort"] },
});
