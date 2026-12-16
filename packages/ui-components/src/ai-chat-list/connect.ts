import type { AiChatElement } from "../ai-chat/ai-chat.ts";
import type { ChatMessage } from "../ai-chat/types.ts";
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

/**
 * Keeps an `<ai-chat>` and an `<ai-chat-list>` in step with a `ChatStore`: the list shows the saved chats,
 * choosing one opens it in the chat, and the chat is saved as it changes. A new chat is saved once it has a message.
 */
export function connectChats({ chat, list, store, title = (messages) => chatTitle(messages[0]?.text ?? ""), waitingStatus = "Needs your answer" }: ConnectChatsOptions): ChatsConnection {
  const listening = new AbortController();
  const { signal } = listening;
  let openId: string | null = null;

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
    store.put(next);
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
