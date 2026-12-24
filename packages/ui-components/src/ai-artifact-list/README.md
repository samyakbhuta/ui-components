# `<ai-artifact-list>`

The pages the AI made for the person, by title and when each last changed, for a sidebar, with **Rename** and **Delete** if you ask for them. It goes under [`<ai-chat-list>`](../ai-chat-list/README.md) and looks like it. Pressing a page fires an event, and your app opens it in [`<ai-artifact>`](../ai-artifact/README.md). While there are no pages, it's hidden.

It's built as a ui-sdk primitive, `artifact-list` (in `artifact-list.ts`), rendered as custom elements with ui-sdk's `createParts`. Each row is a ui-sdk Button, with a ui-sdk Menu for its options.

```ts
import "@samyakbhuta/ui-components/ai-artifact-list"; // registers <ai-artifact-list> and loads its CSS
```

```html
<aside>
  <ai-chat-list></ai-chat-list>
  <ai-artifact-list actions="rename delete"></ai-artifact-list>
</aside>
```

```ts
const list = document.querySelector("ai-artifact-list")!;
list.pages = [
  { id: "resume", title: "My resume", updatedAt: "2026-12-22T09:30:00Z" },
  { id: "tip", title: "Tip calculator", updatedAt: "2026-12-20T18:00:00Z" },
];
list.addEventListener("pageselect", (event) => {
  list.selected = event.detail.value;
  openPage(event.detail.value);
});
list.addEventListener("pagerename", (event) => saveTitle(event.detail.value.id, event.detail.value.title));
list.addEventListener("pagedelete", (event) => {
  deletePage(event.detail.value);
  if (panel.page?.id === event.detail.value) panel.api.setOpen(false); // the page that's open
});
```

When every page has `updatedAt`, the newest is first. Otherwise they stay in the order given. Rows are kept by `id`, so setting `pages` again changes a row in place and focus stays on it.

## When it last changed

A page with `updatedAt` shows it under its title: `Today, 9:30 am`, `Yesterday, 4:10 pm`, `20 Dec`, or `20 Dec 2025` for another year, in the browser's language. To write it as the rest of your app does, set `formatTime`:

```ts
list.formatTime = (time) => myDate(time); // "" shows nothing
```

Two pages with the same title can be told apart: from the same day, they show the time beside the date, and their names for screen readers and agents have the time, like "Open My resume, Today, 9:30 am". With your own `formatTime`, make it say enough to tell them apart.

## Rename and Delete

Without `actions` there's no menu, so an app that can't save a change isn't affected. With it, each page has an options menu that works like `<ai-chat-list>`'s:

- **Rename** swaps the title for a text field. Enter or leaving the field saves; Escape cancels.
- **Delete** asks first: "Delete “My resume”?", with when it last changed. Cancel or Escape keeps it. After a delete, focus moves to the next page, or the one before. Once the last page is gone the list is hidden, so move focus yourself then if your page has a good place for it.

Both show in the list at once, and stay through other changes, like a new `selected`. If your app then can't save one, set `pages` to a new array to show what's really there. To refuse one up front, call `preventDefault()` on its event. New `pages` that arrive while the person is typing a name show once they finish.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `selected` | none | The `id` of the page that's open. Its row is marked as current. |
| `actions` | none | What each page's options menu offers, from `rename` and `delete`, separated by spaces or commas. Without it there's no menu. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `selected` | `string` or `null` | The same as the attribute. |
| `pages` | `ArtifactListPage[]` | `{ id, title, updatedAt? }`. `updatedAt` is milliseconds, an ISO time or a `Date`. |
| `actions` | `string` or `ArtifactListAction[]` | The same as the attribute, or a list, like `["rename", "delete"]`. |
| `formatTime` | `(time: Date, page) => string` | Writes when a page last changed; see above. |
| `strings` | `Partial<ArtifactListStrings>` | Words to replace; see below. |

## Methods

| Method | What it does |
| --- | --- |
| `api.select(id)` | Opens a page as a press does, and fires `pageselect`. Returns `false` when there's no such page, or a listener cancelled it. |
| `api.rename(id, title)` | Saves a new title and fires `pagerename`. Returns `false` when there's no such page, the title is empty or the same, or a listener cancelled it. |
| `api.remove(id)` | Deletes a page without asking, fires `pagedelete` and says so to screen readers. Returns `false` when there's no such page, or a listener cancelled it. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `pageselect` | `{ value, reason, source }` | A page was pressed. `value` is its `id`. Doesn't bubble. |
| `pagerename` | `{ value, reason, source }` | A new title is about to be saved. `value` is `{ id, title }`; `reason` is `"enter-key"`, `"blur"` (leaving the field), `"agent"` or `"imperative"`. Cancelable: `preventDefault()` keeps the old title. Doesn't bubble. |
| `pagedelete` | `{ value, reason, source }` | Delete forever was pressed (`"confirm-press"`), or `api.remove()` ran. `value` is the page's `id`. Cancelable: `preventDefault()` keeps the page. Doesn't bubble. |

## Translation

| String | Default |
| --- | --- |
| `heading` | `Your pages` |
| `untitled` | `Page`: a page without a title |
| `open(title)` | `Open My resume`: a row's name for screen readers and agents |
| `today(time)`, `yesterday(time)` | `Today, 9:30 am`, `Yesterday, 4:10 pm` |
| `sameTitle(title, time)` | `My resume, Today, 9:30 am`: what names a page whose title another page has too |
| `options(title)` | `Options for My resume`: the menu button's name |
| `rename`, `delete` | `Rename`, `Delete` |
| `renameLabel` | `Page name`: the rename field's name |
| `deletePage`, `deleteTitle(title)` | `Delete page?`, `Delete “My resume”?`: the dialog's question |
| `deleteChanged(time)`, `deleteDescription` | `Last changed: Today, 9:30 am.`, `The page will be deleted. This can't be undone.` |
| `cancel`, `confirmDelete` | `Cancel`, `Delete forever` |
| `deleteConfirm(title)` | `Deletes the page “My resume”`: what the person is asked when an agent confirms Delete |
| `deleted(title)` | `Deleted “My resume”`: what screen readers hear |

## Accessibility

It's a navigation landmark named by its heading, holding a list of buttons. The open page's button has `aria-current`, and its time is read after its name. Titles are text, never parsed as HTML.

The options button is named for its page, in a ui-sdk Tooltip too, and opens a ui-sdk Menu with arrow keys and typeahead. With a mouse it shows on the page you point at, the open page and the focused one; on touch screens it always shows, and the menu opens as a sheet from the bottom of a phone. The delete question is a modal alert dialog that traps focus.

An agent can open, rename and delete pages through the same controls. A name it sets is saved at once, since it can't press Enter. Delete forever carries `data-agent-confirm`, so the bridge asks the person first.

## Styling

The CSS sits in the `ai-artifact-list` cascade layer.

**Custom properties:** `--ai-artifact-list-muted` (the heading and times), `--ai-artifact-list-hover` and `--ai-artifact-list-current`.

**Parts:** each carries ui-sdk's `data-slot`: `artifact-list` on the element, `artifact-list-heading`, `artifact-list-items`, `artifact-list-item` (with `data-current`), `artifact-list-title`, `artifact-list-time` and `artifact-list-delete-actions`, with ui-sdk's own `button`, `menu-content`, `menu-item`, `input` and `alert-dialog-*` parts.

## Tests

`ai-artifact-list.test.ts` covers the order, being hidden while empty, a press, the current page, rows kept in place with focus, times, pages with the same title, Rename, Delete, and agent use. `e2e/artifact.spec.ts` uses the menu with the keyboard and on a phone.
