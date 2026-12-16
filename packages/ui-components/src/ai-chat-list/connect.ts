import type { AiChatElement } from "../ai-chat/ai-chat.ts";
import { attachmentType, storeAttachment } from "../ai-chat/attachments.ts";
import type { ChatMessage } from "../ai-chat/types.ts";
import type { MessageAttachment } from "../ai-message/message.ts";
import type { AiChatListElement } from "./ai-chat-list.ts";
import type { ChatSummary } from "./chat-list.ts";
import { chatTitle, newChatId, type ChatStore, type SavedChat } from "./chat-store.ts";

export type ConnectChatsOptions = {
  chat: AiChatElement;
  list: AiChatListElement;
  store: ChatStore;
  /** A chat's name from its messages. Defaults to the first line of the first message. */
  title?: (messages: ChatMessage[]) => string;
  /** The note under a chat that waits on the person's answer. Defaults to `"Needs your answer"`; `""` shows none. */
  waitingStatus?: string;
  /**
   * The biggest attachment, in bytes, saved with its contents (as a `data:` address). A bigger one
   * keeps its name, type and size, so it still shows in the message. Defaults to 1 MB.
   */
  maxAttachmentSize?: number;
};

export type ChatsConnection = {
  /** Opens a saved chat by id, or a new one with `null`. A reply coming in is stopped and saved first. */
  open(id: string | null): void;
  /** Saves a reply that's coming in now, as stopped. Done for you on switching chats and leaving the page; a finished chat is already saved. */
  save(): void;
  /** Stops listening. The chat and the list keep what they show. */
  disconnect(): void;
};

const waitsOnPerson = (message: ChatMessage | undefined) =>
  !!message &&
  ((message.question && !message.question.answer) ||
    (message.approval && !message.approval.decision) ||
    (message.plan && !message.plan.decision) ||
    (message.questions && !message.questions.answers));

// A snapshot taken mid-reply, made to look the way a stopped reply saves.
const settled = (messages: ChatMessage[]): ChatMessage[] =>
  messages.map((message) => {
    if (!message.streaming && !message.tools?.some((tool) => tool.running) && message.thinking?.done !== false) return message;
    const { streaming, ...rest } = message;
    return {
      ...rest,
      ...(streaming ? { stopped: true } : {}),
      ...(rest.thinking ? { thinking: { ...rest.thinking, done: true } } : {}),
      ...(rest.tools ? { tools: rest.tools.map(({ running, ...tool }) => tool) } : {}),
    };
  });

const isFile = (attachment: MessageAttachment): attachment is File => typeof Blob !== "undefined" && attachment instanceof Blob;

/** An attachment by its name, type and size only: what's left when there's no room for its contents. */
const described = (attachment: MessageAttachment): MessageAttachment =>
  isFile(attachment)
    ? { name: attachment.name, type: attachmentType(attachment), size: attachment.size }
    : { name: attachment.name, ...(attachment.type ? { type: attachment.type } : {}), ...(attachment.size !== undefined ? { size: attachment.size } : {}) };

/** The messages with every attachment changed by `change`, leaving messages without any as they are. */
const withAttachments = (messages: ChatMessage[], change: (attachment: MessageAttachment) => MessageAttachment) =>
  messages.map((message) => (message.attachments?.length ? { ...message, attachments: message.attachments.map(change) } : message));

/**
 * Keeps an `<ai-chat>` and an `<ai-chat-list>` in step with a `ChatStore`: the list shows the saved chats,
 * choosing one opens it in the chat, and the chat is saved as it changes. A new chat is saved once it has a message.
 */
export function connectChats({
  chat,
  list,
  store,
  title = (messages) => chatTitle(messages[0]?.text ?? ""),
  waitingStatus = "Needs your answer",
  maxAttachmentSize = 1_000_000,
}: ConnectChatsOptions): ChatsConnection {
  const listening = new AbortController();
  const { signal } = listening;
  let openId: string | null = null;

  // A `File` saves as `{}` in JSON, so files are saved as plain data from `storeAttachment()`. Reading
  // one is async: a chat is saved at once with its new files by name, type and size, then again once
  // they're read. Each file is read once.
  const stored = new WeakMap<File, MessageAttachment>();
  const reading = new WeakMap<File, Promise<unknown>>();
  // The last save of each chat, so a read that ends after a newer save doesn't overwrite it.
  const latest = new Map<string, ChatMessage[]>();

  const plain = (messages: ChatMessage[]) => withAttachments(messages, (attachment) => (isFile(attachment) ? (stored.get(attachment) ?? described(attachment)) : attachment));
  const unread = (messages: ChatMessage[]) => messages.flatMap((message) => message.attachments?.filter((attachment): attachment is File => isFile(attachment) && !stored.has(attachment)) ?? []);
  const read = (file: File) => {
    let promise = reading.get(file);
    if (!promise) {
      promise = storeAttachment(file, { maxSize: maxAttachmentSize })
        .catch(() => described(file))
        .then((value) => void stored.set(file, value));
      reading.set(file, promise);
    }
    return promise;
  };

  /** Puts a chat in the store with its files as plain data. When storage is full, tries again with its attachments by name only. */
  const put = (next: SavedChat) => {
    const saved = { ...next, messages: plain(next.messages) };
    if (store.put(saved) !== false) return;
    if (saved.messages.some((message) => message.attachments?.some((attachment) => "url" in attachment && attachment.url))) {
      store.put({ ...saved, messages: withAttachments(saved.messages, described) });
    }
  };

  const summaries = (): ChatSummary[] =>
    store.list().map((saved) => {
      const waits = waitsOnPerson((saved.id === openId ? chat.messages : saved.messages).at(-1));
      return { id: saved.id, title: saved.title, updatedAt: saved.updatedAt, ...(waits && waitingStatus ? { status: waitingStatus } : {}) };
    });
  const show = () => {
    list.chats = summaries();
    list.selected = openId;
  };

  const save = (messages: ChatMessage[]) => {
    if (messages.length === 0) return;
    const now = Date.now();
    const saved = openId ? store.get(openId) : undefined;
    const next: SavedChat = saved
      ? { ...saved, messages, updatedAt: now, alwaysAllowed: chat.alwaysAllowed }
      : { id: openId ?? newChatId(), title: title(messages) || "", createdAt: now, updatedAt: now, messages, alwaysAllowed: chat.alwaysAllowed };
    openId = next.id;
    store.openId = next.id;
    latest.set(next.id, messages);
    put(next);

    const files = unread(messages);
    if (files.length === 0) return;
    void Promise.all(files.map(read)).then(() => {
      const current = store.get(next.id);
      if (signal.aborted || latest.get(next.id) !== messages || !current) return;
      put({ ...current, messages });
    });
  };
  const saveNow = () => {
    if (!chat.busy) return;
    const messages = settled(chat.messages);
    // Stopped before the first word: save an empty stopped reply, as Stop does.
    if (messages.at(-1)?.role === "user") messages.push({ role: "assistant", text: "", createdAt: new Date().toISOString(), stopped: true });
    save(messages);
  };

  const open = (id: string | null) => {
    if (id === openId && store.get(id ?? "")) return;
    if (chat.busy) saveNow();
    const saved = id === null ? undefined : store.get(id);
    openId = saved?.id ?? null;
    store.openId = openId;
    chat.alwaysAllowed = saved?.alwaysAllowed ?? [];
    chat.messages = saved?.messages ?? [];
    show();
  };

  chat.addEventListener("chatchange", (event) => save(event.detail.value), { signal });
  // A new chat shows in the list as soon as it's sent, not when the first reply ends.
  chat.addEventListener(
    "chatsend",
    (event) => {
      if (openId || event.defaultPrevented) return;
      queueMicrotask(() => {
        if (!openId && chat.messages.length > 0) save(settled(chat.messages));
      });
    },
    { signal },
  );

  list.addEventListener("chatselect", (event) => open(event.detail.value), { signal });
  list.addEventListener("chatnew", () => open(null), { signal });
  list.addEventListener("chatrename", (event) => store.rename(event.detail.value.id, event.detail.value.title), { signal });
  list.addEventListener(
    "chatdelete",
    (event) => {
      const id = event.detail.value;
      if (id === openId) open(null);
      store.remove(id);
      latest.delete(id);
    },
    { signal },
  );

  const stop = store.subscribe((reason) => {
    if (reason === "storage" && openId && !store.get(openId)) open(null);
    else show();
  });
  signal.addEventListener("abort", stop);
  if (typeof window !== "undefined") window.addEventListener("pagehide", saveNow, { signal });

  open(store.openId && store.get(store.openId) ? store.openId : null);
  show();

  return {
    open,
    save: saveNow,
    disconnect: () => listening.abort(),
  };
}
