# Connecting a real model to `<ai-chat>`

The [quick start](../examples/quick-start) and the [recipes](making-ai-chat-your-own.md) use stand-in models, so you can try everything without an account anywhere. This guide connects a real one. You'll have:

- **a small server** that keeps your API key secret and streams the reply to the page;
- **a `chat.model` function** that turns what the API streams into the chat's [chunks](../packages/ui-components/src/ai-chat/README.md#the-model): text, thinking, tool calls and their results. It also sends the images, PDFs and text files people attach.

There are two of each, so pick yours:

- **Anthropic's API**, for Claude.
- **OpenAI-compatible APIs**: OpenAI's own, and the many services that copy it, like OpenRouter, Groq and Ollama on your own computer. Changing the base URL switches between them.

All of it is a project you can start from, [`examples/real-model`](../examples/real-model), and this guide shows every file of it.

## How it fits together

```text
the page                        your server                      the API
chat.model  ── POST /api/chat ──▶  adds the key, the model    ──▶  Anthropic, OpenAI,
            { messages, tools }    and the system prompt           OpenRouter, Ollama…
            ◀── the API's events, as they stream in ─────────────────
```

1. Someone sends a message. `<ai-chat>` calls `chat.model` with the conversation.
2. `chat.model` posts it to `/api/chat` on your server, with the tools the page offers.
3. The server adds what must stay secret or fixed, and calls the API with its official SDK. It streams the API's events straight back.
4. `chat.model` turns each event into a chunk, and the chat shows it as it arrives.
5. If the model asks for a tool, `chat.model` runs it in the page, then asks the API again with the result. That repeats until the reply is done.

The key never reaches the browser: anyone can read what a page sends. That's the only reason for the server, so it stays small.

## Start the project

```bash
npx degit samyakbhuta/ui-components/examples/real-model my-chat
```

```bash
cd my-chat && cp .env.example .env
```

Open `.env` and fill it in (see [the settings](#1-the-settings)). Then run it:

```bash
npm install && npm run dev
```

Open the address it prints, usually http://localhost:5173. Press **What time is it where I am?** to see a tool run, and **Switch this page to dark colours** to see the chat ask before one runs.

## 1. The settings

`.env` holds your key and picks the API. Vite reads it on the server, and only names that start `VITE_` ever reach the page, so the keys stay on the server. Never commit `.env`; the project's `.gitignore` leaves it out.

```bash
# Copy this file to .env and fill it in. Never commit .env: it holds your key.

# Which API to use: anthropic or openai (for any OpenAI-compatible API).
VITE_PROVIDER=anthropic

# Anthropic: leave the key empty if you signed in with `ant auth login`, or paste
# one from https://platform.claude.com/settings/keys
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-opus-5-5

# OpenAI-compatible APIs: change the base URL for another service.
#   OpenAI      https://api.openai.com/v1
#   OpenRouter  https://openrouter.ai/api/v1
#   Groq        https://api.groq.com/openai/v1
#   Ollama      http://localhost:11434/v1 (no key needed)
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_API_KEY=
OPENAI_MODEL=

# Optional: what the model should know about your app.
SYSTEM_PROMPT=You are a helpful assistant inside a chat on a web page. Answer in Markdown.
```

- **Anthropic:** sign in with `ant auth login` ([Anthropic's CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)) and leave the key empty, or paste a key from the Claude Console.
- **OpenAI-compatible:** set `VITE_PROVIDER=openai`, the service's base URL, your key, and one of its models in `OPENAI_MODEL`. For Ollama, run `ollama pull` for a model first, and leave the key empty.

Restart `npm run dev` after changing `.env`.

## 2. The page

The quick start's page, with a real model in place of the stand-in. It offers two tools, lets people attach images, PDFs and text files, and picks the model function for the API in `.env`.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AI chat with a real model</title>
    <style>
      :root {
        color-scheme: light dark;
        font-family: system-ui, sans-serif;
      }
      body {
        max-width: 48rem;
        margin: 2rem auto;
        padding: 0 1rem;
      }
    </style>
  </head>
  <body>
    <ai-chat style="height: 80vh">
      <!-- Images, PDFs and text files go to the model. 5 MB is the most Anthropic takes for an image. -->
      <ai-composer attachments accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/*,.md,.csv,.json" max-size="5000000"></ai-composer>
    </ai-chat>

    <script type="module">
      import "@samyakbhuta/ui-components";
      import { anthropicModel } from "./model/anthropic.js";
      import { openaiModel } from "./model/openai.js";

      const chat = document.querySelector("ai-chat");

      // Tools the model can use. They run here, in the page, when the model asks.
      const tools = {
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
          // Asks the person before it runs.
          confirm: true,
          run: ({ scheme }) => {
            document.documentElement.style.colorScheme = scheme;
            return `The page now uses ${scheme}.`;
          },
        },
      };

      // VITE_PROVIDER in .env picks the API, for the server and for this page.
      const model = import.meta.env.VITE_PROVIDER === "openai" ? openaiModel : anthropicModel;
      chat.model = model({ url: "/api/chat", tools });
      chat.suggestions = ["What time is it where I am?", "Switch this page to dark colours"];
    </script>
  </body>
</html>
```

**What's new:**

- `anthropicModel()` and `openaiModel()` make the function for `chat.model`. They take the server's address and the tools.
- **A tool** is a name with a `description` for the model, its `parameters` as JSON Schema, a `label` the chat shows while it runs, and `run`, which gets the model's input and returns what to tell it. It runs in the page, so it can use the page, like `set_theme` does.
- `confirm: true` makes the chat ask the person first, with an [`<ai-approval>`](../packages/ui-components/src/ai-approval/README.md): **Allow once**, **Always allow** or **Deny**. A denial, and the reason typed with it, goes back to the model.

## 3. The server

Each server is a function from a web `Request` to a `Response`, the shape every modern JavaScript server uses. That's what lets the same file run in development, on Netlify, in a Cloudflare Worker or in a framework's route (see [Going live](#going-live)).

It takes only the conversation and the tools from the page. The model, the system prompt and the limits are set here, so nobody can change them from their browser.

### Anthropic

```js
import Anthropic from "@anthropic-ai/sdk";

/**
 * Answers the chat's requests with Anthropic's API. It runs on your server, so the key never
 * reaches the browser. Give it a web Request, and it streams back the API's events.
 */
export function anthropicChat({ apiKey, model = "claude-opus-5-5", system } = {}) {
  const client = new Anthropic({ apiKey });

  return async function chat(request) {
    // Only the conversation and the tools come from the browser. The model, its settings and
    // the system prompt stay here, where people can't change them.
    const { messages, tools } = await request.json();
    try {
      const stream = await client.beta.messages.create(
        {
          model,
          max_tokens: 64000,
          system,
          messages,
          tools: tools?.length ? tools : undefined,
          // Think when it helps, and send a summary of the thinking to show.
          thinking: { type: "adaptive", display: "summarized" },
          output_config: { effort: "medium" },
          // If the model declines, another one answers instead.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          stream: true,
        },
        // Stop pressed in the chat ends the request, and stops the model too.
        { signal: request.signal },
      );
      return new Response(stream.toReadableStream(), { headers: { "content-type": "application/x-ndjson" } });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
  };
}
```

- It uses Anthropic's SDK, `@anthropic-ai/sdk`, and passes its stream straight on with `toReadableStream()`.
- **Thinking:** `adaptive` lets Claude decide when to think, and `display: "summarized"` sends a summary of it to show in the chat. Without it, Claude still thinks, but the chat would show "Thinking…" with nothing inside. `effort` sets how hard it thinks: `low` is quicker and cheaper, `high` is more careful.
- **Fallbacks:** now and then, Claude's safety checks decline a request that's fine. With `fallbacks: "default"`, another Claude model answers instead, in the same reply.
- `signal: request.signal` stops the model when Stop is pressed, so you don't pay for a reply nobody reads.

### OpenAI-compatible

```js
import OpenAI from "openai";

/**
 * Answers the chat's requests with an OpenAI-compatible API: OpenAI's own, or OpenRouter, Groq,
 * Ollama and others, through `baseURL`. It runs on your server, so the key never reaches the
 * browser. Give it a web Request, and it streams back the API's chunks.
 */
export function openaiChat({ apiKey, baseURL, model, system } = {}) {
  // Ollama needs no key, but the client wants one, so any word will do.
  const client = new OpenAI({ apiKey: apiKey || "none", baseURL });

  return async function chat(request) {
    // Only the conversation and the tools come from the browser. The model and the system
    // prompt stay here, where people can't change them.
    const { messages, tools } = await request.json();
    try {
      const stream = await client.chat.completions.create(
        {
          model,
          messages: system ? [{ role: "system", content: system }, ...messages] : messages,
          tools: tools?.length ? tools : undefined,
          stream: true,
        },
        // Stop pressed in the chat ends the request, and stops the model too.
        { signal: request.signal },
      );
      return new Response(stream.toReadableStream(), { headers: { "content-type": "application/x-ndjson" } });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
  };
}
```

- It uses OpenAI's SDK, `openai`, which talks to any compatible service through `baseURL`.
- Most services take the same request. A few want extra settings, like a reasoning level; add them beside `model`.

### Serving it in development

Vite's dev server doesn't run server code by itself, so a small plugin answers `/api/chat` with the function above. It turns Node's request into a web `Request`, and streams the `Response` back.

```js
import { Readable } from "node:stream";

/**
 * A Vite plugin that answers `POST /api/chat` with `chat`, a function that takes a web Request
 * and returns a Response. It serves `npm run dev` and `npm run preview`.
 */
export function chatApi(chat, path = "/api/chat") {
  const middleware = async (req, res, next) => {
    if (req.method !== "POST") return next();
    // When the browser goes away, like when Stop is pressed, the request is aborted.
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const request = new Request(new URL(req.originalUrl, "http://localhost"), {
      method: "POST",
      headers: req.headers,
      body: Readable.toWeb(req),
      duplex: "half",
      signal: controller.signal,
    });
    try {
      const response = await chat(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) for await (const part of response.body) res.write(part);
    } catch (error) {
      if (controller.signal.aborted) return void res.end();
      console.error(error);
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" }).write(JSON.stringify({ error: "The chat server failed. See its log." }));
    }
    res.end();
  };
  return {
    name: "chat-api",
    configureServer: (server) => void server.middlewares.use(path, middleware),
    configurePreviewServer: (server) => void server.middlewares.use(path, middleware),
  };
}
```

`vite.config.js` reads `.env`, makes the server for the API it names, and adds the plugin:

```js
import { defineConfig, loadEnv } from "vite";
import { anthropicChat } from "./server/anthropic.js";
import { chatApi } from "./server/chat-api.js";
import { openaiChat } from "./server/openai.js";

export default defineConfig(({ mode }) => {
  // Everything in .env, read here on the server. Only names starting VITE_ reach the page,
  // so the keys stay here.
  const env = loadEnv(mode, process.cwd(), "");
  const chat =
    env.VITE_PROVIDER === "openai"
      ? openaiChat({ apiKey: env.OPENAI_API_KEY, baseURL: env.OPENAI_BASE_URL, model: env.OPENAI_MODEL, system: env.SYSTEM_PROMPT })
      : anthropicChat({ apiKey: env.ANTHROPIC_API_KEY || undefined, model: env.ANTHROPIC_MODEL || undefined, system: env.SYSTEM_PROMPT });
  return { plugins: [chatApi(chat)] };
});
```

## 4. The model

`chat.model` gets the conversation, and yields chunks for the chat to show. Both APIs stream events of their own; each model function turns them into chunks:

| The chat shows | Anthropic sends | OpenAI-compatible APIs send |
| --- | --- | --- |
| Text (a string) | `content_block_delta` with a `text_delta` | `delta.content` |
| `{ type: "thinking", text }` | `content_block_delta` with a `thinking_delta` | `delta.reasoning` or `delta.reasoning_content`, depending on the service |
| `{ type: "tool", id, name, label, input }` | a `tool_use` block, once the reply is in | `delta.tool_calls`, in pieces, once they're all in |
| `{ type: "tool-result", id, output }` or `error` | (the page runs the tool) | (the page runs the tool) |
| `{ type: "model", name }` | `message_start`'s `message.model` | each chunk's `model` |

The chat finishes the thinking by itself when the text starts, and shows a tool as running until its result comes.

### Images and files

The page's `<ai-composer attachments>` lets people attach files, and each message of theirs keeps them in `attachments`, as the `File` objects they picked. Before each request, `history()` reads them into base64 with `readFile()`, and each model function turns them into the API's content:

| Attached | Anthropic gets | OpenAI-compatible APIs get |
| --- | --- | --- |
| A PNG, JPEG, GIF or WebP image | an `image` block | an `image_url` part, as a `data:` address |
| A PDF | a `document` block | a `file` part, as a `data:` address |
| A text file, like `.txt`, `.md`, `.csv` or `.json` | its contents, as text | its contents, as text |
| Anything else | a note that it was attached | a note that it was attached |

The files go before what was written, as Anthropic suggests. The page's `accept` keeps to the types above, and `max-size` to 5 MB, the most Anthropic takes for one image. Not every OpenAI-compatible model can see images or read PDFs: the service answers with an error that shows in the reply, so pick a model that can.

The whole conversation goes with each request, files included, so a long chat with many images grows large. A saved chat keeps a file only if you save it: `File` objects don't survive `JSON.stringify`. Save each as `{ name, type, size, url }` with the file as a `data:` address, and `readFile()` reads it back from `url`. One saved without a `url` reaches the model as a note that it was attached.

### Running the tools

Both models share these helpers. `history()` builds the conversation to send, with each message's files read by `readFile()`. `runTool` shows a tool call in the chat as it runs, asking first when the tool has `confirm`. The approval card is a `yield`: the chat waits for the person, and their decision comes back as the value of that `yield`, as [Questions and approvals](../packages/ui-components/src/ai-chat/README.md#questions-and-approvals) explains. `yield*` passes it through from the model to `runTool`.

```js
/**
 * Runs a tool the model asked for, and shows it in the chat as it goes: an approval first when the
 * tool has `confirm`, then the tool call, running, then its result. Use it with `yield*`, and it
 * returns what to tell the model: `{ output }`, or `{ error }`.
 */
export async function* runTool(tools, { id, name, input }) {
  const tool = tools[name];
  if (!tool) {
    yield { type: "tool", id, name, input };
    yield { type: "tool-result", id, error: `There's no tool called ${name}.` };
    return { error: `There's no tool called ${name}.` };
  }
  if (tool.confirm) {
    // The chat waits for the person, and their decision comes back here.
    const { decision, reason } = yield { type: "approval", name, label: tool.label, input, always: true, reason: true };
    if (decision === "deny") return { error: `The person didn't allow it.${reason ? ` They said: ${reason}` : ""}` };
  }
  yield { type: "tool", id, name, label: tool.label, input };
  try {
    const output = await tool.run(input ?? {});
    yield { type: "tool-result", id, output };
    return { output };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    yield { type: "tool-result", id, error: message };
    return { error: message };
  }
}

/** What went wrong, from a response that isn't OK. */
export async function errorText(response) {
  const body = await response.text();
  try {
    return JSON.parse(body).error ?? body;
  } catch {
    return body || `The chat server answered ${response.status}.`;
  }
}

/**
 * The conversation to send, from your first message: each message of yours and each reply,
 * without failed replies. A message of yours with attachments goes through `withFiles(text, files)`,
 * which turns it into the API's content, from the files `readFile()` read.
 */
export async function history(messages, withFiles) {
  const sent = messages.filter((message) => (message.text || message.attachments?.length) && !message.error);
  const first = sent.findIndex((message) => message.role === "user");
  return Promise.all(
    sent.slice(Math.max(first, 0)).map(async ({ role, text, attachments }) => {
      if (role !== "user" || !attachments?.length) return { role, content: text };
      const files = await Promise.all(attachments.map(readFile));
      return { role, content: withFiles(text, files) };
    }),
  );
}

/** File types models read as text. */
const textTypes = /^text\/|[/+](json|xml|yaml|javascript)$|\.(md|csv|txt|json|ya?ml|xml|html|css|js|ts)$/i;

/**
 * Reads an attachment: a `File` the message box sent, or a saved one with a `url`. It gives back
 * `{ name, type, data }`, with the bytes as base64 in `data`, and `text` for a text file. One saved
 * by name only has no `data`.
 */
export async function readFile(attachment) {
  const { name } = attachment;
  const blob = attachment instanceof Blob ? attachment : attachment.url ? await (await fetch(attachment.url)).blob() : null;
  const type = attachment.type || blob?.type || "application/octet-stream";
  if (!blob) return { name, type };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  const file = { name, type, data: btoa(binary) };
  if (textTypes.test(type) || textTypes.test(name)) file.text = new TextDecoder().decode(bytes);
  return file;
}

/** Images every API here can see. */
export const isImage = (file) => /^image\/(png|jpeg|gif|webp)$/.test(file.type);

/** A file the model can't see as an image or a document, as text: its contents, or a note that it was attached. */
export function fileAsText(file) {
  if (file.text !== undefined) return `<file name="${file.name}">\n${file.text}\n</file>`;
  if (!file.data) return `(${file.name} was attached, but it wasn't kept.)`;
  return `(${file.name} was attached, but this model can't read ${file.type} files.)`;
}
```

The conversation goes to the API as text. Files people attach aren't sent, and earlier replies are sent without their tool calls, which keeps it the same for both APIs. Within one reply, the tool calls and results are sent in full.

### Anthropic

```js
import { BetaMessageStream } from "@anthropic-ai/sdk/lib/BetaMessageStream";
import { errorText, fileAsText, history as conversation, isImage, runTool } from "./tools.js";

/**
 * A model for `<ai-chat>` that talks to `server/anthropic.js` at `url`. It turns the API's events
 * into chunks, and runs `tools` in the page when the model asks, until the reply is done.
 */
export function anthropicModel({ url = "/api/chat", tools = {}, maxSteps = 10 } = {}) {
  const definitions = Object.entries(tools).map(([name, tool]) => ({
    name,
    description: tool.description,
    input_schema: tool.parameters ?? { type: "object", properties: {} },
  }));

  return async function* model({ messages, signal }) {
    const history = await conversation(messages, withFiles);
    for (let step = 0; step < maxSteps; step++) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history, tools: definitions }),
        signal,
      });
      if (!response.ok) throw new Error(await errorText(response));

      // Each event the API sends becomes a chunk the chat shows.
      const stream = BetaMessageStream.fromReadableStream(response.body);
      for await (const event of stream) {
        if (event.type === "message_start" && step === 0) {
          yield { type: "model", name: event.message.model };
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield event.delta.text;
        } else if (event.type === "content_block_delta" && event.delta.type === "thinking_delta") {
          yield { type: "thinking", text: event.delta.thinking };
        }
      }

      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal") throw new Error("The model can't help with that.");
      if (message.stop_reason !== "tool_use") return;

      // The model asked for tools: run them, then send it the results and carry on.
      const content = sendBack(message.content);
      const results = [];
      for (const block of content) {
        if (block.type !== "tool_use") continue;
        const { output, error } = yield* runTool(tools, block);
        results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(error ?? output ?? null), is_error: Boolean(error) });
      }
      history.push({ role: "assistant", content }, { role: "user", content: results });
    }
    yield "\n\n(Stopped after too many steps.)";
  };
}

/**
 * A message of yours with files, as Anthropic's content blocks: images and PDFs as themselves,
 * which the model sees, and other files as text. The files go first, then what you wrote.
 */
function withFiles(text, files) {
  const blocks = files.map((file) => {
    if (file.data && isImage(file)) return { type: "image", source: { type: "base64", media_type: file.type, data: file.data } };
    if (file.data && file.type === "application/pdf") {
      return { type: "document", title: file.name, source: { type: "base64", media_type: file.type, data: file.data } };
    }
    return { type: "text", text: fileAsText(file) };
  });
  return text ? [...blocks, { type: "text", text }] : blocks;
}

/**
 * The reply's blocks, as the API wants them back. Thinking goes back unchanged. If another model
 * took over part way, the thinking and tool calls from before the switch are left out.
 */
function sendBack(content) {
  const switched = content.findLastIndex((block) => block.type === "fallback");
  return content.filter((block, index) => index > switched || !["thinking", "redacted_thinking", "tool_use"].includes(block.type));
}
```

- `BetaMessageStream.fromReadableStream()` reads what the server's `toReadableStream()` sent, and `finalMessage()` puts the whole reply together once it's in.
- **Tool calls:** when `stop_reason` is `tool_use`, the reply goes back to the API as it came, with the thinking unchanged, followed by a `tool_result` for each tool call.
- **A refusal** shows as an error on the reply, and the person can press Retry.

### OpenAI-compatible

```js
import { ChatCompletionStream } from "openai/lib/ChatCompletionStream";
import { errorText, fileAsText, history as conversation, isImage, runTool } from "./tools.js";

/**
 * A model for `<ai-chat>` that talks to `server/openai.js` at `url`. It turns the API's chunks
 * into the chat's chunks, and runs `tools` in the page when the model asks, until the reply is done.
 */
export function openaiModel({ url = "/api/chat", tools = {}, maxSteps = 10 } = {}) {
  const definitions = Object.entries(tools).map(([name, tool]) => ({
    type: "function",
    function: { name, description: tool.description, parameters: tool.parameters ?? { type: "object", properties: {} } },
  }));

  return async function* model({ messages, signal }) {
    const history = await conversation(messages, withFiles);
    for (let step = 0; step < maxSteps; step++) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history, tools: definitions }),
        signal,
      });
      if (!response.ok) throw new Error(await errorText(response));

      // Each chunk the API sends becomes a chunk the chat shows.
      const stream = ChatCompletionStream.fromReadableStream(response.body);
      let named = step > 0;
      for await (const chunk of stream) {
        if (!named && chunk.model) {
          named = true;
          yield { type: "model", name: chunk.model };
        }
        const delta = chunk.choices[0]?.delta ?? {};
        // Models that think send it as `reasoning` or `reasoning_content`, depending on the API.
        const thinking = delta.reasoning ?? delta.reasoning_content;
        if (thinking) yield { type: "thinking", text: thinking };
        if (delta.content) yield delta.content;
      }

      const { message, finish_reason } = (await stream.finalChatCompletion()).choices[0];
      if (message.refusal) throw new Error(message.refusal);
      const calls = message.tool_calls ?? [];
      if (finish_reason !== "tool_calls" || !calls.length) return;

      // The model asked for tools: run them, then send it the results and carry on.
      history.push({
        role: "assistant",
        content: message.content ?? "",
        tool_calls: calls.map(({ id, function: { name, arguments: input } }) => ({ id, type: "function", function: { name, arguments: input } })),
      });
      for (const call of calls) {
        const input = parse(call.function.arguments);
        const { output, error } = yield* runTool(tools, { id: call.id, name: call.function.name, input });
        history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(error ? { error } : (output ?? null)) });
      }
    }
    yield "\n\n(Stopped after too many steps.)";
  };
}

/**
 * A message of yours with files, as content parts: images as `image_url` and PDFs as `file`, both
 * as `data:` addresses, and other files as text. Not every model or service takes images or PDFs.
 */
function withFiles(text, files) {
  const parts = files.map((file) => {
    const url = `data:${file.type};base64,${file.data}`;
    if (file.data && isImage(file)) return { type: "image_url", image_url: { url } };
    if (file.data && file.type === "application/pdf") return { type: "file", file: { filename: file.name, file_data: url } };
    return { type: "text", text: fileAsText(file) };
  });
  return text ? [...parts, { type: "text", text }] : parts;
}

/** A tool call's arguments, which the API sends as a string of JSON. */
function parse(text) {
  try {
    return JSON.parse(text || "{}");
  } catch {
    return {};
  }
}
```

- `ChatCompletionStream.fromReadableStream()` reads what the server sent, and `finalChatCompletion()` puts the tool calls together from their pieces.
- **Tool calls:** when `finish_reason` is `tool_calls`, the reply goes back with its `tool_calls`, followed by a `tool` message with each result.
- **Thinking** depends on the service: some send it as `reasoning`, some as `reasoning_content`, and some don't send it at all.

## Checking it without a browser

The chat runs `chat.model` through a runner with no DOM, `createChatRunner()`, so you can run the same model in Node, in a script or a test. (The runner is in the release after `0.1.0-beta.5`.)

```js
import { createChatRunner } from "@samyakbhuta/ui-components/ai-chat";
import { anthropicModel } from "./model/anthropic.js";

const runner = createChatRunner({ model: anthropicModel({ url: "http://localhost:5173/api/chat" }) });
runner.subscribe((state, change) => {
  if (change.reason === "reply") console.log(state.messages.at(-1));
});
runner.send({ text: "Say hello", files: [], references: [] });
```

With `npm run dev` running, that prints the whole reply as plain data: its `text`, `thinking`, `tools` and `model`. [The runner](../packages/ui-components/src/ai-chat/README.md#the-runner) covers the rest, like `answer()` for an approval. This repository's own tests run both models this way, against recorded streams from each API, in [`src/real-model.test.ts`](../src/real-model.test.ts).

## Going live

`npm run build` makes the page, but not the server: `/api/chat` only answers in `npm run dev` and `npm run preview`. To put it online, run the same server function where you host the page.

**Netlify:** add `netlify/functions/chat.js`. Netlify serves the built page from `dist`, and the function at `/api/chat`. Set the key in the site's environment variables, not in a file.

```js
import { anthropicChat } from "../../server/anthropic.js";

export default anthropicChat({ apiKey: process.env.ANTHROPIC_API_KEY, system: process.env.SYSTEM_PROMPT });
export const config = { path: "/api/chat" };
```

**Elsewhere:** anything that takes a function from a `Request` to a `Response` can run it as it is, like `Deno.serve(chat)`, `Bun.serve({ fetch: chat })`, a Cloudflare Worker's `fetch`, or `export const POST = chat` in a Next.js route. Serve the built page beside it, at the same address.

**Request size:** files travel in the request as base64, a third bigger than the files themselves. Some hosts cap a request's size, like Netlify's 6 MB for a function, so lower `max-size` and `max-files` on the page to fit, or upload files somewhere first and send their addresses.

**Before you share the address:** anyone who can reach `/api/chat` can use your key, and you pay for it. Put it behind your app's sign-in, limit how often each person can call it, and set a spending limit with your API provider. You can also cap the conversation's length in the server, before it calls the API.

## Where to go next

- [Making `<ai-chat>` your own](making-ai-chat-your-own.md): mix the recipes into this page, like [remembering the conversation](making-ai-chat-your-own.md#7-remembering-the-conversation).
- [The model](../packages/ui-components/src/ai-chat/README.md#the-model): every kind of chunk, like sources, follow-up suggestions, questions and plans, for your model to send.
- Anthropic's docs on [streaming](https://platform.claude.com/docs/en/build-with-claude/streaming) and [tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview).
