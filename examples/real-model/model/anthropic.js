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
