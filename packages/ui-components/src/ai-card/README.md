# `<ai-card>`

A status card for something the model set up or looked up: a reminder, an automation, a bill, a digest. It has a heading, a status badge with a tone, a few `label: value` rows, up to three buttons and, folded away, technical details like an error code.

It's built as a ui-sdk primitive, `card` (in `card.ts`), rendered as custom elements with ui-sdk's `createParts`. So it reports what happens like ui-sdk's own components do, with a reason and a source.

The card doesn't change by itself. A press fires `cardaction`; your app does the work (pauses the reminder) and sets the new status. That way the card shows what's true, not what the model guessed.

```ts
import "@samyakbhuta/ui-components/ai-card"; // registers <ai-card>, and loads its CSS
```

```html
<ai-card heading="Water the plants" status="On" tone="good"></ai-card>
```

```ts
const card = document.querySelector("ai-card")!;
card.facts = [
  { label: "When", value: "Every day at 6:00 PM" },
  { label: "Next", value: "Today, 6:00 PM" },
  { label: "Until", value: "You tap Done" },
];
card.actions = [
  { value: "pause", label: "Pause" },
  { value: "stop", label: "Stop", confirm: "Stops this reminder" },
  { value: "change", label: "Change" },
];
card.addEventListener("cardaction", async (event) => {
  if (event.detail.value === "pause") {
    await reminders.pause("water");
    card.status = "Paused";
    card.tone = "paused";
    card.actions = [{ value: "resume", label: "Resume", primary: true }];
  }
});
```

For several cards in short, like "Your reminders · 3", use [`<ai-card-list>`](../ai-card-list/README.md). In [`<ai-chat>`](../ai-chat/README.md), a model yields `{ type: "card", … }`. See [In a chat](#in-a-chat).

## How it looks and behaves

- **The status** shows as a badge, coloured by its tone: `neutral` (the default), `good`, `paused`, `warning` or `error`. Without `status`, there's no badge. A `warning` or `error` card also tints its border.
- **Facts** show as two columns, labels then values.
- **Actions** are up to three ui-sdk Buttons; more are left out. The first one marked `primary` is solid. Each fires `cardaction`. An action with `confirm`, like Delete, asks the person before an AI agent may press it.
- **Details** fold under a Details button (ui-sdk's Collapsible), closed until opened, in a monospace font.
- **`compact`** tightens the padding, for cards among others in a panel.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `heading` | none | What it's about, like "Water the plants". The card is named by it. |
| `status` | none | The status word in the badge, like "On", "Paused" or "Stopped". |
| `tone` | `neutral` | `neutral`, `good`, `paused`, `warning` or `error`: the badge's colour, and for `warning` and `error`, a word screen readers hear. |
| `text` | none | A line under the heading. |
| `details` | none | Technical text, like an error code or an id, folded under Details. |
| `compact` | off | Tighter padding, for a card among others. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `heading`, `status`, `tone`, `text`, `details`, `compact` | | The same as the attributes. |
| `facts` | `{ label, value }[]` | The rows, in order. |
| `actions` | `{ value, label, primary?, disabled?, confirm? }[]` | Up to three buttons, in order. Set it again to change them, like Pause turning into Resume. `confirm` is the sentence the person is asked before an agent presses that button. |
| `strings` | `Partial<CardStrings>` | Words to replace; see below. |

## Methods

| Method | What it does |
| --- | --- |
| `api.act(value)` | Presses the action with that value, as a click does, and fires `cardaction`. Returns `false` for a disabled or unknown action, or when a listener cancelled it. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `cardaction` | `{ value, reason, source }` | A button was pressed (`reason` is `"press"`), or `api.act()` was called (`"imperative"`). `value` is the action's `value`, and `source` says how: `"mouse"`, `"keyboard"`, `"agent"` and so on. Cancelable. |

Like ui-sdk's change events, it doesn't bubble: listen on the element, or on an element around it with `{ capture: true }`. `<ai-chat>` passes it on from its cards, so there you listen on the chat.

## In a chat

A model yields a card and carries on; it doesn't wait for a press:

```ts
chat.model = async function* () {
  const reminder = await reminders.create({ title: "Water the plants", every: "day", at: "18:00" });
  yield "Done. I'll remind you every evening.";
  yield {
    type: "card",
    id: reminder.id, // names it in cardaction and updateCard()
    heading: reminder.title,
    status: "On",
    tone: "good",
    facts: [
      { label: "When", value: "Every day at 6:00 PM" },
      { label: "Next", value: "Today, 6:00 PM" },
    ],
    actions: [
      { value: "pause", label: "Pause" },
      { value: "stop", label: "Stop", confirm: "Stops this reminder" },
    ],
  };
};

chat.addEventListener("cardaction", async (event) => {
  const { card, value } = event.detail; // card is the card's id
  if (value === "pause") {
    await reminders.pause(card);
    chat.updateCard(card, { status: "Paused", tone: "paused", actions: [{ value: "resume", label: "Resume", primary: true }] });
  }
});
```

- The card shows under the reply's text. The reply carries on streaming after it.
- `chat.updateCard(id, changes)` changes it in place, so focus stays where it was, and fires `chatchange` with the reason `"card"`, so save it as you save the chat.
- `messages` saves the card, in the message's `cards`, and a saved chat shows it again.

## Translation

| String | Default |
| --- | --- |
| `details` | `Details`: the button that shows the details |
| `tone(tone)` | `Needs attention` for `warning`, `Failed` for `error`, and nothing for the others: read after the status, since colour alone tells nothing. It's left out when the status already says the same. |

In `<ai-chat>`, set them as `chat.strings = { card: { … } }`.

## Safety

The heading, status, text, facts, labels and details are set as text, never parsed as HTML.

## Accessibility

- The card is a group named by its heading.
- The status is read as its word, then the tone's word where it adds something: "Stopped, Needs attention".
- The facts are a list, each row read as its label then its value.
- Buttons are ui-sdk Buttons, so agents can press them through ui-sdk's agent bridge. An action with `confirm` carries `data-agent-confirm`, so the bridge asks the person first.
- Details is a ui-sdk Collapsible, so its button says whether it's expanded.
- A changed card keeps its buttons where it can, so focus stays on the one pressed.

## Styling

The CSS sits in the `ai-card` cascade layer.

Set its custom properties on `ai-card` itself, or once on an element around it, like `ai-chat` or `:root`.

**Custom properties:**
- `--ai-card-good`, `--ai-card-warning`, `--ai-card-error`: each tone's colour
- `--ai-card-muted`: labels, the text line and `neutral` and `paused` badges
- `--ai-card-border`, `--ai-card-background`
- `--ai-card-accent`: the primary action and focus rings
- `--ai-card-accent-text`
- `--ai-card-radius`

**Parts:** each carries ui-sdk's `data-slot`: `card` on the element, and `card-header`, `card-heading`, `card-status` (with `data-tone`), `card-tone`, `card-text`, `card-facts`, `card-fact`, `card-fact-label`, `card-fact-value`, `card-actions`, `card-details` and `card-details-text`. Each action is a `ui-button` with `data-value`, and `data-primary` on the main one. `ai-card[data-tone="warning"]` and `ai-card[data-compact]` style by state.

## Tests

`ai-card.test.ts` covers:
- the group, its status, its facts as a list, and text as text;
- the tone's word, and leaving it out when the status says it;
- up to three actions, the primary one, presses and `api.act()`;
- disabled actions, and keeping the buttons when the card changes;
- the folded details;
- agent use, including an action that asks the person first;
- `compact`, and the primitive on a server with its parts coming and going.

The browser tests in `e2e/card.spec.ts` cover the docs page demo, a card in the chat whose buttons update it, contrast for each tone in light and dark, and phone width.
