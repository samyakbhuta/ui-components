import "@ui-sdk/web/checkbox";
import "@ui-sdk/web/input";
import "@ui-sdk/web/pagination";
import type { ChangeSource } from "@ui-sdk/core";
import { matchRanges, matchSegments } from "@ui-sdk/core/text-match";
import { createParts, wrappedButton } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import {
  cellText,
  dataTable,
  toDataSort,
  view,
  type DataColumn,
  type DataRow,
  type DataSelectable,
  type DataSort,
  type DataTableReason,
  type DataTableStrings,
} from "./data-table.ts";
import styles from "./uc-data-table.css?inline";

export { cellText, dataTable, defaultDataTableStrings, isNumeric, keyOf, searchDataRows, sortDataRows, toDataSort } from "./data-table.ts";
export type { DataColumn, DataColumnType, DataRow, DataSelectable, DataSort, DataTableChangeOptions, DataTableOptions, DataTableReason, DataTableStrings } from "./data-table.ts";

/** What a change event carries in `event.detail`. */
export type DataTableChangeDetail<T> = { value: T; reason: DataTableReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type DataTableEvents = {
  sortchange: CustomEvent<DataTableChangeDetail<DataSort>>;
  searchchange: CustomEvent<DataTableChangeDetail<string>>;
  pagechange: CustomEvent<DataTableChangeDetail<number>>;
  selectedchange: CustomEvent<DataTableChangeDetail<string[]>>;
};

/** Every event `<uc-data-table>` takes listeners for: its own and the usual HTML ones. */
export interface DataTableElementEventMap extends HTMLElementEventMap, DataTableEvents {}

/**
 * `<uc-data-table>`: rows of data in a native table, with sortable columns, a search box, pages and
 * row selection, built from ui-sdk's Checkbox, Input and Pagination. It's the `dataTable`
 * primitive (`data-table.ts`) rendered as a custom element. See README.md beside this file.
 */
export interface UcDataTableElement extends HTMLElement {
  columns: DataColumn<any>[];
  rows: DataRow[];
  rowKey: string;
  caption: string;
  locale: string;
  currency: string;
  searchable: boolean;
  /** Controls the search text. Setting it doesn't fire `searchchange`. */
  search: string | undefined;
  pageSize: number;
  /** Controls the page, from 1. Setting it doesn't fire `pagechange`. */
  page: number | undefined;
  selectable: DataSelectable | string;
  /** Controls which rows are selected, by key. Setting it doesn't fire `selectedchange`. */
  selected: string[] | undefined;
  /** Controls the sort: an object, or text like `"name descending"`. Setting it doesn't fire `sortchange`. */
  sort: DataSort | string | undefined;
  strings: Partial<DataTableStrings> | undefined;
  api: {
    setSort(sort: string | Exclude<DataSort, null> | null, direction?: "ascending" | "descending"): boolean;
    getSort(): DataSort;
    setSearch(search: string): boolean;
    getSearch(): string;
    setPage(page: number): boolean;
    getPage(): number;
    getPageCount(): number;
    select(key: string, selected?: boolean): boolean;
    selectAll(selected?: boolean): boolean;
    getSelected(): string[];
    getSelectedRows(): DataRow[];
    getRows(): DataRow[];
    getPageRows(): DataRow[];
  };
  addEventListener<K extends keyof DataTableElementEventMap>(
    type: K,
    listener: (this: UcDataTableElement, event: DataTableElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof DataTableElementEventMap>(
    type: K,
    listener: (this: UcDataTableElement, event: DataTableElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof dataTable>;
type Checkable = HTMLElement & { checked: boolean | "indeterminate" };

const icon = (name: string, d: string, width = 2) =>
  `<svg data-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

const make = (name: string, attributes: Record<string, string> = {}) => {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

function checkbox() {
  const box = make("ui-checkbox") as Checkable;
  const indicator = make("ui-checkbox-indicator");
  indicator.innerHTML = icon("check", "M5 12.5l4.5 4.5L19 7.5", 3) + icon("mixed", "M6 12h12", 3);
  box.append(indicator);
  return box;
}

/** Writes text into a cell, marking what the search matched. Text only, never HTML. */
function fill(cell: HTMLElement, text: string, query: string) {
  const ranges = query ? matchRanges(text, query, "contains") : [];
  if (!ranges.length) {
    if (cell.childElementCount || cell.textContent !== text) cell.textContent = text;
    return;
  }
  cell.replaceChildren(
    ...matchSegments(text, ranges).map((segment) => {
      if (!segment.match) return document.createTextNode(segment.text);
      const mark = document.createElement("mark");
      mark.textContent = segment.text;
      return mark;
    }),
  );
}

type ChangeDetail = { value: unknown; event?: Event; source?: ChangeSource };

/**
 * Builds the parts and fills them with text. The parts' roles, ARIA and state attributes come from
 * the primitive's slots; ui-sdk's Input, Checkbox and Pagination inside are set from its state.
 */
function render(el: HTMLElement, instance: Instance) {
  const host = el as UcDataTableElement & { defaultSort?: unknown };
  const memory = remember(el, () => ({
    built: false,
    head: "",
    rows: new Map<string, HTMLElement>(),
  }));

  if (!memory.built || !el.querySelector(":scope > uc-data-table-scroller")) {
    memory.built = true;
    memory.head = "";
    memory.rows.clear();
    // The sort is an object, so it isn't an attribute ui-sdk reflects; the attributes give its words.
    const written = el.getAttribute("sort");
    if (written !== null && host.sort === undefined) host.sort = written;
    const start = el.getAttribute("default-sort");
    if (start !== null && host.defaultSort === undefined) instance.api.startSort(toDataSort(start));

    const toolbar = make("uc-data-table-toolbar");
    toolbar.innerHTML = `
      <ui-input-group>
        <ui-input><input type="search" autocomplete="off"></ui-input>
        <ui-input-clear><button type="button">${icon("clear", "M6 6l12 12M18 6L6 18")}</button></ui-input-clear>
      </ui-input-group>`;

    const scroller = make("uc-data-table-scroller");
    const table = make("uc-data-table-table");
    table.append(make("uc-data-table-caption"), make("uc-data-table-head"), make("uc-data-table-body"));
    scroller.append(table, make("uc-data-table-empty"));

    const footer = make("uc-data-table-footer");
    const pagination = make("ui-pagination");
    pagination.innerHTML = `
      <ui-pagination-list>
        <ui-pagination-item><ui-pagination-previous><button type="button">${icon("previous", "M15 6l-6 6 6 6")}</button></ui-pagination-previous></ui-pagination-item>
        <template><ui-pagination-item><ui-pagination-link><button type="button"></button></ui-pagination-link></ui-pagination-item></template>
        <template data-ellipsis><ui-pagination-item><ui-pagination-ellipsis>…</ui-pagination-ellipsis></ui-pagination-item></template>
        <ui-pagination-item><ui-pagination-next><button type="button">${icon("next", "M9 6l6 6-6 6")}</button></ui-pagination-next></ui-pagination-item>
      </ui-pagination-list>`;
    pagination.addEventListener("pagechange", (event) => {
      const detail = (event as CustomEvent<ChangeDetail>).detail;
      // The table owns the page: the pagination only asks, and follows the table's state.
      event.preventDefault();
      instance.api.setPage(Number(detail.value), { event: detail.event, source: detail.source ?? "virtual" });
      // A cancelled change puts the part back once its handler returns, so the table catches up after.
      queueMicrotask(sync);
    });
    footer.append(make("uc-data-table-summary"), pagination);
    el.replaceChildren(toolbar, scroller, footer);
  }

  const find = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(`:scope ${selector}`)!;

  /** The heading row, rebuilt only when the columns or the selection mode change. */
  const buildHead = (columns: DataColumn[], selectable: DataSelectable) => {
    const row = make("uc-data-table-head-row");
    if (selectable !== "none") {
      const heading = make("uc-data-table-select-heading");
      if (selectable === "multiple") {
        const all = checkbox();
        all.addEventListener("checkedchange", (event) => {
          const detail = (event as CustomEvent<ChangeDetail>).detail;
          event.preventDefault();
          instance.api.selectAll(detail.value === true, { event: detail.event, source: detail.source ?? "virtual" });
          queueMicrotask(sync);
        });
        heading.append(all);
      }
      row.append(heading);
    }
    for (const column of columns) {
      const heading = make("uc-data-table-heading", { value: column.key });
      const label = make("span");
      if (column.sortable === false) heading.append(label);
      else {
        const sort = make("uc-data-table-sort", { column: column.key });
        const button = make("button");
        button.append(label);
        button.insertAdjacentHTML("beforeend", icon("ascending", "M6 15l6-6 6 6") + icon("descending", "M6 9l6 6 6-6"));
        sort.append(button);
        heading.append(sort);
      }
      row.append(heading);
    }
    find("uc-data-table-head").replaceChildren(row);
    // Rows are built for the old columns, so they're built again.
    memory.rows.clear();
  };

  const buildRow = (key: string, columns: DataColumn[], selectable: DataSelectable) => {
    const row = make("uc-data-table-row", { value: key });
    if (selectable !== "none") {
      const cell = make("uc-data-table-select");
      const box = checkbox();
      box.addEventListener("checkedchange", (event) => {
        const detail = (event as CustomEvent<ChangeDetail>).detail;
        event.preventDefault();
        instance.api.select(key, detail.value === true, { event: detail.event, source: detail.source ?? "virtual" });
        queueMicrotask(sync);
      });
      cell.append(box);
      row.append(cell);
    }
    for (const column of columns) row.append(make("uc-data-table-cell", { column: column.key }));
    return row;
  };

  const sync = () => {
    const state = instance.get();
    const { columns, selectable, strings: s, search, selected, caption, pageSize } = state;
    const shown = view(state);
    const query = search.trim();

    const toolbar = find("uc-data-table-toolbar");
    const input = toolbar.querySelector("input")!;
    if (input.value !== search) input.value = search;
    input.placeholder = s.searchPlaceholder;
    input.setAttribute("aria-label", s.search);
    toolbar.querySelector("ui-input-clear button")!.setAttribute("aria-label", s.clearSearch);

    find("uc-data-table-caption").textContent = caption;

    const headKey = JSON.stringify([columns.map((column) => [column.key, column.type, column.sortable]), selectable]);
    if (headKey !== memory.head) {
      memory.head = headKey;
      buildHead(columns, selectable);
    }
    for (const heading of el.querySelectorAll<HTMLElement>(":scope uc-data-table-heading")) {
      const column = columns.find((item) => item.key === heading.getAttribute("value"))!;
      heading.querySelector("span")!.textContent = column.label;
    }

    const chosen = new Set(selected);
    const all = find<Checkable>("uc-data-table-select-heading ui-checkbox");
    if (all) {
      const keys = shown.matching.map(shown.keyOf);
      const count = keys.filter((key) => chosen.has(key)).length;
      all.checked = count === 0 ? false : count === keys.length ? true : "indeterminate";
      all.setAttribute("aria-label", s.selectAll);
      all.toggleAttribute("disabled", keys.length === 0);
    }

    // Rows are kept by key, so new data doesn't rebuild a row or lose focus on its checkbox.
    const body = find("uc-data-table-body");
    const seen = new Set<string>();
    const ordered = shown.pageRows.map((data) => {
      const key = shown.keyOf(data);
      seen.add(key);
      let row = memory.rows.get(key);
      if (!row) memory.rows.set(key, (row = buildRow(key, columns, selectable)));
      const cells = row.querySelectorAll<HTMLElement>(":scope > uc-data-table-cell");
      const texts = columns.map((column) => cellText(column, data, shown.settings));
      columns.forEach((column, index) => fill(cells[index], texts[index], column.searchable === false ? "" : query));
      const box = row.querySelector<Checkable>("ui-checkbox");
      if (box) {
        box.checked = chosen.has(key);
        box.setAttribute("aria-label", s.selectRow(texts[0] || key));
      }
      return row;
    });
    for (const key of [...memory.rows.keys()]) if (!seen.has(key)) memory.rows.delete(key);
    // Moving a row that holds focus would lose it, so only rows out of place are moved.
    ordered.forEach((row, index) => {
      if (body.children[index] !== row) body.insertBefore(row, body.children[index] ?? null);
    });
    while (body.children.length > ordered.length) body.lastElementChild!.remove();
    find("uc-data-table-empty").textContent = state.rows.length && query ? s.noMatches(query) : s.empty;

    const counts = s.summary({ from: shown.from, to: shown.to, matching: shown.matching.length, total: state.rows.length });
    const known = new Set(state.rows.map(shown.keyOf));
    const picked = selectable === "none" ? "" : s.selected(selected.filter((key) => known.has(key)).length);
    find("uc-data-table-summary").textContent = [counts, picked].filter(Boolean).join(" · ");

    const pagination = find<HTMLElement & { page: number }>("ui-pagination");
    pagination.hidden = !pageSize || shown.pageCount < 2;
    pagination.setAttribute("aria-label", s.pages);
    pagination.setAttribute("page-count", String(shown.pageCount));
    if (pagination.page !== shown.page) pagination.page = shown.page;
    find("ui-pagination-previous button").setAttribute("aria-label", s.previous);
    find("ui-pagination-next button").setAttribute("aria-label", s.next);
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(dataTable, {
  root: {
    tag: "uc-data-table",
    display: "block",
    events: { onSortChange: "sortchange", onSearchChange: "searchchange", onPageChange: "pagechange", onSelectedChange: "selectedchange" },
    api: ["setSort", "getSort", "setSearch", "getSearch", "setPage", "getPage", "getPageCount", "select", "selectAll", "getSelected", "getSelectedRows", "getRows", "getPageRows"],
    render: (el, instance) => render(el, instance),
  },
  toolbar: { tag: "uc-data-table-toolbar", display: "block" },
  scroller: { tag: "uc-data-table-scroller", display: "block" },
  table: { tag: "uc-data-table-table", display: "table" },
  caption: { tag: "uc-data-table-caption", display: "block" },
  head: { tag: "uc-data-table-head", display: "table-header-group" },
  "head-row": { tag: "uc-data-table-head-row", display: "table-row" },
  "select-heading": { tag: "uc-data-table-select-heading", display: "table-cell" },
  heading: { tag: "uc-data-table-heading", display: "table-cell" },
  sort: { tag: "uc-data-table-sort", display: "contents", target: wrappedButton },
  body: { tag: "uc-data-table-body", display: "table-row-group" },
  row: { tag: "uc-data-table-row", display: "table-row" },
  select: { tag: "uc-data-table-select", display: "table-cell" },
  cell: { tag: "uc-data-table-cell", display: "table-cell" },
  empty: { tag: "uc-data-table-empty", display: "block" },
  footer: { tag: "uc-data-table-footer", display: "block" },
  summary: { tag: "uc-data-table-summary", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcDataTableElement = parts.Root as unknown as { new (): UcDataTableElement; prototype: UcDataTableElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-data-table": UcDataTableElement;
  }
}
