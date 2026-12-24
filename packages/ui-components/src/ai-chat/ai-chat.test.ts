import { waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import "./ai-chat.ts";
import { createChatRunner } from "./ai-chat.ts";
import type { AiChatElement, ChatAnswer, ChatChunk, ChatMessage, ChatRequest } from "./ai-chat.ts";

afterEach(() => document.body.replaceChildren());

async function mount(markup = "<ai-chat></ai-chat>", setup?: (chat: AiChatElement) => void) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const chat = document.querySelector("ai-chat") as AiChatElement;
  setup?.(chat);
  await settle();
  const changes: ChatMessage[][] = [];
  chat.addEventListener("chatchange", (event) => changes.push(event.detail.value));
  return {
    chat,
    changes,
    view: within(chat),
    prompt: within(chat).getByRole<HTMLTextAreaElement>("textbox", { name: "Prompt" }),
    replies: () => [...chat.querySelectorAll("ai-message:not([from='user'])")] as HTMLElementTagNameMap["ai-message"][],
    idle: () => waitFor(() => expect(chat.busy || chat.waiting).toBe(false)),
    waiting: () => waitFor(() => expect(chat.waiting).toBe(true)),
  };
}

/** Sends through the composer, as a person would. */
async function send(chat: AiChatElement, text: string) {
  chat.send(text);
  await settle();
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a sent prompt shows as yours, and the model's streamed text as the reply", async () => {
  const seen: ChatRequest[] = [];
  const { chat, changes, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* (request) {
      seen.push(request);
      yield "Hello ";
      await tick();
      yield { type: "text", text: "**there**." };
    };
  });
  // The turn starts as the prompt is sent.
  chat.send("Hi");
  expect(chat.busy).toBe(true);
  expect(chat.composer.busy).toBe(true);
  await idle();
  expect(chat.composer.busy).toBe(false);
  expect(chat.querySelector("ai-message[from='user']")!.textContent).toContain("Hi");
  expect(replies()[0].text).toBe("Hello **there**.");
  const at = expect.stringMatching(/^\d{4}-\d\d-\d\dT/);
  expect(seen[0].messages).toEqual([{ role: "user", text: "Hi", createdAt: at }]);
  expect(seen[0].prompt.text).toBe("Hi");
  expect(chat.messages).toEqual([
    { role: "user", text: "Hi", createdAt: at },
    { role: "assistant", text: "Hello **there**.", createdAt: at },
  ]);
  expect(changes.at(-1)).toEqual(chat.messages);
});

test("a model can return a promise of the whole text instead", async () => {
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async ({ messages }) => `You said ${messages.at(-1)!.text}`;
  });
  await send(chat, "hello");
  await idle();
  expect(replies()[0].text).toBe("You said hello");
});

test("Stop ends the reply, keeps what arrived, says it stopped, and aborts the model's signal", async () => {
  let signal: AbortSignal | undefined;
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* (request) {
      signal = request.signal;
      yield "Partly";
      await new Promise((_, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason)));
    };
  });
  await send(chat, "Long one");
  await waitFor(() => expect(replies()[0].text).toBe("Partly"));
  chat.stop();
  await idle();
  expect(signal!.aborted).toBe(true);
  expect(replies()[0].querySelector("ai-chat-stopped")!.textContent).toBe("Stopped");
  expect(replies()[0].querySelector("ai-chat-stopped")!.getAttribute("data-slot")).toBe("chat-stopped");
  expect(chat.messages[1]).toMatchObject({ role: "assistant", text: "Partly", stopped: true });
});

test("an error shows on the reply and fires chaterror; Retry asks again, and only the newest turn offers it", async () => {
  let calls = 0;
  const errors = vi.fn();
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      calls++;
      if (calls === 1) throw new Error("The connection dropped.");
      yield `Answer ${calls}`;
    };
  });
  chat.addEventListener("chaterror", errors);
  await send(chat, "First");
  await idle();
  expect(replies()[0].error).toBe("The connection dropped.");
  expect(errors).toHaveBeenCalledOnce();
  expect(chat.messages[1].error).toBe("The connection dropped.");

  const user = userEvent.setup();
  await user.click(within(replies()[0]).getByRole("button", { name: "Retry" }));
  await idle();
  expect(replies()).toHaveLength(1);
  expect(replies()[0].text).toBe("Answer 2");

  await send(chat, "Second");
  await idle();
  expect(within(replies()[0]).queryByRole("button", { name: "Retry" })).toBeNull();
  expect(within(replies()[1]).getByRole("button", { name: "Retry" })).toBeDefined();
  expect(chat.retry()).toBe(true);
  await idle();
  expect(replies().map((reply) => reply.text)).toEqual(["Answer 2", "Answer 4"]);
});

test("an error's action shows beside it and fires erroraction on the chat; the app connects, then retries", async () => {
  let connected = false;
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      if (!connected) throw Object.assign(new Error("Connect an AI service to start."), { action: { value: "connect", label: "Connect AI" } });
      yield "Hello!";
    };
  });
  const pressed: unknown[] = [];
  let bubbled = 0;
  const count = () => bubbled++;
  document.body.addEventListener("erroraction", count);
  chat.addEventListener("erroraction", (event) => {
    pressed.push(event.detail);
    connected = true;
    chat.retry();
  });
  await send(chat, "Hi");
  await idle();
  expect(chat.messages[1].errorAction).toEqual({ value: "connect", label: "Connect AI" });
  expect(replies()[0].errorAction).toEqual({ value: "connect", label: "Connect AI" });

  await userEvent.setup().click(within(replies()[0]).getByRole("button", { name: "Connect AI" }));
  expect(pressed).toEqual([expect.objectContaining({ value: "connect", reason: "press", index: 1 })]);
  expect(bubbled).toBe(0);
  await idle();
  expect(replies()[0].text).toBe("Hello!");
  expect(replies()[0].error).toBeNull();
  expect(within(replies()[0]).queryByRole("button", { name: "Connect AI" })).toBeNull();
  document.body.removeEventListener("erroraction", count);
});

test("a saved error's action shows again", async () => {
  const { replies } = await mount("<ai-chat></ai-chat>", (c) => {
    c.messages = [
      { role: "user", text: "Hi" },
      { role: "assistant", text: "", error: "Connect an AI service to start.", errorAction: { value: "connect", label: "Connect AI" } },
    ];
  });
  expect(within(replies()[0]).getByRole("button", { name: "Connect AI" })).toBeDefined();
});

test("thinking, tool calls, sources and follow-ups show on the reply, and are saved", async () => {
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      yield { type: "thinking", text: "Looking it up." };
      yield { type: "tool", id: "t1", name: "web_search", label: "Searching…", input: { query: "custom elements" } };
      yield { type: "tool-result", id: "t1", summary: "Searched the web", output: "3 results" };
      yield "Custom elements are your own tags [1].";
      yield { type: "sources", sources: [{ title: "Using custom elements", url: "https://developer.mozilla.org/" }] };
      yield { type: "suggestions", suggestions: ["Show an example"] };
    };
  });
  await send(chat, "What are custom elements?");
  await idle();
  const reply = replies()[0];
  expect(reply.querySelector("ai-thinking")!.status).toBe("done");
  expect(reply.querySelector("ai-tool-call")!.status).toBe("done");
  expect(reply.querySelector("ai-tool-call")!.summary).toBe("Searched the web");
  expect(within(reply).getByRole("link", { name: "Source 1: Using custom elements" })).toBeDefined();
  expect(within(reply).getByRole("button", { name: "Show an example" })).toBeDefined();
  expect(chat.messages[1]).toMatchObject({
    thinking: { text: "Looking it up." },
    tools: [{ id: "t1", name: "web_search", summary: "Searched the web", output: "3 results" }],
    sources: [{ title: "Using custom elements" }],
  });
});

test("a reply reads in the order it happened, with each tool call between the words around it", async () => {
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      yield { type: "tool", id: "t0", name: "get_time" };
      yield { type: "tool-result", id: "t0", output: "noon" };
      yield "I'll check first.";
      yield { type: "tool", id: "t1", name: "list" };
      yield { type: "tool-result", id: "t1", output: "2" };
      yield { type: "tool", id: "t2", name: "start" };
      yield { type: "tool-result", id: "t2", output: "ok" };
      yield "Done!";
    };
  });
  const order = () =>
    [...replies()[0].querySelectorAll("ai-tool-call, [data-part='body'] > p")].map((part) => (part as HTMLElement & { name?: string }).name ?? part.textContent);
  await send(chat, "Remind me");
  await idle();
  const inOrder = ["get_time", "I'll check first.", "list", "start", "Done!"];
  expect(order()).toEqual(inOrder);
  expect(chat.messages[1].text).toBe("I'll check first.Done!");
  expect(chat.messages[1].tools!.map((tool) => tool.at)).toEqual([undefined, 17, 17]);

  // Saved and restored, it reads the same; a chat saved before there was `at` keeps its tool calls on top.
  const saved: ChatMessage[] = JSON.parse(JSON.stringify(chat.messages));
  chat.messages = [];
  chat.messages = saved;
  await settle();
  expect(order()).toEqual(inOrder);
  expect([...replies()[0].querySelectorAll("ai-tool-call")].map((call) => call.status)).toEqual(["done", "done", "done"]);
  chat.messages = saved.map((message) => ({ ...message, ...(message.tools ? { tools: message.tools.map(({ at: _at, ...tool }) => tool) } : {}) }));
  await settle();
  expect(order()).toEqual(["get_time", "list", "start", "I'll check first.Done!"]);
});

test("a question waits for the answer, which comes back into the model; the reply carries on below", async () => {
  const answers: (ChatAnswer | undefined)[] = [];
  const { chat, view, prompt, replies, idle, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      yield "First, a question.";
      const answer: ChatAnswer | undefined = yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] } as ChatChunk;
      answers.push(answer);
      yield `Great, ${(answer as { labels: string[] }).labels[0]}.`;
    };
  });
  await send(chat, "Plan a trip");
  await waiting();
  expect(chat.busy).toBe(false);
  expect(chat.composer.busy).toBe(false);
  expect(prompt.placeholder).toBe("Answer the question above, or type your answer");
  expect(chat.hasAttribute("waiting")).toBe(true);

  const user = userEvent.setup();
  await user.click(view.getByRole("radio", { name: "Rome" }));
  await user.click(within(chat.querySelector("ai-question")!).getByRole("button", { name: "Send answer" }));
  await idle();
  expect(answers).toEqual([{ value: "Rome", labels: ["Rome"], other: null }]);
  expect(replies().map((reply) => reply.text)).toEqual(["First, a question.", "Great, Rome."]);
  expect(prompt.placeholder).toBe("Ask anything…");
  expect(chat.messages[1].question).toMatchObject({ question: "Which city?", answer: { value: "Rome" } });
});

test("typing while a question waits answers it: a choice's name chooses it, anything else is Other", async () => {
  const answers: unknown[] = [];
  const { chat, idle, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      answers.push(yield { type: "question", question: "Which city?", options: ["Paris", "Rome"], other: true } as ChatChunk);
      answers.push(yield { type: "question", question: "What to do?", options: ["Food"], multiple: true, other: true } as ChatChunk);
    };
  });
  await send(chat, "Plan");
  await waiting();
  await send(chat, "paris");
  await waiting();
  await send(chat, "Hiking");
  await idle();
  expect(answers).toEqual([
    { value: "Paris", labels: ["Paris"], other: null },
    { value: ["Hiking"], labels: ["Hiking"], other: "Hiking" },
  ]);
  // Typed answers don't become messages of their own.
  expect(chat.querySelectorAll("ai-message[from='user']")).toHaveLength(1);
});

test("a text-only question chunk shows just the box with its own words, and the box or the composer answers it", async () => {
  const answers: unknown[] = [];
  const { chat, view, idle, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      const ask = { type: "question", question: "What's your dormouse's address?", other: true, placeholder: "plants-mouse.up.railway.app", label: "dormouse address", inputMode: "url" } as const;
      answers.push(yield ask as ChatChunk);
      answers.push(yield ask as ChatChunk);
    };
  });
  await send(chat, "Connect");
  await waiting();
  const card = chat.querySelector("ai-question")!;
  expect(within(card).queryByRole("radio")).toBeNull();
  const box = view.getByRole("textbox", { name: "dormouse address" });
  expect(box.getAttribute("placeholder")).toBe("plants-mouse.up.railway.app");
  expect(box.getAttribute("inputmode")).toBe("url");
  const user = userEvent.setup();
  await user.type(box, "plants-mouse.up.railway.app{Enter}");
  await waiting();
  await send(chat, "other-mouse.up.railway.app");
  await idle();
  expect(answers).toEqual([
    { value: "plants-mouse.up.railway.app", labels: ["plants-mouse.up.railway.app"], other: "plants-mouse.up.railway.app" },
    { value: "other-mouse.up.railway.app", labels: ["other-mouse.up.railway.app"], other: "other-mouse.up.railway.app" },
  ]);
});

test("an approval waits for the decision; Always allow skips it next time; typing denies with a reason", async () => {
  const decisions: unknown[] = [];
  const { chat, view, prompt, idle, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      decisions.push(yield { type: "approval", name: "run_command", label: "Run a command", input: "rm -rf dist", always: true, reason: true } as ChatChunk);
    };
  });
  await send(chat, "Clean up");
  await waiting();
  expect(prompt.placeholder).toBe("Allow or deny above, or tell it what to do instead");
  const user = userEvent.setup();
  await user.click(view.getByRole("button", { name: "Always allow" }));
  await idle();
  expect(chat.alwaysAllowed).toEqual(["run_command"]);

  await send(chat, "Again");
  await idle();
  expect(decisions).toEqual([
    { decision: "always", reason: null },
    { decision: "always", reason: null },
  ]);
  const cards = chat.querySelectorAll("ai-approval");
  expect(cards[1].decision).toEqual({ decision: "always", reason: null });

  chat.alwaysAllowed = [];
  await send(chat, "Once more");
  await waiting();
  await send(chat, "Back it up first");
  await idle();
  expect(decisions.at(-1)).toEqual({ decision: "deny", reason: "Back it up first" });
});

test("a saved conversation shows again, and an unanswered question asks the model again once answered", async () => {
  const seen: ChatMessage[][] = [];
  const saved: ChatMessage[] = [
    { role: "user", text: "Plan a trip" },
    { role: "assistant", text: "Which city?", question: { type: "question", question: "Which city?", options: ["Paris", "Rome"] } },
  ];
  const { chat, view, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.messages = saved;
    c.model = async function* ({ messages }) {
      seen.push(messages);
      yield "Rome it is.";
    };
  });
  expect(chat.messages).toEqual(saved);
  expect(replies()[0].text).toBe("Which city?");

  const user = userEvent.setup();
  await user.click(view.getByRole("radio", { name: "Rome" }));
  await user.click(within(chat.querySelector("ai-question")!).getByRole("button", { name: "Send answer" }));
  await idle();
  expect(seen[0].at(-1)!.question!.answer).toEqual({ value: "Rome", labels: ["Rome"], other: null });
  expect(replies().at(-1)!.text).toBe("Rome it is.");
});

test("a saved conversation waiting on a question is waiting again: typing answers it, not a new prompt", async () => {
  const seen: ChatMessage[][] = [];
  const saved: ChatMessage[] = [
    { role: "user", text: "Plan a trip" },
    { role: "assistant", text: "Which city?", question: { type: "question", question: "Which city?", options: ["Paris", "Rome"] } },
  ];
  const { chat, prompt, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* ({ messages }) {
      seen.push(messages);
      yield "Rome it is.";
    };
  });
  chat.messages = saved;
  await settle();
  expect(chat.status).toBe("waiting");
  expect(chat.waiting).toBe(true);
  expect(chat.hasAttribute("waiting")).toBe(true);
  expect(prompt.placeholder).toBe("Answer the question above, or type your answer");

  await send(chat, "rome");
  await idle();
  expect(chat.messages.filter((message) => message.role === "user")).toHaveLength(1);
  expect(seen[0].at(-1)!.question!.answer).toEqual({ value: "Rome", labels: ["Rome"], other: null });
  expect(replies().at(-1)!.text).toBe("Rome it is.");
  expect(chat.status).toBe("idle");
});

test("without a model, the reply says so", async () => {
  const { chat, replies, idle } = await mount();
  await send(chat, "Hi");
  await idle();
  expect(replies()[0].error).toBe("No model is connected. Set the chat's model property.");
});

test("starters show while it's empty and send; markup inside sets up the composer and the empty state", async () => {
  const user = userEvent.setup();
  const { chat, view, replies, idle } = await mount(
    `<ai-chat><p slot="empty">What can I help with?</p><ai-composer attachments placeholder="Ask me"></ai-composer></ai-chat>`,
    (c) => {
      c.suggestions = ["Write a haiku"];
      c.model = async () => "A haiku.";
    },
  );
  expect(chat.composer.hasAttribute("attachments")).toBe(true);
  expect(chat.querySelectorAll(":scope > ai-composer")).toHaveLength(1);
  expect(chat.transcript.querySelector("[slot='empty']")!.textContent).toBe("What can I help with?");
  expect(view.getByRole("list", { name: "Suggestions" })).toBeDefined();
  await user.click(view.getByRole("button", { name: "Write a haiku" }));
  await idle();
  expect(replies()[0].text).toBe("A haiku.");
  expect(chat.messages[0].text).toBe("Write a haiku");
});

test("strings gives its words to every part the chat makes, as it streams in or from saved messages", async () => {
  const { chat, replies, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.strings = {
      message: { copy: "Copier", retry: "Réessayer", edit: "Modifier" },
      thinking: { thoughtFor: (duration) => `Réflexion : ${duration}` },
      toolCall: { done: (name) => `${name} : terminé` },
      sources: { heading: "Sources citées" },
      question: { send: "Envoyer" },
      approval: { allow: "Autoriser une fois", deny: "Refuser" },
    };
    c.model = async function* () {
      yield { type: "thinking", text: "Voyons." };
      yield { type: "tool", id: "t1", name: "recherche" };
      yield { type: "tool-result", id: "t1" };
      yield "Voilà [1].";
      yield { type: "sources", sources: [{ title: "MDN", url: "https://developer.mozilla.org/" }] };
      yield { type: "question", question: "Laquelle ?", options: ["A", "B"] };
    };
  });
  await send(chat, "Bonjour");
  await waiting();

  const user = chat.querySelector<HTMLElement>("ai-message[from='user']")!;
  expect(within(user).getByRole("button", { name: "Copier" })).toBeTruthy();
  expect(within(user).getByRole("button", { name: "Modifier" })).toBeTruthy();
  const reply = replies()[0];
  expect(within(reply).getByRole("button", { name: "Réessayer" })).toBeTruthy();
  expect(reply.querySelector("ai-thinking")!.textContent).toContain("Réflexion : ");
  expect(reply.querySelector("ai-tool-call")!.textContent).toContain("recherche : terminé");
  expect(reply.querySelector("ai-sources")!.textContent).toContain("Sources citées");
  expect(within(chat.querySelector<HTMLElement>("ai-question")!).getByRole("button", { name: "Envoyer" })).toBeTruthy();

  // A saved approval shows with the words too.
  chat.messages = [
    { role: "user", text: "Nettoie" },
    { role: "assistant", text: "", approval: { type: "approval", name: "rm", label: "Supprimer dist" } },
  ];
  await settle();
  const approval = chat.querySelector<HTMLElement>("ai-approval")!;
  expect(within(approval).getByRole("button", { name: "Autoriser une fois" })).toBeTruthy();
  expect(within(approval).getByRole("button", { name: "Refuser" })).toBeTruthy();
});

test("changing strings updates the parts already shown, and leaving a key out brings back that part's defaults", async () => {
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.strings = { message: { copy: "Copier" }, thinking: { thoughtFor: (duration) => `Réflexion : ${duration}` } };
    c.model = async function* () {
      yield { type: "thinking", text: "Hmm." };
      yield "Done.";
    };
  });
  await send(chat, "Hi");
  await idle();
  const user = chat.querySelector<HTMLElement>("ai-message[from='user']")!;
  const thinking = replies()[0].querySelector("ai-thinking")!;
  expect(thinking.textContent).toContain("Réflexion : ");

  chat.strings = { message: { copy: "Copy this" } };
  await settle();
  expect(within(user).getByRole("button", { name: "Copy this" })).toBeTruthy();
  expect(within(replies()[0]).getByRole("button", { name: "Copy this" })).toBeTruthy();
  expect(thinking.textContent).toContain("Thought for");
  expect(thinking.textContent).not.toContain("Réflexion");

  // Words for parts the chat didn't make are left alone.
  const own = document.body.appendChild(document.createElement("ai-message"));
  own.strings = { copy: "Mine" };
  chat.strings = {};
  await settle();
  expect(within(own).getByRole("button", { name: "Mine" })).toBeTruthy();
  expect(within(replies()[0]).getByRole("button", { name: "Copy" })).toBeTruthy();
});

test("a plan waits for the decision; accepting with a mode switches the composer's Mode; typing asks for changes", async () => {
  const decisions: (ChatAnswer | undefined)[] = [];
  const { chat, replies, waiting, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.composer.modes = [
      { value: "plan", label: "Plan" },
      { value: "auto", label: "Auto" },
    ];
    c.composer.mode = "plan";
    c.model = async function* () {
      let decision = yield { type: "plan", heading: "Clean up", summary: "Two steps.", plan: "1. Look.\n2. Delete.", accepts: [{ value: "auto", label: "auto mode" }] };
      decisions.push(decision);
      if (decision && "decision" in decision && decision.decision === "revise") {
        decision = yield { type: "plan", heading: "Clean up, gently", plan: "1. Look.\n2. Keep the cache." };
        decisions.push(decision);
      }
      yield "Done.";
    };
  });
  await send(chat, "Clean up");
  await waiting();
  expect(chat.composer.getAttribute("placeholder")).toBe("Accept or reject the plan above, or say what to change");
  const first = chat.querySelector("ai-plan")!;
  expect(first.heading).toBe("Clean up");

  // Typing in the box asks for changes, and the model proposes a new plan.
  chat.composer.value = "Keep the cache";
  chat.composer.api.submit();
  await waitFor(() => expect(chat.querySelectorAll("ai-plan")).toHaveLength(2));
  await waiting();
  expect(first.decision).toEqual({ decision: "revise", mode: null, feedback: "Keep the cache" });
  const second = chat.querySelectorAll("ai-plan")[1];
  expect(second.heading).toBe("Clean up, gently");
  expect(second.accepts).toEqual([]);

  first.api.decide("accept"); // already decided: nothing happens
  expect(decisions).toHaveLength(1);
  const card = chat.querySelector<HTMLElementTagNameMap["ai-plan"]>("ai-plan:not([decided])")!;
  card.api.decide("accept");
  await idle();
  expect(decisions).toEqual([
    { decision: "revise", mode: null, feedback: "Keep the cache" },
    { decision: "accept", mode: null, feedback: null },
  ]);
  expect(replies().at(-1)!.text).toBe("Done.");
  expect(chat.messages.filter((message) => message.plan).map((message) => message.plan!.decision?.decision)).toEqual(["revise", "accept"]);
  expect(chat.composer.mode).toBe("plan");
});

test("Accept and use a mode switches the composer, and a saved open plan asks the model again once decided", async () => {
  const seen: ChatRequest[] = [];
  const { chat, view, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.composer.modes = [
      { value: "plan", label: "Plan" },
      { value: "auto", label: "Auto" },
    ];
    c.composer.mode = "plan";
    c.model = async function* (request) {
      seen.push(request);
      yield "Starting.";
    };
    c.messages = [
      { role: "user", text: "Refactor" },
      { role: "assistant", text: "Here's my plan.", plan: { type: "plan", heading: "Refactor", accepts: [{ value: "auto", label: "auto mode" }] } },
    ];
  });
  await settle();
  await userEvent.setup().click(view.getByRole("button", { name: "Accept and use auto mode" }));
  await idle();
  expect(chat.composer.mode).toBe("auto");
  expect(seen).toHaveLength(1);
  expect(seen[0].messages.at(-1)!.plan!.decision).toEqual({ decision: "accept", mode: "auto", feedback: null });
});

test("several questions wait together; typing answers the one showing, and every answer comes back at once", async () => {
  const got: (ChatAnswer | undefined)[] = [];
  const { chat, waiting, idle, replies } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      got.push(
        yield {
          type: "questions",
          questions: [
            { question: "Who is it for?", options: ["A friend", "A parent"] },
            { question: "Budget?", options: ["Under £20", "Over £20"] },
          ],
        },
      );
      yield "Here are some ideas.";
    };
  });
  await send(chat, "Help me pick a gift");
  await waiting();
  const set = chat.querySelector("ai-questions")!;
  expect(chat.composer.getAttribute("placeholder")).toBe("Answer the question above, or type your answer");
  chat.composer.value = "A parent";
  chat.composer.api.submit();
  await settle();
  expect(set.index).toBe(1);
  chat.composer.value = "Over £20";
  chat.composer.api.submit();
  await idle();
  expect(got).toEqual([
    {
      answers: [
        { value: "A parent", labels: ["A parent"], other: null },
        { value: "Over £20", labels: ["Over £20"], other: null },
      ],
    },
  ]);
  expect(replies().at(-1)!.text).toBe("Here are some ideas.");
  expect(chat.messages.find((message) => message.questions)!.questions!.answers).toHaveLength(2);

  // Saved, it shows the summary again.
  const saved = chat.messages;
  chat.messages = saved;
  await settle();
  expect(chat.querySelector("ai-questions")!.hasAttribute("answered")).toBe(true);
});

test("a notice shows in the reply and locks the message box until the app unlocks it", async () => {
  const actions: string[] = [];
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.composer.setAttribute("hint", "Enter to send");
    c.model = async function* () {
      yield {
        type: "notice",
        heading: "You've reached your usage limit",
        text: "Upgrade, or wait until it resets.",
        actions: [
          { value: "upgrade", label: "Upgrade plan", href: "#pricing", primary: true },
          { value: "extra", label: "Use extra credits" },
        ],
      };
    };
  });
  chat.addEventListener("noticeaction", (event) => actions.push(event.detail.value));
  await send(chat, "Hi");
  await idle();
  const notice = replies()[0].querySelector("ai-notice")!;
  expect(notice.heading).toBe("You've reached your usage limit");
  expect(notice.text).toBe("Upgrade, or wait until it resets.");
  expect(chat.locked).toBe(true);
  expect(chat.hasAttribute("locked")).toBe(true);
  expect(chat.composer.disabled).toBe(true);
  expect(chat.composer.getAttribute("hint")).toBe("Sending is paused. See the notice above.");
  expect(chat.messages[1].notice).toMatchObject({ type: "notice", heading: "You've reached your usage limit" });

  // Pressing a button tells the app; the app decides whether that unlocks.
  within(notice).getByRole("button", { name: "Use extra credits" }).click();
  await settle();
  expect(actions).toEqual(["extra"]);
  expect(chat.locked).toBe(true);
  expect(chat.unlock()).toBe(true);
  expect(chat.composer.disabled).toBe(false);
  expect(chat.composer.getAttribute("hint")).toBe("Enter to send");
  expect(chat.messages[1].notice!.unlocked).toBe(true);
  expect(chat.unlock()).toBe(false);
});

test("a notice with a reset time unlocks then, and a saved one locks again only while it applies", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: new Date(2026, 10, 28, 14, 0) });
  try {
    const resetsAt = new Date(2026, 10, 28, 14, 30).toISOString();
    const saved: ChatMessage[] = [
      { role: "user", text: "Hi" },
      { role: "assistant", text: "", notice: { type: "notice", heading: "Limit reached", resetsAt } },
    ];
    document.body.innerHTML = "<ai-chat></ai-chat>";
    const chat = document.querySelector("ai-chat")!;
    chat.strings = { locked: (at) => `Paused until ${at?.getHours()}:${String(at?.getMinutes()).padStart(2, "0")}` };
    chat.messages = saved;
    expect(chat.locked).toBe(true);
    expect(chat.composer.getAttribute("hint")).toBe("Paused until 14:30");

    await vi.advanceTimersByTimeAsync(31 * 60_000);
    expect(chat.querySelector("ai-notice")!.hasAttribute("expired")).toBe(true);
    expect(chat.locked).toBe(false);
    expect(chat.composer.disabled).toBe(false);

    // Past its time, or once unlocked, a saved notice doesn't lock.
    chat.messages = saved;
    expect(chat.locked).toBe(false);
    chat.messages = [saved[0], { ...saved[1], notice: { ...saved[1].notice!, resetsAt: undefined, unlocked: true } }];
    expect(chat.locked).toBe(false);
    // An info notice doesn't lock unless asked to.
    chat.messages = [saved[0], { ...saved[1], notice: { type: "notice", heading: "New model", tone: "info" } }];
    expect(chat.locked).toBe(false);
    chat.messages = [saved[0], { ...saved[1], notice: { type: "notice", heading: "Signed out", tone: "info", lock: true } }];
    expect(chat.locked).toBe(true);
    chat.messages = [];
    expect(chat.locked).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test("dismissing a notice unlocks the box, and the notice's words come from chat.strings", async () => {
  const user = userEvent.setup();
  const { chat, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.strings = { notice: { dismiss: "Fermer" } };
    c.model = async function* () {
      yield { type: "notice", heading: "Hors ligne", tone: "error", dismissible: true };
    };
  });
  await send(chat, "Bonjour");
  await idle();
  expect(chat.locked).toBe(true);
  await user.click(within(chat.querySelector("ai-notice")!).getByRole("button", { name: "Fermer" }));
  await settle();
  expect(chat.locked).toBe(false);
});

test("each message gets its time, and replies the model's name, which are saved and shown again", async () => {
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.composer.models = [
      { value: "sonnet", label: "Sonnet 5.5" },
      { value: "haiku", label: "Haiku 5.5" },
    ];
    c.composer.model = "sonnet";
    c.model = async function* ({ messages }) {
      if (messages.at(-1)!.text === "routed") yield { type: "model", name: "Haiku 5.5" };
      yield "Done.";
    };
  });
  const before = Date.now();
  await send(chat, "Hi");
  await idle();
  const [user, reply] = chat.messages;
  expect(Date.parse(user.createdAt!)).toBeGreaterThanOrEqual(before - 1000);
  expect(user.model).toBeUndefined();
  expect(reply.model).toBe("Sonnet 5.5");
  expect(replies()[0].model).toBe("Sonnet 5.5");
  expect(replies()[0].time?.toISOString()).toBe(reply.createdAt);
  expect(chat.querySelector<HTMLTimeElement>("ai-message[from='user'] time")!.dateTime).toBe(user.createdAt);
  expect(replies()[0].querySelector("[data-part='meta']")!.textContent).toBe("Sonnet 5.5 · just now");

  // A model chunk says which model really answered.
  await send(chat, "routed");
  await idle();
  expect(chat.messages.at(-1)!.model).toBe("Haiku 5.5");
  expect(replies().at(-1)!.model).toBe("Haiku 5.5");

  // Saved and set again, they show the same; one saved without them shows none.
  const saved = chat.messages;
  chat.messages = [...saved, { role: "assistant", text: "Old" }];
  expect(replies()[0].time?.toISOString()).toBe(saved[1].createdAt);
  expect(replies()[0].model).toBe("Sonnet 5.5");
  expect(replies().at(-1)!.querySelector<HTMLElement>("[data-part='meta']")!.hidden).toBe(true);
});

test("selected words can be quoted into the box, are sent with the prompt, and the quote takes you back", async () => {
  const seen: ChatRequest[] = [];
  const { chat, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* (request) {
      seen.push(request);
      yield "Custom elements are your own HTML tags.";
    };
  });
  await send(chat, "What are custom elements?");
  await idle();
  expect(chat.transcript.quotable).toBe(true);

  // Quote the reply, as the Quote button does.
  const reply = chat.querySelectorAll("ai-message")[1] as HTMLElementTagNameMap["ai-message"];
  const quoted = new CustomEvent("messagequote", {
    detail: { value: { text: "your own HTML tags", message: reply, from: "assistant" as const }, reason: "press", source: "mouse" },
    cancelable: true,
  });
  chat.transcript.dispatchEvent(quoted);
  expect(quoted.defaultPrevented).toBe(true);
  expect(chat.composer.quotes).toEqual([{ text: "your own HTML tags", from: "assistant", id: "1" }]);

  await send(chat, "Like what?");
  await idle();
  const asked = seen.at(-1)!.messages.at(-1)!;
  expect(asked.text).toBe("Like what?");
  expect(asked.quotes).toEqual([{ text: "your own HTML tags", from: "assistant", id: "1" }]);
  expect(chat.composer.quotes).toEqual([]);

  // The sent message shows the quote, and pressing it goes back to the reply it came from.
  const mine = chat.querySelectorAll<HTMLElementTagNameMap["ai-message"]>("ai-message[from='user']")[1];
  const quote = within(mine).getByRole("button", { name: "Quoted: your own HTML tags" });
  reply.scrollIntoView = vi.fn();
  quote.click();
  expect(reply.scrollIntoView).toHaveBeenCalled();
  expect(document.activeElement).toBe(reply);
  expect(reply.hasAttribute("data-highlighted")).toBe(true);

  // Saved and set again, the quote is still there; Edit brings it back into the box.
  chat.messages = chat.messages;
  const again = chat.querySelectorAll<HTMLElementTagNameMap["ai-message"]>("ai-message[from='user']")[1];
  expect(again.quotes).toEqual([{ text: "your own HTML tags", from: "assistant", id: "1" }]);
  again.dispatchEvent(new CustomEvent("messageaction", { detail: { value: "edit", reason: "press", source: "mouse" } }));
  expect(chat.composer.value).toBe("Like what?");
  expect(chat.composer.quotes).toEqual([{ text: "your own HTML tags", from: "assistant", id: "1" }]);
});

test("a quote sent while a card waits goes into the typed answer, as > lines, so it isn't lost", async () => {
  const answers: unknown[] = [];
  const { chat, waiting, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      answers.push(yield { type: "approval", name: "run_command", input: "rm -rf dist", reason: true });
    };
  });
  await send(chat, "Clean up");
  await waiting();
  chat.composer.api.addQuote({ text: "rm -rf dist", source: "run_command" });
  await send(chat, "Only the old builds");
  await idle();
  expect(answers[0]).toEqual({ decision: "deny", reason: "> run_command:\n> rm -rf dist\n\nOnly the old builds" });
  expect(chat.composer.quotes).toEqual([]);
});

test("an agent can use the whole chat: every control is named, it can ask and answer, and an approval needs the person", async () => {
  const answers: unknown[] = [];
  const { chat, idle, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.suggestions = ["Plan a trip"];
    c.model = async function* () {
      answers.push(yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] } as ChatChunk);
      answers.push(yield { type: "approval", name: "book_hotel", label: "Book a hotel" } as ChatChunk);
      yield "Done.";
    };
  });
  let approve = false;
  // The person behind the agent, asked first about what's theirs to decide.
  const personAsked: string[] = [];
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) personAsked.push(step.confirm);
      return !step.confirm || approve;
    },
  });
  const components = () => agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");
  for (const entry of components()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  // The empty chat's starters are there to press too.
  expect(components().map((entry) => entry.label)).toEqual(expect.arrayContaining(["Prompt", "Send message", "Plan a trip"]));

  const asked = await agent.act({
    steps: [
      { ref: "Prompt", action: "setValue", args: ["Plan a trip"] },
      { ref: "Send message", action: "press" },
    ],
  });
  expect(asked.ok, asked.error?.message).toBe(true);
  await waiting();
  for (const entry of components()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();

  const answered = await agent.act({
    steps: [
      { ref: "Which city?", action: "setValue", args: ["Rome"] },
      { ref: "Send answer", action: "press" },
    ],
  });
  expect(answered.ok, answered.error?.message).toBe(true);
  await waitFor(() => expect(chat.querySelector("ai-approval")).toBeTruthy());
  await waiting();

  expect((await agent.act({ steps: [{ ref: "Allow once", action: "press" }] })).ok).toBe(false);
  expect(personAsked).toHaveLength(1);
  expect(chat.waiting).toBe(true);
  approve = true;
  const allowed = await agent.act({ steps: [{ ref: "Allow once", action: "press" }] });
  expect(allowed.ok, allowed.error?.message).toBe(true);
  await idle();
  expect(answers).toEqual([
    { value: "Rome", labels: ["Rome"], other: null },
    { decision: "allow", reason: null },
  ]);
});

test("while an approval or a plan waits, an agent's typed answer decides it, so Send asks the person first", async () => {
  const answers: unknown[] = [];
  const { chat, idle, waiting } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      answers.push(yield { type: "approval", name: "run_command", input: "rm -rf dist", reason: true } as ChatChunk);
      answers.push(yield { type: "plan", plan: "1. Tidy up." } as ChatChunk);
      yield "Done.";
    };
  });
  const sendButton = chat.querySelector<HTMLElement>("ai-composer [data-part='send']")!;
  expect(sendButton.hasAttribute("data-agent-confirm")).toBe(false);
  await send(chat, "Clean up");
  await waiting();
  expect(sendButton.dataset.agentConfirm).toBe("Denies run_command, and tells it what's typed instead");

  const asked: string[] = [];
  let approve = false;
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm || approve;
    },
  });
  const type = (text: string) =>
    agent.act({
      steps: [
        { ref: "Prompt", action: "setValue", args: [text] },
        { ref: "Send message", action: "press" },
      ],
    });
  expect((await type("Back it up first")).ok).toBe(false);
  expect(chat.waiting).toBe(true);
  approve = true;
  const denied = await type("Back it up first");
  expect(denied.ok, denied.error?.message).toBe(true);
  await waitFor(() => expect(answers).toEqual([{ decision: "deny", reason: "Back it up first" }]));

  await waiting();
  expect(sendButton.dataset.agentConfirm).toBe("Asks for changes to the plan, as typed");
  approve = false;
  expect((await type("Keep the cache")).ok).toBe(false);
  approve = true;
  expect((await type("Keep the cache")).ok).toBe(true);
  await idle();
  expect(answers.at(-1)).toEqual({ decision: "revise", mode: null, feedback: "Keep the cache" });
  expect(asked).toEqual([
    "Denies run_command, and tells it what's typed instead",
    "Denies run_command, and tells it what's typed instead",
    "Asks for changes to the plan, as typed",
    "Asks for changes to the plan, as typed",
  ]);
  // Nothing waits, so sending is free again.
  expect(sendButton.hasAttribute("data-agent-confirm")).toBe(false);
});

test("chatchange says why the conversation changed, with it as value and as messages; neither event bubbles", async () => {
  const { chat, waiting, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    let turn = 0;
    c.model = async function* () {
      turn++;
      if (turn === 1) {
        yield "Which?";
        yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] };
        yield "Noted.";
        return;
      }
      throw new Error("The server is down.");
    };
  });
  const reasons: string[] = [];
  const errors: unknown[] = [];
  let bubbled = 0;
  chat.addEventListener("chatchange", (event) => {
    reasons.push(event.detail.reason);
    expect(Object.keys(event.detail).sort()).toEqual(["reason", "source", "value"]);
  });
  chat.addEventListener("chaterror", (event) => errors.push([event.detail.reason, (event.detail.value as Error).message, "error" in event.detail]));
  document.body.addEventListener("chatchange", () => bubbled++);
  document.body.addEventListener("chaterror", () => bubbled++);

  await send(chat, "Plan a trip");
  await waiting();
  const question = chat.querySelector("ai-question")!;
  question.value = "Rome";
  question.api.submit();
  await idle();
  await send(chat, "Again");
  await idle();
  chat.clear();

  expect(reasons).toEqual(["waiting", "reply", "reply", "clear"]);
  expect(errors).toEqual([["model", "The server is down.", false]]);
  expect(bubbled).toBe(0);
});

test("a runner made outside shows in the chat, and two chats sharing one show the same conversation", async () => {
  const runner = createChatRunner({
    model: async function* ({ messages }) {
      yield `Echo: ${messages.at(-1)!.text}`;
    },
  });
  document.body.insertAdjacentHTML("beforeend", "<ai-chat id='a'></ai-chat><ai-chat id='b'></ai-chat>");
  const [a, b] = [...document.querySelectorAll("ai-chat")] as AiChatElement[];
  a.runner = runner;
  b.runner = runner;
  await settle();
  expect(a.api.getRunner()).toBe(runner);
  a.send("Hi");
  expect(b.status).toBe("streaming");
  await waitFor(() => expect(runner.getState().status).toBe("idle"));
  await settle();
  for (const chat of [a, b]) {
    expect([...chat.querySelectorAll("ai-message")].map((message) => (message as HTMLElementTagNameMap["ai-message"]).text)).toEqual(["Hi", "Echo: Hi"]);
  }
  expect(b.messages).toEqual(runner.getState().messages);
});

test("with runner null, the chat shows the messages and status it's given, and reports what people do", async () => {
  const { chat, view, replies } = await mount("<ai-chat></ai-chat>", (c) => {
    c.runner = null;
  });
  const sent: unknown[] = [];
  const answered: unknown[] = [];
  const changes: string[] = [];
  chat.addEventListener("chatsend", (event) => sent.push(event.detail.value.text));
  chat.addEventListener("chatanswer", (event) => answered.push([event.detail.value, event.detail.reason]));
  chat.addEventListener("chatchange", (event) => changes.push(event.detail.reason));
  chat.send("Hi");
  await settle();
  expect(sent).toEqual(["Hi"]);
  // Nothing runs: the app adds the messages.
  expect(chat.messages).toEqual([]);

  chat.messages = [
    { role: "user", text: "Hi" },
    { role: "assistant", text: "Hel", streaming: true },
  ];
  chat.status = "streaming";
  await settle();
  expect(chat.busy).toBe(true);
  expect(chat.composer.busy).toBe(true);
  expect(replies()[0].streaming).toBe(true);

  chat.messages = [
    { role: "user", text: "Hi" },
    { role: "assistant", text: "Hello. Which city?", question: { type: "question", question: "Which city?", options: ["Paris", "Rome"] } },
  ];
  chat.status = "waiting";
  await settle();
  expect(chat.waiting).toBe(true);
  expect(replies()[0].text).toBe("Hello. Which city?");
  // Typing answers the card; the answer is written into messages, with chatchange.
  chat.send("rome");
  await settle();
  expect(answered).toEqual([[{ index: 1, answer: { value: "Rome", labels: ["Rome"], other: null } }, "typed"]]);
  expect(chat.messages[1].question!.answer).toEqual({ value: "Rome", labels: ["Rome"], other: null });
  expect(changes).toEqual(["answer"]);
  expect(view.getByRole("radio", { name: "Rome" })).toBeDefined();

  chat.status = "idle";
  await settle();
  const retries: number[] = [];
  chat.addEventListener("chatretry", (event) => retries.push(event.detail.value));
  expect(chat.retry()).toBe(true);
  expect(retries).toEqual([1]);
});

test("wrap-code reaches every reply, now and later", async () => {
  const code = { role: "assistant" as const, text: "```ts\nlet a;\n```" };
  const { chat } = await mount("<ai-chat wrap-code></ai-chat>", (c) => (c.messages = [code]));
  const wraps = () => [...chat.querySelectorAll("ai-message pre")].map((pre) => pre.hasAttribute("data-wrap"));
  expect(wraps()).toEqual([true]);
  chat.messages = [code, code];
  await settle();
  expect(wraps()).toEqual([true, true]);
  chat.wrapCode = false;
  await settle();
  expect(wraps()).toEqual([false, false]);
});

test("floating marks the chat, so its stylesheet floats the box over the conversation, and can be turned off", async () => {
  const { chat } = await mount("<ai-chat floating></ai-chat>");
  expect(chat.floating).toBe(true);
  expect(chat.hasAttribute("data-floating")).toBe(true);
  chat.floating = false;
  await settle();
  expect(chat.hasAttribute("data-floating")).toBe(false);
});

test("drop-target hands the composer where files can be dropped: the chat, the page or the box, and unset leaves its own", async () => {
  const { chat } = await mount('<ai-chat><ai-composer attachments drop-target=".panel"></ai-composer></ai-chat>');
  expect(chat.composer.dropTarget).toBe(".panel");
  chat.setAttribute("drop-target", "chat");
  await settle();
  expect(chat.dropTarget).toBe("chat");
  expect(chat.composer.dropTarget).toBe("ai-chat");

  // Files dragged over the chat bring the composer's second drop zone over it, which takes the
  // drop. jsdom has no DragEvent, and ui-sdk's File Input only takes drops from one.
  const DragEventClass = ((globalThis as { DragEvent?: typeof MouseEvent }).DragEvent ??= class extends MouseEvent {});
  const drag = (target: Element, type: string, files: File[] = []) => {
    const event = new DragEventClass(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files } });
    target.dispatchEvent(event);
  };
  drag(chat.querySelector("ai-transcript")!, "dragenter");
  expect(chat.hasAttribute("data-drop-active")).toBe(true);
  const zone = chat.composer.querySelector("[data-part='drop-overlay']")!;
  drag(zone, "dragenter");
  drag(zone, "drop", [new File(["a"], "a.txt")]);
  await settle();
  expect(chat.hasAttribute("data-drop-active")).toBe(false);
  expect(chat.composer.api.getFiles().map((file) => file.name)).toEqual(["a.txt"]);

  chat.dropTarget = "page";
  await settle();
  expect(chat.composer.dropTarget).toBe("page");
  chat.dropTarget = undefined;
  await settle();
  expect(chat.composer.dropTarget).toBeUndefined();
});

test("a reply shows Working… until its first word, thought or tool call arrives", async () => {
  let release!: () => void;
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      await new Promise<void>((resolve) => (release = resolve));
      yield "Hello";
    };
  });
  chat.send("Hi");
  await settle();
  const pending = () => replies()[0].querySelector("ai-chat-pending");
  expect(pending()?.textContent).toBe("Working…");
  // Parts from the chat primitive's slots, with the indicator hidden from screen readers.
  expect(pending()!.getAttribute("data-slot")).toBe("chat-pending");
  const indicator = pending()!.querySelector("ai-chat-pending-indicator")!;
  expect(indicator.getAttribute("data-slot")).toBe("chat-pending-indicator");
  expect(indicator.getAttribute("aria-hidden")).toBe("true");
  expect(pending()!.querySelector("ai-chat-pending-label")!.getAttribute("data-slot")).toBe("chat-pending-label");
  // Its words come from strings, also for a line already showing.
  chat.strings = { working: "En cours…" };
  await settle();
  expect(pending()?.textContent).toBe("En cours…");
  // The runner adds the reply with the first chunk; it takes over the one already showing.
  expect(chat.messages).toHaveLength(1);
  const early = replies()[0];
  release();
  await idle();
  expect(replies()).toEqual([early]);
  expect(pending()).toBeNull();
  expect(replies()[0].text).toBe("Hello");
});

test("Working… goes as soon as thinking or a tool call arrives, and doesn't show on a finished reply", async () => {
  const { chat, replies } = await mount("<ai-chat></ai-chat>", (c) => (c.runner = null));
  const pending = () => replies()[0].querySelector("ai-chat-pending");
  chat.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text: "", streaming: true }];
  await settle();
  expect(pending()).not.toBeNull();
  chat.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text: "", streaming: true, thinking: { text: "", done: false } }];
  await settle();
  expect(pending()).toBeNull();
  chat.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text: "", streaming: true, tools: [{ id: "1", name: "search", input: {}, running: true }] }];
  await settle();
  expect(pending()).toBeNull();
  chat.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text: "", stopped: true }];
  await settle();
  expect(pending()).toBeNull();
});

test("Stop before the first word takes the waiting reply away", async () => {
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* ({ signal }) {
      await new Promise((resolve) => signal.addEventListener("abort", resolve));
      yield "never";
    };
  });
  chat.send("Hi");
  await settle();
  expect(replies()).toHaveLength(1);
  chat.stop();
  await idle();
  await settle();
  expect(chat.querySelector("ai-chat-pending")).toBeNull();
});

test("a status card shows in the reply without waiting, passes its presses on, and updates in place", async () => {
  const user = userEvent.setup();
  const { chat, changes, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      yield "Done. I'll remind you every evening.";
      yield {
        type: "card",
        id: "water",
        heading: "Water the plants",
        status: "On",
        tone: "good",
        facts: [
          { label: "When", value: "Every day at 6:00 PM" },
          { label: "Next", value: "Today, 6:00 PM" },
        ],
        actions: [
          { value: "pause", label: "Pause" },
          { value: "stop", label: "Stop" },
        ],
      };
      yield " Anything else?";
    };
  });
  const pressed: string[] = [];
  chat.addEventListener("cardaction", (event) => {
    pressed.push(`${event.detail.card} ${event.detail.value} ${event.detail.index}`);
    chat.updateCard(event.detail.card, { status: "Paused", tone: "paused", actions: [{ value: "resume", label: "Resume", primary: true }] });
  });
  await send(chat, "Remind me to water the plants every evening at 6");
  await idle();
  expect(chat.waiting).toBe(false);
  const card = replies()[0].querySelector("ai-card")!;
  expect(card.slot).toBe("footer");
  expect(within(chat).getByRole("group", { name: "Water the plants" })).toBe(card);
  expect(card.status).toBe("On");
  expect(chat.messages[1]).toMatchObject({ text: "Done. I'll remind you every evening. Anything else?", cards: [{ type: "card", id: "water", status: "On" }] });

  await user.click(within(card).getByRole("button", { name: "Pause" }));
  await settle();
  expect(pressed).toEqual(["water pause 1"]);
  // The same card, changed: the app saves it from chatchange.
  expect(replies()[0].querySelector("ai-card")).toBe(card);
  expect(card.status).toBe("Paused");
  expect(card.tone).toBe("paused");
  within(card).getByRole("button", { name: "Resume" });
  expect(changes.at(-1)![1].cards![0]).toMatchObject({ status: "Paused", tone: "paused" });
  expect(chat.updateCard("nothing", { status: "On" })).toBe(false);
});

test("a list of cards shows its rows, passes opens on, and a row updates by its value", async () => {
  const user = userEvent.setup();
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      yield {
        type: "cards",
        id: "reminders",
        heading: "Your reminders",
        items: [
          { value: "water", title: "Water the plants", text: "Next: today, 6:00 PM", status: "On", tone: "good" },
          { value: "news", title: "Morning news", text: "Tomorrow, 12:00 PM", status: "Paused", tone: "paused" },
        ],
      };
    };
  });
  const opened: string[] = [];
  chat.addEventListener("cardopen", (event) => opened.push(`${event.detail.list} ${event.detail.value}`));
  await send(chat, "What reminders do I have?");
  await idle();
  const list = replies()[0].querySelector("ai-card-list")!;
  expect(within(chat).getByRole("group", { name: "Your reminders · 2" })).toBe(list);
  await user.click(within(list).getByRole("button", { name: /Morning news/ }));
  expect(opened).toEqual(["reminders news"]);
  expect(chat.updateCard("news", { status: "On", tone: "good" })).toBe(true);
  await settle();
  expect(replies()[0].querySelector("ai-card-list")).toBe(list);
  expect(within(list).getByRole("button", { name: /Morning news/ }).textContent).toContain("On");
  expect(chat.messages[1].cards![0]).toMatchObject({ items: [{ value: "water" }, { value: "news", status: "On", tone: "good" }] });
});

test("a saved chat shows its cards again, with words from chat.strings", async () => {
  const saved: ChatMessage[] = [
    { role: "user", text: "Show me" },
    {
      role: "assistant",
      text: "It stopped.",
      cards: [{ type: "card", id: "late", heading: "2Min reminder", status: "Stopped", tone: "warning", details: "ECONNRESET · run 7191846a" }],
    },
  ];
  const { chat, view } = await mount("<ai-chat></ai-chat>", (c) => {
    c.strings = { card: { details: "Details for whoever runs it" } };
    c.messages = saved;
  });
  const card = chat.querySelector("ai-card")!;
  expect(card.heading).toBe("2Min reminder");
  expect(card.tone).toBe("warning");
  view.getByRole("button", { name: "Details for whoever runs it" });
  expect(chat.messages).toEqual(saved);
  // A card taken away is taken away.
  chat.messages = [saved[0], { ...saved[1], cards: [] }];
  await settle();
  expect(chat.querySelector("ai-card")).toBeNull();
});

/** A model that sends nothing until it's stopped, or until `release()`. */
function slowModel() {
  const calls: string[] = [];
  let release!: () => void;
  const model = async function* ({ signal, prompt }: ChatRequest): AsyncGenerator<ChatChunk> {
    calls.push(prompt.text);
    yield { type: "thinking", text: "Hmm…" };
    await new Promise<void>((resolve) => {
      release = resolve;
      signal.addEventListener("abort", () => resolve());
    });
    yield "Here it is.";
  };
  return { model, calls, release: () => release() };
}

test("after slow-after seconds with no words, the reply says it's slow, with Try another model and Stop", async () => {
  const slow = slowModel();
  const { chat, view, replies, idle } = await mount('<ai-chat slow-after="0.4"></ai-chat>', (c) => {
    c.composer.models = [
      { value: "free", label: "Free model" },
      { value: "fast", label: "Fast model" },
    ];
    c.model = slow.model;
  });
  chat.send("Hi");
  await settle();
  expect(chat.slow).toBe(false);
  expect(chat.querySelector("ai-chat-slow")).toBeNull();
  await waitFor(() => expect(chat.slow).toBe(true));
  const line = replies()[0].querySelector("ai-chat-slow")!;
  expect(line.getAttribute("data-slot")).toBe("chat-slow");
  expect(line.querySelector("ai-chat-slow-label")!.getAttribute("data-slot")).toBe("chat-slow-label");
  expect(line.textContent).toContain("Still thinking. This model can be slow.");
  // Under the thinking row.
  expect(line.previousElementSibling?.localName).toBe("ai-thinking");
  expect(chat.hasAttribute("data-slow")).toBe(true);
  expect(view.getByRole("button", { name: "Try another model" })).toBeTruthy();
  expect(view.getAllByRole("button", { name: "Stop" }).length).toBeGreaterThan(0);
  // Its words come from strings.
  chat.strings = { slow: "Toujours en réflexion.", slowModel: "Autre modèle", slowStop: "Arrêter" };
  await settle();
  expect(line.textContent).toContain("Toujours en réflexion.");
  expect(view.getByRole("button", { name: "Autre modèle" })).toBeTruthy();
  // The first word takes it away.
  slow.release();
  await idle();
  expect(chat.slow).toBe(false);
  expect(chat.querySelector("ai-chat-slow")).toBeNull();
  expect(replies()[0].text).toBe("Here it is.");
});

test("Stop on the slow line stops the reply; slowaction can cancel it", async () => {
  const user = userEvent.setup();
  const slow = slowModel();
  const { chat, replies, idle } = await mount('<ai-chat slow-after="0.05"></ai-chat>', (c) => (c.model = slow.model));
  const actions: string[] = [];
  let cancel = true;
  chat.addEventListener("slowaction", (event) => {
    actions.push(`${event.detail.value}:${event.detail.reason}`);
    if (cancel) event.preventDefault();
  });
  chat.send("Hi");
  await waitFor(() => expect(chat.slow).toBe(true));
  const line = chat.querySelector("ai-chat-slow")!;
  // With no other model to pick, only Stop shows.
  expect(line.querySelector<HTMLElement>("[data-action='model']")!.hidden).toBe(true);
  await user.click(within(line as HTMLElement).getByRole("button", { name: "Stop" }));
  expect(actions).toEqual(["stop:press"]);
  expect(chat.busy).toBe(true);
  cancel = false;
  await user.click(within(line as HTMLElement).getByRole("button", { name: "Stop" }));
  await idle();
  expect(chat.messages.at(-1)!.stopped).toBe(true);
  expect(chat.querySelector("ai-chat-slow")).toBeNull();
  expect(replies()[0].querySelector("ai-chat-stopped")).not.toBeNull();
  expect(document.activeElement).toBe(chat.querySelector("ai-composer textarea"));
});

test("Try another model only fires slowaction, for the app to decide; it can open the Model menu", async () => {
  const user = userEvent.setup();
  const slow = slowModel();
  const { chat, view } = await mount('<ai-chat slow-after="0.05"></ai-chat>', (c) => {
    c.composer.models = [
      { value: "free", label: "Free model" },
      { value: "fast", label: "Fast model" },
    ];
    c.model = slow.model;
  });
  const actions: string[] = [];
  chat.addEventListener("slowaction", (event) => {
    actions.push(`${event.detail.value}:${event.detail.reason}`);
    // What an app might do: open the composer's Model menu.
    chat.composer.api.openChoice("model");
  });
  chat.send("Hi");
  await waitFor(() => expect(chat.slow).toBe(true));
  await user.click(view.getByRole("button", { name: "Try another model" }));
  expect(actions).toEqual(["model:press"]);
  // The reply carries on.
  expect(chat.busy).toBe(true);
  const select = chat.querySelector<HTMLElementTagNameMap["ui-select"]>("ui-select[data-part='model']")!;
  await waitFor(() => expect(select.api.isOpen()).toBe(true));
  slow.release();
});

test("slow-after=0 turns the slow line off, and a running tool doesn't count as slow", async () => {
  const slow = slowModel();
  const { chat } = await mount('<ai-chat slow-after="0"></ai-chat>', (c) => (c.model = slow.model));
  chat.send("Hi");
  await settle();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(chat.slow).toBe(false);
  slow.release();

  document.body.replaceChildren();
  const { chat: driven } = await mount('<ai-chat slow-after="0.05"></ai-chat>', (c) => (c.runner = null));
  driven.status = "streaming";
  driven.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text: "", streaming: true, tools: [{ id: "1", name: "search", input: {}, running: true }] }];
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(driven.slow).toBe(false);
  // Once the tool finishes, the wait counts again from there.
  driven.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text: "", streaming: true, tools: [{ id: "1", name: "search", input: {}, output: "x" }] }];
  await settle();
  expect(driven.slow).toBe(false);
  await waitFor(() => expect(driven.slow).toBe(true));
  driven.status = "idle";
  await settle();
  expect(driven.slow).toBe(false);
});

test("a reply that ends with nothing in it shows an error with Retry, not an empty bubble", async () => {
  let thinkOnly = true;
  const errors: unknown[] = [];
  const { chat, replies, idle } = await mount("<ai-chat></ai-chat>", (c) => {
    c.model = async function* () {
      yield { type: "thinking", text: "Let me see." };
      if (!thinkOnly) yield "Found it.";
    };
  });
  chat.addEventListener("chaterror", (event) => errors.push(event.detail.value));
  chat.send("Hi");
  await idle();
  expect(chat.messages.at(-1)!.error).toBe("The model ended without a reply. Press Retry to try again.");
  expect(replies()[0].error).toBe("The model ended without a reply. Press Retry to try again.");
  expect((errors[0] as Error).name).toBe("EmptyReplyError");
  expect(within(replies()[0]).getByRole("button", { name: "Retry" })).toBeTruthy();
  thinkOnly = false;
  expect(chat.retry()).toBe(true);
  await idle();
  expect(chat.messages.at(-1)!.error).toBeUndefined();
  expect(chat.messages.at(-1)!.text).toBe("Found it.");
});

/** A chat of three turns, whose model echoes what it was asked. */
async function threeTurns(markup?: string, setup?: (chat: AiChatElement) => void) {
  const seen: ChatRequest[] = [];
  const mounted = await mount(markup, (c) => {
    c.model = async function* (request) {
      seen.push(request);
      yield `Echo: ${request.messages.at(-1)!.text}`;
    };
    c.messages = ["one", "two", "three"].flatMap((text): ChatMessage[] => [
      { role: "user", text },
      { role: "assistant", text: `Echo: ${text}` },
    ]);
    setup?.(c);
  });
  const { chat } = mounted;
  const mine = (index: number) => chat.querySelectorAll<HTMLElementTagNameMap["ai-message"]>("ai-message[from='user']")[index];
  return {
    ...mounted,
    seen,
    mine,
    user: userEvent.setup(),
    texts: () => chat.messages.map((message) => message.text),
    edit: async (index: number) => {
      within(mine(index)).getByRole("button", { name: "Edit" }).click();
      await settle();
    },
    line: () => chat.querySelector("ai-chat-editing"),
  };
}

test("Edit replaces the message and everything after it, and the model answers from there", async () => {
  const { chat, seen, texts, edit, line, mine, prompt, changes, idle, user } = await threeTurns();
  const edits: unknown[] = [];
  const sends = vi.fn();
  chat.addEventListener("chatedit", (event) => edits.push([event.detail.value.index, event.detail.value.prompt.text, event.detail.reason]));
  chat.addEventListener("chatsend", sends);

  await edit(0);
  expect(prompt.value).toBe("one");
  expect(document.activeElement).toBe(prompt);
  expect(line()!.getAttribute("data-slot")).toBe("chat-editing");
  expect(line()!.textContent).toContain("Editing your message. Later messages will be removed.");
  expect(chat.hasAttribute("data-editing")).toBe(true);
  expect(mine(0).hasAttribute("data-editing")).toBe(true);
  expect(texts()).toHaveLength(6);

  await user.clear(prompt);
  await user.type(prompt, "uno{Enter}");
  await idle();
  await settle();
  expect(texts()).toEqual(["uno", "Echo: uno"]);
  expect(chat.querySelectorAll("ai-message")).toHaveLength(2);
  expect(seen).toHaveLength(1);
  expect(seen[0].messages.map((message) => message.text)).toEqual(["uno"]);
  expect(edits).toEqual([[0, "uno", "submit"]]);
  expect(sends).not.toHaveBeenCalled();
  expect(changes.at(-1)).toEqual(chat.messages);
  expect(line()).toBeNull();
  expect(chat.querySelector("[data-editing]")).toBeNull();
  expect(prompt.value).toBe("");
});

test("Cancel and Escape leave the conversation alone and give back what was being typed", async () => {
  const { chat, texts, edit, line, prompt, view, user } = await threeTurns("<ai-chat><ai-composer attachments></ai-composer></ai-chat>");
  const file = new File(["a"], "notes.txt", { type: "text/plain" });
  chat.composer.api.addFiles([file]);
  await user.type(prompt, "half a thought");

  await edit(0);
  expect(chat.composer.api.getFiles()).toEqual([]);
  // Editing another one instead keeps the first draft.
  await edit(1);
  expect(prompt.value).toBe("two");
  expect(chat.querySelectorAll("ai-chat-editing")).toHaveLength(1);
  await user.click(view.getByRole("button", { name: "Cancel" }));
  await settle();
  expect(line()).toBeNull();
  expect(prompt.value).toBe("half a thought");
  expect(chat.composer.api.getFiles()).toEqual([file]);
  expect(document.activeElement).toBe(prompt);

  await edit(2);
  await user.type(prompt, " more{Escape}");
  await settle();
  expect(line()).toBeNull();
  expect(prompt.value).toBe("half a thought");
  expect(texts()).toHaveLength(6);
});

test("what was being typed comes back once the edit is sent, and a cancelled chatedit keeps the edit in the box", async () => {
  const { chat, texts, edit, line, prompt, idle, user } = await threeTurns();
  await user.type(prompt, "a draft");
  await edit(2);
  chat.addEventListener("chatedit", (event) => event.preventDefault(), { once: true });
  await user.type(prompt, "!{Enter}");
  await settle();
  expect(texts()).toHaveLength(6);
  expect(prompt.value).toBe("three!");
  expect(line()).not.toBeNull();

  await user.type(prompt, "{Enter}");
  await idle();
  await settle();
  expect(texts()).toEqual(["one", "Echo: one", "two", "Echo: two", "three!", "Echo: three!"]);
  expect(prompt.value).toBe("a draft");
});

test("an edited message's files come back into the box, and one saved by name only stays on the message", async () => {
  const { chat, seen, edit, prompt, idle, user } = await threeTurns("<ai-chat><ai-composer attachments></ai-composer></ai-chat>", (c) => {
    c.messages = [
      {
        role: "user",
        text: "Look",
        attachments: [
          { name: "a.txt", type: "text/plain", size: 2, url: "data:text/plain;base64,aGk=" },
          { name: "big.pdf", type: "application/pdf", size: 9_000_000 },
        ],
      },
      { role: "assistant", text: "Seen." },
    ];
  });
  await edit(0);
  const [file] = chat.composer.api.getFiles();
  expect(chat.composer.api.getFiles()).toHaveLength(1);
  expect(file.name).toBe("a.txt");
  expect(await file.text()).toBe("hi");
  await user.type(prompt, " again{Enter}");
  await idle();
  expect(seen[0].prompt.files).toEqual([file]);
  expect(chat.messages[0].attachments!.map((attachment) => attachment.name)).toEqual(["big.pdf", "a.txt"]);

  // Where the box takes no files, they all stay.
  document.body.replaceChildren();
  const plain = await threeTurns(undefined, (c) => (c.messages = [{ role: "user", text: "Look", attachments: [file] }]));
  await plain.edit(0);
  await plain.user.type(plain.prompt, "!{Enter}");
  await plain.idle();
  expect(plain.chat.messages[0]).toMatchObject({ text: "Look!", attachments: [file] });
});

test("sending an edit while a card waits drops the card instead of answering it", async () => {
  const { chat, texts, edit, prompt, waiting, idle, user } = await threeTurns();
  const answered = vi.fn();
  chat.addEventListener("chatanswer", answered);
  const echo = chat.model!;
  chat.model = async function* () {
    yield { type: "approval", name: "delete_files" } as ChatChunk;
    yield "Deleted.";
  };
  await send(chat, "Clean up");
  await waiting();
  chat.model = echo;
  await edit(3);
  await user.type(prompt, " later{Enter}");
  await idle();
  expect(answered).not.toHaveBeenCalled();
  expect(texts().slice(-2)).toEqual(["Clean up later", "Echo: Clean up later"]);
  expect(chat.querySelector("ai-approval")).toBeNull();
});

test("a suggestion and chat.send() are messages of their own while editing", async () => {
  const { chat, texts, edit, line, idle, view, user } = await threeTurns(undefined, (c) => {
    c.messages = [...c.messages.slice(0, -1), { role: "assistant", text: "Echo: three", suggestions: ["Tell me more"] }];
  });
  await edit(0);
  await user.click(view.getByRole("button", { name: "Tell me more" }));
  await idle();
  expect(line()).toBeNull();
  expect(texts()).toHaveLength(8);
  await edit(0);
  await send(chat, "four");
  await idle();
  expect(line()).toBeNull();
  expect(texts()).toHaveLength(10);
});

test("showing another chat ends the edit, and a locked box offers no Edit", async () => {
  const { chat, edit, line, prompt, mine } = await threeTurns();
  await edit(0);
  chat.messages = chat.messages;
  await settle();
  expect(line()).not.toBeNull();
  chat.messages = [
    { role: "user", text: "Another chat" },
    { role: "assistant", text: "Limit", notice: { type: "notice", heading: "Limit reached" } },
  ];
  await settle();
  expect(line()).toBeNull();
  expect(prompt.value).toBe("");
  expect(within(mine(0)).queryByRole("button", { name: "Edit" })).toBeNull();
  expect(chat.api.startEdit(0)).toBe(false);
  chat.unlock();
  await settle();
  expect(within(mine(0)).getByRole("button", { name: "Edit" })).toBeDefined();
});

test("without a runner, chatedit asks the app to replace the message", async () => {
  const { chat, edit, line, prompt, user } = await threeTurns(undefined, (c) => (c.runner = null));
  chat.messages = [{ role: "user", text: "Hi" }];
  await settle();
  chat.addEventListener("chatedit", (event) => {
    const { index, prompt } = event.detail.value;
    chat.messages = [...chat.messages.slice(0, index), { role: "user", text: prompt.text }];
  });
  await edit(0);
  await user.type(prompt, " there{Enter}");
  await settle();
  expect(chat.messages.map((message) => message.text)).toEqual(["Hi there"]);
  expect(line()).toBeNull();
  expect(prompt.value).toBe("");
});
