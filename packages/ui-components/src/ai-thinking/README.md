# `<ai-thinking>`

Shows that an AI is working: shimmering "Thinking…" text, an optional timer, and optional reasoning that opens from the summary. When it's done, it stays as a short summary like "Thought for 12s".

It sits in the conversation, where the answer is about to appear. It works on its own, or next to [`<ai-composer>`](../ai-composer/README.md).

It's built as a ui-sdk primitive, `thinking` (in `thinking.ts`), rendered as custom elements with ui-sdk's `createParts`, and the reasoning opens from ui-sdk's Collapsible. So its changes carry a reason and a source like ui-sdk's own, and AI agents can open the reasoning.

Live examples: run `npm run dev` and open [`/experiments/ai-composer.html#thinking`](../../../../experiments/ai-composer.html).

## Quick start

```ts
import "@samyakbhuta/ui-components/ai-thinking"; // registers <ai-thinking> and loads its CSS
```

```html
<ai-thinking timer></ai-thinking>
```

```ts
const thinking = document.querySelector("ai-thinking")!;
thinking.label = "Searching files…"; // change the text as the work moves on
thinking.api.done(); // "Thought for 4s"
```

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `status` | `thinking` | `thinking` shimmers; `done` stops and shows the summary. Setting it doesn't fire `statuschange`. |
| `default-status` | `thinking` | The status it starts with, read once. |
| `label` | `Thinking…` | The text while thinking, like `Searching files…`. Change it as often as you like. |
| `timer` | off | Counts the seconds while thinking, and ends with "Thought for Ns" in place of "Thought". |
| `duration` | none | Seconds to show in a done summary instead of the time measured, for showing a saved conversation again: `<ai-thinking status="done" timer duration="12">`. A summary shown this way isn't announced. |
| `open` | off | Whether the reasoning is open. Setting it doesn't fire `openchange`. |
| `default-open` | off | Whether the reasoning starts open, read once. |

## Properties

| Property | What it holds |
| --- | --- |
| `status`, `label`, `timer`, `duration`, `open` | The same as the attributes. Like ui-sdk's options, `label` and `duration` read back `undefined` when they aren't set. |
| `reasoning` | The model's reasoning, as text, never HTML. Set it again as more streams in: `thinking.reasoning = (thinking.reasoning ?? "") + more`. When there is reasoning, the summary becomes a button that opens it. Text written inside the element is the starting reasoning. It reads back `undefined` when there is none. |
| `strings` | Words to replace; see below. |

## Methods

Its methods are on `api`, like ui-sdk's elements:

| Method | What it does |
| --- | --- |
| `api.done()` | Stops thinking, and fires `statuschange`. Setting `status = "done"` does the same without the event. |
| `api.restart()` | Starts thinking again from zero. |
| `api.getElapsed()` | Milliseconds spent thinking so far, or in all once done. |
| `api.setOpen(open)` | Opens or closes the reasoning, and fires `openchange`. Returns `false` when a listener cancelled it. |

## Events

Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

| Event | `detail` | When |
| --- | --- | --- |
| `statuschange` | `{ value, reason, source }` | `api.done()` or `api.restart()` changed the status. `value` is `"thinking"` or `"done"`, and `reason` is `"imperative"`. Setting `status` fires nothing. |
| `openchange` | `{ value, reason, source }` | The reasoning opened or closed. `reason` is `"trigger-press"` (the summary), `"find-in-page"` (the browser's find opened it) or `"imperative"` (`api.setOpen()`). `preventDefault()` keeps it as it was. |

## Translation

```ts
thinking.strings = {
  thinking: "Réflexion…",
  done: "Réflexion terminée",
  thoughtFor: (duration) => `A réfléchi ${duration}`,
  duration: (seconds) => `${seconds} s`,
  startAnnouncement: "Réflexion en cours",
};
```

| Key | Default |
| --- | --- |
| `thinking` | `Thinking…` |
| `done` | `Thought`: the summary without `timer` |
| `thoughtFor(duration)` | `Thought for ${duration}`: the summary with `timer` |
| `duration(seconds)` | `12s`, or `1m 5s` from a minute |
| `startAnnouncement` | `Thinking`: what screen readers hear when it starts |

## Styling

The CSS sits in the `ai-thinking` cascade layer, so your unlayered rules win over it.

Set its custom properties on `ai-thinking` itself, or once on an element around it, like `ai-chat` or `:root`, and every `<ai-thinking>` inside takes them.

| Custom property | Default | What it changes |
| --- | --- | --- |
| `--ai-thinking-color` | a mix of `CanvasText` and `Canvas` | The text color. It's readable on its own; the sweep only adds a darker or brighter band. |
| `--ai-thinking-highlight` | `CanvasText` | The color of the band that sweeps across. |
| `--ai-thinking-duration` | `2s` | How long one sweep takes. |
| `--ai-thinking-band` | `20%` | How wide the band is. |

Parts: `[data-part="summary"]` (the label and the time), `label`, `time`, `details` (the Collapsible, there when there's reasoning), `toggle` (the button around the summary that opens it), `arrow` (its disclosure arrow, an `svg` that turns when open) and `reasoning` (the Collapsible's panel). The label has `data-shimmer` while shimmering, and the element has `data-thinking` or `data-done`, and `data-open` while the reasoning is open.

## Accessibility

- Screen readers hear "Thinking" once at the start, and the summary ("Thought for 4s") once at the end, through ui-sdk's shared polite live region. Label changes during the work aren't announced, so people don't hear a running commentary.
- Mark the conversation `aria-busy="true"` while the reply comes in, and remove it after.
- The reasoning opens from ui-sdk's Collapsible: the summary is a button with `aria-expanded`, pointing at the reasoning it shows. Closed, the reasoning stays findable with the browser's find in page, which opens it.
- AI agents see the summary as a Collapsible named by its words, like "Thinking…", and can open it. The indicator itself has nothing for them to do, so it stays out of their view.
- With **Reduce motion** turned on, the moving band becomes a slow color change.
- In Windows high contrast mode, the text is shown plain.
- The timer is hidden from screen readers while it counts, so it isn't read out every second.

## Files

- `thinking.ts`: the primitive: its options, state, `api` and slots.
- `ai-thinking.ts`: the elements, rendered from the primitive.
- `ai-thinking.css`: its styles.
- `ai-thinking.test.ts`: tests for the shimmer, the timer, reasoning (opening, cancelling, text only), announcements, translation, what each change reports, agent use, and the primitive on a server.
