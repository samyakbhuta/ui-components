import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import "./uc-data-table.ts";
import type { DataColumn, UcDataTableElement } from "./uc-data-table.ts";
import { cellText, dataTable, searchDataRows, sortDataRows } from "./data-table.ts";

afterEach(() => document.body.replaceChildren());

const columns: DataColumn[] = [
  { key: "name", label: "Name" },
  { key: "team", label: "Team" },
  { key: "salary", label: "Salary", type: "currency", decimals: 0 },
  { key: "joined", label: "Joined", type: "date" },
];

const people = [
  { id: "ada", name: "Ada Lovelace", team: "Research", salary: 128000, joined: "2021-03-01" },
  { id: "grace", name: "Grace Hopper", team: "Platform", salary: 142000, joined: "2019-07-15" },
  { id: "linus", name: "Linus Pauling", team: "Research", salary: 99000, joined: "2023-01-09" },
  { id: "rene", name: "René Descartes", team: "Design", salary: null, joined: "2024-11-20" },
];

async function mount(markup = `<uc-data-table caption="People" locale="en-US"></uc-data-table>`, setup?: (table: UcDataTableElement) => void) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const table = document.querySelector("uc-data-table") as UcDataTableElement;
  table.columns = columns;
  table.rows = people;
  setup?.(table);
  await settle();
  const events: { type: string; value: unknown; reason: string }[] = [];
  for (const type of ["sortchange", "searchchange", "pagechange", "selectedchange"]) {
    table.addEventListener(type, (event) => {
      const { value, reason } = (event as CustomEvent).detail;
      events.push({ type, value, reason });
    });
  }
  const view = within(table);
  const names = () => [...table.querySelectorAll("uc-data-table-body [role=rowheader]")].map((cell) => cell.textContent);
  return { table, events, view, names };
}

test("a table with a caption, column headings and each row headed by its first column", async () => {
  const { view, table, names } = await mount();
  const grid = view.getByRole("table", { name: "People" });
  expect(within(grid).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Name", "Team", "Salary", "Joined"]);
  expect(within(grid).getAllByRole("rowheader")).toHaveLength(4);
  expect(names()).toEqual(["Ada Lovelace", "Grace Hopper", "Linus Pauling", "René Descartes"]);
  const ada = table.querySelector("uc-data-table-row[value='ada']")!;
  expect([...ada.children].map((cell) => cell.textContent)).toEqual(["Ada Lovelace", "Research", "$128,000", "Mar 1, 2021"]);
  // Money sits at the end of its cell.
  expect(ada.querySelector("[column='salary']")!.hasAttribute("data-numeric")).toBe(true);
  // No search box unless asked for, and the summary counts the rows.
  expect(table.querySelector<HTMLElement>("uc-data-table-toolbar")!.hidden).toBe(true);
  expect(view.getByRole("status").textContent).toBe("4 rows");
});

test("headings sort: ascending, descending, then back to the order given, with aria-sort", async () => {
  const user = userEvent.setup();
  const { view, table, names, events } = await mount();
  const salary = view.getByRole("button", { name: "Salary" });
  await user.click(salary);
  await settle();
  // Rows without a value go last either way.
  expect(names()).toEqual(["Linus Pauling", "Ada Lovelace", "Grace Hopper", "René Descartes"]);
  expect(salary.closest("[role=columnheader]")!.getAttribute("aria-sort")).toBe("ascending");
  await user.click(salary);
  await settle();
  expect(names()).toEqual(["Grace Hopper", "Ada Lovelace", "Linus Pauling", "René Descartes"]);
  expect(salary.closest("[role=columnheader]")!.getAttribute("aria-sort")).toBe("descending");
  await user.click(salary);
  await settle();
  expect(names()).toEqual(["Ada Lovelace", "Grace Hopper", "Linus Pauling", "René Descartes"]);
  expect(salary.closest("[role=columnheader]")!.hasAttribute("aria-sort")).toBe(false);
  expect(events.map((event) => [event.value, event.reason])).toEqual([
    [{ column: "salary", direction: "ascending" }, "press"],
    [{ column: "salary", direction: "descending" }, "press"],
    [null, "press"],
  ]);

  // Dates sort by time, and the api reports "imperative".
  expect(table.api.setSort("joined", "descending")).toBe(true);
  await settle();
  expect(names()[0]).toBe("René Descartes");
  expect(events.at(-1)).toEqual({ type: "sortchange", value: { column: "joined", direction: "descending" }, reason: "imperative" });
  expect(() => table.api.setSort("nope")).toThrow(/No column "nope"/);
});

test("the sort and default-sort attributes take words, and a cancelled sort keeps the order", async () => {
  const { table, names } = await mount(`<uc-data-table default-sort="name descending"></uc-data-table>`);
  expect(names()[0]).toBe("René Descartes");
  table.addEventListener("sortchange", (event) => event.preventDefault());
  expect(table.api.setSort("salary")).toBe(false);
  await settle();
  expect(table.api.getSort()).toEqual({ column: "name", direction: "descending" });
});

test("a controlled sort follows the property, not the press", async () => {
  const user = userEvent.setup();
  const { table, view, names } = await mount(`<uc-data-table></uc-data-table>`, (t) => (t.sort = "team ascending"));
  expect(names()).toEqual(["René Descartes", "Grace Hopper", "Ada Lovelace", "Linus Pauling"]);
  await user.click(view.getByRole("button", { name: "Name" }));
  await settle();
  expect(names()[0]).toBe("René Descartes");
  table.sort = { column: "name", direction: "ascending" };
  await settle();
  expect(names()[0]).toBe("Ada Lovelace");
});

test("searching narrows the rows, marks what matched, ignores accents, and says when nothing does", async () => {
  const user = userEvent.setup();
  const { table, view, names, events } = await mount(`<uc-data-table searchable caption="People" locale="en-US"></uc-data-table>`);
  const box = view.getByRole("searchbox", { name: "Search" });
  await user.type(box, "research");
  await settle();
  expect(names()).toEqual(["Ada Lovelace", "Linus Pauling"]);
  expect([...table.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(["Research", "Research"]);
  expect(view.getByRole("status").textContent).toBe("2 rows (filtered from 4)");
  expect(events.at(-1)).toMatchObject({ type: "searchchange", value: "research", reason: "input" });

  await user.clear(box);
  await user.type(box, "rene");
  await settle();
  expect(names()).toEqual(["René Descartes"]);

  table.api.setSearch("<img src=x onerror=alert(1)>");
  await settle();
  expect(table.querySelector("img")).toBeNull();
  expect(table.querySelector("uc-data-table-empty")!.textContent).toBe("No rows match “<img src=x onerror=alert(1)>”.");
});

test("pages: the summary says which rows, ui-sdk's Pagination moves, and a new search goes back to page 1", async () => {
  const user = userEvent.setup();
  const { table, view, names, events } = await mount(`<uc-data-table searchable page-size="2"></uc-data-table>`);
  expect(names()).toEqual(["Ada Lovelace", "Grace Hopper"]);
  expect(view.getByRole("status").textContent).toBe("1–2 of 4");
  const pages = view.getByRole("navigation", { name: "Pages" });
  await user.click(within(pages).getByRole("button", { name: "Next page" }));
  await settle();
  expect(names()).toEqual(["Linus Pauling", "René Descartes"]);
  expect(view.getByRole("status").textContent).toBe("3–4 of 4");
  expect(within(pages).getByRole("button", { name: "2" }).getAttribute("aria-current")).toBe("page");
  expect(events.at(-1)).toMatchObject({ type: "pagechange", value: 2, reason: "press" });

  table.api.setSearch("a");
  await settle();
  expect(table.api.getPage()).toBe(1);
  expect(events.at(-1)).toMatchObject({ type: "pagechange", value: 1, reason: "search" });

  // One page needs no pagination.
  table.pageSize = 10;
  await settle();
  expect(pages.hidden).toBe(true);
  expect(table.api.setPage(5)).toBe(false);
});

test("multiple selection: each row's checkbox, select all with a mixed state, and what's selected", async () => {
  const user = userEvent.setup();
  const { table, view, events } = await mount(`<uc-data-table selectable="multiple"></uc-data-table>`);
  const all = view.getByRole("checkbox", { name: "Select all rows" });
  await user.click(view.getByRole("checkbox", { name: "Select Grace Hopper" }));
  await settle();
  expect(table.api.getSelected()).toEqual(["grace"]);
  expect(all.getAttribute("aria-checked")).toBe("mixed");
  expect(table.querySelector("uc-data-table-row[value='grace']")!.hasAttribute("data-selected")).toBe(true);
  expect(view.getByRole("status").textContent).toBe("4 rows · 1 selected");
  expect(events.at(-1)).toMatchObject({ type: "selectedchange", value: ["grace"], reason: "press" });

  await user.click(all);
  await settle();
  expect(table.api.getSelected()).toEqual(["grace", "ada", "linus", "rene"]);
  expect(all.getAttribute("aria-checked")).toBe("true");
  await user.click(all);
  await settle();
  expect(table.api.getSelected()).toEqual([]);

  // Select all takes only the rows that match the search.
  table.api.setSearch("research");
  table.api.selectAll();
  await settle();
  expect(table.api.getSelectedRows().map((row) => row.id)).toEqual(["ada", "linus"]);
});

test("single selection keeps one row, and a cancelled change keeps the old one", async () => {
  const user = userEvent.setup();
  const { table, view } = await mount(`<uc-data-table selectable="single"></uc-data-table>`);
  expect(view.queryByRole("checkbox", { name: "Select all rows" })).toBeNull();
  await user.click(view.getByRole("checkbox", { name: "Select Ada Lovelace" }));
  await user.click(view.getByRole("checkbox", { name: "Select Linus Pauling" }));
  await settle();
  expect(table.api.getSelected()).toEqual(["linus"]);
  table.addEventListener("selectedchange", (event) => event.preventDefault());
  await user.click(view.getByRole("checkbox", { name: "Select Ada Lovelace" }));
  await settle();
  expect(table.api.getSelected()).toEqual(["linus"]);
  expect(view.getByRole("checkbox", { name: "Select Ada Lovelace" }).getAttribute("aria-checked")).toBe("false");
});

test("a controlled selection the app doesn't take back leaves the checkbox as it was", async () => {
  const user = userEvent.setup();
  const { table, view } = await mount(`<uc-data-table selectable="multiple"></uc-data-table>`, (t) => (t.selected = []));
  const box = view.getByRole("checkbox", { name: "Select Ada Lovelace" });
  await user.click(box);
  await settle();
  expect(table.api.getSelected()).toEqual([]);
  expect(box.getAttribute("aria-checked")).toBe("false");
  table.selected = ["ada"];
  await settle();
  expect(box.getAttribute("aria-checked")).toBe("true");
});

test("rows are kept by key, so new data keeps focus on a row's checkbox", async () => {
  const { table, view } = await mount(`<uc-data-table selectable="multiple"></uc-data-table>`);
  const box = view.getByRole("checkbox", { name: "Select Linus Pauling" });
  box.focus();
  table.rows = people.map((person) => (person.id === "linus" ? { ...person, salary: 101000 } : person));
  await settle();
  expect(document.activeElement).toBe(box);
  expect(table.querySelector("uc-data-table-row[value='linus'] [column='salary']")!.textContent).toBe("$101,000");
});

test("no rows, your own format, and text that is never HTML", async () => {
  const { table, view } = await mount(`<uc-data-table></uc-data-table>`, (t) => {
    t.rows = [];
  });
  expect(table.hasAttribute("data-empty")).toBe(true);
  expect(table.querySelector("uc-data-table-empty")!.textContent).toBe("Nothing here yet.");
  table.columns = [{ key: "name", label: "Name", format: (value) => `<b>${value}</b>` }];
  table.rows = [{ name: "x" }];
  await settle();
  expect(table.querySelector("b")).toBeNull();
  expect(view.getByRole("rowheader").textContent).toBe("<b>x</b>");
});

test("every word can be replaced", async () => {
  const { view } = await mount(`<uc-data-table searchable selectable="multiple"></uc-data-table>`, (t) => {
    t.strings = { search: "Chercher", selectAll: "Tout sélectionner", selectRow: (name) => `Sélectionner ${name}`, summary: ({ matching }) => `${matching} lignes` };
  });
  expect(view.getByRole("searchbox", { name: "Chercher" })).toBeTruthy();
  expect(view.getByRole("checkbox", { name: "Tout sélectionner" })).toBeTruthy();
  expect(view.getByRole("checkbox", { name: "Sélectionner Ada Lovelace" })).toBeTruthy();
  expect(view.getByRole("status").textContent).toBe("4 lignes");
});

test("an agent sorts, searches and selects through ui-sdk's agent bridge", async () => {
  const { table, events } = await mount(`<uc-data-table caption="People" selectable="multiple"></uc-data-table>`);
  const result = await createAgent().act({
    steps: [
      { ref: "People", action: "setSort", args: [{ column: "salary", direction: "descending" }] },
      { ref: "People", action: "select", args: ["ada"] },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  await settle();
  expect(table.api.getSort()).toEqual({ column: "salary", direction: "descending" });
  expect(table.api.getSelected()).toEqual(["ada"]);
  expect(events.map((event) => event.reason)).toEqual(["imperative", "imperative"]);
});

test("an agent finds every control by a name a person would recognize, and sorts through the table", async () => {
  await mount(`<uc-data-table caption="People" searchable selectable="multiple" page-size="2"></uc-data-table>`);
  const entries = createAgent().snapshot().filter((entry) => !entry.offPage && entry.component !== "more");
  for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  const labels = entries.map((entry) => entry.label);
  for (const label of ["People", "Search", "Pages", "Select all rows", "Select Ada Lovelace"]) expect(labels).toContain(label);
  expect(entries.find((entry) => entry.label === "People")!.actions).toEqual(["setSort", "setSearch", "setPage", "select", "selectAll"]);
});

test("every part takes its data-slot and role from the primitive's slots", async () => {
  const { table } = await mount(`<uc-data-table caption="People" searchable selectable="multiple" page-size="2"></uc-data-table>`);
  const parts = [...table.querySelectorAll("*")].filter((element) => element.tagName.startsWith("UC-DATA-TABLE-") && element.tagName !== "UC-DATA-TABLE-SORT");
  expect(parts.length).toBeGreaterThan(10);
  for (const part of parts) expect(part.getAttribute("data-slot"), part.tagName).toBe(part.tagName.toLowerCase().replace("uc-", ""));
  expect(table.querySelector("uc-data-table-sort > button")!.getAttribute("data-slot")).toBe("data-table-sort");
  expect(table.querySelector("[data-part]")).toBeNull();
});

test("the helpers sort, search and format without an element", () => {
  const settings = { locale: "en-US" };
  expect(sortDataRows(people, columns, { column: "name", direction: "descending" }, settings).map((row) => row.id)).toEqual(["rene", "linus", "grace", "ada"]);
  expect(searchDataRows(people, columns, "platform", settings).map((row) => row.id)).toEqual(["grace"]);
  expect(cellText({ key: "share", label: "Share", type: "percent" }, { share: 0.125 }, settings)).toBe("12.5%");
  expect(cellText({ key: "n", label: "N", type: "number" }, { n: 1234.5 }, settings)).toBe("1,234.5");
  // Text that sorts with numbers in it sorts them as numbers.
  const items = [{ name: "Item 10" }, { name: "Item 9" }];
  expect(sortDataRows(items, [{ key: "name", label: "Name" }], { column: "name", direction: "ascending" }).map((row) => row.name)).toEqual(["Item 9", "Item 10"]);
});

test("the primitive renders on a server", () => {
  checkServer(dataTable, { columns, rows: people, caption: "People" }, "<root></root>");
});
