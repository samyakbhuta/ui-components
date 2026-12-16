import type { ChatMessage } from "../ai-chat/types.ts";

/** A saved chat: its id, its name, when it started and last changed (in milliseconds), and its messages. */
export type SavedChat = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  /** Tools chosen with Always allow in this chat, as `<ai-chat>`'s `alwaysAllowed` holds them. */
  alwaysAllowed?: string[];
};

/** Where chats are kept: `localStorage` by default, or anything with the same three methods. */
export type ChatStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type ChatStoreOptions = {
  /** The storage key. The open chat's id is kept under `${key}:open`. Defaults to `"ai-chats"`. */
  key?: string;
  /** Where to keep them. Defaults to `localStorage`, when there is one; `null` keeps them in memory only. */
  storage?: ChatStorage | null;
};

/** Why the store changed: a chat was saved, renamed or removed here, or another tab changed them. */
export type ChatStoreChangeReason = "put" | "rename" | "remove" | "open" | "storage";

/** The saved chats, newest first, with the open one. It has no DOM: `connectChats()` shows it in an `<ai-chat>` and an `<ai-chat-list>`. */
export interface ChatStore {
  /** Every saved chat, newest first. */
  list(): SavedChat[];
  get(id: string): SavedChat | undefined;
  /**
   * Saves a chat, adding it or replacing the one with its id. Returns `false` when storage is full
   * or blocked: the chat is then kept for this page only. A store of your own may return nothing.
   */
  put(chat: SavedChat): boolean | void;
  /** Gives a chat a new name. Returns `false` when there's no such chat or the name is empty. */
  rename(id: string, title: string): boolean;
  /** Deletes a chat. Returns `false` when there's no such chat. */
  remove(id: string): boolean;
  /** The id of the open chat, kept across reloads, or `null` for a new chat that isn't saved yet. */
  openId: string | null;
  /** Calls `listener` after every change, also one made in another tab. Returns a function that stops it. */
  subscribe(listener: (reason: ChatStoreChangeReason) => void): () => void;
}

/** A new chat id, unique enough to key chats in one browser. */
export function newChatId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** A chat's name from its first line, shortened to 60 characters. */
export function chatTitle(text: string) {
  const line = (text.trim().split("\n")[0] ?? "").replace(/\s+/g, " ");
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}

const isChat = (value: unknown): value is SavedChat =>
  !!value &&
  typeof value === "object" &&
  typeof (value as SavedChat).id === "string" &&
  typeof (value as SavedChat).title === "string" &&
  Array.isArray((value as SavedChat).messages);

const defaultStorage = (): ChatStorage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/**
 * Makes a store for saved chats, kept in `localStorage` under `key`.
 * Saving can fail when storage is full or blocked; the chats are then kept for this page only.
 */
export function createChatStore({ key = "ai-chats", storage = defaultStorage() }: ChatStoreOptions = {}): ChatStore {
  const openKey = `${key}:open`;
  const listeners = new Set<(reason: ChatStoreChangeReason) => void>();

  const load = (): SavedChat[] => {
    try {
      const parsed: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter(isChat) : [];
    } catch {
      return [];
    }
  };
  const loadOpen = () => {
    try {
      return storage?.getItem(openKey) || null;
    } catch {
      return null;
    }
  };

  let chats = load();
  let openId = loadOpen();

  const notify = (reason: ChatStoreChangeReason) => {
    for (const listener of [...listeners]) listener(reason);
  };
  const write = (name: string, value: string | null) => {
    try {
      if (value === null) storage?.removeItem(name);
      else storage?.setItem(name, value);
      return true;
    } catch {
      // Full or blocked storage: keep going in memory.
      return false;
    }
  };
  const save = (reason: ChatStoreChangeReason) => {
    const written = write(key, JSON.stringify(chats));
    notify(reason);
    return written;
  };
  const sorted = () => [...chats].sort((a, b) => b.updatedAt - a.updatedAt);

  // Another tab saved: read it again. The open chat stays this tab's own.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== key || (storage && event.storageArea && event.storageArea !== storage)) return;
    chats = load();
    notify("storage");
  };

  return {
    list: sorted,
    get: (id) => chats.find((chat) => chat.id === id),
    put(chat) {
      const at = chats.findIndex((saved) => saved.id === chat.id);
      if (at === -1) chats.push(chat);
      else chats[at] = chat;
      return save("put");
    },
    rename(id, title) {
      const chat = chats.find((saved) => saved.id === id);
      const name = title.trim();
      if (!chat || !name) return false;
      chat.title = name;
      save("rename");
      return true;
    },
    remove(id) {
      const before = chats.length;
      chats = chats.filter((chat) => chat.id !== id);
      if (chats.length === before) return false;
      if (openId === id) {
        openId = null;
        write(openKey, null);
      }
      save("remove");
      return true;
    },
    get openId() {
      return openId;
    },
    set openId(id) {
      if (id === openId) return;
      openId = id;
      write(openKey, id);
      notify("open");
    },
    subscribe(listener) {
      if (listeners.size === 0 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
  };
}
