import { announce, definePrimitive, dispatch, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** One chat in the list. */
export type ChatSummary = {
  id: string;
  title: string;
  /** When it last changed, in milliseconds. Chats with it are sorted newest first and grouped by day. */
  updatedAt?: number;
  /** A short note shown beside the title, like "Needs your answer". Screen readers hear it after the title. */
  status?: string;
};

export type ChatListAction = "rename" | "export" | "delete";

/** Every word `<ai-chat-list>` shows or announces. Override any of them through `strings`. */
export type ChatListStrings = {
  label: string;
  newChat: string;
  empty: string;
  untitled: string;
  today: string;
  yesterday: string;
  previous7Days: string;
  previous30Days: string;
  older: string;
  /** A chat's accessible name: its title with a verb of its own, so it differs from "Options for …". */
  openChat: (title: string) => string;
  options: (title: string) => string;
  rename: string;
  export: string;
  delete: string;
  renameLabel: string;
  deleteTitle: (title: string) => string;
  /** The dialog's name before it's opened for a chat. */
  deleteChat: string;
  deleteDescription: string;
  cancel: string;
  confirmDelete: string;
  /** What an agent confirming Delete would do, asked of the person first (`data-agent-confirm`). */
  deleteConfirm: (title: string) => string;
  deleted: (title: string) => string;
};

export const defaultChatListStrings: ChatListStrings = {
  label: "Chats",
  newChat: "New chat",
  empty: "No chats yet",
  untitled: "New chat",
  today: "Today",
  yesterday: "Yesterday",
  previous7Days: "Previous 7 days",
  previous30Days: "Previous 30 days",
  older: "Older",
  openChat: (title) => `Open ${title}`,
  options: (title) => `Options for ${title}`,
  rename: "Rename",
  export: "Export as Markdown",
  delete: "Delete",
  renameLabel: "Chat name",
  deleteTitle: (title) => `Delete “${title}”?`,
  deleteChat: "Delete chat?",
  deleteDescription: "The chat and its messages will be deleted from this browser. This can't be undone.",
  cancel: "Cancel",
  confirmDelete: "Delete forever",
  deleteConfirm: (title) => (title ? `Deletes “${title}” and its messages from this browser` : "Deletes the chat and its messages from this browser"),
  deleted: (title) => `Deleted “${title}”`,
};

/** What chose a chat or started a new one: a press, or code. */
export type ChatListPressReason = "press" | "imperative";
/** What saved a new name: Enter, leaving the field, an agent setting it, or code. */
export type ChatListRenameReason = "enter-key" | "blur" | "agent" | "imperative";
/** What chose Export: its menu item, or code. */
export type ChatListExportReason = "item-press" | "imperative";
/** What deleted a chat: Delete forever in the dialog, or code. */
export type ChatListDeleteReason = "confirm-press" | "imperative";

export type ChatListOptions = {
  /** The chats to list. Chats with `updatedAt` are sorted newest first. */
  chats?: ChatSummary[];
  /** The id of the chat that's open. Its item is marked as current. */
  selected?: string | null;
  /** Which actions each chat offers, from "rename", "export" and "delete", separated by spaces or commas. */
  actions?: ChatListAction[] | string;
  /** Makes each chat a link to this address, so chats can be opened in a new tab or with Back. */
  href?: (chat: ChatSummary) => string;
  strings?: Partial<ChatListStrings>;
  /** A chat was chosen. `details.cancel()` keeps a link from opening. */
  onSelect?: (id: string, details: ChangeDetails<ChatListPressReason>) => void;
  /** New chat was pressed. */
  onNew?: (value: null, details: ChangeDetails<ChatListPressReason>) => void;
  /** A new name is about to be saved. `details.cancel()` keeps the old one. */
  onRename?: (value: { id: string; title: string }, details: ChangeDetails<ChatListRenameReason>) => void;
  /** Export was chosen. */
  onExport?: (id: string, details: ChangeDetails<ChatListExportReason>) => void;
  /** A chat is about to be deleted, once confirmed. `details.cancel()` keeps it. */
  onDelete?: (id: string, details: ChangeDetails<ChatListDeleteReason>) => void;
};

const allActions: ChatListAction[] = ["rename", "export", "delete"];

/** The actions as a list, from an array or a string of words. */
export const actionsOf = (value: ChatListOptions["actions"]): ChatListAction[] => {
  const words = Array.isArray(value) ? value : String(value ?? "rename delete").split(/[\s,]+/);
  return allActions.filter((action) => words.includes(action));
};

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: ChatListOptions) => ({
  selected: options.selected ?? null,
  actions: actionsOf(options.actions),
  href: options.href ?? null,
  strings: { ...defaultChatListStrings, ...options.strings } as ChatListStrings,
});

const copy = (chats: ChatSummary[] | undefined) => (chats ?? []).map((chat) => ({ ...chat }));

export const chatList = definePrimitive({
  name: "chat-list",
  options: {
    chats: "value",
    selected: "string",
    actions: "string",
    href: "value",
    strings: "value",
    onSelect: "callback",
    onNew: "callback",
    onRename: "callback",
    onExport: "callback",
    onDelete: "callback",
  },
  // The chats it shows: a copy of `chats`, renamed and trimmed at once as people rename and delete.
  // Setting `chats` again starts from the new list.
  state: (options: ChatListOptions) => ({ ...shown(options), chats: copy(options.chats) }),
  sync: (options) => shown(options),
  api: (context) => {
    // The list it was given, so a change to another option keeps renames and deletions shown. It's
    // compared by what's in it too, since a page may change its own array and set it again.
    const fingerprint = (chats: unknown) => JSON.stringify(chats ?? []);
    let given: unknown = (context.options() as ChatListOptions).chats;
    let givenContent = fingerprint(given);
    context.onOptions((options) => {
      const next = (options as ChatListOptions).chats;
      const content = fingerprint(next);
      if (next === given && content === givenContent) return;
      given = next;
      givenContent = content;
      context.store.set({ chats: copy(next) });
    });

    const reasonOf = <R extends string>(options: { source?: ChangeSource; event?: Event; why?: R }, pressed: R) =>
      options.why ?? (options.source || options.event ? pressed : ("imperative" as R));
    const titleOf = (id: string) => {
      const { chats, strings } = context.store.get();
      const chat = chats.find((other) => other.id === id);
      return chat ? chat.title.trim() || strings.untitled : "";
    };

    return {
      /** Prepares ui-sdk's live region, so the first deletion is heard. */
      watch(el: HTMLElement) {
        prepareAnnouncements(el.ownerDocument);
      },
      getChats: () => copy(context.store.get().chats),
      /** Opens a chat, as choosing it does. Returns false when a listener cancelled it. */
      select: (id: string, options: { source?: ChangeSource; event?: Event } = {}) =>
        !dispatch(context, "onSelect", id, { reason: reasonOf(options, "press"), source: options.source, event: options.event }),
      /** Starts a new chat, as New chat does. Returns false when a listener cancelled it. */
      newChat: (options: { source?: ChangeSource; event?: Event } = {}) =>
        !dispatch(context, "onNew", null, { reason: reasonOf(options, "press"), source: options.source, event: options.event }),
      /** Saves a chat's new name. Returns false when nothing changed or a listener cancelled it. */
      rename(id: string, title: string, options: { source?: ChangeSource; event?: Event; why?: ChatListRenameReason } = {}) {
        const { chats } = context.store.get();
        const chat = chats.find((other) => other.id === id);
        const name = title.trim();
        if (!chat || !name || name === chat.title) return false;
        if (dispatch(context, "onRename", { id, title: name }, { reason: options.why ?? "imperative", source: options.source, event: options.event })) return false;
        context.store.set({ chats: chats.map((other) => (other.id === id ? { ...other, title: name } : other)) });
        return true;
      },
      /** Exports a chat, as its Export item does. */
      exportChat: (id: string, options: { source?: ChangeSource; event?: Event } = {}) =>
        !dispatch(context, "onExport", id, { reason: reasonOf(options, "item-press"), source: options.source, event: options.event }),
      /**
       * Deletes a chat without asking, as Delete forever does once confirmed, and says so. Returns
       * false when there's no such chat or a listener cancelled it.
       */
      remove(id: string, options: { source?: ChangeSource; event?: Event; why?: ChatListDeleteReason } = {}) {
        const { chats, strings } = context.store.get();
        const title = titleOf(id);
        if (!title) return false;
        if (dispatch(context, "onDelete", id, { reason: options.why ?? "imperative", source: options.source, event: options.event })) return false;
        context.store.set({ chats: chats.filter((other) => other.id !== id) });
        announce(strings.deleted(title));
        return true;
      },
      /** A chat's title as shown: its own, or "New chat" when it has none. */
      titleOf,
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({ "data-empty": state.chats.length === 0 ? "" : undefined }),
      bind: (el, part) => part.api.watch(el),
    }),
  }),
  // Each chat, New chat and each row's options are ui-sdk parts that agents use by name, and
  // Delete forever asks the person first. The list itself has nothing more to do.
  agent: { actions: [], shown: () => false },
});
