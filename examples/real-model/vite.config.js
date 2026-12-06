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
