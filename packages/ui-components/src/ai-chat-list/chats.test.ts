import { waitFor } from "@testing-library/dom";
import { settle } from "@ui-sdk/core/testing";
import { afterEach, expect, test } from "vitest";
import "../ai-chat/ai-chat.ts";
import type { AiChatElement, ChatMessage } from "../ai-chat/ai-chat.ts";
import "./ai-chat-list.ts";
import { chatTitle, connectChats, createChatStore, type AiChatListElement, type ChatStorage, type SavedChat } from "./ai-chat-list.ts";

afterEach(() => document.body.replaceChildren());

const memory = (): ChatStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
};

const saved = (id: string, title: string, updatedAt: number, messages: ChatMessage[] = [{ role: "user", text: title }]): SavedChat => ({
  id,
  title,
  createdAt: updatedAt,
  updatedAt,
  messages,
});

async function mount(storage = memory(), model?: AiChatElement["model"]) {
  document.body.insertAdjacentHTML("beforeend", "<ai-chat-list></ai-chat-list><ai-chat></ai-chat>");
  const list = document.querySelector("ai-chat-list") as AiChatListElement;
  const chat = document.querySelector("ai-chat") as AiChatElement;
  chat.model = model ?? (async () => "Sure.");
  await settle();
  const store = createChatStore({ key: "test", storage });
  const connection = connectChats({ chat, list, store });
  await settle();
  return { list, chat, store, storage, connection, idle: () => waitFor(() => expect(chat.busy).toBe(false)) };
}

test("chatTitle takes the first line, shortened", () => {
  expect(chatTitle("  Plan a trip\nto Rome  ")).toBe("Plan a trip");
  expect(chatTitle("a".repeat(80))).toHaveLength(58);
});

test("the store keeps chats newest first, renames and removes them, and remembers the open one", () => {
  const storage = memory();
  const store = createChatStore({ key: "k", storage });
  store.put(saved("a", "Old", 1));
  store.put(saved("b", "New", 2));
  store.openId = "a";
  expect(store.list().map((chat) => chat.id)).toEqual(["b", "a"]);
  expect(store.rename("a", "  Renamed ")).toBe(true);
  expect(store.rename("a", " ")).toBe(false);
  expect(store.rename("missing", "x")).toBe(false);

  const again = createChatStore({ key: "k", storage });
  expect(again.get("a")?.title).toBe("Renamed");
  expect(again.openId).toBe("a");

  expect(again.remove("a")).toBe(true);
  expect(again.openId).toBeNull();
  expect(storage.data.has("k:open")).toBe(false);
  expect(again.remove("a")).toBe(false);
});

test("the store ignores broken data and keeps going when storage throws", () => {
  const storage = memory();
  storage.setItem("k", "{not json");
  expect(createChatStore({ key: "k", storage }).list()).toEqual([]);
  storage.setItem("k", JSON.stringify([{ id: 1 }, saved("ok", "Fine", 1)]));
  expect(createChatStore({ key: "k", storage }).list().map((chat) => chat.id)).toEqual(["ok"]);

  const full: ChatStorage = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} };
  const store = createChatStore({ storage: full });
  store.put(saved("x", "Kept", 1));
  expect(store.get("x")?.title).toBe("Kept");
});

test("the store tells subscribers about changes, also from another tab", () => {
  const storage = memory();
  const store = createChatStore({ key: "k", storage });
  const reasons: string[] = [];
  const stop = store.subscribe((reason) => reasons.push(reason));
  store.put(saved("a", "A", 1));
  store.openId = "a";
  storage.setItem("k", JSON.stringify([saved("a", "A", 1), saved("b", "B", 2)]));
  window.dispatchEvent(new StorageEvent("storage", { key: "k" }));
  expect(store.list()).toHaveLength(2);
  stop();
  store.remove("b");
  expect(reasons).toEqual(["put", "open", "storage"]);
});

test("a new chat isn't saved while empty, and shows in the list once sent", async () => {
  const { list, chat, store, idle } = await mount();
  expect(store.list()).toEqual([]);
  expect(list.chats).toEqual([]);
  chat.send("Plan a trip to Rome");
  await settle();
  expect(store.list().map((saved) => saved.title)).toEqual(["Plan a trip to Rome"]);
  const id = store.list()[0].id;
  expect(list.selected).toBe(id);
  expect(store.openId).toBe(id);
  await idle();
  await waitFor(() => expect(store.get(id)!.messages.map((message) => message.text)).toEqual(["Plan a trip to Rome", "Sure."]));
  expect(store.list()).toHaveLength(1);
});

test("the open chat comes back after a reload", async () => {
  const storage = memory();
  const first = await mount(storage);
  first.chat.send("Hello");
  await first.idle();
  await waitFor(() => expect(first.store.list()[0].messages).toHaveLength(2));
  first.connection.disconnect();
  document.body.replaceChildren();

  const second = await mount(storage);
  expect(second.chat.messages.map((message) => message.text)).toEqual(["Hello", "Sure."]);
  expect(second.list.selected).toBe(second.store.list()[0].id);
});

test("choosing a chat opens it, New chat empties the chat, and a rename or delete is saved", async () => {
  const storage = memory();
  const store = createChatStore({ key: "test", storage });
  store.put(saved("a", "Trip", Date.now() - 1000, [{ role: "user", text: "Trip" }, { role: "assistant", text: "Where to?" }]));
  store.put(saved("b", "Haiku", Date.now()));
  const { list, chat } = await mount(storage);
  expect(chat.messages).toEqual([]);
  expect(list.chats!.map((summary) => summary.id)).toEqual(["b", "a"]);

  list.api.select("a");
  await settle();
  expect(chat.messages.map((message) => message.text)).toEqual(["Trip", "Where to?"]);
  expect(list.selected).toBe("a");

  list.api.newChat();
  await settle();
  expect(chat.messages).toEqual([]);
  expect(list.selected).toBeFalsy();

  list.api.rename("b", "Poems");
  expect(createChatStore({ key: "test", storage }).get("b")!.title).toBe("Poems");

  list.api.select("a");
  list.api.remove("a");
  await settle();
  expect(chat.messages).toEqual([]);
  expect(createChatStore({ key: "test", storage }).list().map((chat) => chat.id)).toEqual(["b"]);
});

test("switching chats mid-reply stops the reply and saves it as stopped", async () => {
  let release!: () => void;
  const storage = memory();
  const store = createChatStore({ key: "test", storage });
  store.put(saved("other", "Other", 1));
  const { list, chat } = await mount(storage, async function* ({ signal }) {
    yield "Half a ";
    await new Promise<void>((resolve) => {
      release = resolve;
      signal.addEventListener("abort", () => resolve());
    });
    yield "reply.";
  });
  chat.send("Tell me a story");
  await waitFor(() => expect(chat.messages.at(-1)?.text).toBe("Half a "));
  const id = createChatStore({ key: "test", storage }).list().find((saved) => saved.title === "Tell me a story")!.id;

  list.api.select("other");
  await settle();
  release();
  expect(chat.busy).toBe(false);
  expect(chat.messages.map((message) => message.text)).toEqual(["Other"]);
  const story = createChatStore({ key: "test", storage }).get(id)!;
  expect(story.messages.at(-1)).toMatchObject({ role: "assistant", text: "Half a ", stopped: true });
  expect(story.messages.at(-1)).not.toHaveProperty("streaming");
});

test("switching before the first word saves an empty stopped reply", async () => {
  const storage = memory();
  const { list, chat } = await mount(storage, async function* ({ signal }) {
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
    yield "Too late.";
  });
  chat.send("Hello?");
  await settle();
  list.api.newChat();
  await settle();
  const [hello] = createChatStore({ key: "test", storage }).list();
  expect(hello.messages.map(({ role, text, stopped }) => ({ role, text, stopped }))).toEqual([
    { role: "user", text: "Hello?", stopped: undefined },
    { role: "assistant", text: "", stopped: true },
  ]);
});

test("a chat waiting on the person's answer says so in the list", async () => {
  const { list, chat, idle } = await mount(memory(), async function* ({ messages }) {
    if (!messages.at(-1)?.question?.answer) yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] };
    yield "Lovely.";
  });
  chat.send("Pick a city");
  await waitFor(() => expect(chat.waiting).toBe(true));
  await waitFor(() => expect(list.chats![0].status).toBe("Needs your answer"));

  list.api.newChat();
  await settle();
  expect(list.chats![0].status).toBe("Needs your answer");
  list.api.select(list.chats![0].id);
  await settle();
  chat.api.answer(1, { value: "Rome", labels: ["Rome"], other: null });
  await idle();
  await waitFor(() => expect(list.chats![0]).not.toHaveProperty("status"));
});

test("disconnect stops saving", async () => {
  const { chat, store, connection, idle } = await mount();
  connection.disconnect();
  chat.send("Not saved");
  await idle();
  expect(store.list()).toEqual([]);
});
