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
