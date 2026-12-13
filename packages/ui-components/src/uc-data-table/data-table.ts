import { createChange, definePrimitive, pageLocale, type ChangeSource } from "@ui-sdk/core";
import { matchRanges } from "@ui-sdk/core/text-match";

/** How a column's values are shown, aligned and sorted. */
export type DataColumnType = "text" | "number" | "currency" | "percent" | "date";

/** One column: which field of a row it shows, and how. */
export type DataColumn<Row = DataRow> = {
  /** The row's field it shows, like `"email"`. Each column's key is its name in a sort. */
  key: string;
  /** The column heading. */
  label: string;
  /** `text` by default. Numbers, money and percents sit at the end of the cell and sort as numbers; dates sort by time. */
  type?: DataColumnType;
  /** Whether its heading sorts the rows. True by default. */
  sortable?: boolean;
  /** Whether the search looks in it. True by default. */
  searchable?: boolean;
  /** For `currency`: an ISO 4217 code, like `"EUR"`. The table's `currency` otherwise. */
  currency?: string;
  /** Digits after the decimal point, for numbers, money and percents. */
  decimals?: number;
  /** Your own text for a value. It's shown as text, never as HTML. */
  format?: (value: unknown, row: Row) => string;
};

/** A row: any object. Its `id` (or the field named by `row-key`) keeps it apart from the others. */
export type DataRow = Record<string, unknown>;

/** The rows' order: a column's key and a direction, or null for the order given. */
export type DataSort = { column: string; direction: "ascending" | "descending" } | null;

/** How rows can be selected. */
export type DataSelectable = "none" | "single" | "multiple";

/** Every word `<uc-data-table>` shows. Override any of them through `strings`. */
export type DataTableStrings = {
  /** The search box's name. */
  search: string;
  /** The search box's placeholder. */
  searchPlaceholder: string;
  /** The button that empties the search box. */
  clearSearch: string;
  /** Shown when there are no rows. */
  empty: string;
  /** Shown when no row matches the search. */
  noMatches: (query: string) => string;
  /** The line under the table: how many rows are shown. */
  summary: (shown: { from: number; to: number; matching: number; total: number }) => string;
  /** How many rows are selected, beside the summary. Empty when none are. */
  selected: (count: number) => string;
  /** The checkbox in the heading row. */
  selectAll: string;
  /** Each row's checkbox, named by the row's first column. */
  selectRow: (name: string) => string;
  /** The pagination's name. */
  pages: string;
  previous: string;
  next: string;
};

export const defaultDataTableStrings: DataTableStrings = {
  search: "Search",
  searchPlaceholder: "Search…",
  clearSearch: "Clear search",
  empty: "Nothing here yet.",
  noMatches: (query) => `No rows match “${query}”.`,
  summary: ({ from, to, matching, total }) => {
    if (matching === 0) return total === 0 ? "" : `0 of ${total} rows`;
    const range = from === 1 && to === matching ? `${matching} ${matching === 1 ? "row" : "rows"}` : `${from}–${to} of ${matching}`;
    return matching === total ? range : `${range} (filtered from ${total})`;
  },
  selected: (count) => (count ? `${count} selected` : ""),
  selectAll: "Select all rows",
  selectRow: (name) => `Select ${name}`,
  pages: "Pages",
  previous: "Previous page",
  next: "Next page",
};

export type DataTableOptions<Row extends DataRow = DataRow> = {
  columns?: DataColumn<Row>[];
  rows?: Row[];
  /** The field that keeps rows apart, `id` by default. Rows without it are kept by position. */
  rowKey?: string;
  /** The table's caption, and its name. */
  caption?: string;
  /** How numbers and dates are written. The page's language by default. */
  locale?: string;
  /** The ISO 4217 code for `currency` columns that don't set their own. `USD` by default. */
  currency?: string;
  /** Shows a search box over the table. */
  searchable?: boolean;
  /** Controls the search text. */
  search?: string;
  defaultSearch?: string;
  /** Rows per page. 0, the default, shows every row. */
  pageSize?: number;
  /** Controls the page, from 1. */
  page?: number;
  defaultPage?: number;
  selectable?: DataSelectable | string;
  /** Controls which rows are selected, by key. */
  selected?: string[];
  defaultSelected?: string[];
  /** Controls the sort: an object, or text like `"name descending"`. */
  sort?: DataSort | string;
  defaultSort?: DataSort | string;
  strings?: Partial<DataTableStrings>;
  onSortChange?: (sort: DataSort, details: { reason: DataTableReason; source: ChangeSource }) => void;
  onSearchChange?: (search: string, details: { reason: DataTableReason; source: ChangeSource }) => void;
  onPageChange?: (page: number, details: { reason: DataTableReason; source: ChangeSource }) => void;
  onSelectedChange?: (selected: string[], details: { reason: DataTableReason; source: ChangeSource }) => void;
};

/** Why a change happened: a person (`press`, `input`), a new search moving back to page 1 (`search`), or your code or an agent (`imperative`). */
export type DataTableReason = "press" | "input" | "search" | "imperative";

/** What a method takes besides its value: the event and how it happened, for changes a person makes. */
export type DataTableChangeOptions = { event?: Event; source?: ChangeSource };

const numericTypes: DataColumnType[] = ["number", "currency", "percent"];

/** Whether a column's values sit at the end of the cell. */
export const isNumeric = (column: DataColumn<never>) => numericTypes.includes(column.type ?? "text");

/** A key for every row: its own, or its position. */
export function keyOf(row: DataRow, index: number, rowKey = "id"): string {
  const own = row?.[rowKey];
  return own === undefined || own === null || own === "" ? `#${index}` : String(own);
}

function toTime(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === "number") return value;
  if (typeof value !== "string" || !value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

const formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function formatter<T extends Intl.NumberFormat | Intl.DateTimeFormat>(kind: "number" | "date", locale: string | undefined, options: Intl.NumberFormatOptions | Intl.DateTimeFormatOptions): T {
  const key = JSON.stringify([kind, locale, options]);
  let made = formatters.get(key);
  if (!made) {
    try {
      made = kind === "number" ? new Intl.NumberFormat(locale, options) : new Intl.DateTimeFormat(locale, options as Intl.DateTimeFormatOptions);
    } catch {
      // A locale or currency code the browser doesn't know falls back to its own.
      made = kind === "number" ? new Intl.NumberFormat(undefined, { maximumFractionDigits: (options as Intl.NumberFormatOptions).maximumFractionDigits }) : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
    }
    formatters.set(key, made);
  }
  return made as T;
}

/** A cell's text: the column's own `format`, or the value written for its type. Empty for no value. */
export function cellText<Row extends DataRow>(column: DataColumn<Row>, row: Row, settings: { locale?: string; currency?: string } = {}): string {
  const value = row?.[column.key];
  if (column.format) return String(column.format(value, row) ?? "");
  if (value === undefined || value === null || value === "") return "";
  const locale = settings.locale || undefined;
  const digits = column.decimals;
  const fixed = digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits };
  switch (column.type ?? "text") {
    case "number": {
      const number = toNumber(value);
      return number === null ? String(value) : formatter<Intl.NumberFormat>("number", locale, fixed).format(number);
    }
    case "currency": {
      const number = toNumber(value);
      const currency = column.currency || settings.currency || "USD";
      return number === null ? String(value) : formatter<Intl.NumberFormat>("number", locale, { style: "currency", currency, ...fixed }).format(number);
    }
    case "percent": {
      // A percent column holds fractions: 0.125 is 12.5%.
      const number = toNumber(value);
      return number === null ? String(value) : formatter<Intl.NumberFormat>("number", locale, { style: "percent", maximumFractionDigits: digits ?? 1, minimumFractionDigits: digits ?? 0 }).format(number);
    }
    case "date": {
      const time = toTime(value);
      // A date alone, like "2026-03-01", is that day wherever the reader is.
      const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
      return time === null ? String(value) : formatter<Intl.DateTimeFormat>("date", locale, { dateStyle: "medium", ...(dateOnly ? { timeZone: "UTC" } : {}) }).format(time);
    }
    default:
      return String(value);
  }
}

const collators = new Map<string, Intl.Collator>();
function collator(locale: string | undefined) {
  const key = locale ?? "";
  let made = collators.get(key);
  if (!made) {
    try {
      made = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
    } catch {
      made = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    }
    collators.set(key, made);
  }
  return made;
}

/** The rows in the order of `sort`, or as given without one. Rows without a value go last either way. Equal rows keep their order. */
export function sortDataRows<Row extends DataRow>(rows: Row[], columns: DataColumn<Row>[], sort: DataSort, settings: { locale?: string; currency?: string } = {}): Row[] {
  if (!sort) return rows;
  const column = columns.find((item) => item.key === sort.column);
  if (!column) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  const type = column.type ?? "text";
  const read = (row: Row): number | string | null => {
    if (column.format && type === "text") return cellText(column, row, settings) || null;
    const value = row?.[column.key];
    if (type === "date") return toTime(value);
    if (numericTypes.includes(type)) return toNumber(value);
    return value === undefined || value === null || value === "" ? null : String(value);
  };
  const compare = collator(settings.locale);
  return rows
    .map((row, index) => ({ row, index, value: read(row) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) return a.value === b.value ? a.index - b.index : a.value === null ? 1 : -1;
      const order = typeof a.value === "number" && typeof b.value === "number" ? a.value - b.value : compare.compare(String(a.value), String(b.value));
      return order === 0 ? a.index - b.index : sign * order;
    })
    .map(({ row }) => row);
}

/** The rows whose shown text, in any searchable column, contains the query. Case and accents count only where the page's language counts them. */
export function searchDataRows<Row extends DataRow>(rows: Row[], columns: DataColumn<Row>[], query: string, settings: { locale?: string; currency?: string } = {}): Row[] {
  const wanted = query.trim();
  if (!wanted) return rows;
  const looked = columns.filter((column) => column.searchable !== false);
  return rows.filter((row) => looked.some((column) => matchRanges(cellText(column, row, settings), wanted, "contains").length > 0));
}

/** A sort from what was set: an object, or text like `"name descending"`. */
export function toDataSort(value: unknown): DataSort {
  if (value === null || value === undefined || value === "") return null;
  const [column, direction] = typeof value === "string" ? value.trim().split(/\s+/) : [(value as { column?: unknown }).column, (value as { direction?: unknown }).direction];
  if (typeof column !== "string" || !column) return null;
  return { column, direction: direction === "descending" ? "descending" : "ascending" };
}

const toSelectable = (value: unknown): DataSelectable => (value === "single" || value === "multiple" ? value : "none");
const toKeys = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : typeof value === "string" && value ? value.split(/[\s,]+/).filter(Boolean) : []);

function shown(options: DataTableOptions) {
  const strings = { ...defaultDataTableStrings, ...options.strings } as DataTableStrings;
  return {
    columns: (Array.isArray(options.columns) ? options.columns : []).filter((column) => column && typeof column.key === "string"),
    rows: Array.isArray(options.rows) ? options.rows : [],
    rowKey: options.rowKey || "id",
    caption: options.caption ?? "",
    locale: options.locale || undefined,
    currency: options.currency || undefined,
    searchable: options.searchable === true,
    pageSize: Math.max(0, Math.floor(Number(options.pageSize) || 0)),
    selectable: toSelectable(options.selectable),
    strings,
  };
}

export type DataTableState = ReturnType<typeof shown> & { sort: DataSort; search: string; page: number; selected: string[] };

/** What the table shows now: the rows that match, in order, the page of them, and the counts. */
export function view(state: DataTableState) {
  let made = views.get(state);
  if (!made) views.set(state, (made = compute(state)));
  return made;
}

const views = new WeakMap<DataTableState, ReturnType<typeof compute>>();

function compute(state: DataTableState) {
  const settings = { locale: state.locale ?? pageLocale(), currency: state.currency };
  const keyed = new Map(state.rows.map((row, index) => [row, keyOf(row, index, state.rowKey)]));
  const matching = sortDataRows(searchDataRows(state.rows, state.columns, state.search, settings), state.columns, state.sort, settings);
  const pageCount = state.pageSize ? Math.max(1, Math.ceil(matching.length / state.pageSize)) : 1;
  const page = Math.min(Math.max(1, state.page), pageCount);
  const start = state.pageSize ? (page - 1) * state.pageSize : 0;
  const pageRows = state.pageSize ? matching.slice(start, start + state.pageSize) : matching;
  return {
    settings,
    matching,
    pageRows,
    keyOf: (row: DataRow) => keyed.get(row) ?? "",
    page,
    pageCount,
    from: matching.length ? start + 1 : 0,
    to: start + pageRows.length,
  };
}

export const dataTable = definePrimitive({
  name: "data-table",
  options: {
    columns: "value",
    rows: "value",
    rowKey: "string",
    caption: "string",
    locale: "string",
    currency: "string",
    searchable: "boolean",
    search: "string",
    defaultSearch: "string",
    pageSize: "number",
    page: "number",
    defaultPage: "number",
    selectable: "string",
    selected: "value",
    defaultSelected: "value",
    sort: "value",
    defaultSort: "value",
    strings: "value",
    onSortChange: "callback",
    onSearchChange: "callback",
    onPageChange: "callback",
    onSelectedChange: "callback",
  },
  controlled: ["sort", "search", "page", "selected"],
  state: (options: DataTableOptions): DataTableState => ({
    ...shown(options),
    sort: toDataSort(options.sort ?? options.defaultSort),
    search: options.search ?? options.defaultSearch ?? "",
    page: Math.max(1, Math.floor(Number(options.page ?? options.defaultPage) || 1)),
    selected: toKeys(options.selected ?? options.defaultSelected),
  }),
  sync: (options) => ({
    ...shown(options),
    ...(options.sort === undefined ? {} : { sort: toDataSort(options.sort) }),
    ...(options.search === undefined ? {} : { search: options.search ?? "" }),
    ...(options.page === undefined ? {} : { page: Math.max(1, Math.floor(Number(options.page) || 1)) }),
    ...(options.selected === undefined ? {} : { selected: toKeys(options.selected) }),
  }),
  api: (context) => {
    const change = createChange(context);
    const get = () => context.store.get();
    const how = (options: DataTableChangeOptions, person: DataTableReason) => ({
      reason: options.event || options.source ? person : ("imperative" as const),
      event: options.event,
      source: options.source,
    });
    const keys = () => get().rows.map((row, index) => keyOf(row, index, get().rowKey));
    const api = {
      /**
       * Sorts by a column's key, or by a whole sort like `{ column: "joined", direction: "descending" }`.
       * Without a direction, a heading steps through ascending, descending and back to the order
       * given. Null goes back to that order. Returns false when it was cancelled or nothing changed.
       */
      setSort(sort: string | Exclude<DataSort, null> | null, direction?: "ascending" | "descending", options: DataTableChangeOptions = {}) {
        const details = how(options, "press");
        if (sort === null) return change("sort", null, details);
        // An agent's step sends the whole sort, as the state holds it.
        const column = typeof sort === "object" ? sort.column : sort;
        direction = typeof sort === "object" ? (sort.direction ?? direction) : direction;
        const known = get().columns;
        if (!known.some((item) => item.key === column)) throw new Error(`No column "${column}". Columns: ${known.map((item) => item.key).join(", ") || "none"}.`);
        const current = get().sort;
        if (!direction) {
          if (current?.column !== column) direction = "ascending";
          else if (current.direction === "ascending") direction = "descending";
          else return change("sort", null, details);
        }
        return change("sort", { column, direction }, details);
      },
      getSort: () => get().sort,
      /** Sets the sort it starts with, from the `default-sort` attribute, without an event. */
      startSort: (sort: DataSort) => {
        if (get().sort === null) context.store.set({ sort });
      },
      /** Searches the rows, as typing in the search box does. A new search goes back to page 1. */
      setSearch(search: string, options: DataTableChangeOptions = {}) {
        const text = String(search ?? "");
        const done = change("search", text, how(options, "input"));
        if (done && get().page !== 1) change("page", 1, { reason: "search", event: options.event, source: options.source });
        return done;
      },
      getSearch: () => get().search,
      /** Goes to a page, from 1, clamped to the pages there are. */
      setPage(page: number, options: DataTableChangeOptions = {}) {
        const { pageCount } = view(get());
        const next = Math.min(Math.max(1, Math.floor(Number(page) || 1)), pageCount);
        return change("page", next, how(options, "press"));
      },
      getPage: () => view(get()).page,
      getPageCount: () => view(get()).pageCount,
      /**
       * Selects a row by its key, or unselects it with `false`. Without a second argument it
       * toggles. In a `single` table, selecting one unselects the rest.
       */
      select(key: string, selected?: boolean, options: DataTableChangeOptions = {}) {
        const { selectable } = get();
        if (selectable === "none") throw new Error(`The table isn't selectable. Set selectable to "single" or "multiple".`);
        const wanted = String(key);
        if (!keys().includes(wanted)) throw new Error(`No row "${wanted}". Rows: ${keys().slice(0, 20).join(", ") || "none"}.`);
        const current = get().selected;
        const on = selected ?? !current.includes(wanted);
        const next = on ? (selectable === "single" ? [wanted] : current.includes(wanted) ? current : [...current, wanted]) : current.filter((item) => item !== wanted);
        return change("selected", next, how(options, "press"));
      },
      /** Selects every row that matches the search, or unselects them with `false`. Only in a `multiple` table. */
      selectAll(selected = true, options: DataTableChangeOptions = {}) {
        if (get().selectable !== "multiple") throw new Error(`Only a table with selectable="multiple" can select all.`);
        const state = get();
        const { matching, keyOf: key } = view(state);
        const visible = matching.map(key);
        const next = selected ? [...new Set([...state.selected, ...visible])] : state.selected.filter((item) => !visible.includes(item));
        return change("selected", next, how(options, "press"));
      },
      /** The selected rows' keys. */
      getSelected: () => get().selected.filter((key) => keys().includes(key)),
      /** The selected rows themselves, in the order given. */
      getSelectedRows: () => {
        const chosen = new Set(get().selected);
        return get().rows.filter((row, index) => chosen.has(keyOf(row, index, get().rowKey)));
      },
      /** Every row that matches the search, in the order shown, across all pages. */
      getRows: () => view(get()).matching,
      /** The rows on the page shown. */
      getPageRows: () => view(get()).pageRows,
    };
    return api;
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state) => ({ "aria-label": state.caption || undefined, "data-empty": state.rows.length ? undefined : "" }),
    }),
    // The search box is ui-sdk's Input. Its typing bubbles here, as does its Clear button's.
    toolbar: slot({
      attrs: (state) => ({ hidden: state.searchable ? undefined : "" }),
      on: {
        input: (event, { api }) => {
          if (event.target instanceof HTMLInputElement) api.setSearch(event.target.value, { event, source: "keyboard" });
        },
      },
    }),
    scroller: slot({}),
    table: slot({
      role: "table",
      attrs: (state, part) => ({ "aria-labelledby": state.caption ? `${part.id}-caption` : undefined }),
    }),
    caption: slot({
      role: "caption",
      attrs: (state, part) => ({ id: `${part.id}-caption`, hidden: state.caption ? undefined : "" }),
    }),
    head: slot({ role: "rowgroup" }),
    "head-row": slot({ role: "row" }),
    "select-heading": slot({ role: "columnheader" }),
    heading: slot<{ value: string }>({
      role: "columnheader",
      props: { value: "key" },
      attrs: (state, part) => {
        const column = state.columns.find((item) => item.key === part.key);
        return {
          "aria-sort": state.sort?.column === part.key ? state.sort.direction : undefined,
          "data-numeric": column && isNumeric(column) ? "" : undefined,
        };
      },
    }),
    sort: slot<{ column: string }>({
      role: "button",
      focus: "native",
      props: { column: "string" },
      attrs: (state, part) => ({ type: "button", "data-sort": state.sort?.column === part.props.column ? state.sort.direction : undefined }),
      press: ({ api, props }, event) => api.setSort(props.column, undefined, { event, source: event ? undefined : "virtual" }),
    }),
    body: slot({ role: "rowgroup" }),
    row: slot<{ value: string }>({
      role: "row",
      props: { value: "key" },
      attrs: (state, part) => ({ "data-selected": state.selected.includes(part.key) ? "" : undefined }),
    }),
    select: slot({ role: "cell" }),
    cell: slot<{ column: string }>({
      role: (state, part) => (state.columns[0]?.key === part.props.column ? "rowheader" : "cell"),
      roles: ["cell", "rowheader"],
      props: { column: "string" },
      attrs: (state, part) => {
        const column = state.columns.find((item) => item.key === part.props.column);
        return { "data-numeric": column && isNumeric(column) ? "" : undefined };
      },
    }),
    empty: slot({
      attrs: (state) => ({ hidden: view(state).pageRows.length ? "" : undefined }),
    }),
    footer: slot({
      attrs: (state) => {
        const shown = view(state);
        const paged = state.pageSize > 0 && shown.pageCount > 1;
        return { hidden: paged || state.rows.length > 0 ? undefined : "" };
      },
    }),
    summary: slot({ role: "status" }),
  }),
  // An agent sorts, searches, pages and selects by name.
  agent: { actions: ["setSort", "setSearch", "setPage", "select", "selectAll"] },
});
