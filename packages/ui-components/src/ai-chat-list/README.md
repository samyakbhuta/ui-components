# `<ai-chat-list>`

The list of saved chats, for a sidebar or a drawer. **New chat** is at the top, and chats are grouped by day: Today, Yesterday, Previous 7 days, Previous 30 days and Older. Each chat has an options menu with **Rename**, **Export** and **Delete**.

The list shows the chats you give it and tells you what people do. To keep chats without writing that yourself, [`createChatStore()` and `connectChats()`](#saved-chats-with-ai-chat) save them in `localStorage` and keep an `<ai-chat>` and the list in step.

It's built as a ui-sdk primitive, `chat-list` (in `chat-list.ts`), rendered as custom elements with ui-sdk's `createParts`. Its events carry a reason and a source like ui-sdk's own, and on a phone each chat's options open as a sheet from the bottom of the screen.

Live examples: run `npm run dev` and open [`/experiments/ai-composer.html#chat-list`](../../../../experiments/ai-composer.html), or the chat shell, which uses it as its sidebar.

## Quick start

```ts
import "@samyakbhuta/ui-components/ai-chat-list"; // registers <ai-chat-list> and loads its CSS
```

```html
<ai-chat-list actions="rename export delete" selected="c2"></ai-chat-list>
```

```ts
const list = document.querySelector("ai-chat-list")!;
list.chats = [
  { id: "c1", title: "Trip ideas", updatedAt: Date.parse("2026-11-20") },
  { id: "c2", title: "Web components", updatedAt: Date.now() },
];
list.href = (chat) => `#chat/${chat.id}`; // chats become links

list.addEventListener("chatnew", () => startNewChat());
list.addEventListener("chatrename", (event) => saveTitle(event.detail.value.id, event.detail.value.title));
list.addEventListener("chatdelete", (event) => removeChat(event.detail.value));
list.addEventListener("chatexport", (event) => exportChat(event.detail.value));
```

## Saved chats with `<ai-chat>`

Two helpers from the same entry do the saving and the wiring, so an app gets several chats with three lines:

```ts
import "@samyakbhuta/ui-components/ai-chat";
import { connectChats, createChatStore } from "@samyakbhuta/ui-components/ai-chat-list";

const store = createChatStore({ key: "my-app-chats" });
connectChats({ chat: document.querySelector("ai-chat")!, list: document.querySelector("ai-chat-list")!, store });
```

`connectChats()` then:
- shows the saved chats in the list, newest first, and highlights the open one;
- opens a chat when it's chosen, and an empty one on **New chat**;
- saves a new chat once it's sent, named from its first line, and every change after that (`chatchange`), with its Always allow choices;
- saves attachments as plain data with `storeAttachment()`, so pictures and files come back after a reload (see below);
- stops a reply that's coming in when people switch chats or leave the page, and saves it as stopped;
- saves renames and deletions, and opens an empty chat when the open one is deleted;
- reopens the chat that was open after a reload;
- marks a chat whose last reply waits on a question, an approval or a plan with "Needs your answer";
- follows changes made in another tab.

It returns `{ open(id), save(), disconnect() }`: `open(null)` starts a new chat from your own button. Options: `title(messages)` names a new chat, `waitingStatus` changes "Needs your answer" (`""` shows none), and `maxAttachmentSize` sets the biggest file saved with its contents (1 MB by default). Export stays yours: add `export` to `actions` and handle `chatexport` with `store.get(id)`.

### Attachments

A `File` turns into `{}` in JSON, so `connectChats()` saves each attachment as `{ name, type, size, url }` from [`storeAttachment()`](../ai-chat/README.md), with the file as a `data:` address. Reading a file takes a moment, so a chat is saved at once with its new files by name, type and size, then again once they're read. A file over `maxAttachmentSize` keeps its name, type and size only, so it still shows in the message. When storage is full (`store.put()` returns `false`), the chat is saved again with its attachments by name, type and size.

The open chat keeps the `File`s it was sent. A reopened chat has the plain ones, which `<ai-message>` shows and `readAttachment()` reads back for a model. `localStorage` holds about 5 MB for a site, so a few big pictures fill it; lower `maxAttachmentSize` to keep more chats.

### The store

`createChatStore({ key, storage })` keeps `SavedChat`s, `{ id, title, createdAt, updatedAt, messages, alwaysAllowed? }`, as JSON under `key` (`"ai-chats"` by default), and the open chat's id under `${key}:open`. It has no DOM, so it's safe on a server and in tests. `storage` is `localStorage` by default; pass anything with `getItem`, `setItem` and `removeItem`, or `null` to keep chats in memory. When storage is full or blocked, the chats are kept for the page.

| Member | What it does |
| --- | --- |
| `list()` | Every chat, newest first. |
| `get(id)` | One chat, or `undefined`. |
| `put(chat)` | Adds a chat, or replaces the one with its `id`. Returns `false` when storage is full or blocked; the chat is then kept for the page. |
| `rename(id, title)` | Returns `false` when there's no such chat or the name is empty. |
| `remove(id)` | Returns `false` when there's no such chat. |
| `openId` | The open chat's id, or `null`. Kept across reloads. |
| `subscribe(listener)` | Calls `listener(reason)` after each change: `"put"`, `"rename"`, `"remove"`, `"open"`, or `"storage"` from another tab. Returns a function that stops it. |

`chatTitle(text)` and `newChatId()` are the naming and id helpers it uses.

### A sidebar, and a drawer on a phone

Where the list goes is up to your page. A sidebar on wide screens and ui-sdk's [Drawer](https://ui-sdk.dev/docs/components/drawer) on narrow ones is one way: move the same `<ai-chat-list>` between them with a media query, so its state stays.

```html
<div class="app">
  <aside class="sidebar"></aside>
  <main>
    <ui-drawer side="start">
      <ui-drawer-trigger><button type="button">Chats</button></ui-drawer-trigger>
      <ui-drawer-backdrop></ui-drawer-backdrop>
      <ui-drawer-content><ui-drawer-title>Chats</ui-drawer-title><div class="drawer-list"></div></ui-drawer-content>
    </ui-drawer>
    <ai-chat></ai-chat>
  </main>
</div>
```

```ts
import "@ui-sdk/web/drawer";

const list = document.createElement("ai-chat-list");
const narrow = matchMedia("(max-width: 52rem)");
const place = () => (narrow.matches ? document.querySelector(".drawer-list")! : document.querySelector(".sidebar")!).append(list);
place();
narrow.addEventListener("change", place);
list.addEventListener("chatselect", () => (document.querySelector("ui-drawer")!.open = false));
list.addEventListener("chatnew", () => (document.querySelector("ui-drawer")!.open = false));
```

## Attributes and properties

| Member | What it does |
| --- | --- |
| `chats` | The chats to list: `{ id, title, updatedAt?, status? }`. With `updatedAt` on every chat, they're sorted newest first and grouped by day; otherwise they're listed as given. `status` is a short note shown under the title, after a dot, like `Needs your answer` for a chat waiting on the person. Screen readers hear it after the chat's name. |
| `selected` | The id of the open chat. Its item is highlighted and marked `aria-current`. |
| `actions` | Which actions the options menu offers, from `rename`, `export` and `delete`, separated by spaces or commas. Defaults to `rename delete`; `actions=""` leaves the menu out. |
| `href` | A function that gives each chat an address. Chats become links, so they open in a new tab and work with Back. Without it, chats are buttons. |
| `strings` | Words to replace; see below. |

Renames and deletions show in the list at once, and stay through other changes, like a new `selected`. Setting `chats` again shows exactly the new list. Like ui-sdk's options, the properties read back what was set, or `undefined`.

## Methods

Its methods are on `api`, like ui-sdk's elements:

| Method | What it does |
| --- | --- |
| `api.getChats()` | The chats as shown, with renames and deletions so far. |
| `api.select(id)` | Opens a chat, as choosing it does, and fires `chatselect`. Returns `false` when a listener cancelled it. |
| `api.newChat()` | Fires `chatnew`, as New chat does. |
| `api.rename(id, title)` | Saves a new name and fires `chatrename`. Returns `false` when the name is empty or the same, or a listener cancelled it. |
| `api.exportChat(id)` | Fires `chatexport`, as its Export item does. |
| `api.remove(id)` | Deletes a chat without asking, fires `chatdelete` and says so to screen readers. Returns `false` when a listener cancelled it. |

## Events

Like ui-sdk's events, these don't bubble: listen on `<ai-chat-list>` itself. Each `detail` is `{ value, reason, source }`: what it's about, why, and how, like `"mouse"`, `"keyboard"` or `"agent"`. The chat's `id`, and a rename's `title`, also sit beside `value` for now, as before, while the recipes in the [guide](../../../../docs/making-ai-chat-your-own.md) follow the released package.

| Event | `value` | When |
| --- | --- | --- |
| `chatselect` | the chat's id | A chat was chosen: `reason` is `"press"`, or `"imperative"` from `api.select()`. Cancelable: `preventDefault()` stops a link from navigating. |
| `chatnew` | `null` | New chat was pressed. |
| `chatrename` | `{ id, title }` | A new name is about to be saved: `reason` is `"enter-key"`, `"blur"` (leaving the field), `"agent"` or `"imperative"`. Cancelable: `preventDefault()` keeps the old name. |
| `chatexport` | the chat's id | Export was chosen from the menu (`"item-press"`). |
| `chatdelete` | the chat's id | Delete forever was pressed (`"confirm-press"`), or `api.remove()` ran. Cancelable: `preventDefault()` keeps the chat in the list. |

## How the actions work

- **Rename** swaps the title for a text field. Enter or leaving the field saves; Escape cancels. Focus goes back to the chat afterwards.
- **Delete** asks first, in a ui-sdk alert dialog: "Delete “Trip ideas”?" with Cancel and Delete. Escape or Cancel keeps the chat. After a delete, focus moves to the next chat (or the one before, or New chat), and screen readers hear "Deleted “Trip ideas”" through ui-sdk's shared live region.
- **On a phone**, each chat's options menu opens as a sheet from the bottom of the screen (ui-sdk's `presentation="auto"`), with rows tall enough to tap. A swipe down closes it. Elsewhere it's a menu beside the button.
- **Export** fires `chatexport`. Your page makes the file. The chat shell's `chatToMarkdown()` and `download()` show one way.

## Translation

```ts
list.strings = {
  label: "Discussions",
  newChat: "Nouvelle discussion",
  today: "Aujourd’hui",
  options: (title) => `Options pour ${title}`,
  deleteTitle: (title) => `Supprimer « ${title} » ?`,
};
```

| Key | Default |
| --- | --- |
| `label` | `Chats`: the navigation's name |
| `newChat`, `empty`, `untitled` | `New chat`, `No chats yet`, `New chat` (for a chat without a title) |
| `today`, `yesterday`, `previous7Days`, `previous30Days`, `older` | the group names |
| `openChat(title)` | `Open Trip ideas`: a chat's accessible name. Its visible text is the title alone |
| `options(title)` | `Options for Trip ideas`: the menu button's name |
| `rename`, `export`, `delete` | `Rename`, `Export as Markdown`, `Delete` |
| `renameLabel` | `Chat name`: the rename field's name |
| `deleteChat`, `deleteTitle(title)`, `deleteDescription` | the dialog's question and explanation |
| `cancel`, `confirmDelete` | `Cancel`, `Delete forever` |
| `deleteConfirm(title)` | `Deletes “Trip ideas” and its messages from this browser`: what the person is asked when an agent confirms Delete |
| `deleted(title)` | `Deleted “Trip ideas”`: what screen readers hear |

## Styling

The CSS sits in the `ai-chat-list` cascade layer. Custom properties: `--ai-chat-list-muted`, `--ai-chat-list-hover`, `--ai-chat-list-current` and `--ai-chat-list-status`. Parts: `[data-part="nav"]`, `new`, `groups`, `group`, `group-label`, `list`, `item` (with `data-current` on the open chat, and `data-status` on one with a `status`), `chat`, `title`, `status`, `options`, `menu`, `popup` (with `data-presentation="sheet"` while it's a sheet), `rename`, `empty`, and the dialog's `backdrop`, `dialog`, `dialog-title`, `dialog-description`, `dialog-actions`, `cancel` and `confirm-delete`.

Set its custom properties on `ai-chat-list` itself, or once on an element around it, like `ai-chat` or `:root`, and every `<ai-chat-list>` inside takes them.

Long titles shorten with an ellipsis; the full title is in the tooltip. With a mouse, the options button shows on the chat you point at, the open chat and the focused one, over the end of the row, so the other titles use the whole row until it shows; on touch screens it always shows, beside the title.

## Accessibility

- It's a navigation landmark named "Chats". Each day's chats are a list named by its group label.
- The open chat is marked `aria-current="page"` (or `"true"` for buttons).
- Each chat is named with a verb ("Open Trip ideas") and each options button for its chat ("Options for Trip ideas"), so the two never share a name. The menu is a ui-sdk Menu with arrow keys and typeahead.
- The options button's name shows in a ui-sdk Tooltip on hover and on keyboard focus. Pressing it opens the menu and closes the tooltip, and focus coming back from the menu doesn't open it again.
- The delete question is a modal alert dialog that traps focus, so it can't be dismissed by accident.
- AI agents can press New chat, open a chat (`{ ref: "Open Trip ideas", action: "press" }`), and use each chat's menu, because they're ui-sdk Buttons, Menus and Inputs. A name an agent sets in the rename field is saved at once, since it can't press Enter. Delete forever carries `data-agent-confirm`, so the bridge asks the person before an agent deletes a chat, and refuses the step without one.

## Files

- `chat-list.ts`: the primitive: its options, state, `api` and slots.
- `ai-chat-list.ts`: the elements, rendered from the primitive.
- `ai-chat-list.css`: its styles, and the sheet's on a phone.
- `ai-chat-list.test.ts`: tests for grouping, links, selection, each action and what it reports, renames that last, the sheet setting, translation, agent use, and the primitive on a server. `e2e/chat-list-sheet.spec.ts` opens the sheet on an emulated phone and swipes it away.
