# AI chat with a real model

The [quick start](../quick-start), connected to a real model: Anthropic's API, or any OpenAI-compatible one, like OpenAI, OpenRouter, Groq or Ollama on your own computer. A small server keeps your API key secret and streams the reply, and `chat.model` turns what the API sends into text, thinking and tool calls. The model can use two tools that run in the page, and asks before it changes the page's colours.

Start a project from it:

```bash
npx degit samyakbhuta/ui-components/examples/real-model my-chat
```

```bash
cd my-chat && cp .env.example .env
```

Fill in `.env` with your key and which API to use, then:

```bash
npm install && npm run dev
```

[Connecting a real model](https://uisdk-components.netlify.app/guides/connecting-a-real-model.html) explains every file, and how to put it online.
