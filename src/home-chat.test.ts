// @vitest-environment node
// The front page's chat: the OpenRouter model run through the chat's runner against recorded
// OpenRouter streams, the free model list, and the recorded demo.
import { expect, test } from "vitest";
import { createChatRunner } from "../packages/ui-components/src/ai-chat/runner.ts";
import type { ChatModel, ChatRunner, ChatRunnerState } from "../packages/ui-components/src/ai-chat/types.ts";
import { ANY_FREE_MODEL, demoModel, errorText, freeModels, openRouterModel, sseToLines, type PageTool } from "./home-chat.ts";

const MODEL = "meta-llama/llama-3.3-70b-instruct:free";
const chunk = (delta: object, finish_reason: string | null = null) => ({
  id: "gen-1",
  object: "chat.completion.chunk",
  created: 1,
  model: MODEL,
  choices: [{ index: 0, delta, finish_reason }],
});

/** A stream as OpenRouter sends it: server-sent events, with its keep-alive comments, split at awkward places. */
function sse(events: object[]) {
  const text = `: OPENROUTER PROCESSING\n\n${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}data: [DONE]\n\n`;
  const encoder = new TextEncoder();
  const pieces = text.match(/[\s\S]{1,37}/g)!;
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const piece of pieces) controller.enqueue(encoder.encode(piece));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}

/** A fake fetch that records what it was sent, and answers with `answers` in turn. */
function fakeOpenRouter(answers: (() => Response)[]) {
  const sent: { url: string; body: any; headers: Headers }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)), headers: new Headers(init.headers) });
    const answer = answers.shift();
    if (!answer) throw new Error("Nothing to answer with");
    return answer();
  }) as typeof globalThis.fetch;
  return { sent, fetch };
}

function settle(runner: ChatRunner, start: () => void) {
  return new Promise<ChatRunnerState>((resolve) => {
    const stop = runner.subscribe((state, change) => {
      if (change.reason === "reply" || (change.reason === "waiting" && state.status === "waiting")) {
        stop();
        resolve(state);
      }
    });
    start();
  });
}
const send = (runner: ChatRunner, text: string, model?: string) => settle(runner, () => runner.send({ text, model, files: [], references: [] }));

const ran: string[] = [];
const tools: Record<string, PageTool> = {
  get_time: { label: "Checking the time", description: "The time.", run: () => ({ now: "noon" }) },
  set_theme: { label: "Changing the page's colours", description: "Colours.", confirm: true, run: ({ scheme }) => (ran.push(scheme), `Now ${scheme}.`) },
};

test("streams a reply from OpenRouter with the visitor's key and the chosen model, naming the model that answered", async () => {
  const { sent, fetch } = fakeOpenRouter([
    () => sse([chunk({ role: "assistant", reasoning: "Short answer." }), chunk({ content: "Hello " }), chunk({ content: "**there**." }, "stop")]),
  ]);
  const model = openRouterModel({ key: () => "sk-or-test", model: (chosen) => chosen ?? ANY_FREE_MODEL, canUseTools: () => false, tools, fetch });
  const runner = createChatRunner({ model });
  const state = await send(runner, "Hi", MODEL);

  expect(sent[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(sent[0].headers.get("authorization")).toBe("Bearer sk-or-test");
  expect(sent[0].body).toEqual({ model: MODEL, messages: [{ role: "user", content: "Hi" }], stream: true });
  const reply = state.messages.at(-1)!;
  expect(reply.text).toBe("Hello **there**.");
  expect(reply.thinking?.text).toBe("Short answer.");
  expect(reply.model).toBe(MODEL);
});

test("runs the page's tools when the model asks, asking the person first for one that changes the page", async () => {
  ran.length = 0;
  const call = (id: string, name: string, args: string) => chunk({ tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: args } }] }, "tool_calls");
  const { sent, fetch } = fakeOpenRouter([
    () => sse([chunk({ role: "assistant", content: "" }), call("call_1", "set_theme", '{"scheme":"dark"}')]),
    () => sse([chunk({ content: "Done, it's dark now." }, "stop")]),
  ]);
  const model = openRouterModel({ key: () => "sk-or-test", model: () => ANY_FREE_MODEL, tools, fetch });
  const runner = createChatRunner({ model });

  const waiting = await send(runner, "Make it dark");
  expect(sent[0].body.tools.map((tool: any) => tool.function.name)).toEqual(["get_time", "set_theme"]);
  expect(waiting.messages.at(-1)!.approval).toMatchObject({ name: "set_theme", input: { scheme: "dark" } });
  expect(ran).toEqual([]);

  const done = await settle(runner, () => runner.answer(waiting.messages.length - 1, { decision: "allow", reason: null }));
  expect(ran).toEqual(["dark"]);
  expect(sent[1].body.messages.at(-1)).toEqual({ role: "tool", tool_call_id: "call_1", content: JSON.stringify("Now dark.") });
  expect(done.messages.at(-1)!.text).toBe("Done, it's dark now.");
});

test("says what went wrong in words, for a refused key, a rate limit, and an error partway through a stream", async () => {
  expect(await errorText(new Response("{}", { status: 401 }))).toMatch(/didn't accept your key/);
  expect(await errorText(new Response("{}", { status: 429 }))).toMatch(/rate limit/);
  expect(await errorText(new Response(JSON.stringify({ error: { message: "Model not found" } }), { status: 404 }))).toBe("Model not found");

  const { fetch } = fakeOpenRouter([() => sse([chunk({ content: "Hel" }), { error: { message: "Provider returned error", code: 502 } }])]);
  const runner = createChatRunner({ model: openRouterModel({ key: () => "k", model: () => ANY_FREE_MODEL, fetch }) });
  const state = await send(runner, "Hi");
  expect(state.messages.at(-1)!.error).toBe("Provider returned error");
});

test("reads OpenRouter's events as lines of JSON, skipping its comments", async () => {
  const text = await new Response(sseToLines(sse([chunk({ content: "a" }), chunk({ content: "b" })]).body!)).text();
  expect(text.trim().split("\n").map((line) => JSON.parse(line).choices[0].delta.content)).toEqual(["a", "b"]);
});

test("lists only free models, with any free model first, and knows which can call tools", () => {
  const { options, tools: withTools } = freeModels({
    data: [
      { id: "z-ai/glm:free", name: "Z.AI: GLM (free)", context_length: 128000, supported_parameters: ["tools"] },
      { id: "openai/gpt-paid", name: "Paid", pricing: { prompt: "0.000001", completion: "0.000002" } },
      { id: "acme/zero", name: "Acme Zero", pricing: { prompt: "0", completion: "0" } },
      { id: ANY_FREE_MODEL, name: "Free Models Router" },
    ],
  });
  expect(options.map((option) => option.value)).toEqual([ANY_FREE_MODEL, "acme/zero", "z-ai/glm:free"]);
  expect(options[2]).toEqual({ value: "z-ai/glm:free", label: "Z.AI: GLM", description: "128K context" });
  expect([...withTools]).toEqual([ANY_FREE_MODEL, "z-ai/glm:free"]);
});

test("without a key, the recorded demo asks a question, asks before it changes the colours, and replies", async () => {
  ran.length = 0;
  const runner = createChatRunner({ model: demoModel(tools, 0) as ChatModel });
  const asked = await send(runner, "Change this page's colours");
  expect(asked.messages.at(-1)!.question?.question).toBe("Which colours should this page use?");

  const approval = await settle(runner, () => runner.answer(asked.messages.length - 1, { value: "light", labels: ["Light"], other: null }));
  expect(approval.messages.at(-1)!.approval).toMatchObject({ name: "set_theme", input: { scheme: "light" } });

  const done = await settle(runner, () => runner.answer(approval.messages.length - 1, { decision: "allow", reason: null }));
  expect(ran).toEqual(["light"]);
  expect(done.messages.at(-1)!.text).toContain("**light** colours");
  expect(done.messages.at(-1)!.model).toBe("Recorded demo");

  const other = await send(runner, "Hello");
  expect(other.messages.at(-1)!.text).toMatch(/recorded reply/);
});

const attached = () => [
  new File([new Uint8Array([137, 80, 78, 71])], "chart.png", { type: "image/png" }),
  new File(["%PDF-1.4 /Type /Pages /Type /Page /Type /Page"], "report.pdf", { type: "application/pdf" }),
  new File(["first line\nsecond line here"], "notes.md", { type: "" }),
];

test("sends attached images and PDFs as data: addresses, and text files as text", async () => {
  const { sent, fetch } = fakeOpenRouter([() => sse([chunk({ role: "assistant", content: "A chart." }), chunk({}, "stop")])]);
  const runner = createChatRunner({ model: openRouterModel({ key: () => "sk-or-test", model: () => ANY_FREE_MODEL, fetch }) });
  await settle(runner, () => runner.send({ text: "What are these?", files: attached(), references: [] }));
  expect(sent[0].body.messages).toEqual([
    {
      role: "user",
      content: [
        { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw==" } },
        { type: "file", file: { filename: "report.pdf", file_data: `data:application/pdf;base64,${btoa("%PDF-1.4 /Type /Pages /Type /Page /Type /Page")}` } },
        { type: "text", text: '<file name="notes.md">\nfirst line\nsecond line here\n</file>' },
        { type: "text", text: "What are these?" },
      ],
    },
  ]);
});

test("says when the chosen model can't read the attached files", async () => {
  const response = Response.json({ error: { message: "No endpoints found that support image input" } }, { status: 404 });
  expect(await errorText(response)).toMatch(/can't read the files you attached/);
});

test("without a key, the recorded demo reads the attached files", async () => {
  const runner = createChatRunner({ model: demoModel(tools, 0) as ChatModel });
  const photo = new File(["heic"], "IMG_2041.heic", { type: "image/heic" });
  const state = await settle(runner, () => runner.send({ text: "", files: [...attached(), photo], references: [] }));
  const reply = state.messages[1].text;
  expect(reply).toContain("I read the 4 files you attached");
  expect(reply).toContain("**chart.png**: a PNG image, 4 B");
  expect(reply).toContain("**report.pdf**: a PDF of 2 pages");
  expect(reply).toContain("**notes.md**: 2 lines and 5 words, starting “first line”");
  expect(reply).toContain("**IMG\\_2041.heic**: 4 B, in a format models don't read");
});
