# AI chat in Vue

The [quick start](../quick-start)'s chat as a Vue app, built with [`@samyakbhuta/ui-components`](https://www.npmjs.com/package/@samyakbhuta/ui-components). `<ai-chat>` runs the whole conversation: your messages, the replies streaming in, Stop, Retry and errors. Everything is in `src/App.vue`:

- `model`, a stand-in that streams your words back. Replace it with a call to your own model, as [Connecting a real model](https://uisdk-components.netlify.app/guides/connecting-a-real-model.html) shows; its server functions take a web `Request` and return a `Response`, so they work as they are in your framework's server routes. It can also yield thinking, tool calls, sources, questions and approvals: see [The model](https://github.com/samyakbhuta/ui-components/blob/main/packages/ui-components/src/ai-chat/README.md#the-model).
- `suggestions`, prompts to start with while the chat is empty.
- `messages` and the `chatchange` event, which keep the conversation in this browser between visits.

`import type {} from "@samyakbhuta/ui-components/vue"` types every tag's props and events, so your editor completes them, and `npm run build` runs `vue-tsc` first and fails on a wrong prop or value. Vue is told in `vite.config.ts` that tags starting with `ai-` are custom elements, not Vue components.

Start a project from it:

```bash
npx degit samyakbhuta/ui-components/examples/vue my-chat
```

```bash
cd my-chat && npm install && npm run dev
```

Or try it in your browser, with nothing to install: **Open the Vue starter in StackBlitz** on https://uisdk-components.netlify.app.

To make it your own, one step at a time, follow [the recipes](https://uisdk-components.netlify.app/guides/making-ai-chat-your-own.html). They're written as plain pages: in a component, set the same props on `<ai-chat>` and listen to the same events. The [framework guide](https://uisdk-components.netlify.app/guides/using-the-components.html#using-them-with-a-framework) covers the rest.

Every component, with live examples: https://uisdk-components.netlify.app
