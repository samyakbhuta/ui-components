# Using the AI chat components in another app

This guide is for developers who want to use the components from this repo in their own app:

- `<ai-composer>`: the input box
- `<ai-message>`: one message
- `<ai-transcript>`: the scrolling conversation
- `<ai-thinking>`: the "Thinking…" indicator
- `<ai-tool-call>`: one step an agent takes, like a web search
- `<ai-sources>`: the sources a reply cites
- `<ai-suggestions>`: prompts to send with one press
- `<ai-question>`: a question the model asks, with choices to pick from
- `<ai-questions>`: several questions at once, one at a time
- `<ai-approval>`: an agent asks permission before it acts
- `<ai-plan>`: an agent proposes a plan to accept, reject or revise
- `<ai-notice>`: something that stops the chat and needs action, like a usage limit, with when it resets and your buttons
- `<ai-chat>`: a whole chat in one tag, given a model that streams
- `<ai-chat-list>`: the sidebar of saved chats
- `<ai-artifact>`: a page the AI made, in a panel beside the chat, with sharing and versions
- `<ai-artifact-list>`: the sidebar of those pages
- `<uc-data-table>`: rows of data to sort, search, page through and select
- `<uc-form>`: a form from a list of fields
- `<uc-settings>`: an app's settings in a dialog, with a search over every one
- `<uc-daily-bars>`: one bar a day, with a reference line and the same figures as a list
- `<uc-limit-bar>`: how much of a limit is used, and whether you're heading over it

They're standard Web Components, so they work in a plain HTML page and in React, Vue, Svelte or Angular, with types for React, Vue and Svelte templates. They're packaged as `@samyakbhuta/ui-components`. Each component's full API is in its README, in the package's `docs/` folder and in `packages/ui-components/src/` in this repo. This guide covers getting them into your app.

## What you need

- **A bundler**, like Vite, webpack, Rspack, Parcel or esbuild. The package ships plain JavaScript with its CSS built in and its TypeScript types included, so it needs no TypeScript or CSS configuration. The examples below use Vite.
- **ui-sdk**: `@ui-sdk/web` and its peer `@ui-sdk/core`, installed beside the package so all the components share one copy. The package is built against `0.1.0-beta.25`. ui-sdk is in beta, so pin that version until you've checked a newer one.
- **A current browser.** The styles use `color-mix()`, `light-dark()`, `:has()` and container queries, which Chrome, Edge, Firefox and Safari have supported for some time.

## Option 1: install the package

### 1. Install it

```bash
npm install @samyakbhuta/ui-components@beta @ui-sdk/web@0.1.0-beta.25 @ui-sdk/core@0.1.0-beta.25
```

The `beta` tag always points at the newest beta. A release only moves `latest` when the owner moves it by hand, so `latest` can lag behind for a while.

To start from a working project instead, run `npx degit samyakbhuta/ui-components/examples/quick-start my-chat` for a chat in one `<ai-chat>` tag, or `examples/from-parts` for the same chat built from the parts. Or press **Open in StackBlitz** on [the site](https://uicomponents.samyak.net) to try the first in your browser. For a plain HTML file with nothing to install, import the package from esm.sh: `import "https://esm.sh/@samyakbhuta/ui-components@beta"`, and pin a version before you ship.

To try a change that isn't released yet, run `npm run build:package` in this repo, then `npm pack` in `packages/ui-components/`, and install the `.tgz` file it prints instead.

### 2. Let the page follow light and dark mode

Put this in your global stylesheet:

```css
:root {
  color-scheme: light dark;
}
```

Without it the components stay light even in dark mode. Use `color-scheme: light` or `dark` to pin one.

### 3. Import them and use them

Importing a component registers its tag and adds its styles to the page. Do it once, in your app's entry:

```ts
import "@samyakbhuta/ui-components"; // every element
```

Or import only what you use:

```ts
import "@samyakbhuta/ui-components/ai-composer";
import "@samyakbhuta/ui-components/ai-message";
```

Then use the tags:

```html
<ai-transcript style="height: 70vh">
  <p slot="empty">What can I help with?</p>
</ai-transcript>
<ai-composer attachments history persist="my-app"></ai-composer>
```

### What you can import

| Import | Gives you |
| --- | --- |
| `@samyakbhuta/ui-components` | Every element, their classes and types, and `renderMarkdown()` |
| `@samyakbhuta/ui-components/ai-composer` | `<ai-composer>`, plus `defaultModes`, `defaultModels`, `defaultThinkingLevels` and its types |
| `@samyakbhuta/ui-components/ai-message` | `<ai-message>` and `copyText()` |
| `@samyakbhuta/ui-components/ai-transcript` | `<ai-transcript>` |
| `@samyakbhuta/ui-components/ai-thinking` | `<ai-thinking>` |
| `@samyakbhuta/ui-components/ai-tool-call` | `<ai-tool-call>` |
| `@samyakbhuta/ui-components/ai-sources` | `<ai-sources>`, plus `safeUrl()` and `siteOf()` |
| `@samyakbhuta/ui-components/ai-suggestions` | `<ai-suggestions>` |
| `@samyakbhuta/ui-components/ai-question` | `<ai-question>` |
| `@samyakbhuta/ui-components/ai-questions` | `<ai-questions>` and `<ai-question>` |
| `@samyakbhuta/ui-components/ai-approval` | `<ai-approval>` |
| `@samyakbhuta/ui-components/ai-plan` | `<ai-plan>` |
| `@samyakbhuta/ui-components/ai-notice` | `<ai-notice>` |
| `@samyakbhuta/ui-components/ai-chat` | `<ai-chat>` and the parts it uses |
| `@samyakbhuta/ui-components/ai-chat-list` | `<ai-chat-list>` |
| `@samyakbhuta/ui-components/ai-artifact` | `<ai-artifact>` |
| `@samyakbhuta/ui-components/ai-artifact-list` | `<ai-artifact-list>` |
| `@samyakbhuta/ui-components/uc-data-table` | `<uc-data-table>`, plus `sortDataRows()`, `searchDataRows()`, `cellText()` and `keyOf()` |
| `@samyakbhuta/ui-components/uc-form` | `<uc-form>`, plus `valuesFor()` |
| `@samyakbhuta/ui-components/uc-settings` | `<uc-settings>`, plus `searchSettings()` |
| `@samyakbhuta/ui-components/uc-daily-bars` | `<uc-daily-bars>` |
| `@samyakbhuta/ui-components/uc-limit-bar` | `<uc-limit-bar>`, plus `limitStatus()` |
| `@samyakbhuta/ui-components/markdown` | `renderMarkdown()` and `renderPlainText()` on their own |
| `@samyakbhuta/ui-components/highlight` | The syntax highlighter on its own |
| `@samyakbhuta/ui-components/react`, `/vue`, `/svelte` | Types only: every tag's props and events in JSX or templates. See [Types for JSX and templates](#types-for-jsx-and-templates). |
| `@samyakbhuta/ui-components/vscode.html-custom-data.json`, `/web-types.json` | Editor data: completion and hover docs in VS Code and JetBrains IDEs. See [Editor support](#editor-support). |
| `@samyakbhuta/ui-components/elements` | Types only: `CustomElements`, the map of each tag's element class, props and events, for typing another framework |
| `@samyakbhuta/ui-components/ai-composer.css` (and the others) | Each component's stylesheet, for use inside a shadow root |
| `@samyakbhuta/ui-components/themes/studio.css`, `/themes/terminal.css`, `/themes/paper.css`, `/themes/comic.css` | A whole look for the chat in one stylesheet. See [Themes](#themes). |

The package also ships `custom-elements.json`, a Custom Elements Manifest that editors and tools like Storybook can read for tag, property and event autocomplete.

`<ai-chat-list>` only lists chats; saving them is up to your app. For this repo's approach (chats in `localStorage`, plus Markdown export), copy `src/experiments/chat-shell/chat-store.ts` into your app.

## A complete chat in one tag

`<ai-chat>` puts the parts together and runs the conversation. Give it a `model`: a function that gets the conversation and yields the reply a piece at a time. This one assumes an endpoint, `/api/chat`, that takes the messages as JSON and streams the answer back as plain text. Replace it with however you call your model.

```html
<ai-chat style="height: 80vh"></ai-chat>
```

```ts
import "@samyakbhuta/ui-components/ai-chat";

const chat = document.querySelector("ai-chat")!;
chat.model = async function* ({ messages, signal }) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
    signal, // Stop cancels the request
  });
  if (!response.ok || !response.body) throw new Error(`The server answered ${response.status}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) yield part.value;
};
```

That's the whole chat: the messages, Stop, Retry, and errors with their message. The model can also yield thinking, tool calls, sources and follow-ups, and ask a question or for approval and wait for the answer. `messages` and `chatchange` save and restore the conversation. The chat's README (`docs/ai-chat.md` in the package) has all of it, and [Making `<ai-chat>` your own](making-ai-chat-your-own.md) walks through each of these as a recipe.

`<ai-chat>` decides the layout: the conversation, with the composer under it. You can set up its composer and transcript with attributes, add a heading for the empty chat, and style its parts, but not move them around or add your own markup between them. For that, build it from the parts, as below.

## Building the chat from the parts

This is the same chat, with your code running the conversation, so you decide the layout and what each turn shows. It assumes an endpoint, `/api/chat`, that takes the prompt as JSON and streams the answer back as plain text. Replace it with however you call your model.

```ts
import "@samyakbhuta/ui-components/ai-composer";
import "@samyakbhuta/ui-components/ai-message";
import "@samyakbhuta/ui-components/ai-thinking";
import "@samyakbhuta/ui-components/ai-transcript";

const transcript = document.querySelector("ai-transcript")!;
const composer = document.querySelector("ai-composer")!;

composer.addEventListener("promptsubmit", async (event) => {
  const { text, files } = event.detail.value;

  // Show what was asked. Edit puts it back in the box.
  const question = document.createElement("ai-message");
  question.from = "user";
  question.text = text;
  question.addEventListener("messageaction", (event) => {
    if (event.detail.value === "edit") {
      composer.value = question.text;
      composer.focus();
    }
  });
  transcript.append(question);

  // Show the answer as it streams in.
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  const thinking = document.createElement("ai-thinking");
  thinking.slot = "header";
  thinking.timer = true;
  reply.append(thinking);
  transcript.append(reply);

  // Stop cancels the request.
  const controller = new AbortController();
  const stop = () => controller.abort();
  composer.addEventListener("promptstop", stop, { once: true });
  composer.busy = true;

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, files: files.map((file) => file.name) }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw new Error(`The server answered ${response.status}`);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      thinking.api.done(); // the first words end the thinking
      reply.appendText(value);
    }
  } catch (error) {
    thinking.remove();
    const note = document.createElement("small");
    note.slot = "footer";
    note.textContent = controller.signal.aborted ? "Stopped" : `Something went wrong: ${(error as Error).message}`;
    reply.append(note);
  } finally {
    reply.done();
    composer.removeEventListener("promptstop", stop);
    composer.busy = false;
  }
});
```

A message's events, like `messageaction` for Copy, Retry and Edit, don't bubble, as ui-sdk's events don't. Listen on each message, as above, or once on the transcript with `{ capture: true }`, which hears them on their way down to every message in it.

Things you get without writing any code:

- The transcript follows the reply as it streams and offers "Jump to latest" if the reader scrolls up.
- Screen readers hear each finished reply once.
- Replies render as Markdown, with code coloured.
- Send turns into Stop while `busy` is set.

To turn on Mode, Model, Thinking, `/` commands and `@` references, see the composer's README (`docs/ai-composer.md` in the package). The docs page in this repo (`npm run dev`, then `/experiments/ai-composer.html`) has a playground that writes the setup code for you.

## Editor support

Your editor can complete each tag, its attributes and their values (like `submit-on` → `enter` or `mod-enter`), and show their docs on hover, in plain HTML too.

- **VS Code:** add this to `.vscode/settings.json` in your project, then reload the window:

  ```json
  {
    "html.customData": ["./node_modules/@samyakbhuta/ui-components/dist/vscode.html-custom-data.json"]
  }
  ```

- **WebStorm and other JetBrains IDEs:** nothing to do. They read the package's `web-types` file on their own, which also lists each element's events.
- **Other tools**, like Storybook, can read the Custom Elements Manifest, `custom-elements.json`.

For JSX and templates, see [Types for JSX and templates](#types-for-jsx-and-templates).

## Using them with a framework

Web Components are HTML elements, so every framework can render them. The differences are in how you pass lists and objects (as properties, not attributes) and how you listen for their events.

To start from a working project, there's a starter for each, with `<ai-chat>` in one typed component: [`examples/react`](../examples/react), [`examples/vue`](../examples/vue) and [`examples/svelte`](../examples/svelte). `npx degit samyakbhuta/ui-components/examples/react my-chat` starts a project from one, or open it in StackBlitz from the [front page](https://uicomponents.samyak.net/#frameworks-title).

### Types for JSX and templates

The package types every tag for React, Vue and Svelte: each prop, the values it takes, and each event with its `detail`. Your editor completes them, and a typo or a wrong value fails the type check. Add one line, once, in any file your project type-checks:

```ts
import type {} from "@samyakbhuta/ui-components/react"; // or /vue or /svelte
```

The map underneath, `CustomElements` from `@samyakbhuta/ui-components/elements`, lists each tag's element class, props and events, for typing another framework.

React 19, Vue and Svelte all set a prop as a property when the element has one, and as an attribute otherwise. So lists and objects pass straight through, and so do flags like `attachments={false}`. Import the components before the framework first renders them, so the properties exist by then.

### React

React 19 sets properties on custom elements, and `on` with an event's exact name listens to it:

```tsx
import "@samyakbhuta/ui-components/ai-composer";
import { defaultModels } from "@samyakbhuta/ui-components/ai-composer";
import type {} from "@samyakbhuta/ui-components/react";

export function Composer({ onSend }: { onSend: (text: string) => void }) {
  return (
    <ai-composer
      attachments
      models={defaultModels}
      default-model="sonnet-5.5"
      onpromptsubmit={(event) => onSend(event.detail.value.text)}
    />
  );
}
```

React 18 doesn't set properties or listen to custom events. There, set them through a ref:

```tsx
const ref = useRef<HTMLElementTagNameMap["ai-composer"]>(null);
useEffect(() => {
  const composer = ref.current!;
  composer.models = defaultModels;
  const send = (event: CustomEvent<{ value: { text: string } }>) => onSend(event.detail.value.text);
  composer.addEventListener("promptsubmit", send);
  return () => composer.removeEventListener("promptsubmit", send);
}, [onSend]);
```

### Vue

Tell Vue that tags starting with `ai-` and `ui-` are custom elements, in `vite.config.ts`:

```ts
import vue from "@vitejs/plugin-vue";

export default {
  plugins: [vue({ template: { compilerOptions: { isCustomElement: (tag: string) => tag.startsWith("ai-") || tag.startsWith("ui-") } } })],
};
```

Vue sets a binding as a property when the element has one, and `@` listens to custom events. With `import type {} from "@samyakbhuta/ui-components/vue"`, vue-tsc and the Vue extension check both, including `$event.detail`:

```vue
<ai-composer attachments :models="models" @promptsubmit="send($event.detail.value)" />
```

### Svelte

Svelte 5 sets properties on custom elements and listens to any event. With `import type {} from "@samyakbhuta/ui-components/svelte"`, svelte-check and the Svelte extension check them:

```svelte
<ai-composer attachments {models} onpromptsubmit={(event) => send(event.detail.value)}></ai-composer>
```

### Angular

Add `CUSTOM_ELEMENTS_SCHEMA` to the component that uses them, then bind properties with `[]` and events with `()`:

```html
<ai-composer attachments [models]="models" (promptsubmit)="send($event.detail.value)"></ai-composer>
```

## Server-side rendering

Importing the package on a server is safe: with no DOM there, the import registers nothing and touches nothing. That means you can import it in shared code in Next.js, Nuxt, SvelteKit or Astro without special handling.

The server sends the tags in its HTML as they are, and they come alive once the browser loads the script. Anything you set from script (lists like `models`, event listeners) belongs in client-side code: `useEffect`, `onMounted`, `onMount`, or a `<script>` tag in Astro.

If you copied the source instead of installing the package, the same holds, as long as you copied `styles.ts` with it.

## Styling to match your app

- **Your CSS wins.** Each component's CSS sits in its own cascade layer (`ai-composer`, `ai-message` and so on), so any rule of yours that isn't in a layer overrides it, whatever its specificity.
- **Theme with custom properties first.** Set them on the component, or once on an element around it, and every one inside takes them. For example:

  ```css
  /* Every composer on the page. */
  :root {
    --ai-composer-accent: #6d28d9;
    --ai-composer-accent-text: white;
  }

  /* One chat, and the parts inside it. */
  ai-chat.support {
    --ai-composer-radius: 0.5rem;
    --ai-message-bubble: #ede9fe;
  }
  ```

  Each README lists its properties, and `data-part` attributes for anything deeper. Before 0.1.0-beta.5, the properties only worked set on the component itself, like `ai-composer { … }`.
- **ui-sdk's tokens:** if your app already sets ui-sdk's `--ui-*` tokens, like `--ui-primary` or `--ui-border`, the components take their colours from them. A component's own `--ai-*` property still wins, and with neither set it uses your browser's colours, as before. See [Themes](#themes) for which token each kind of property reads.
- **Fonts:** they come from your page.
- **Colours:** they follow your page's `color-scheme`.

### Themes

Three themes come with the package, each a whole look in one stylesheet. Try them at https://uicomponents.samyak.net/themes.html. To make your own, or change one of these, see [Creating your own theme](creating-a-theme.md).

| Theme | What it looks like |
| --- | --- |
| `studio.css` | A calm stone background, an ultramarine accent, soft layered shadows and a frosted message box floating over the conversation. |
| `terminal.css` | One monospace face, hard edges, borders instead of shadows, an amber accent, your messages as `›` commands and a block cursor while a reply streams. |
| `paper.css` | Serif replies at a reading size, your messages as an italic note, ink on white and a deep green accent. |
| `comic.css` | A comic strip in four inks: messages in speech balloons with tails, yours yellow, thinking in a thought balloon, tool calls as caption boxes, cards as inked panels and a magenta accent. |

Import one after the components:

```js
import "@samyakbhuta/ui-components";
import "@samyakbhuta/ui-components/themes/studio.css";
```

Or link it: `<link rel="stylesheet" href="node_modules/@samyakbhuta/ui-components/dist/themes/studio.css">`.

- **It's only tokens.** Each theme sets ui-sdk's `--ui-*` tokens on `:root`, then styles the chat from them, so ui-sdk's own components on the page match too. To change one colour, set its token after the theme, like `:root { --ui-primary: #6d28d9; }`.
- **Light and dark** follow your page's `color-scheme`, set on `:root`: `:root { color-scheme: light dark; }` follows the device. Set it on `:root` rather than `body`, since builds that rewrite `light-dark()`, like Vite's, work out the theme's colours there.
- **Your page's background:** the message box fades the conversation into `--ui-background`, so give the page that background: `body { background: var(--ui-background); }`. A theme can draw more than a colour there, like Comic's dots, in `--ui-page-background`: `body { background: var(--ui-page-background, var(--ui-background)); }` shows it, and stays plain with the other themes.
- **Fonts aren't included.** Studio and Paper name Instrument Sans, Paper sets replies in Newsreader, Comic uses Shantell Sans, and Terminal and all code use JetBrains Mono, each falling back to your system's. To get them, load them yourself, for example from Fontsource: `npm install @fontsource-variable/instrument-sans @fontsource-variable/newsreader @fontsource-variable/jetbrains-mono @fontsource-variable/shantell-sans`, then import each.
- **Motion** turns off with reduced motion.
- Besides ui-sdk's own tokens, the themes add a few: `--ui-surface` (cards and the message box), `--ui-accent-soft` (your messages), `--ui-font-reading` (replies), `--ui-success`, `--ui-info` and `--ui-warning`, `--ui-shadow-raised`, `--ui-blur` and, in Comic, `--ui-page-background`.

Without a theme, each kind of `--ai-*` property falls back to one token:

| Properties ending in | Read |
| --- | --- |
| `-muted` | `--ui-muted-foreground` |
| `-border` | `--ui-border` (the composer's border, `--ui-input`) |
| `-accent`, `-accent-text` | `--ui-primary`, `--ui-primary-foreground` |
| `-hover`, `-soft`, `--ai-message-code-background` | `--ui-muted` |
| `-background` of a card (approval, plan, tool call) | `--ui-surface`, then `--ui-muted` |
| `--ai-composer-background` | `--ui-surface`, then `--ui-background` |
| Menus, dialogs, the sources' preview, fields, plain buttons and Jump to latest, which have no property of their own | `--ui-surface`, then `--ui-background` |
| `--ai-message-bubble`, `--ai-sources-number-background` | `--ui-accent-soft`, then `--ui-muted` |
| `-error`, `-denied`, `-rejected`, `-recording` | `--ui-destructive` |
| `-allowed`, `-accepted`, `-done` | `--ui-success` |
| `-waiting`, `-status`, `-info`, `-link` | `--ui-info` |
| `-warning` | `--ui-warning` |
| `--ai-thinking-color`, `--ai-tool-call-color`; their `-highlight` | `--ui-muted-foreground`; `--ui-foreground` |

`<uc-data-table>`, `<uc-form>`, `<uc-settings>`, `<uc-daily-bars>` and `<uc-limit-bar>` follow the same rules with `--uc-*` properties, plus `-selected` and `-mark` (`--ui-accent-soft`), `-control` (`--ui-input`), `--uc-form-border` (`--ui-input`), `--uc-form-error` and `--uc-settings-destructive` (`--ui-destructive`), `--uc-settings-control` (`--ui-muted-foreground`), `-fill` (`--ui-primary`), and `--uc-daily-bars-reference` and `--uc-limit-bar-mark` (`--ui-foreground`). Each README lists them.

## Words and languages

Every built-in word can be replaced through each component's `strings` property, for translation or your own tone:

```ts
composer.strings = { send: "Envoyer", attach: "Joindre des fichiers" };
```

Right-to-left layouts follow `dir="rtl"`.

## Security

- `<ai-message>` renders model output with its own Markdown renderer, which builds elements one by one and never parses the text as HTML. HTML in a reply shows as text, and links keep only `http`, `https` and `mailto` addresses.
- Don't put model output into `innerHTML` anywhere else in your app; set `message.text` instead.
- If you plug in your own `highlighter`, have it return DOM nodes. If your highlighter library produces an HTML string, sanitize it first.
- `persist` and `chat-store.ts` keep drafts and chats in the browser's `localStorage`. Don't use them for anything that shouldn't stay on a shared computer.

## AI agents

The controls are ui-sdk parts, so ui-sdk's agent bridge can read and use them:

```ts
import { createAgent } from "@ui-sdk/web/agent";

const agent = createAgent();
await agent.act({
  steps: [
    { ref: "Prompt", action: "setValue", args: ["Summarize this page"] },
    { ref: "Send message", action: "press" },
  ],
});
```

See ui-sdk's agent docs in `node_modules/@ui-sdk/web/docs/agents.md`, including how to register these as WebMCP tools.

## Bringing the tests along

If you copied the source, each folder's `*.test.ts` runs in Vitest with jsdom. To run them in your app:

1. Copy `src/test/setup.ts`, which stubs a few browser APIs jsdom lacks.
2. Use a `vitest.config.ts` like this repo's.
3. Install the test tools:

```bash
npm install --save-dev vitest jsdom @testing-library/dom @testing-library/user-event
```

The browser tests in `e2e/` test this repo's pages, so use them as examples for your own rather than copying them as they are.

## Keeping up to date

The package follows semantic versioning, with a [changelog](https://github.com/samyakbhuta/ui-components/blob/main/packages/ui-components/CHANGELOG.md). While it's in beta (`0.1.0-beta.x`), any release can change the API, so pin an exact version and read the changelog before you upgrade.

## Option 2: copy the source instead

If you'd rather own the code, copy the component folders from `packages/ui-components/src/` into your app, along with `packages/ui-components/src/styles.ts`, which they all import. Then:

- Install ui-sdk as above.
- Your bundler has to handle TypeScript and `?inline` CSS imports. Vite does both; other bundlers need loaders for them.
- Your `tsconfig.json` needs `"moduleResolution": "bundler"` and `"allowImportingTsExtensions": true`, since the files import each other with `.ts` extensions, plus `"types": ["vite/client"]` for the CSS imports.

Copied code doesn't update itself. When this repo changes, compare the folders and copy them again.

## Troubleshooting

| What you see | Why, and the fix |
| --- | --- |
| The tag renders nothing | The component was never imported. Import it once in your entry. |
| It looks unstyled | It's inside a shadow root, where page styles don't reach. Add the component's stylesheet there, like `@samyakbhuta/ui-components/ai-composer.css`. |
| It stays light in dark mode | Add `color-scheme: light dark` to `:root`. |
| `HTMLElement is not defined` on a server | Only with copied source: copy `styles.ts` with the components, which makes importing on a server safe. See [Server-side rendering](#server-side-rendering). |
| TypeScript doesn't know `<ai-composer>` in JSX or a template | Add `import type {} from "@samyakbhuta/ui-components/react"` (or `/vue`, `/svelte`) once. See [Types for JSX and templates](#types-for-jsx-and-templates). |
| TypeScript: "An import path can only end with a '.ts' extension…" | Only with copied source. Turn on `allowImportingTsExtensions` with `moduleResolution: "bundler"`. |
| Vue warns "Failed to resolve component: ai-composer" | Add `isCustomElement` for `ai-` and `ui-` tags. |
| A list like `models` does nothing | It was passed as an attribute. Set it as a property (see your framework's section). |
| Your styles don't apply | Check whether your rule sits inside an `@layer` declared after the component's; unlayered rules always win. |
