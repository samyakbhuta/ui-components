# `<ai-reminders>`

A Reminders button for an app's header, and the panel it opens. The button is a bell with a label, and a count of the things that need the person, like a reminder that didn't go out or a question waiting for a tap. The panel lists the app's reminders in sections, such as **Needs you**, **Coming up**, **Paused** and **Recently done**, each item a compact [`<ai-card>`](../ai-card/README.md).

The panel is ui-sdk's Drawer. On a wide screen it comes from the end side and leaves the page usable, so people can keep it open while they chat. On a phone, a small touch screen, it comes from the bottom as a sheet that swipes away, like ui-sdk's menus and selects there. Escape and Close shut it, and focus goes back to the button.

It's built as a ui-sdk primitive, `reminders` (in `reminders.ts`), rendered as custom elements with ui-sdk's `createParts`. So it reports what happens like ui-sdk's own components do, with a reason and a source.

The panel fetches nothing and changes nothing by itself. Your app fills it, handles each press, and sets the new data, so it shows what's true.

```ts
import "@samyakbhuta/ui-components/ai-reminders"; // registers <ai-reminders> and <ai-card>, and loads their CSS
```

```html
<header>
  <h1>Voilà</h1>
  <ai-reminders askable></ai-reminders>
</header>
```

```ts
const panel = document.querySelector("ai-reminders")!;

async function load() {
  panel.loading = true;
  const runs = await dormouse.listRuns();
  panel.needsYou = runs.filter((run) => run.needsAttention).length;
  panel.sections = [
    { id: "needs-you", heading: "Needs you", items: runs.filter((run) => run.needsAttention).map(toItem) },
    { id: "coming-up", heading: "Coming up", items: runs.filter((run) => run.state === "on").map(toItem) },
    { id: "paused", heading: "Paused", items: runs.filter((run) => run.state === "paused").map(toItem) },
    { id: "done", heading: "Recently done", collapsed: true, items: runs.filter((run) => run.state === "done").map(toItem) },
  ];
  panel.loading = false;
}

const toItem = (run) => ({
  id: run.id,
  heading: run.title,
  status: run.statusWord, // "On", "Paused", "Didn't go out"
  tone: run.tone, // "good", "paused", "warning"
  text: run.when, // "Every day at 6:00 PM"
  actions: run.state === "paused" ? [{ value: "resume", label: "Resume", primary: true }] : [{ value: "pause", label: "Pause" }],
});

panel.footer = { label: "Open dormouse", href: "https://dormouse.example", newTab: true };

// Check when it opens, when the tab comes back, and every few minutes.
panel.addEventListener("openchange", (event) => event.detail.value && load());
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
setInterval(load, 5 * 60_000);

panel.addEventListener("reminderaction", async (event) => {
  const { item, action } = event.detail.value;
  await dormouse.act(item, action); // pause_run, resume_run…
  await load(); // the item changes in place, and focus stays on it
});

panel.addEventListener("reminderask", (event) => {
  chat.send(`Tell me about my reminder "${findRun(event.detail.value).title}"`);
});
```

## How it looks and behaves

- **The button** shows a bell and its label, "Reminders". With `needs-you` over 0 it adds a count in a warning-coloured bubble, and its name says it: "Reminders, 2 need you". With nothing needing the person there's no bubble.
- **Sections** show in the order given, each with its heading and how many items it holds. A section with no items is left out. Each folds from its heading (ui-sdk's Collapsible), and starts folded with `collapsed: true`. After that, folding is the person's, kept by the section's `id` while the panel lives.
- **Items** are compact `<ai-card>`s: a heading, a status badge with a tone, a line, facts, up to three buttons and folded details. Items are kept by `id`, so setting `sections` again changes an item in place, and focus stays on the button that was pressed.
- **Ask about this**, with `askable`, sits under each card as a quieter button and fires `reminderask`. Its name adds the item's heading, "Ask about this: Water the plants", so screen readers and agents can tell them apart. Leave it off one item with `noAsk: true`.
- **Messages:** `setup` shows in place of the sections, before the app is set up, like "Get reminders on your phone" with its button. `empty` shows when every section is empty; without it, "Nothing here yet."
- **Notice:** `notice` is one line at the top of the panel, under its title, like "Reminders won't reach this device." with a **Turn on** button. Unlike the messages, it doesn't replace anything: the sections, or whichever message shows, stay under it. It sits in its own row outside the scrolling body, so it stays in view on the phone sheet and at the end side. `tone: "warning"` (the default) tints it with the warning colour and shows a bell with a line through it; `neutral` is plain. Its one button is never solid, so it doesn't outweigh the cards' main buttons.
- **Loading:** while `loading` is set and there's nothing to show yet, the panel says "Checking…" in a status line. With items already shown, it keeps them and marks the body busy.
- **The footer** is a link at the foot of the panel, like "Open dormouse".

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `needs-you` | `0` | How many things need the person. Over 0, the button shows the count in a bubble and says it in its name. |
| `loading` | off | The app is fetching. The panel says so while it has nothing to show, and marks itself busy. |
| `askable` | off | Adds "Ask about this" under each item, which fires `reminderask`. |
| `side` | `auto` | Where the panel comes from: `auto` (the bottom on a small touch screen, where ui-sdk's `presentation="auto"` popups show a sheet, else the end side; picked as it opens with ui-sdk's `matchesSheet()`), `end` or `bottom`. |
| `open` | off | Whether the panel is open. Setting it doesn't fire `openchange`. |
| `default-open` | off | Whether the panel starts open. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `needsYou`, `loading`, `askable`, `side`, `open` | | The same as the attributes. |
| `sections` | `ReminderSection[]` | `{ id, heading, items, collapsed? }`, in order. Each item is `{ id, heading, status?, tone?, text?, facts?, actions?, details?, noAsk? }`, the fields of [`<ai-card>`](../ai-card/README.md#properties) with an `id`. |
| `setup` | `{ heading?, text?, actions? }` or `null` | Shown in place of the sections, before the app is set up. Its buttons fire `reminderaction` with `item: null`. |
| `empty` | `{ heading?, text?, actions? }` or `null` | Shown when every section is empty. |
| `notice` | `{ text, tone?, action? }` or `null` | A line at the top of the panel, above the sections. `tone` is `warning` (the default) or `neutral`; `action` is one button, `{ value, label, disabled?, confirm? }`, which fires `reminderaction` with `item: null`. Without `text`, nothing shows. |
| `footer` | `{ label, href, newTab? }` or `null` | The link at the foot of the panel. Only safe addresses are kept. |
| `strings` | `Partial<ReminderStrings>` | Words to replace; see below. |

## Methods

| Method | What it does |
| --- | --- |
| `api.setOpen(open)` | Opens or closes the panel, and fires `openchange`. Returns `false` when a listener cancelled it. |
| `api.act(item, action)` | Presses an item's action, or a message's or the notice's with `item` `null`, as a click does, and fires `reminderaction`. Returns `false` for a disabled or unknown action, or when a listener cancelled it. |
| `api.ask(item)` | Presses "Ask about this" on an item, and fires `reminderask`. |
| `api.setCollapsed(section, collapsed)` | Folds or unfolds a section, and fires `collapsedchange`. |
| `api.getCollapsed()` | The `id`s of the folded sections. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `openchange` | `{ value, reason, source }` | The panel opens or closes. `reason` is the drawer's, like `trigger-press`, `close-press`, `escape-key` or `swipe`. A good time to fetch. Cancelable. |
| `reminderaction` | `{ value: { item, action }, reason, source }` | A card's button was pressed: `item` is its `id`, and `action` the button's `value`. A message's or the notice's button gives `item: null`. Cancelable. |
| `reminderask` | `{ value, reason, source }` | "Ask about this" was pressed on the item with this `id`. Cancelable. |
| `collapsedchange` | `{ value, reason, source }` | A section was folded or unfolded. `value` is the `id`s of the folded ones. Cancelable. |

Like ui-sdk's change events, they don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

## Translation

| String | Default |
| --- | --- |
| `label` | `Reminders`: the button's label and the panel's title |
| `needsYou(count)` | `2 need you`, `1 needs you`: added to the button's name |
| `close` | `Close` |
| `loading` | `Checking…` |
| `empty` | `Nothing here yet.` |
| `ask` | `Ask about this` |
| `newTab` | `(opens in a new tab)`: added to the footer link's name |
| `card` | `{}`: the cards' own strings, like `details` |

## Safety

Headings, statuses, text, facts, labels and details are set as text, never parsed as HTML. The footer link keeps only `http:`, `https:`, `mailto:`, relative addresses and `#…`.

## Accessibility

- The button is ui-sdk's Drawer trigger, so it says it opens a dialog. Its name includes the count; the bubble itself is hidden from screen readers so it isn't read twice.
- The panel is named by its title. As a bottom sheet it's modal; at the end side the page behind stays usable.
- Each section heading is a level 3 heading holding its fold button, which says whether it's expanded. Each item is a card, a group named by its heading. They aren't a list on purpose: ui-sdk's agent bridge reads a list item's whole text as the context of each button in it, so Pause in one card would match every other button there.
- "Checking…" is a status line, so screen readers hear it.
- The notice's text is a status line too, so screen readers hear it politely when it appears or changes while the panel is open. Its button isn't part of what's read. The bell icon is hidden from screen readers; the text says what's wrong.
- Cards and buttons are ui-sdk parts, so agents can open the panel, fold sections and press buttons through ui-sdk's agent bridge. An action with `confirm` carries `data-agent-confirm`, so the bridge asks the person first.

## Styling

The CSS sits in the `ai-reminders` cascade layer. The cards keep their own custom properties, listed in [`<ai-card>`'s styling](../ai-card/README.md#styling).

Set its custom properties on `ai-reminders` itself, or once on an element around it, like `:root`.

**Custom properties:**
- `--ai-reminders-background`, `--ai-reminders-border`: the button and the panel
- `--ai-reminders-muted`: section headings, messages and Ask about this
- `--ai-reminders-hover`
- `--ai-reminders-accent`, `--ai-reminders-accent-text`: a message's primary button and focus rings
- `--ai-reminders-count`, `--ai-reminders-count-text`: the bubble
- `--ai-reminders-warning`: a warning notice's icon and tint, `--ui-warning` by default
- `--ai-reminders-notice-background`: a warning notice's background, by default 12% of the warning colour over the panel
- `--ai-reminders-backdrop`: behind the bottom sheet
- `--ai-reminders-width`: the panel's width at the end side, `24rem` by default

**Parts:** each carries ui-sdk's `data-slot`: `reminders` on the element, `reminders-button-label`, `reminders-count`, `reminders-header`, `reminders-notice` (with `data-tone`), `reminders-notice-text`, `reminders-notice-action`, `reminders-body` (with `data-view`: `sections`, `loading`, `setup` or `empty`), `reminders-status`, `reminders-message` (with `data-kind`), `reminders-message-heading`, `reminders-message-text`, `reminders-message-actions`, `reminders-section` (with `data-collapsed`), `reminders-section-heading`, `reminders-section-label`, `reminders-section-count`, `reminders-items`, `reminders-item`, `reminders-item-ask` and `reminders-footer`. The drawer's own parts carry ui-sdk's, like `drawer-content` with `data-side`. `ai-reminders[data-needs-you]`, `[data-loading]` and `[data-open]` style by state.

## Tests

`ai-reminders.test.ts` covers:
- the button's name with and without a count, and the bubble;
- opening and closing, with `openchange`, and focus going back to the button;
- sections in order, empty ones left out, folding and `collapsed`;
- items as named cards, a press firing `reminderaction`, and an item updated in place keeping focus;
- Ask about this, and `noAsk`;
- the loading, empty and setup states, and the footer link;
- the notice above the sections, its tone, its button firing with no item, and its status line;
- agent use.

The browser tests in `e2e/reminders.spec.ts` cover the docs page demo at the end side with the page still usable, as a bottom sheet at phone width, and contrast in light and dark.
