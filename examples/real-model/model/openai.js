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
