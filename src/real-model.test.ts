// @vitest-environment node
// The real-model starter (examples/real-model): its servers and models, run together through the
// chat's runner, against recorded streams from each API, and its guide, which shows every file.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createChatRunner } from "../packages/ui-components/src/ai-chat/runner.ts";
import type { ChatRunner, ChatRunnerState } from "../packages/ui-components/src/ai-chat/types.ts";
import guide from "../docs/connecting-a-real-model.md?raw";
import starterPackage from "../examples/quick-start/package.json";
import realPackage from "../examples/real-model/package.json";

// The starter's servers and models, which are plain JavaScript with no types.
const starter = import.meta.glob<Record<string, any>>("../examples/real-model/{model,server}/*.js", { eager: true });
const { anthropicModel } = starter["../examples/real-model/model/anthropic.js"];
const { openaiModel } = starter["../examples/real-model/model/openai.js"];
const { anthropicChat } = starter["../examples/real-model/server/anthropic.js"];
const { openaiChat } = starter["../examples/real-model/server/openai.js"];

type Handler = (request: Request) => Promise<Response>;

/** What the APIs were sent, and the streams they answer with, in turn. */
let sent: { url: string; body: any; headers: Headers }[] = [];
let answers: (() => Response)[] = [];
let handler: Handler;

const sse = (events: object[], named = true) =>
  new Response(
    events.map((event) => `${named ? `event: ${(event as { type?: string }).type}\n` : ""}data: ${JSON.stringify(event)}\n\n`).join("") +
      (named ? "" : "data: [DONE]\n\n"),
    { headers: { "content-type": "text/event-stream" } },
  );

const realFetch = globalThis.fetch;

beforeEach(() => {
  sent = [];
  answers = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    // A saved attachment's data: address reads as it would in the browser.
    if (String(input).startsWith("data:")) return realFetch(input, init);
    const request = new Request(new URL(input instanceof Request ? input.url : String(input), "http://localhost"), init);
    if (request.url === "http://localhost/api/chat") {
      // Like a browser's fetch, aborting stops the reading of the body too.
      const response = await handler(request);
      const reader = response.body!.getReader();
      const body = new ReadableStream({
        start(controller) {
          request.signal.addEventListener("abort", () => controller.error(request.signal.reason), { once: true });
        },
        async pull(controller) {
          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        },
      });
      return new Response(body, { status: response.status, headers: response.headers });
    }
    sent.push({ url: request.url, body: await request.json(), headers: new Headers(init?.headers as HeadersInit) });
    const answer = answers.shift();
    if (!answer) throw new Error(`Nothing to answer ${request.url} with`);
    return answer();
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Sends `text`, with any `files`, and resolves once the conversation stops, to wait or to finish. */
function send(runner: ChatRunner, text: string, files: File[] = []) {
  return new Promise<ChatRunnerState>((resolve) => {
    const stop = runner.subscribe((state, change) => {
      if (change.reason === "reply" || (change.reason === "waiting" && state.status === "waiting")) {
        stop();
        resolve(state);
      }
    });
    runner.send({ text, files, references: [] });
  });
}
const settled = (runner: ChatRunner) =>
  new Promise<ChatRunnerState>((resolve) => {
    const stop = runner.subscribe((state, change) => {
      if (change.reason === "reply") {
        stop();
        resolve(state);
      }
    });
  });

const timeTool = { get_time: { label: "Checking the time", description: "The time.", run: () => "noon" } };

// Anthropic's stream: thinking with its signature, text, a tool call, then a reply once it has the result.
const message = (model = "claude-opus-5-5") => ({
  type: "message_start",
  message: { id: "msg_1", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 0 } },
});
const anthropicToolTurn = (tool = "get_time", input = "{}") => [
  message(),
  { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
  { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "They want the time." } },
  { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "sig-1" } },
  { type: "content_block_stop", index: 0 },
  { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
  { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Let me check. " } },
  { type: "content_block_stop", index: 1 },
  { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "toolu_1", name: tool, input: {} } },
  { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: input } },
  { type: "content_block_stop", index: 2 },
  { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 } },
  { type: "message_stop" },
];
const anthropicTextTurn = (text: string, stop = "end_turn") => [
  message(),
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  ...text.split(" ").map((word, at) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: at ? ` ${word}` : word } })),
  { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } },
  { type: "message_stop" },
];

test("Anthropic: the key stays on the server, and thinking, text and tool calls reach the chat", async () => {
  handler = anthropicChat({ apiKey: "sk-test", system: "Be brief." });
  answers = [() => sse(anthropicToolTurn()), () => sse(anthropicTextTurn("It's noon."))];
  const runner = createChatRunner({ model: anthropicModel({ tools: timeTool }) });
  const state = await send(runner, "What time is it?");

  const reply = state.messages[1];
  expect(reply.error).toBeUndefined();
  expect(reply.model).toBe("claude-opus-5-5");
  expect(reply.thinking?.text).toBe("They want the time.");
  expect(reply.text).toBe("Let me check. It's noon.");
  expect(reply.tools).toEqual([{ id: "toolu_1", name: "get_time", label: "Checking the time", input: {}, output: "noon", at: "Let me check. ".length }]);

  // The server set the model, its settings and the key; the page sent only messages and tools.
  const [first, second] = sent;
  expect(first.url).toBe("https://api.anthropic.com/v1/messages");
  expect(first.headers.get("authorization")).toBe("Bearer sk-test");
  expect(first.headers.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
  expect(first.body).toMatchObject({
    model: "claude-opus-5-5",
    system: "Be brief.",
    stream: true,
    fallbacks: "default",
    thinking: { type: "adaptive", display: "summarized" },
    messages: [{ role: "user", content: "What time is it?" }],
    tools: [{ name: "get_time", description: "The time.", input_schema: { type: "object", properties: {} } }],
  });
  // The thinking went back unchanged, with its signature, and the tool's result with it.
  expect(second.body.messages.slice(1)).toEqual([
    {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "They want the time.", signature: "sig-1" },
        { type: "text", text: "Let me check. " },
        { type: "tool_use", id: "toolu_1", name: "get_time", input: {} },
      ],
    },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: '"noon"', is_error: false }] },
  ]);
});

test("Anthropic: a tool with confirm waits for the person, and a denial goes back to the model", async () => {
  const run = vi.fn();
  const tools = { set_theme: { label: "Changing colours", description: "Theme.", confirm: true, run } };
  handler = anthropicChat({ apiKey: "sk-test" });
  answers = [() => sse(anthropicToolTurn("set_theme", '{"scheme":"dark"}')), () => sse(anthropicTextTurn("OK, I won't."))];
  const runner = createChatRunner({ model: anthropicModel({ tools }) });

  const waiting = await send(runner, "Go dark");
  expect(waiting.status).toBe("waiting");
  const card = waiting.messages.findIndex((entry) => entry.approval);
  expect(waiting.messages[card].approval).toMatchObject({ name: "set_theme", label: "Changing colours", input: { scheme: "dark" } });

  const done = settled(runner);
  runner.answer(card, { decision: "deny", reason: "Too dark" });
  const state = await done;
  expect(run).not.toHaveBeenCalled();
  expect(state.messages.at(-1)?.text).toBe("OK, I won't.");
  expect(sent[1].body.messages.at(-1).content[0]).toMatchObject({ is_error: true, content: JSON.stringify("The person didn't allow it. They said: Too dark") });
});

test("Anthropic: an API error shows in the reply, and a refusal says the model can't help", async () => {
  handler = anthropicChat({ apiKey: "bad" });
  answers = [() => Response.json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, { status: 401 })];
  const runner = createChatRunner({ model: anthropicModel() });
  expect((await send(runner, "Hi")).messages[1].error).toMatch(/invalid x-api-key/);

  answers = [() => sse(anthropicTextTurn("Sorry", "refusal"))];
  const again = createChatRunner({ model: anthropicModel() });
  expect((await send(again, "Hi")).messages[1].error).toBe("The model can't help with that.");
});

// An OpenAI-compatible stream: reasoning, text, and a tool call whose arguments come in pieces.
const chunk = (delta: object, finish: string | null = null) => ({
  id: "chatcmpl-1",
  object: "chat.completion.chunk",
  created: 1,
  model: "some-model",
  choices: [{ index: 0, delta, finish_reason: finish }],
});
const openaiToolTurn = [
  chunk({ role: "assistant", reasoning: "They want " }),
  chunk({ reasoning_content: "the time." }),
  chunk({ content: "Let me check. " }),
  chunk({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "get_time", arguments: "" } }] }),
  chunk({ tool_calls: [{ index: 0, function: { arguments: '{"zone":' } }] }),
  chunk({ tool_calls: [{ index: 0, function: { arguments: '"UTC"}' } }] }),
  chunk({}, "tool_calls"),
];
const openaiTextTurn = [chunk({ role: "assistant", content: "It's " }), chunk({ content: "noon." }), chunk({}, "stop")];

test("OpenAI-compatible: the base URL and key stay on the server, and reasoning, text and tool calls reach the chat", async () => {
  handler = openaiChat({ apiKey: "sk-test", baseURL: "https://api.example.com/v1", model: "some-model", system: "Be brief." });
  answers = [() => sse(openaiToolTurn, false), () => sse(openaiTextTurn, false)];
  const run = vi.fn(() => "noon");
  const runner = createChatRunner({ model: openaiModel({ tools: { get_time: { ...timeTool.get_time, run } } }) });
  const state = await send(runner, "What time is it?");

  const reply = state.messages[1];
  expect(reply.error).toBeUndefined();
  expect(reply.model).toBe("some-model");
  expect(reply.thinking?.text).toBe("They want the time.");
  expect(reply.text).toBe("Let me check. It's noon.");
  expect(run).toHaveBeenCalledWith({ zone: "UTC" });
  expect(reply.tools?.[0]).toMatchObject({ id: "call_1", name: "get_time", input: { zone: "UTC" }, output: "noon" });

  const [first, second] = sent;
  expect(first.url).toBe("https://api.example.com/v1/chat/completions");
  expect(first.headers.get("authorization")).toBe("Bearer sk-test");
  expect(first.body).toMatchObject({
    model: "some-model",
    stream: true,
    messages: [
      { role: "system", content: "Be brief." },
      { role: "user", content: "What time is it?" },
    ],
    tools: [{ type: "function", function: { name: "get_time", description: "The time.", parameters: { type: "object", properties: {} } } }],
  });
  expect(second.body.messages.slice(2)).toEqual([
    {
      role: "assistant",
      content: "Let me check. ",
      tool_calls: [{ id: "call_1", type: "function", function: { name: "get_time", arguments: '{"zone":"UTC"}' } }],
    },
    { role: "tool", tool_call_id: "call_1", content: '"noon"' },
  ]);
});

test("OpenAI-compatible: an API error shows in the reply", async () => {
  handler = openaiChat({ baseURL: "http://localhost:11434/v1", model: "missing" });
  answers = [() => Response.json({ error: { message: 'model "missing" not found' } }, { status: 404 })];
  const runner = createChatRunner({ model: openaiModel() });
  expect((await send(runner, "Hi")).messages[1].error).toMatch(/model "missing" not found/);
});

test("Stop aborts the request to the API", async () => {
  let aborted: AbortSignal | undefined;
  handler = async (request) => {
    aborted = request.signal;
    return new Response(new ReadableStream({ start() {} }));
  };
  const runner = createChatRunner({ model: anthropicModel() });
  const done = send(runner, "Hi");
  await vi.waitFor(() => expect(aborted).toBeDefined());
  runner.stop();
  expect((await done).messages[1].stopped).toBe(true);
  expect(aborted?.aborted).toBe(true);
});

// A tiny PNG, a PDF, a CSV and a file no model reads, as the message box would send them.
const png = new File([new Uint8Array([137, 80, 78, 71])], "chart.png", { type: "image/png" });
const pdf = new File(["%PDF-1.4"], "report.pdf", { type: "application/pdf" });
const csv = new File(["a,b\n1,2"], "data.csv", { type: "text/csv" });
const zip = new File(["PK"], "site.zip", { type: "application/zip" });
const attached = [png, pdf, csv, zip];
const base64 = (text: string) => Buffer.from(text).toString("base64");

test("Anthropic: images and PDFs go to the model as themselves, and other files as text", async () => {
  handler = anthropicChat({ apiKey: "sk-test" });
  answers = [() => sse(anthropicTextTurn("A chart.")), () => sse(anthropicTextTurn("Still a chart."))];
  const runner = createChatRunner({ model: anthropicModel() });
  const state = await send(runner, "What are these?", attached);
  expect(state.messages[0].attachments).toEqual(attached);
  const files = [
    { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw==" } },
    { type: "document", title: "report.pdf", source: { type: "base64", media_type: "application/pdf", data: base64("%PDF-1.4") } },
    { type: "text", text: '<file name="data.csv">\na,b\n1,2\n</file>' },
    { type: "text", text: "(site.zip was attached, but this model can't read application/zip files.)" },
  ];
  expect(sent[0].body.messages).toEqual([{ role: "user", content: [...files, { type: "text", text: "What are these?" }] }]);

  // A saved chat keeps a file as a data: address, or by name only. A message of only files sends
  // no empty text.
  runner.setMessages([
    { role: "user", text: "", attachments: [{ name: "chart.png", type: "image/png", url: "data:image/png;base64,iVBORw==" }, { name: "old.png" }] },
    { role: "assistant", text: "A chart." },
  ]);
  runner.retry();
  await settled(runner);
  expect(sent[1].body.messages).toEqual([
    {
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw==" } },
        { type: "text", text: "(old.png was attached, but it wasn't kept.)" },
      ],
    },
  ]);
});

test("OpenAI-compatible: images go as image_url and PDFs as file, as data: addresses, and other files as text", async () => {
  handler = openaiChat({ baseURL: "https://api.example.com/v1", model: "some-model" });
  answers = [() => sse(openaiTextTurn, false)];
  const runner = createChatRunner({ model: openaiModel() });
  await send(runner, "What are these?", attached);
  expect(sent[0].body.messages).toEqual([
    {
      role: "user",
      content: [
        { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw==" } },
        { type: "file", file: { filename: "report.pdf", file_data: `data:application/pdf;base64,${base64("%PDF-1.4")}` } },
        { type: "text", text: '<file name="data.csv">\na,b\n1,2\n</file>' },
        { type: "text", text: "(site.zip was attached, but this model can't read application/zip files.)" },
        { type: "text", text: "What are these?" },
      ],
    },
  ]);
});

// The guide shows each of the starter's files in full.
const files = import.meta.glob<string>(
  ["../examples/real-model/{index.html,vite.config.js,.env.example}", "../examples/real-model/{server,model}/*.js"],
  { query: "?raw", import: "default", eager: true },
);

test("the guide shows every file of the starter, word for word", () => {
  expect(Object.keys(files).length).toBe(9);
  for (const [path, text] of Object.entries(files)) {
    const fence = path.endsWith(".html") ? "html" : path.endsWith(".js") ? "js" : "bash";
    expect(guide, `${path} isn't in the guide as it is`).toContain(`\`\`\`${fence}\n${text}\`\`\``);
  }
});

test("the starter installs the same versions as the quick start", () => {
  for (const name of ["@samyakbhuta/ui-components", "@ui-sdk/core", "@ui-sdk/web"] as const) {
    expect(realPackage.dependencies[name]).toBe(starterPackage.dependencies[name]);
  }
  expect(realPackage.devDependencies).toEqual(starterPackage.devDependencies);
});
