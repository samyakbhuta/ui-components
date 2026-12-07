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
