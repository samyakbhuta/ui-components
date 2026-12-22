# `<ai-artifact-list>`

The pages the AI made for the person, by title, for a sidebar. It goes under [`<ai-chat-list>`](../ai-chat-list/README.md) and looks like it. Pressing a page fires an event, and your app opens it in [`<ai-artifact>`](../ai-artifact/README.md). While there are no pages, it's hidden.

It's built as a ui-sdk primitive, `artifact-list` (in `artifact-list.ts`), rendered as custom elements with ui-sdk's `createParts`. Each row is a ui-sdk Button.

```ts
import "@samyakbhuta/ui-components/ai-artifact-list"; // registers <ai-artifact-list> and loads its CSS
```

```html
<aside>
  <ai-chat-list></ai-chat-list>
  <ai-artifact-list></ai-artifact-list>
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
```

When every page has `updatedAt`, the newest is first. Otherwise they stay in the order given. Rows are kept by `id`, so setting `pages` again changes a row in place and focus stays on it.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `selected` | none | The `id` of the page that's open. Its row is marked as current. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `selected` | `string` or `null` | The same as the attribute. |
| `pages` | `ArtifactListPage[]` | `{ id, title, updatedAt? }`. `updatedAt` is milliseconds, an ISO time or a `Date`. |
| `strings` | `Partial<ArtifactListStrings>` | Words to replace; see below. |

## Methods

| Method | What it does |
| --- | --- |
| `api.select(id)` | Opens a page as a press does, and fires `pageselect`. Returns `false` when there's no such page, or a listener cancelled it. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `pageselect` | `{ value, reason, source }` | A page was pressed. `value` is its `id`. Doesn't bubble. |

## Translation

| String | Default |
| --- | --- |
| `heading` | `Your pages` |
| `untitled` | `Page`: a page without a title |
| `open(title)` | `Open My resume`: a row's name for screen readers and agents |

## Accessibility

It's a navigation landmark named by its heading, holding a list of buttons. The open page's button has `aria-current`. Titles are text, never parsed as HTML.

## Styling

The CSS sits in the `ai-artifact-list` cascade layer.

**Custom properties:** `--ai-artifact-list-muted` (the heading), `--ai-artifact-list-hover` and `--ai-artifact-list-current`.

**Parts:** each carries ui-sdk's `data-slot`: `artifact-list` on the element, `artifact-list-heading`, `artifact-list-items` and `artifact-list-item` (with `data-current`), with ui-sdk's `button` in each.

## Tests

`ai-artifact-list.test.ts` covers the order, being hidden while empty, a press, the current page, rows kept in place with focus, and agent use.
