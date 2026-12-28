# `<uc-data-table>`

Rows of data in a table people can sort, search, page through and select from. You give it columns and rows as plain data; it writes each value for its type (text, numbers, money, percents and dates), and keeps every cell as text, never HTML.

It's built as a ui-sdk primitive, `dataTable` (in `data-table.ts`), rendered as a custom element with ui-sdk's `createParts`. The search box is ui-sdk's Input, the checkboxes are ui-sdk's Checkbox, and the pages are ui-sdk's Pagination, so keyboards, screen readers and agents use them the way they use ui-sdk's own components. The search matches the way ui-sdk's lists do (`matchRanges` from `@ui-sdk/core/text-match`), so "rene" finds "René".

```ts
import "@samyakbhuta/ui-components/uc-data-table"; // registers <uc-data-table>, and loads its CSS
```

```html
<uc-data-table caption="People" searchable selectable="multiple" page-size="10" default-sort="name ascending"></uc-data-table>
```

```ts
const table = document.querySelector("uc-data-table")!;
table.columns = [
  { key: "name", label: "Name" },
  { key: "team", label: "Team" },
  { key: "salary", label: "Salary", type: "currency", currency: "EUR", decimals: 0 },
  { key: "joined", label: "Joined", type: "date" },
];
table.rows = [
  { id: "ada", name: "Ada Lovelace", team: "Research", salary: 128000, joined: "2021-03-01" },
  { id: "grace", name: "Grace Hopper", team: "Platform", salary: 142000, joined: "2019-07-15" },
];
table.addEventListener("selectedchange", (event) => {
  console.log(event.detail.value); // ["ada"]
});
```

Rows are kept by their `id` (or the field `row-key` names), so new data doesn't rebuild a row or move focus off its checkbox. Set `rows` again whenever the data changes.

[Building a page to edit records](../../../../docs/editing-records.md) puts it beside a `<uc-form>`, step by step: select a row to edit it, save, add new rows, and keep the sort, search and page in the address.

## Columns

| Field | What it does |
| --- | --- |
| `key` | The row's field it shows, and the column's name in a sort. |
| `label` | The column heading. |
| `type` | `text` (default), `number`, `currency`, `percent` or `date`. Numbers, money and percents sit at the end of the cell and sort as numbers. A percent column holds fractions: `0.125` shows as 12.5%. A date is a `Date`, a time in milliseconds or an ISO string; a date alone, like `2026-03-01`, shows as that day wherever the reader is. |
| `sortable` | `false` makes the heading plain text. |
| `searchable` | `false` leaves the column out of the search. |
| `currency` | For `currency` columns: an ISO 4217 code. The table's `currency` otherwise. |
| `decimals` | Digits after the decimal point. |
| `format(value, row)` | Your own text for a value, shown as text. A text column with `format` sorts by that text. |

The first column heads each row, so a screen reader says which row a value is in. Text sorts the way people read numbers in it ("Item 9" before "Item 10"). Rows without a value go last, whichever way the column sorts.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `caption` | none | The table's caption, and its name. |
| `row-key` | `id` | The field that keeps rows apart. Rows without it are kept by position. |
| `locale` | the page's language | How numbers and dates are written, like `en-IN`. |
| `currency` | `USD` | The currency of `currency` columns that don't name their own. |
| `searchable` | off | Shows a search box over the table. |
| `search` | none | Controls the search text. Set it again from `searchchange`. |
| `default-search` | none | The search it starts with, read once. |
| `page-size` | `0` | Rows per page. `0` shows every row, with no pagination. |
| `page` | none | Controls the page, from 1. |
| `default-page` | `1` | The page it starts on, read once. |
| `selectable` | `none` | `single` or `multiple` adds a checkbox to each row; `multiple` adds Select all too. |
| `sort` | none | Controls the sort, as a column key and a direction, like `salary descending`. Read as the table starts; after that, set the `sort` property. |
| `default-sort` | none | The sort it starts with, read once, in the same words. Without either, rows keep your order. |
| `data-empty` | set by the element | Present while there are no rows. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `columns` | `DataColumn[]` | The columns, in order. See [Columns](#columns). |
| `rows` | `object[]` | The rows. |
| `sort` | `{ column, direction } \| string \| null` | Controls the sort. Setting it doesn't fire `sortchange`. |
| `selected` | `string[]` | Controls which rows are selected, by key. Setting it doesn't fire `selectedchange`. |
| `defaultSelected` | `string[]` | The rows selected at first, read once. |
| `defaultSort` | `{ column, direction } \| string` | The sort it starts with, read once. |
| `search`, `page`, `pageSize`, `caption`, `rowKey`, `locale`, `currency`, `searchable`, `selectable` | | The same as the attributes. |
| `strings` | `Partial<DataTableStrings>` | Words to replace; see [Translation](#translation). |

Leave `sort`, `search`, `page` and `selected` unset and the table keeps them itself. Set one, and the table shows what you set: update it from its event, like `table.selected = event.detail.value`.

## Methods

| Method | What it does |
| --- | --- |
| `api.setSort(column, direction?)` | Sorts, as a heading does, and fires `sortchange`. Without a direction, a column steps through ascending, descending and back to your order. `null` goes back to your order. Also takes `{ column, direction }`. Throws for a column it doesn't have. |
| `api.getSort()` | The sort in use, or `null`. |
| `api.setSearch(text)` | Searches, as typing does, and fires `searchchange`. A new search goes back to page 1. |
| `api.getSearch()` | The search text. |
| `api.setPage(page)` | Goes to a page, clamped to the pages there are, and fires `pagechange`. |
| `api.getPage()`, `api.getPageCount()` | The page shown, from 1, and how many there are. |
| `api.select(key, selected?)` | Selects a row by key, or unselects it with `false`; without the second argument it toggles. In a `single` table, the others are unselected. Throws for a key it doesn't have, or a table that isn't selectable. |
| `api.selectAll(selected?)` | Selects every row that matches the search, on every page, or unselects them with `false`. Only with `selectable="multiple"`. |
| `api.getSelected()`, `api.getSelectedRows()` | The selected rows' keys, or the rows themselves. |
| `api.getRows()` | Every row that matches the search, in the order shown. |
| `api.getPageRows()` | The rows on the page shown. |

`sortDataRows()`, `searchDataRows()`, `cellText()` and `keyOf()`, exported beside the element, do the same work without one, for a server or a CSV export.

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `sortchange` | `{ value, reason, source }` | The sort is changing. `value` is `{ column, direction }`, or `null`. |
| `searchchange` | `{ value, reason, source }` | The search text is changing. `reason` is `"input"` for typing. |
| `pagechange` | `{ value, reason, source }` | The page is changing. `reason` is `"search"` when a new search moves back to page 1. |
| `selectedchange` | `{ value, reason, source }` | The selection is changing. `value` is every selected key. |

`reason` is `"press"` for a heading, a checkbox or a page, and `"imperative"` for the `api` and agents; `source` says how: `"mouse"`, `"keyboard"`, `"agent"`… `preventDefault()` keeps things as they were. Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`. ui-sdk's Pagination inside also fires a `pagechange` of its own, which a capturing listener sees first; check `event.target`.

## Translation

| String | Default |
| --- | --- |
| `search`, `searchPlaceholder`, `clearSearch` | `Search`, `Search…`, `Clear search` |
| `empty` | `Nothing here yet.` |
| `noMatches(query)` | `No rows match “query”.` |
| `summary({ from, to, matching, total })` | `4 rows`, `11–20 of 42`, `2 rows (filtered from 4)` |
| `selected(count)` | `3 selected`, or nothing for none |
| `selectAll`, `selectRow(name)` | `Select all rows`, `Select Ada Lovelace` |
| `pages`, `previous`, `next` | `Pages`, `Previous page`, `Next page` |

## Accessibility

- It's an ARIA table, like ui-sdk's calendar grid: a `table` named by its caption, with column headers and each row headed by its first column. Its parts lay out as a table in CSS.
- Each sortable heading is a button. The sorted column carries `aria-sort`; its arrow is hidden from screen readers.
- The line under the table is a `status`, so screen readers hear how many rows a search leaves.
- Each row's checkbox is named by the row, like "Select Ada Lovelace", and Select all is mixed while some rows are.
- Search matches are marked with `<mark>`, and the matching is the reader's language's: case and accents count only where that language counts them.
- Agents see the table through ui-sdk's agent bridge as a `data-table` component that can `setSort`, `setSearch`, `setPage`, `select` and `selectAll`, named by its caption.
- On a narrow screen the table scrolls sideways inside its border.

## Styling

The CSS sits in the `uc-data-table` cascade layer. Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it.

**Custom properties:**
- `--uc-data-table-border`: the border and row lines (`--ui-border`)
- `--uc-data-table-muted`: headings and the summary (`--ui-muted-foreground`)
- `--uc-data-table-hover`: a row under the pointer (`--ui-muted`)
- `--uc-data-table-selected`, `--uc-data-table-mark`: a selected row and a search match (`--ui-accent-soft`)
- `--uc-data-table-mark-text`: a search match's text (`--ui-foreground`)
- `--uc-data-table-control`: a checkbox's border (`--ui-input`)
- `--uc-data-table-accent`, `--uc-data-table-accent-text`: checked boxes and focus rings (`--ui-primary`, `--ui-primary-foreground`)
- `--uc-data-table-radius`

**Parts**, each with its `data-slot`, from the primitive's slots, so its roles and state attributes come from the primitive rather than the render:
- `data-table` (`<uc-data-table>`), with `data-empty` when there are no rows
- `data-table-toolbar`, holding ui-sdk's `input-group`, `input` and `input-clear`
- `data-table-scroller`, around `data-table-table` and `data-table-empty` (the line shown when no row is)
- `data-table-caption`, `data-table-head`, `data-table-head-row`
- `data-table-heading` (`<uc-data-table-heading value="key">`), with `aria-sort` and `data-numeric`, holding a `data-table-sort` button with `data-sort` (its arrows are `svg[data-icon="ascending"]` and `[data-icon="descending"]`)
- `data-table-select-heading` and `data-table-select`, holding ui-sdk's `checkbox`
- `data-table-body`, with a `data-table-row` (`<uc-data-table-row value="key">`, `data-selected` when selected) for each row, and a `data-table-cell` (`<uc-data-table-cell column="key">`, `data-numeric` for numbers) for each column
- `data-table-footer`, holding `data-table-summary` and ui-sdk's `pagination`

## Tests

`uc-data-table.test.ts` covers the table's structure and formatting, sorting by heading, attribute, property and `api`, a controlled sort, cancelling, searching with marks and accents, pages and going back to page 1, single and multiple selection with Select all, rows kept by key, no rows, text that stays text, translation, agent use and the primitive on a server. `e2e/data.spec.ts` covers it in a real browser on the components page: sorting and paging with the keyboard, and contrast in light and dark in every theme.
