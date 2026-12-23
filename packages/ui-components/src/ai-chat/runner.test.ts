// @vitest-environment node
import { expect, test, vi } from "vitest";
import { createChatRunner } from "./runner.ts";
import type { ChatChunk, ChatMessage, ChatRunnerChange, ChatRunnerState } from "./types.ts";

const prompt = (text: string) => ({ text, files: [], references: [] });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Waits until the runner is idle again. */
const idle = (runner: ReturnType<typeof createChatRunner>) =>
  new Promise<void>((resolve) => {
    if (runner.getState().status === "idle") return resolve();
    const stop = runner.subscribe((state) => state.status === "idle" && (stop(), resolve()));
  });

/** Waits until the runner waits on a card. */
const waiting = (runner: ReturnType<typeof createChatRunner>) =>
  new Promise<void>((resolve) => {
    if (runner.getState().status === "waiting") return resolve();
    const stop = runner.subscribe((state) => state.status === "waiting" && (stop(), resolve()));
  });

test("it streams a reply into plain data, with no DOM, and reports each change and why", async () => {
  expect(globalThis.document).toBeUndefined();
  const changes: [ChatRunnerState, ChatRunnerChange][] = [];
  const runner = createChatRunner({
    model: async function* () {
      yield "Hello ";
      await tick();
      yield { type: "text", text: "there." };
    },
  });
  runner.subscribe((state, change) => changes.push([state, change]));
  expect(runner.send(prompt("Hi"))).toBe(true);
  expect(runner.getState().status).toBe("streaming");
  // Nothing else can be sent while it runs.
  expect(runner.send(prompt("Again"))).toBe(false);
  await idle(runner);
  const { messages } = runner.getState();
  expect(messages).toEqual([
    { role: "user", text: "Hi", createdAt: expect.any(String) },
    { role: "assistant", text: "Hello there.", createdAt: expect.any(String) },
  ]);
  const reasons = changes.map(([, change]) => change.reason);
  expect(reasons[0]).toBe("send");
  expect(reasons).toContain("stream");
  expect(reasons.at(-1)).toBe("reply");
  // While it streamed, the reply said so.
  expect(changes.find(([state]) => state.messages[1]?.text === "Hello ")![0].messages[1].streaming).toBe(true);
  // An unchanged message keeps its object, so a view can skip it.
  expect(changes.at(-1)![0].messages[0]).toBe(changes[0][0].messages[0]);
});

test("a question waits for answer(), which comes back from the yield; a card from a saved chat asks again", async () => {
  const seen: unknown[] = [];
  const runner = createChatRunner({
    model: async function* () {
      seen.push(yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] } as ChatChunk);
      yield "Lovely.";
    },
  });
  runner.send(prompt("Plan a trip"));
  await waiting(runner);
  expect(runner.getState().messages[1].question).toMatchObject({ question: "Which city?" });
  // Only the card it waits on can be answered.
  expect(runner.answer(0, { value: "Paris", labels: ["Paris"], other: null })).toBe(false);
  expect(runner.answer(1, { value: "Paris", labels: ["Paris"], other: null })).toBe(true);
  await idle(runner);
  expect(seen).toEqual([{ value: "Paris", labels: ["Paris"], other: null }]);
  expect(runner.getState().messages.map((message) => message.text)).toEqual(["Plan a trip", "", "Lovely."]);
  expect(runner.getState().messages[1].question!.answer).toEqual({ value: "Paris", labels: ["Paris"], other: null });

  // A saved chat with an open question: answering asks the model again, with the answer in the message.
  const model = vi.fn(async ({ messages }) => `You chose ${messages.at(-1).question.answer.labels[0]}`);
  const saved = createChatRunner({
    model,
    messages: [
      { role: "user", text: "Plan a trip" },
      { role: "assistant", text: "", question: { type: "question", question: "Which city?", options: ["Paris", "Rome"] } },
    ],
  });
  expect(saved.answer(1, { value: "Rome", labels: ["Rome"], other: null })).toBe(true);
  await idle(saved);
  expect(model).toHaveBeenCalledOnce();
  expect(saved.getState().messages.at(-1)!.text).toBe("You chose Rome");
});

test("a saved chat whose last reply has an open card rests as waiting, and Stop while waiting stops it", async () => {
  const open: ChatMessage[] = [
    { role: "user", text: "Plan a trip" },
    { role: "assistant", text: "", question: { type: "question", question: "Which city?", options: ["Paris", "Rome"] } },
  ];
  // From the options, from setMessages, and back to idle once the card is answered or goes.
  expect(createChatRunner({ messages: open }).getState().status).toBe("waiting");
  const runner = createChatRunner({ model: async () => "You chose Rome" });
  runner.setMessages(open);
  expect(runner.getState().status).toBe("waiting");
  runner.setMessages([open[0]]);
  expect(runner.getState().status).toBe("idle");
  runner.setMessages(open);
  expect(runner.answer(1, { value: "Rome", labels: ["Rome"], other: null })).toBe(true);
  expect(runner.getState().status).toBe("streaming");
  await idle(runner);
  expect(runner.getState().messages.at(-1)!.text).toBe("You chose Rome");
  // An answered card, a stopped reply, or a card that isn't in the last message doesn't wait.
  runner.setMessages([...open.slice(0, 1), { ...open[1], question: { ...open[1].question!, answer: { skipped: true } } }]);
  expect(runner.getState().status).toBe("idle");
  runner.setMessages([open[0], { ...open[1], stopped: true }]);
  expect(runner.getState().status).toBe("idle");
  runner.setMessages([...open, { role: "user", text: "Never mind" }]);
  expect(runner.getState().status).toBe("idle");

  // Stopped while the model waits on a card: the card's reply says it stopped, so nothing waits.
  const live = createChatRunner({
    model: async function* () {
      yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] } as ChatChunk;
    },
  });
  live.send(prompt("Plan a trip"));
  await waiting(live);
  live.stop();
  await idle(live);
  expect(live.getState().messages[1]).toMatchObject({ stopped: true });
});

test("Always allow decides the same tool at once next time", async () => {
  const decisions: unknown[] = [];
  const runner = createChatRunner({
    model: async function* () {
      decisions.push(yield { type: "approval", name: "book_hotel", always: true } as ChatChunk);
    },
  });
  runner.send(prompt("Book it"));
  await waiting(runner);
  runner.answer(1, { decision: "always", reason: null });
  await idle(runner);
  expect(runner.alwaysAllowed).toEqual(["book_hotel"]);
  runner.send(prompt("Again"));
  await idle(runner);
  expect(decisions).toEqual([
    { decision: "always", reason: null },
    { decision: "always", reason: null },
  ]);
  expect(runner.getState().messages.at(-1)!.approval!.decision).toEqual({ decision: "always", reason: null });
});

test("Stop keeps what arrived and marks it stopped; a running tool stops with it", async () => {
  let signal: AbortSignal | undefined;
  const runner = createChatRunner({
    model: async function* (request) {
      signal = request.signal;
      yield { type: "tool", id: "t1", name: "web_search" };
      yield "Partly";
      await new Promise((_, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason)));
    },
  });
  runner.send(prompt("Long one"));
  await new Promise<void>((resolve) => {
    const stop = runner.subscribe((state) => state.messages[1]?.text === "Partly" && (stop(), resolve()));
  });
  runner.stop();
  await idle(runner);
  expect(signal!.aborted).toBe(true);
  expect(runner.getState().messages[1]).toMatchObject({ text: "Partly", stopped: true, tools: [{ id: "t1", error: "Stopped" }] });
  expect(runner.getState().messages[1].tools![0].running).toBeUndefined();
  expect(runner.getState().messages[1].streaming).toBeUndefined();
});

test("an error is written on the reply and reported; Retry asks again from the message before it", async () => {
  let calls = 0;
  const errors: unknown[] = [];
  const runner = createChatRunner({
    model: async () => {
      calls++;
      if (calls === 1) throw new Error("The connection dropped.");
      return `Answer ${calls}`;
    },
  });
  runner.subscribe((_state, change) => change.reason === "error" && errors.push(change.error));
  runner.send(prompt("First"));
  await idle(runner);
  expect(runner.getState().messages[1].error).toBe("The connection dropped.");
  expect(errors).toHaveLength(1);
  expect(runner.retry()).toBe(true);
  await idle(runner);
  expect(runner.getState().messages.map((message) => message.text)).toEqual(["First", "Answer 2"]);
  expect(runner.getState().messages[1].error).toBeUndefined();
});

test("a thrown error's action is saved on the reply as plain data, and Retry drops it", async () => {
  let calls = 0;
  const runner = createChatRunner({
    model: async () => {
      calls++;
      if (calls === 1) throw Object.assign(new Error("Connect an AI service to start."), { action: { value: "connect", label: "Connect AI", onSelect() {} } });
      if (calls === 2) throw Object.assign(new Error("Still nothing."), { action: { label: "No value" } });
      return "Hello";
    },
  });
  runner.send(prompt("Hi"));
  await idle(runner);
  expect(runner.getState().messages[1]).toMatchObject({ error: "Connect an AI service to start.", errorAction: { value: "connect", label: "Connect AI" } });
  expect(Object.keys(runner.getState().messages[1].errorAction!)).toEqual(["value", "label"]);
  runner.retry();
  await idle(runner);
  expect(runner.getState().messages[1].error).toBe("Still nothing.");
  expect(runner.getState().messages[1].errorAction).toBeUndefined();
  runner.retry();
  await idle(runner);
  expect(runner.getState().messages[1]).toEqual(expect.objectContaining({ text: "Hello" }));
  expect(runner.getState().messages[1].errorAction).toBeUndefined();
});

test("thinking and tools stream as plain data, and finish with the reply", async () => {
  const runner = createChatRunner({
    model: async function* () {
      yield { type: "thinking", text: "Looking." };
      yield { type: "tool", id: "t1", name: "web_search", input: { q: "x" } };
      yield { type: "tool-result", id: "t1", summary: "Searched", output: "3 results" };
      yield { type: "suggestions", suggestions: ["More"] };
      yield "Done.";
    },
  });
  const states: ChatRunnerState[] = [];
  runner.subscribe((state) => states.push(state));
  runner.send(prompt("Go"));
  await idle(runner);
  expect(states.some((state) => state.messages[1]?.thinking?.done === false)).toBe(true);
  expect(states.some((state) => state.messages[1]?.tools?.[0].running)).toBe(true);
  expect(runner.getState().messages[1]).toEqual({
    role: "assistant",
    text: "Done.",
    createdAt: expect.any(String),
    thinking: { text: "Looking.", seconds: 0 },
    tools: [{ id: "t1", name: "web_search", input: { q: "x" }, summary: "Searched", output: "3 results" }],
    suggestions: ["More"],
  });
});

test("without a model, the reply says so", async () => {
  const runner = createChatRunner();
  runner.send(prompt("Hi"));
  await idle(runner);
  expect(runner.getState().messages[1].error).toBe("No model is connected. Set the chat's model property.");
});

test("a reply that ends with nothing in it becomes an error, but one with a card or a tool call doesn't", async () => {
  const replies: (() => AsyncGenerator<ChatChunk>)[] = [
    async function* () {},
    async function* () {
      yield { type: "model", name: "Free" };
      yield { type: "thinking", text: "Hmm" };
      yield "   ";
    },
    async function* () {
      yield { type: "card", id: "a", heading: "Saved" };
    },
  ];
  const errors: unknown[] = [];
  const runner = createChatRunner({ strings: { empty: "Nothing came back." } });
  runner.subscribe((_state, change) => change.reason === "error" && errors.push(change.error));
  for (const reply of replies) {
    runner.model = reply;
    runner.send(prompt("Hi"));
    await idle(runner);
  }
  const answers = runner.getState().messages.filter((message) => message.role === "assistant");
  expect(answers.map((message) => message.error)).toEqual(["Nothing came back.", "Nothing came back.", undefined]);
  expect(answers[1].thinking?.text).toBe("Hmm");
  expect(answers.every((message) => !message.streaming)).toBe(true);
  expect(errors.map((error) => (error as Error).name)).toEqual(["EmptyReplyError", "EmptyReplyError"]);
});

test("edit replaces a message of yours and what follows, but not while a reply comes in", async () => {
  let release = () => {};
  const runner = createChatRunner({
    messages: [
      { role: "user", text: "one" },
      { role: "assistant", text: "1" },
      { role: "user", text: "two" },
      { role: "assistant", text: "2" },
    ],
    model: async function* ({ messages }) {
      await new Promise<void>((resolve) => (release = resolve));
      yield `${messages.length}: ${messages.at(-1)!.text}`;
    },
  });
  const prompt = { text: "uno", files: [], references: [] };
  expect(runner.edit(1, prompt)).toBe(false);
  expect(runner.edit(0, prompt)).toBe(true);
  expect(runner.getState().messages.map((message) => message.text)).toEqual(["uno"]);
  expect(runner.edit(0, prompt)).toBe(false);
  release();
  await vi.waitFor(() => expect(runner.getState().status).toBe("idle"));
  expect(runner.getState().messages.map((message) => message.text)).toEqual(["uno", "1: uno"]);
});
