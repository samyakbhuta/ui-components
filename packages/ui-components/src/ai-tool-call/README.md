# `<ai-tool-call>`

One step an AI agent takes, like searching the web, reading a file or running code. While it runs, a spinner and shimmering text show what it's doing. Once it's done or has failed, it stays as a one-line summary like "Read src/main.ts", which opens to show what the tool was given and what came back.

Put tool calls in an [`<ai-message>`](../ai-message/README.md)'s header, next to [`<ai-thinking>`](../ai-thinking/README.md), so the steps sit above the answer they led to. For a step taken partway through the reply, use the message's [`inserts`](../ai-message/README.md#between-the-words) instead, so it sits between the words. [`<ai-chat>`](../ai-chat/README.md) does both for you.

It's built as a ui-sdk primitive, `tool-call` (in `tool-call.ts`), rendered as custom elements with ui-sdk's `createParts`, and the details open from ui-sdk's Collapsible. So its changes carry a reason and a source like ui-sdk's own, and AI agents can open the details.

Live examples: run `npm run dev` and open [`/experiments/ai-composer.html#tools`](../../../../experiments/ai-composer.html).

## Quick start

```ts
import "@samyakbhuta/ui-components/ai-tool-call"; // registers <ai-tool-call> and loads its CSS
```

```ts
const call = document.createElement("ai-tool-call");
call.slot = "header";
call.name = "search_web";
call.label = "Searching the web…";
call.input = { query: "web components" };
reply.append(call);

const results = await searchTheWeb("web components");
call.summary = `Found ${results.length} pages`;
call.api.done(results); // or call.api.fail("The search timed out.")
```

A finished call, for showing a saved conversation again, needs no script. Text written inside it is its result:

```html
<ai-message>
  <ai-tool-call slot="header" name="read_file" status="done" summary="Read src/main.ts">42 lines</ai-tool-call>
  The file sets up the router and mounts the app.
</ai-message>
```

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `name` | none | The tool's name, like `search_web`. Used in the default summaries: "Running search_web…", "Ran search_web", "search_web failed". |
| `label` | `Running <name>…` | The text while it runs, like "Searching the web…". |
| `summary` | `Ran <name>` | The text once it's done, like "Found 4 pages". |
| `status` | `running` | `running`, `done` or `error`. Setting it doesn't fire `statuschange`. |
| `default-status` | `running` | The status it starts with, read once. |
| `open` | off | Whether the input and result are showing. Setting it doesn't fire `openchange`. |
| `default-open` | off | Whether they start showing, read once. |

## Properties

| Property | What it holds |
| --- | --- |
| `name`, `label`, `summary`, `status`, `open` | The same as the attributes. Like ui-sdk's options, `name`, `label` and `summary` read back `undefined` when they aren't set. |
| `input` | What the tool was called with. Strings show as they are; anything else shows as indented JSON. |
| `output` | What the tool returned, shown the same way once it's done. Text written inside the element is the starting output. Setting it fires nothing. |
| `error` | Why it failed, shown in place of the output when `status` is `error`. Setting it fires nothing. |
| `strings` | Words to replace; see below. |

## Methods

Its methods are on `api`, like ui-sdk's elements:

| Method | What it does |
| --- | --- |
| `api.done(output?)` | Marks it done, with what it returned, and fires `statuschange`. Called again, it only updates the result. |
| `api.fail(error?)` | Marks it failed, with why, and fires `statuschange`. |
| `api.setOpen(open)` | Shows or hides the input and result, and fires `openchange`. Returns `false` when a listener cancelled it. |

A saved call can be shown again without events by setting `output` or `error`, then `status`.

## Events

Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

| Event | `detail` | When |
| --- | --- | --- |
| `statuschange` | `{ value, reason, source }` | `api.done()` or `api.fail()` changed the status. `value` is `"done"` or `"error"`, and `reason` is `"imperative"`. Setting `status` fires nothing. |
| `openchange` | `{ value, reason, source }` | The details opened or closed. `reason` is `"trigger-press"` (the summary), `"find-in-page"` (the browser's find opened them) or `"imperative"` (`api.setOpen()`). `preventDefault()` keeps them as they were. |

Input, output and errors are always shown as text, never as HTML, so a tool result can't run script on the page.

## Translation

```ts
call.strings = {
  running: (name) => `${name} en cours…`,
  done: (name) => `${name} terminé`,
  failed: (name) => `${name} a échoué`,
  input: "Entrée",
  output: "Résultat",
  error: "Erreur",
};
```

| Key | Default |
| --- | --- |
| `running(name)` | `Running ${name}…` |
| `done(name)` | `Ran ${name}` |
| `failed(name)` | `${name} failed` |
| `input`, `output`, `error` | `Input`, `Result`, `Error`: the headings in the panel, and the names of their boxes |

## Styling

The CSS sits in the `ai-tool-call` cascade layer, so your unlayered rules win over it.

Set its custom properties on `ai-tool-call` itself, or once on an element around it, like `ai-chat` or `:root`, and every `<ai-tool-call>` inside takes them.

| Custom property | Default | What it changes |
| --- | --- | --- |
| `--ai-tool-call-color` | a mix of `CanvasText` and `Canvas` | The summary's text colour. |
| `--ai-tool-call-highlight` | `CanvasText` | The shimmer's band and the spinner. |
| `--ai-tool-call-done` | green, 3:1 or more in light and dark | The tick once it's done. |
| `--ai-tool-call-error` | red, 3:1 or more in light and dark | The cross and the error box's border. |
| `--ai-tool-call-border` | a mix of `CanvasText` and `Canvas` | The boxes' borders. |
| `--ai-tool-call-background` | a mix of `CanvasText` and `Canvas` | The boxes' background. |
| `--ai-tool-call-max-height` | `16rem` | How tall a box gets before it scrolls. |

Parts: `[data-part="summary"]` (the icon and the label), `icon`, `label`, `details` (the Collapsible, there once there's something to show), `toggle` (the button around the summary that opens it), `arrow` (its disclosure arrow, an `svg` that turns when open), `panel` (the Collapsible's panel), `section-label`, and the boxes `input`, `output` and `error`. The label has `data-shimmer` while it runs, and the element has `data-running`, `data-done` or `data-error`, and `data-open` while the details show.

## Accessibility

- Screen readers hear what it's doing once when it starts, and the summary once when it ends, through ui-sdk's shared polite live region. A call shown done from the start isn't announced.
- While it runs, the element is `aria-busy`.
- Once there's something to show, the summary is ui-sdk's Collapsible: a button with `aria-expanded`, named by its words alone, pointing at the details it shows. It stays open, and keeps focus, as the call updates, even inside a box. Closed, the details stay findable with the browser's find in page, which opens them.
- AI agents see the summary as a Collapsible named by its words, like "Read src/main.ts", and can open it. The step itself has nothing for them to do, so it stays out of their view.
- Each box is named ("Input", "Result" or "Error") and can be focused, so a long result scrolls from the keyboard.
- Done and failed aren't shown by colour alone: there's a tick or a cross, and the summary says so.
- With **Reduce motion** turned on, the spinner stops and the text doesn't sweep. In Windows high contrast mode, the text and icons use system colours.

## Files

- `tool-call.ts`: the primitive: its options, state, `api` and slots.
- `ai-tool-call.ts`: the elements, rendered from the primitive.
- `ai-tool-call.css`: its styles.
- `ai-tool-call.test.ts`: tests for each status and what it reports, announcements, the input and output in the Collapsible, focus as it updates, cancelling, unsafe text, translation, agent use, and the primitive on a server.
