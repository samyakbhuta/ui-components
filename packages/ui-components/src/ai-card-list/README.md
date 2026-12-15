# `<ai-card-list>`

Status cards in short: a heading with a count, like "Your reminders · 3", and a row for each card with its title, a line under it and a status word. Each row opens, so the app can show the whole card, or what it's about.

It's built as a ui-sdk primitive, `cardList` (in `card-list.ts`), rendered as custom elements with ui-sdk's `createParts`. For one card in full, use [`<ai-card>`](../ai-card/README.md).

```ts
import "@samyakbhuta/ui-components/ai-card-list"; // registers <ai-card-list>, and loads its CSS
```

```html
<ai-card-list heading="Your reminders"></ai-card-list>
```

```ts
const list = document.querySelector("ai-card-list")!;
list.items = [
  { value: "water", title: "Water the plants", text: "Next: today, 6:00 PM", status: "On", tone: "good" },
  { value: "pomodoro", title: "Do Pomodoro", text: "Every 25 min · next 5:44 PM", status: "On", tone: "good" },
  { value: "news", title: "Morning news", text: "Tomorrow, 12:00 PM", status: "Paused", tone: "paused" },
];
list.addEventListener("cardopen", (event) => showReminder(event.detail.value));
```

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `heading` | none | What the cards are, like "Your reminders". The count is added after it. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `heading` | `string` | The same as the attribute. |
| `items` | `{ value, title, text?, status?, tone? }[]` | The rows, in order. `value` names a row; rows are kept by it, so new items keep focus on the row it was on. `tone` is one of `<ai-card>`'s: `neutral`, `good`, `paused`, `warning` or `error`. |
| `strings` | `Partial<CardListStrings>` | Words to replace; see below. |

## Methods

| Method | What it does |
| --- | --- |
| `api.open(value)` | Opens the row with that value, as a press does, and fires `cardopen`. Returns `false` for an unknown row, or when a listener cancelled it. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `cardopen` | `{ value, reason, source }` | A row was pressed (`reason` is `"press"`), or `api.open()` was called (`"imperative"`). `value` is the row's `value`. Cancelable. |

It doesn't bubble: listen on the element. `<ai-chat>` passes it on from its lists, so there you listen on the chat.

## In a chat

A model yields `{ type: "cards", id, heading, items }` and carries on. `cardopen` on the chat says which list (`list`, its `id`) and which row (`value`). `chat.updateCard(value, { status, tone })` changes one row in place, by its `value`. See [`<ai-chat>`'s model](../ai-chat/README.md#the-model).

## Translation

| String | Default |
| --- | --- |
| `heading(heading, count)` | `Your reminders · 3`: the heading as shown. Nothing without a heading. |
| `tone(tone)` | As `<ai-card>`'s: `Needs attention` for `warning`, `Failed` for `error`, read after a row's status. |

In `<ai-chat>`, set them as `chat.strings = { cardList: { … } }`.

## Safety

Titles, lines and status words are set as text, never parsed as HTML.

## Accessibility

- The list is a group named by its heading and count, holding a list of rows.
- Each row is one button, named by its title, its line and its status, so people hear it all before opening it. A `warning` or `error` row adds the tone's word.
- An agent opens a row with the `open` action and the row's `value`.

## Styling

The CSS sits in the `ai-card-list` cascade layer.

**Custom properties:**
- `--ai-card-list-good`, `--ai-card-list-warning`, `--ai-card-list-error`: each tone's status colour
- `--ai-card-list-muted`: the line under a title, and other statuses
- `--ai-card-list-border`, `--ai-card-list-background`
- `--ai-card-list-accent`: focus rings
- `--ai-card-list-radius`

**Parts:** each carries ui-sdk's `data-slot`: `card-list` on the element, and `card-list-heading`, `card-list-items`, `card-list-item` (with `value` and `data-tone`), `card-list-open` (around the row's button), `card-list-item-words`, `card-list-item-title`, `card-list-item-text`, `card-list-item-status`, `card-list-item-status-label` and `card-list-item-tone`.

## Tests

`ai-card-list.test.ts` covers the group and its rows, opening by press, keyboard and code, keeping rows and focus when items change, the tone's word, strings, agent use and the primitive on a server. The browser tests in `e2e/card.spec.ts` cover the docs page demo and a list in the chat.
