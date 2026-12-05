import "@ui-sdk/web/alert-dialog";
import "@ui-sdk/web/button";
import "@ui-sdk/web/input";
import "@ui-sdk/web/menu";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { createConfirm } from "@ui-sdk/web/alert-dialog";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { showTip, tooltipMarkup } from "../tooltip.ts";
import {
  chatList,
  type ChatListAction,
  type ChatListDeleteReason,
  type ChatListExportReason,
  type ChatListPressReason,
  type ChatListRenameReason,
  type ChatListStrings,
  type ChatSummary,
} from "./chat-list.ts";
import styles from "./ai-chat-list.css?inline";

export { chatList, defaultChatListStrings } from "./chat-list.ts";
export type {
  ChatListAction,
  ChatListDeleteReason,
  ChatListExportReason,
  ChatListOptions,
  ChatListPressReason,
  ChatListRenameReason,
  ChatListStrings,
  ChatSummary,
} from "./chat-list.ts";

/** What each event carries in `event.detail`: what it's about as `value`, and why and how. */
type Detail<Value, Reason> = { value: Value; reason: Reason; source: ChangeSource; event?: Event };

/**
 * The chat's `id`, and a rename's `title`, also sit beside `value`, as they did before, until the
 * recipes in docs/making-ai-chat-your-own.md, which follow the released package, move to `value`.
 */
type Kept = { id: string };

/** The events this element fires, by name. */
export type ChatListEvents = {
  /** A chat was chosen. `value` is its id. Cancelable: a link then doesn't open. */
  chatselect: CustomEvent<Detail<string, ChatListPressReason> & Kept>;
  /** New chat was pressed. */
  chatnew: CustomEvent<Detail<null, ChatListPressReason>>;
  /** A new name is about to be saved: `value` is `{ id, title }`. Cancelable. */
  chatrename: CustomEvent<Detail<{ id: string; title: string }, ChatListRenameReason> & Kept & { title: string }>;
  /** Export was chosen. `value` is the chat's id. */
  chatexport: CustomEvent<Detail<string, ChatListExportReason> & Kept>;
  /** Delete was confirmed. `value` is the chat's id. Cancelable. */
  chatdelete: CustomEvent<Detail<string, ChatListDeleteReason> & Kept>;
};

/** Every event `<ai-chat-list>` takes listeners for: its own and the usual HTML ones. */
export interface ChatListElementEventMap extends HTMLElementEventMap, ChatListEvents {}

/**
 * `<ai-chat-list>`: the list of saved chats, for a sidebar. New chat at the top, chats grouped by
 * day, and Rename, Export and Delete on each. It's ui-sdk's `chat-list` primitive (`chat-list.ts`)
 * rendered as custom elements. See README.md beside this file.
 */
export interface AiChatListElement extends HTMLElement {
  /** The chats to list. Chats with `updatedAt` are sorted newest first. Reads back what was set. */
  chats: ChatSummary[] | undefined;
  /** The id of the chat that's open. Its item is marked as current. */
  selected: string | null | undefined;
  /** Which actions each chat offers, from "rename", "export" and "delete". */
  actions: ChatListAction[] | string | undefined;
  /** Makes each chat a link to this address, so chats can be opened in a new tab or with Back. */
  href: ((chat: ChatSummary) => string) | undefined;
  strings: Partial<ChatListStrings> | undefined;
  api: {
    /** The chats as shown, with renames and deletions so far. */
    getChats(): ChatSummary[];
    /** Opens a chat, as choosing it does. Returns false when a listener cancelled it. */
    select(id: string): boolean;
    /** Starts a new chat, as New chat does. */
    newChat(): boolean;
    /** Saves a chat's new name. Returns false when nothing changed or a listener cancelled it. */
    rename(id: string, title: string): boolean;
    /** Exports a chat, as its Export item does. */
    exportChat(id: string): boolean;
    /** Deletes a chat without asking, and says so. Returns false when a listener cancelled it. */
    remove(id: string): boolean;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof ChatListElementEventMap>(
    type: K,
    listener: (this: AiChatListElement, event: ChatListElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ChatListElementEventMap>(
    type: K,
    listener: (this: AiChatListElement, event: ChatListElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const icons = {
  newChat: icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  options: icon('<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>'),
};

const day = 24 * 60 * 60 * 1000;
const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

type Instance = ReturnType<typeof chatList>;
type Confirm = ReturnType<typeof createConfirm<{ title: string }>>;

let instances = 0;

const tag = (name: string, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

/** Puts chats into Today, Yesterday, Previous 7 days, Previous 30 days and Older, newest first. */
function groupsOf(chats: ChatSummary[], s: ChatListStrings): [string, ChatSummary[]][] {
  if (!chats.every((chat) => typeof chat.updatedAt === "number")) return [["", chats]];
  const today = startOfDay(Date.now());
  const groups = new Map<string, ChatSummary[]>();
  for (const chat of [...chats].sort((a, b) => b.updatedAt! - a.updatedAt!)) {
    const days = Math.round((today - startOfDay(chat.updatedAt!)) / day);
    const label = days <= 0 ? s.today : days === 1 ? s.yesterday : days <= 7 ? s.previous7Days : days <= 30 ? s.previous30Days : s.older;
    groups.set(label, [...(groups.get(label) ?? []), chat]);
  }
  return [...groups];
}

/** Builds the list once, rebuilds the chats when they change, and keeps the rest in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  // What the render keeps between runs: ui-sdk runs it again whenever a property is set.
  const memory = remember(el, () => ({ id: `ai-chat-list-${++instances}`, shown: "", renaming: "", confirm: createConfirm<{ title: string }>() as Confirm }));
  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;
  const itemFor = (id: string) => [...el.querySelectorAll<HTMLElement>("[data-part='item']")].find((item) => item.dataset.id === id);

  if (!el.querySelector(":scope > [data-part='nav']")) {
    const nav = tag("nav", "nav");
    const newChat = document.createElement("ui-button");
    const button = tag("button", "new") as HTMLButtonElement;
    button.type = "button";
    button.innerHTML = icons.newChat;
    button.append(document.createElement("span"));
    newChat.append(button);
    newChat.addEventListener("action", (event) => instance.api.newChat({ source: (event as CustomEvent<UiActionDetail>).detail.source }));
    nav.append(newChat, tag("div", "groups"));

    const dialog = tag("ui-alert-dialog", "confirm") as HTMLElement & { controller?: unknown };
    dialog.innerHTML = `
      <ui-alert-dialog-backdrop data-part="backdrop" hidden></ui-alert-dialog-backdrop>
      <ui-alert-dialog-content data-part="dialog" hidden>
        <ui-alert-dialog-title data-part="dialog-title"></ui-alert-dialog-title>
        <ui-alert-dialog-description data-part="dialog-description"></ui-alert-dialog-description>
        <div data-part="dialog-actions">
          <ui-alert-dialog-close><button type="button" data-part="cancel"></button></ui-alert-dialog-close>
          <ui-alert-dialog-close value="confirm" data-part="confirm-close"><button type="button" data-part="confirm-delete"></button></ui-alert-dialog-close>
        </div>
      </ui-alert-dialog-content>`;
    dialog.controller = memory.confirm.controller;
    dialog.addEventListener("payloadchange", (event) => {
      const title = (event as CustomEvent<{ value?: { title: string } }>).detail.value?.title ?? "";
      part("dialog-title").textContent = instance.get().strings.deleteTitle(title);
    });
    el.replaceChildren(nav, dialog);

    // Each `chats` set hands ui-sdk a copy, as the element always did. ui-sdk skips a set of the
    // same array, so a page that changes its own array and sets it again would see nothing.
    let owner: object | null = Object.getPrototypeOf(el);
    let accessor: PropertyDescriptor | undefined;
    while (owner && !(accessor = Object.getOwnPropertyDescriptor(owner, "chats"))) owner = Object.getPrototypeOf(owner);
    if (accessor?.get && accessor.set) {
      const { get, set } = accessor;
      Object.defineProperty(el, "chats", {
        configurable: true,
        get: () => get.call(el),
        set: (value: ChatSummary[] | undefined) => set.call(el, Array.isArray(value) ? value.map((chat) => ({ ...chat })) : value),
      });
    }

    // The details also carry the old `id`, and a rename's `title`, for the recipes (see `Kept`).
    // Added on the way down, so listeners on the list see them.
    for (const type of ["chatselect", "chatrename", "chatexport", "chatdelete"]) {
      el.addEventListener(
        type,
        (event) => {
          const detail = (event as CustomEvent<{ value: unknown; id?: string; title?: string }>).detail;
          if (typeof detail.value === "string") detail.id = detail.value;
          else if (detail.value && typeof detail.value === "object") Object.assign(detail, detail.value);
        },
        { capture: true },
      );
    }
  }

  /** Swaps the chat's name for a text field. Enter or leaving it saves; Escape cancels. */
  const startRename = (id: string, menu: HTMLElement) => {
    const begin = () => {
      const item = itemFor(id);
      const chat = instance.api.getChats().find((other) => other.id === id);
      if (!item || !chat || memory.renaming) return;
      memory.renaming = id;
      const wrapper = item.querySelector("ui-button")!;
      const input = tag("input", "rename") as HTMLInputElement;
      input.type = "text";
      input.value = chat.title;
      input.setAttribute("aria-label", instance.get().strings.renameLabel);
      // A ui-sdk Input, so agents can rename too.
      const field = document.createElement("ui-input");
      field.append(input);
      wrapper.hidden = true;
      wrapper.after(field);
      input.focus();
      input.select();

      let finished = false;
      const finish = (save: boolean, why: ChatListRenameReason, source?: ChangeSource) => {
        if (finished) return;
        finished = true;
        memory.renaming = "";
        field.remove();
        wrapper.hidden = false;
        if (save) instance.api.rename(id, input.value, { why, source });
        sync();
        itemFor(id)?.querySelector<HTMLElement>("[data-part='chat']")?.focus();
      };
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true, "enter-key", "keyboard");
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(false, "imperative");
        }
      });
      input.addEventListener("blur", () => finish(true, "blur"));
      // An agent can't press Enter, so a name it sets is saved at once.
      field.addEventListener("valuechange", (event) => {
        if ((event as CustomEvent<{ source?: string }>).detail.source === "agent") setTimeout(() => finish(true, "agent", "agent"));
      });
    };
    // The menu hands focus back to its button as it closes, so start once it has closed.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      begin();
    };
    menu.addEventListener("openchangecomplete", (event) => !(event as CustomEvent<{ value: boolean }>).detail.value && start(), { once: true });
    setTimeout(start, 400);
  };

  /** Asks the person first, then deletes and moves focus to a neighbouring chat, or New chat. */
  const askToDelete = async (id: string, source?: ChangeSource) => {
    const title = instance.api.titleOf(id);
    if (!title) return;
    part("confirm-close").dataset.agentConfirm = instance.get().strings.deleteConfirm(title);
    if (!(await memory.confirm({ title }))) return;
    const items = [...el.querySelectorAll<HTMLElement>("[data-part='item']")];
    const index = items.findIndex((item) => item.dataset.id === id);
    const neighbour = (items[index + 1] ?? items[index - 1])?.dataset.id;
    if (!instance.api.remove(id, { why: "confirm-press", source })) return;
    sync();
    const next = neighbour ? itemFor(neighbour)?.querySelector<HTMLElement>("[data-part='chat']") : undefined;
    (next ?? part("new")).focus();
  };

  /** One chat: its button or link, and its options menu. */
  const item = (chat: ChatSummary, actions: ChatListAction[], href: ((chat: ChatSummary) => string) | null, s: ChatListStrings) => {
    const title = chat.title.trim() || s.untitled;
    const entry = tag("li", "item");
    entry.dataset.id = chat.id;

    const wrapper = document.createElement("ui-button");
    const address = href?.(chat);
    const target = tag(address ? "a" : "button", "chat");
    if (target instanceof HTMLAnchorElement) target.href = address!;
    else (target as HTMLButtonElement).type = "button";
    const name = tag("span", "title");
    name.textContent = title;
    target.append(name);
    target.title = title;
    target.setAttribute("aria-label", s.openChat(title));
    const status = chat.status?.trim();
    if (status) {
      // Shown in the row, but read as the chat's description so its name stays its title.
      const badge = tag("span", "status");
      badge.id = `${memory.id}-status-${chat.id}`;
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = status;
      target.append(badge);
      target.setAttribute("aria-describedby", badge.id);
      entry.toggleAttribute("data-status", true);
    }
    target.addEventListener("click", (event: Event) => {
      if (!(event instanceof MouseEvent)) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!instance.api.select(chat.id, { event })) event.preventDefault();
    });
    wrapper.append(target);
    entry.append(wrapper);

    if (actions.length) {
      // A sheet on small touch screens, where a popup beside a row is hard to reach.
      const menu = tag("ui-menu", "menu");
      menu.setAttribute("presentation", "auto");
      menu.innerHTML = `
        ${tooltipMarkup(`<ui-menu-trigger><button type="button" data-part="options">${icons.options}</button></ui-menu-trigger>`)}
        <ui-menu-content data-part="popup">
          ${actions.map((action) => `<ui-menu-item value="${action}" data-action="${action}"></ui-menu-item>`).join("")}
        </ui-menu-content>`;
      const options = menu.querySelector("[data-part='options']")!;
      options.setAttribute("aria-label", s.options(title));
      showTip(options);
      for (const action of actions) menu.querySelector(`[data-action="${action}"]`)!.textContent = s[action];
      menu.addEventListener("action", (event) => {
        const { value: action, source } = (event as CustomEvent<{ value: ChatListAction; source?: ChangeSource }>).detail;
        if (action === "rename") startRename(chat.id, menu);
        else if (action === "export") instance.api.exportChat(chat.id, { source, event });
        else if (action === "delete") void askToDelete(chat.id, source);
      });
      entry.append(menu);
    }
    return entry;
  };

  const sync = () => {
    const { chats, selected, actions, href, strings: s } = instance.get();
    part("nav").setAttribute("aria-label", s.label);
    part("new").querySelector("span")!.textContent = s.newChat;
    part("dialog-description").textContent = s.deleteDescription;
    part("cancel").textContent = s.cancel;
    part("confirm-delete").textContent = s.confirmDelete;
    if (!part("dialog-title").textContent) part("dialog-title").textContent = s.deleteChat;
    // An agent can't delete on its own: the bridge asks the person first.
    if (!part("confirm-close").dataset.agentConfirm) part("confirm-close").dataset.agentConfirm = s.deleteConfirm("");

    // The rows are rebuilt only when what they show changes, and not while one is being renamed.
    const key = JSON.stringify([chats, actions, href ? chats.map((chat) => href(chat)) : null, Object.entries(s).map(([k, v]) => (typeof v === "function" ? String(v(k)) : v))]);
    if (key !== memory.shown && !memory.renaming) {
      memory.shown = key;
      const groups = part("groups");
      const focused = document.activeElement?.closest<HTMLElement>("[data-part='item']");
      const focusedId = focused && groups.contains(focused) ? focused.dataset.id : undefined;
      const focusedPart = (document.activeElement as HTMLElement | null)?.dataset.part;
      if (chats.length === 0) {
        const empty = tag("p", "empty");
        empty.textContent = s.empty;
        groups.replaceChildren(empty);
      } else {
        groups.replaceChildren(
          ...groupsOf(chats, s).map(([label, members], index) => {
            const group = tag("div", "group");
            const list = tag("ul", "list");
            if (label) {
              const heading = tag("p", "group-label");
              heading.id = `${memory.id}-group-${index}`;
              heading.textContent = label;
              list.setAttribute("aria-labelledby", heading.id);
              group.append(heading);
            } else {
              list.setAttribute("aria-label", s.label);
            }
            list.append(...members.map((chat) => item(chat, actions, href, s)));
            group.append(list);
            return group;
          }),
        );
      }
      // Focus stays on the same chat after the list is rebuilt.
      if (focusedId) itemFor(focusedId)?.querySelector<HTMLElement>(focusedPart === "options" ? "[data-part='options']" : "[data-part='chat']")?.focus();
    }

    for (const row of el.querySelectorAll<HTMLElement>("[data-part='item']")) {
      const current = row.dataset.id === selected;
      row.toggleAttribute("data-current", current);
      const target = row.querySelector("[data-part='chat']")!;
      if (current) target.setAttribute("aria-current", target instanceof HTMLAnchorElement ? "page" : "true");
      else target.removeAttribute("aria-current");
    }
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(chatList, {
  root: {
    tag: "ai-chat-list",
    display: "block",
    events: { onSelect: "chatselect", onNew: "chatnew", onRename: "chatrename", onExport: "chatexport", onDelete: "chatdelete" },
    api: ["getChats", "select", "newChat", "rename", "exportChat", "remove"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiChatListElement = parts.Root as unknown as { new (): AiChatListElement; prototype: AiChatListElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-chat-list": AiChatListElement;
  }
}
