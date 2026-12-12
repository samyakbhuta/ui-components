import "@ui-sdk/web/button";
import "@ui-sdk/web/checkbox";
import "@ui-sdk/web/input";
import "@ui-sdk/web/pagination";
import type { ChangeSource } from "@ui-sdk/core";
import { matchRanges, matchSegments } from "@ui-sdk/core/text-match";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import {
  cellText,
  dataTable,
  isNumeric,
  toSort,
  view,
  type DataColumn,
  type DataRow,
  type DataSelectable,
  type DataSort,
  type DataTableReason,
  type DataTableStrings,
} from "./data-table.ts";
import styles from "./uc-data-table.css?inline";

export { cellText, dataTable, defaultDataTableStrings, isNumeric, keyOf, searchRows, sortRows, toSort } from "./data-table.ts";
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

const check =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const dash =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>';
const chevron = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, part?: string) => {
  const element = document.createElement(name);
  if (part) element.dataset.part = part;
  return element;
};

function checkbox(part: string) {
  const box = document.createElement("ui-checkbox") as Checkable;
  box.dataset.part = part;
  const indicator = document.createElement("ui-checkbox-indicator");
  indicator.innerHTML = `<span data-part="check">${check}</span><span data-part="mixed">${dash}</span>`;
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

function render(el: HTMLElement, instance: Instance) {
  const host = el as UcDataTableElement & { defaultSort?: unknown };
  const memory = remember(el, () => ({
    built: false,
    head: "",
    rows: new Map<string, HTMLTableRowElement>(),
  }));

  if (!memory.built || !el.querySelector(":scope > [data-part='scroller']")) {
    memory.built = true;
    memory.head = "";
    memory.rows.clear();
    // The sort is an object, so it isn't an attribute ui-sdk reflects; the attributes give its words.
    const written = el.getAttribute("sort");
    if (written !== null && host.sort === undefined) host.sort = written;
    const start = el.getAttribute("default-sort");
    if (start !== null && host.defaultSort === undefined) instance.api.startSort(toSort(start));

    const toolbar = tag("div", "toolbar");
    const group = document.createElement("ui-input-group");
    group.dataset.part = "search";
    const field = document.createElement("ui-input");
    const input = tag("input");
    input.type = "search";
    input.autocomplete = "off";
    input.addEventListener("input", (event) => instance.api.setSearch(input.value, { event, source: "keyboard" }));
    field.append(input);
    const clear = document.createElement("ui-input-clear");
    const clearButton = tag("button");
    clearButton.type = "button";
    clearButton.innerHTML = chevron("M6 6l12 12M18 6L6 18");
    clear.append(clearButton);
    // ui-sdk's Clear empties the box and fires `input`, which searches again.
    group.append(field, clear);
    toolbar.append(group);

    const scroller = tag("div", "scroller");
    const table = tag("table", "table");
    table.append(tag("caption", "caption"), tag("thead", "head"), tag("tbody", "body"));
    scroller.append(table);

    const footer = tag("div", "footer");
    const summary = tag("p", "summary");
    summary.setAttribute("role", "status");
    const pagination = document.createElement("ui-pagination");
    pagination.dataset.part = "pagination";
    pagination.innerHTML = `
      <ui-pagination-list>
        <ui-pagination-item><ui-pagination-previous><button type="button" data-part="previous">${chevron("M15 6l-6 6 6 6")}</button></ui-pagination-previous></ui-pagination-item>
        <template><ui-pagination-item><ui-pagination-link><button type="button"></button></ui-pagination-link></ui-pagination-item></template>
        <template data-ellipsis><ui-pagination-item><ui-pagination-ellipsis>…</ui-pagination-ellipsis></ui-pagination-item></template>
        <ui-pagination-item><ui-pagination-next><button type="button" data-part="next">${chevron("M9 6l6 6-6 6")}</button></ui-pagination-next></ui-pagination-item>
      </ui-pagination-list>`;
    pagination.addEventListener("pagechange", (event) => {
      const detail = (event as CustomEvent<{ value: number; event?: Event; source?: ChangeSource }>).detail;
      // The table owns the page: the pagination only asks, and follows the table's state.
      event.preventDefault();
      instance.api.setPage(detail.value, { event: detail.event, source: detail.source ?? "virtual" });
        // A cancelled change puts the part back once its handler returns, so the table catches up after.
        queueMicrotask(sync);
    });
    footer.append(summary, pagination);
    el.replaceChildren(toolbar, scroller, footer);
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;

  /** The heading row, rebuilt only when the columns or the selection mode change. */
  const buildHead = (columns: DataColumn[], selectable: DataSelectable) => {
    const row = tag("tr");
    if (selectable !== "none") {
      const th = tag("th", "select-heading");
      th.scope = "col";
      if (selectable === "multiple") {
        const all = checkbox("select-all");
        all.addEventListener("checkedchange", (event) => {
          const detail = (event as CustomEvent<{ value: boolean | "indeterminate"; event?: Event; source?: ChangeSource }>).detail;
          event.preventDefault();
          instance.api.selectAll(detail.value === true, { event: detail.event, source: detail.source ?? "virtual" });
        // A cancelled change puts the part back once its handler returns, so the table catches up after.
        queueMicrotask(sync);
        });
        th.append(all);
      }
      row.append(th);
    }
    for (const column of columns) {
      const th = tag("th");
      th.scope = "col";
      th.dataset.column = column.key;
      th.toggleAttribute("data-numeric", isNumeric(column));
      if (column.sortable === false) {
        th.append(tag("span", "heading"));
      } else {
        const wrapper = document.createElement("ui-button");
        wrapper.dataset.part = "sort";
        const button = tag("button");
        button.type = "button";
        const arrow = tag("span", "arrow");
        arrow.setAttribute("aria-hidden", "true");
        button.append(tag("span", "heading"), arrow);
        wrapper.append(button);
        wrapper.addEventListener("action", (event) => instance.api.setSort(column.key, undefined, { source: (event as CustomEvent<UiActionDetail>).detail.source }));
        th.append(wrapper);
      }
      row.append(th);
    }
    part("head").replaceChildren(row);
    // Rows are built for the old columns, so they're built again.
    memory.rows.clear();
  };

  const buildRow = (key: string, columns: DataColumn[], selectable: DataSelectable) => {
    const tr = tag("tr");
    tr.dataset.key = key;
    if (selectable !== "none") {
      const td = tag("td", "select");
      const box = checkbox("select-row");
      box.addEventListener("checkedchange", (event) => {
        const detail = (event as CustomEvent<{ value: boolean | "indeterminate"; event?: Event; source?: ChangeSource }>).detail;
        event.preventDefault();
        instance.api.select(key, detail.value === true, { event: detail.event, source: detail.source ?? "virtual" });
        // A cancelled change puts the part back once its handler returns, so the table catches up after.
        queueMicrotask(sync);
      });
      td.append(box);
      tr.append(td);
    }
    columns.forEach((column, index) => {
      // The first column heads its row, so a screen reader says which row a value is in.
      const cell = index === 0 ? tag("th") : tag("td");
      if (index === 0) (cell as HTMLTableCellElement).scope = "row";
      cell.dataset.column = column.key;
      cell.toggleAttribute("data-numeric", isNumeric(column));
      tr.append(cell);
    });
    return tr;
  };

  const sync = () => {
    const state = instance.get();
    const { columns, selectable, strings: s, sort, search, selected, caption, searchable, pageSize } = state;
    const shown = view(state);
    const query = search.trim();

    const toolbar = part("toolbar");
    toolbar.hidden = !searchable;
    const input = toolbar.querySelector("input")!;
    if (input.value !== search) input.value = search;
    input.placeholder = s.searchPlaceholder;
    input.setAttribute("aria-label", s.search);
    toolbar.querySelector("ui-input-clear button")!.setAttribute("aria-label", s.clearSearch);

    const captionEl = part("caption");
    captionEl.textContent = caption;
    captionEl.hidden = !caption;

    const headKey = JSON.stringify([columns.map((column) => [column.key, column.type, column.sortable]), selectable]);
    if (headKey !== memory.head) {
      memory.head = headKey;
      buildHead(columns, selectable);
    }
    for (const th of el.querySelectorAll<HTMLTableCellElement>(":scope thead th[data-column]")) {
      const column = columns.find((item) => item.key === th.dataset.column)!;
      th.querySelector("[data-part='heading']")!.textContent = column.label;
      const sorted = sort?.column === column.key ? sort.direction : null;
      if (sorted) th.setAttribute("aria-sort", sorted);
      else th.removeAttribute("aria-sort");
      const arrow = th.querySelector("[data-part='arrow']");
      if (arrow) arrow.innerHTML = sorted === "ascending" ? chevron("M6 15l6-6 6 6") : sorted === "descending" ? chevron("M6 9l6 6 6-6") : "";
    }

    const chosen = new Set(selected);
    const all = el.querySelector<Checkable>(":scope [data-part='select-all']");
    if (all) {
      const keys = shown.matching.map(shown.keyOf);
      const count = keys.filter((key) => chosen.has(key)).length;
      const value = count === 0 ? false : count === keys.length ? true : "indeterminate";
      all.checked = value;
      all.setAttribute("aria-label", s.selectAll);
      all.toggleAttribute("disabled", keys.length === 0);
    }

    // Rows are kept by key, so new data doesn't rebuild a row or lose focus on its checkbox.
    const body = part("body");
    const seen = new Set<string>();
    const ordered = shown.pageRows.map((row) => {
      const key = shown.keyOf(row);
      seen.add(key);
      let tr = memory.rows.get(key);
      if (!tr) memory.rows.set(key, (tr = buildRow(key, columns, selectable)));
      const texts = columns.map((column) => cellText(column, row, shown.settings));
      columns.forEach((column, index) => fill(tr!.children[index + (selectable === "none" ? 0 : 1)] as HTMLElement, texts[index], column.searchable === false ? "" : query));
      const on = chosen.has(key);
      tr.toggleAttribute("data-selected", on);
      const box = tr.querySelector<Checkable>("[data-part='select-row']");
      if (box) {
        box.checked = on;
        box.setAttribute("aria-label", s.selectRow(texts[0] || key));
      }
      return tr;
    });
    for (const key of [...memory.rows.keys()]) if (!seen.has(key)) memory.rows.delete(key);
    if (ordered.length) {
      // Moving a row that holds focus would lose it, so only rows out of place are moved.
      ordered.forEach((tr, index) => {
        if (body.children[index] !== tr) body.insertBefore(tr, body.children[index] ?? null);
      });
      while (body.children.length > ordered.length) body.lastElementChild!.remove();
    } else {
      const empty = tag("tr", "empty");
      const td = tag("td");
      td.colSpan = Math.max(1, columns.length + (selectable === "none" ? 0 : 1));
      td.textContent = state.rows.length && query ? s.noMatches(query) : s.empty;
      empty.append(td);
      body.replaceChildren(empty);
    }

    const counts = s.summary({ from: shown.from, to: shown.to, matching: shown.matching.length, total: state.rows.length });
    const known = new Set(state.rows.map(shown.keyOf));
    const picked = selectable === "none" ? "" : s.selected(selected.filter((key) => known.has(key)).length);
    part("summary").textContent = [counts, picked].filter(Boolean).join(" · ");

    const pagination = part<HTMLElement & { page: number }>("pagination");
    pagination.hidden = !pageSize || shown.pageCount < 2;
    pagination.setAttribute("aria-label", s.pages);
    pagination.setAttribute("page-count", String(shown.pageCount));
    if (pagination.page !== shown.page) pagination.page = shown.page;
    part("previous").setAttribute("aria-label", s.previous);
    part("next").setAttribute("aria-label", s.next);
    part("footer").hidden = !part("summary").textContent && pagination.hidden;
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
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcDataTableElement = parts.Root as unknown as { new (): UcDataTableElement; prototype: UcDataTableElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-data-table": UcDataTableElement;
  }
}
