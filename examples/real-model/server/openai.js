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
