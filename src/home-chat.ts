// The front page's chat: recorded replies until a visitor adds their own OpenRouter key, then a
// live chat with OpenRouter's free models, called straight from the browser. The key stays in
// this browser's local storage and goes only to OpenRouter.
import { ChatCompletionStream } from "openai/lib/ChatCompletionStream";
import { attachmentKind, readAttachment } from "@samyakbhuta/ui-components/ai-chat";
import type { ChatAnswer, ChatChunk, ChatMessage, ChatModel } from "@samyakbhuta/ui-components/ai-chat";
import { describeAttachments } from "./attachment-demo.ts";
import type { ComposerOption } from "@samyakbhuta/ui-components/ai-composer";

export const OPENROUTER = "https://openrouter.ai/api/v1";
/** OpenRouter's router that picks a free model able to do what's asked, like calling tools. */
export const ANY_FREE_MODEL = "openrouter/free";
export const KEY_STORAGE = "home:openrouter-key";
export const MODEL_STORAGE = "home:openrouter-model";

/** A tool the model can use. It runs in the page, after the person allows it when `confirm` is set. */
export type PageTool = {
  label: string;
  description: string;
  parameters?: object;
  confirm?: boolean;
  run: (input: any) => unknown;
};

type Step = AsyncGenerator<ChatChunk, { output?: unknown; error?: string }, ChatAnswer | undefined>;

/** Runs a tool the model asked for, showing an approval first when it has `confirm`, then the call and its result. */
export async function* runTool(tools: Record<string, PageTool>, call: { id: string; name: string; input: any }): Step {
  const tool = tools[call.name];
  if (!tool) {
    const error = `There's no tool called ${call.name}.`;
    yield { type: "tool", id: call.id, name: call.name, input: call.input };
    yield { type: "tool-result", id: call.id, error };
    return { error };
  }
  if (tool.confirm) {
    const answer = (yield { type: "approval", name: call.name, label: tool.label, input: call.input, always: true, reason: true }) as
      | { decision?: string; reason?: string | null }
      | undefined;
    if (answer?.decision === "deny") return { error: `The person didn't allow it.${answer.reason ? ` They said: ${answer.reason}` : ""}` };
  }
  yield { type: "tool", id: call.id, name: call.name, label: tool.label, input: call.input };
  try {
    const output = await tool.run(call.input ?? {});
    yield { type: "tool-result", id: call.id, output };
    return { output };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    yield { type: "tool-result", id: call.id, error: message };
    return { error: message };
  }
}

/**
 * The conversation to send, from the first message of yours, without failed replies. A message of
 * yours with files becomes content parts: images as `image_url` and PDFs as `file`, both as `data:`
 * addresses, which OpenRouter passes to models that read them, and text files as their text.
 */
export async function history(messages: ChatMessage[]) {
  const sent = messages.filter((message) => (message.text || message.attachments?.length) && !message.error);
  const first = sent.findIndex((message) => message.role === "user");
  return Promise.all(
    sent.slice(Math.max(first, 0)).map(async ({ role, text, attachments }) => {
      if (role !== "user" || !attachments?.length) return { role, content: text };
      const parts: object[] = [];
      for (const attachment of attachments) {
        const file = await readAttachment(attachment);
        const kind = attachmentKind(attachment);
        if (file && kind === "image") parts.push({ type: "image_url", image_url: { url: file.url } });
        else if (file && kind === "pdf") parts.push({ type: "file", file: { filename: file.name, file_data: file.url } });
        else if (file?.text !== undefined) parts.push({ type: "text", text: `<file name="${file.name}">\n${file.text}\n</file>` });
        else parts.push({ type: "text", text: `(${attachment.name} was attached, but can't be read here.)` });
      }
      if (text) parts.push({ type: "text", text });
      return { role, content: parts };
    }),
  );
}

/** What went wrong, in words for the visitor, from an OpenRouter response that isn't OK. */
export async function errorText(response: Response) {
  if (response.status === 401) return "OpenRouter didn't accept your key. If you've deleted it there, press Forget key and add another.";
  if (response.status === 402) return "OpenRouter says this key is out of credit. Free models need none, so pick one marked free.";
  if (response.status === 429) return "This free model is busy or you've hit its rate limit. Wait a minute, or pick another model.";
  const body = await response.text();
  try {
    const { error } = JSON.parse(body);
    const message = String(error?.message ?? error ?? body);
    if (/image input|file input|modalit/i.test(message)) return "This model can't read the files you attached. Pick Any free model, or one that reads images and PDFs.";
    return message;
  } catch {
    return body || `OpenRouter answered ${response.status}.`;
  }
}

/** What OpenRouter's model list says about one model. */
type ListedModel = { id: string; name?: string; context_length?: number; pricing?: { prompt?: string; completion?: string }; supported_parameters?: string[] };

/** The free models in OpenRouter's model list, as choices for the composer's Model menu, "any free model" first. */
export function freeModels(list: { data?: ListedModel[] }): { options: ComposerOption[]; tools: Set<string> } {
  const free = (list.data ?? []).filter(
    (model) => model.id !== ANY_FREE_MODEL && (model.id.endsWith(":free") || (model.pricing?.prompt === "0" && model.pricing?.completion === "0")),
  );
  free.sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id));
  const options: ComposerOption[] = [
    { value: ANY_FREE_MODEL, label: "Any free model", description: "OpenRouter picks one that can do what's asked" },
    ...free.map((model) => ({
      value: model.id,
      label: (model.name ?? model.id).replace(/\s*\(free\)$/i, ""),
      description: model.context_length ? `${Math.round(model.context_length / 1000)}K context` : undefined,
    })),
  ];
  const tools = new Set([ANY_FREE_MODEL, ...free.filter((model) => model.supported_parameters?.includes("tools")).map((model) => model.id)]);
  return { options, tools };
}

type OpenRouterOptions = {
  key: () => string | null;
  /** The model to ask, given the composer's choice. */
  model: (chosen?: string) => string;
  /** Whether that model can call tools; without them, it's sent none. */
  canUseTools?: (model: string) => boolean;
  tools?: Record<string, PageTool>;
  maxSteps?: number;
  fetch?: typeof fetch;
};

/** A model for `<ai-chat>` that calls OpenRouter from the browser with the visitor's key, and runs the page's tools when asked. */
export function openRouterModel({ key, model: pick, canUseTools = () => true, tools = {}, maxSteps = 6, fetch: send = fetch }: OpenRouterOptions): ChatModel {
  const definitions = Object.entries(tools).map(([name, tool]) => ({
    type: "function",
    function: { name, description: tool.description, parameters: tool.parameters ?? { type: "object", properties: {} } },
  }));

  return async function* ({ messages, prompt, signal }) {
    const model = pick(prompt.model);
    const sent: object[] = await history(messages);
    const withTools = definitions.length && canUseTools(model) ? { tools: definitions } : {};
    for (let step = 0; step < maxSteps; step++) {
      const response = await send(`${OPENROUTER}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${key() ?? ""}`, "content-type": "application/json", "x-title": "AI chat components" },
        body: JSON.stringify({ model, messages: sent, stream: true, ...withTools }),
        signal,
      });
      if (!response.ok || !response.body) throw new Error(await errorText(response));

      const stream = ChatCompletionStream.fromReadableStream(sseToLines(response.body));
      let named = step > 0;
      for await (const chunk of stream) {
        if (!named && chunk.model) {
          named = true;
          yield { type: "model", name: chunk.model };
        }
        const delta = (chunk.choices[0]?.delta ?? {}) as { content?: string | null; reasoning?: string | null };
        if (delta.reasoning) yield { type: "thinking", text: delta.reasoning };
        if (delta.content) yield delta.content;
      }

      const { message, finish_reason } = (await stream.finalChatCompletion()).choices[0];
      const calls = (message.tool_calls ?? []).filter((call) => call.type === "function");
      if (finish_reason !== "tool_calls" || !calls.length) return;

      sent.push({
        role: "assistant",
        content: message.content ?? "",
        tool_calls: calls.map(({ id, function: { name, arguments: input } }) => ({ id, type: "function", function: { name, arguments: input } })),
      });
      for (const call of calls) {
        const { output, error } = yield* runTool(tools, { id: call.id, name: call.function.name, input: parse(call.function.arguments) });
        sent.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(error ? { error } : (output ?? null)) });
      }
    }
    yield "\n\n(Stopped after too many steps.)";
  };
}

/**
 * OpenRouter streams server-sent events; the SDK's `fromReadableStream()` reads one JSON chunk per
 * line. This passes on each event's data as a line, skips OpenRouter's keep-alive comments, and
 * throws an error OpenRouter sends partway through.
 */
export function sseToLines(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let buffer = "";
  const flush = (block: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");
    if (!data || data === "[DONE]") return;
    const event = JSON.parse(data);
    if (event.error) throw new Error(String(event.error.message ?? event.error));
    controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
  };
  return body.pipeThrough(new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>).pipeThrough(
    new TransformStream<string, Uint8Array>({
      transform(text, controller) {
        buffer += text;
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? "";
        for (const block of blocks) flush(block, controller);
      },
      flush(controller) {
        flush(buffer, controller);
      },
    }),
  );
}

function parse(text: string) {
  try {
    return JSON.parse(text || "{}");
  } catch {
    return {};
  }
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/** Streams text a few words at a time, as a model would. */
async function* words(text: string, signal: AbortSignal, ms = 35) {
  for (const word of text.match(/\S+\s*/g) ?? []) {
    if (signal.aborted) return;
    await pause(ms, signal);
    yield word;
  }
}

export const DEMO_PROMPTS = { colours: "Change this page's colours", what: "What can this chat show?" };

/**
 * The chat before a key: recorded replies that show what the components do, with the same tools
 * the live chat has. It asks a question, asks to run a tool, runs it, and replies.
 */
export function demoModel(tools: Record<string, PageTool>, ms = 35): ChatModel {
  return async function* ({ prompt, signal }) {
    yield { type: "model", name: "Recorded demo" };
    if (prompt.files.length) {
      yield* words(await describeAttachments(prompt.files), signal, ms);
      return;
    }
    if (/colou?r|theme|dark|light/i.test(prompt.text)) {
      yield { type: "thinking", text: "They want different colours. I'll ask which, then ask before I change anything." };
      await pause(ms * 10, signal);
      const answer = (yield {
        type: "question",
        question: "Which colours should this page use?",
        options: [
          { value: "dark", label: "Dark" },
          { value: "light", label: "Light" },
          { value: "light dark", label: "Follow my device" },
        ],
      }) as { value?: string | string[]; skipped?: true } | undefined;
      const scheme = typeof answer?.value === "string" && ["dark", "light", "light dark"].includes(answer.value) ? answer.value : "dark";
      const { error } = yield* runTool(tools, { id: `demo-${Date.now()}`, name: "set_theme", input: { scheme } });
      yield* words(
        error
          ? "No problem, I've left the colours as they were. The model got your answer as the tool's result, so it can carry on from there."
          : `Done: the page now uses **${scheme}** colours. That was a question, an approval and a tool call, all from one \`<ai-chat>\`.\n\nAdd your OpenRouter key below to try it with a real model.`,
        signal,
        ms,
      );
      return;
    }
    yield* words(
      [
        "This is a **recorded reply**, so the page works before you add a key. With one, a real model answers, for free. Each reply can show:",
        "",
        "- Markdown and `code`, rendered safely, never as HTML",
        "- *Thinking*, tool calls, and sources",
        "- Questions and approvals, which wait for you",
        "- Stop while it streams, and Retry after",
        "- Images and files you attach with **+**",
        "",
        "Try **Change this page's colours** to see a question and an approval.",
      ].join("\n"),
      signal,
      ms,
    );
    yield { type: "suggestions", suggestions: [DEMO_PROMPTS.colours] };
  };
}

/** The tools both chats offer, which act on this page. */
export const pageTools: Record<string, PageTool> = {
  get_time: {
    label: "Checking the time",
    description: "The person's current date, time and time zone.",
    run: () => ({ now: new Date().toString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  },
  set_theme: {
    label: "Changing the page's colours",
    description: "Switches this page between light and dark colours.",
    parameters: {
      type: "object",
      properties: { scheme: { type: "string", enum: ["light", "dark", "light dark"], description: '"light dark" follows the device.' } },
      required: ["scheme"],
    },
    confirm: true,
    run: ({ scheme }: { scheme: string }) => {
      if (!["light", "dark", "light dark"].includes(scheme)) throw new Error(`"${scheme}" isn't light, dark or light dark.`);
      document.documentElement.style.colorScheme = scheme;
      return `The page now uses ${scheme}.`;
    },
  },
};

const storage = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string | null) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Storage is blocked: it lasts until the page closes.
    }
  },
};

type ChatElement = HTMLElement & {
  model: ChatModel | null;
  suggestions: string[];
  alwaysAllowed: string[];
  composer: HTMLElement & { models: ComposerOption[]; model: string | undefined };
  clear(): void;
  stop(): void;
};

/** Sets up the front page's chat, its key form and Forget key. */
export function setUpHomeChat(root: HTMLElement) {
  const chat = root.querySelector<ChatElement>("ai-chat")!;
  const form = root.querySelector<HTMLFormElement>(".home-key")!;
  const field = form.querySelector<HTMLElement & { invalid?: boolean }>("ui-field")!;
  const input = form.querySelector<HTMLInputElement>("ui-password-input input")!;
  const saved = root.querySelector<HTMLElement>(".home-key-saved")!;
  const status = root.querySelector<HTMLElement>(".home-live-status")!;
  const keyError = Object.assign(document.createElement("ui-field-error"), { className: "home-key-error" });
  keyError.setAttribute("match", "true");

  let key = storage.get(KEY_STORAGE);
  let toolModels = new Set([ANY_FREE_MODEL]);
  const live = openRouterModel({
    key: () => key,
    model: (chosen) => chosen ?? ANY_FREE_MODEL,
    canUseTools: (model) => toolModels.has(model),
    tools: pageTools,
  });
  const demo = demoModel(pageTools);

  /** OpenRouter's free models, in the composer's Model menu. Without the list, "Any free model" still works. */
  async function loadModels() {
    const fallback = freeModels({});
    chat.composer.models = fallback.options;
    chat.composer.model = ANY_FREE_MODEL;
    try {
      const response = await fetch(`${OPENROUTER}/models`);
      if (!response.ok) return;
      const { options, tools } = freeModels(await response.json());
      if (!key) return;
      toolModels = tools;
      chat.composer.models = options;
      const remembered = storage.get(MODEL_STORAGE);
      chat.composer.model = options.some((option) => option.value === remembered) ? remembered! : ANY_FREE_MODEL;
    } catch {
      // Offline or blocked: "Any free model" it is.
    }
  }

  function show(mode: "demo" | "live") {
    chat.stop();
    chat.clear();
    status.dataset.mode = mode;
    status.querySelector<HTMLElement>(".home-live-demo")!.hidden = mode === "live";
    status.querySelector<HTMLElement>(".home-live-on")!.hidden = mode === "demo";
    form.hidden = mode === "live";
    saved.hidden = mode === "demo";
    if (mode === "live") {
      chat.model = live;
      chat.suggestions = ["What time is it where I am?", "Switch this page to dark colours", "Explain Web Components in three sentences"];
      void loadModels();
    } else {
      chat.model = demo;
      chat.composer.models = [];
      chat.suggestions = [DEMO_PROMPTS.colours, DEMO_PROMPTS.what];
    }
  }

  function showError(message: string | null) {
    if (message === null) {
      keyError.remove();
      field.invalid = undefined;
      return;
    }
    keyError.textContent = message;
    field.append(keyError);
    field.invalid = true;
  }

  input.addEventListener("input", () => showError(null));
  chat.composer.addEventListener("modelchange", (event) => storage.set(MODEL_STORAGE, String((event as CustomEvent<{ value: string }>).detail.value)));

  // Checks the key with OpenRouter before going live, so a typo shows here and not in the chat.
  async function goLive(value: string) {
    try {
      const response = await fetch(`${OPENROUTER}/key`, { headers: { authorization: `Bearer ${value}` } });
      if (response.status === 401) return showError("OpenRouter didn't accept this key. Check that you copied all of it.");
      if (!response.ok) return showError(await errorText(response));
    } catch {
      return showError("Couldn't reach OpenRouter. Check your connection, and try again.");
    }
    key = value;
    storage.set(KEY_STORAGE, value);
    input.value = "";
    show("live");
    chat.composer.focus();
  }

  // Go live runs on the button's action, which Enter in the box also fires, so the button stays
  // pending while the key is checked. An empty box goes on to the form's own check, which says so.
  let checking = false;
  form.querySelector(".home-key-go")!.addEventListener("action", (event) => {
    const value = input.value.trim();
    if (!value || checking) return;
    checking = true;
    const done = goLive(value).finally(() => (checking = false));
    (event as CustomEvent<{ waitUntil?: (promise: Promise<unknown>) => void }>).detail?.waitUntil?.(done);
  });
  form.addEventListener("submit", (event) => event.preventDefault());

  saved.querySelector(".home-key-forget")!.addEventListener("action", () => {
    key = null;
    storage.set(KEY_STORAGE, null);
    storage.set(MODEL_STORAGE, null);
    show("demo");
    input.focus();
  });

  show(key ? "live" : "demo");
}
