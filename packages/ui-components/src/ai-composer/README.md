# `<ai-composer>`

The input box of an AI chat. Out of the box it's a prompt and a **Send** button. Attachments, voice input, **Mode**, **Model**, **Thinking**, `/` commands and `@` references are each turned on only when you ask for them.

It's ui-sdk's `composer` primitive (`composer.ts`) rendered as custom elements, arranging [ui-sdk](../../../../AGENTS.md) parts (Textarea, Button, Trigger Menu, File Input, Segmented Control, Select and Toggle). Their keyboard, focus and screen reader behavior comes with them, and AI agents can use every control through ui-sdk's agent bridge.

Live examples: run `npm run dev` and open [`/experiments/ai-composer.html`](../../../../experiments/ai-composer.html).

- [Quick start](#quick-start)
- [Turning features on](#turning-features-on)
- [Attributes](#attributes)
- [Properties](#properties)
- [Methods](#methods)
- [Events](#events)
- [Slots](#slots)
- [Styling](#styling)
- [Translation](#translation)
- [Keyboard](#keyboard)
- [Accessibility](#accessibility)
- [AI agents](#ai-agents)
- [Recipes](#recipes)

## Quick start

```ts
import "@samyakbhuta/ui-components/ai-composer"; // registers <ai-composer> and loads its CSS
```

```html
<ai-composer></ai-composer>
```

```ts
const composer = document.querySelector("ai-composer")!;
composer.addEventListener("promptsubmit", (event) => {
  console.log(event.detail.value.text);
});
```

When the prompt is sent, the box empties, unless a listener calls `event.preventDefault()`.

## Turning features on

Every extra is opt-in. To leave a feature out, don't add its attribute or data.

| Feature | Turn it on with |
| --- | --- |
| Attachments: the Attach button, dropping and pasting files, file chips | the `attachments` attribute |
| Voice input | the `voice` attribute |
| Mode (a segmented control) | the `modes` property |
| Model (a menu) | the `models` property |
| Thinking level (a menu) | the `thinkingLevels` property |
| `/` commands at the start of the prompt | the `commands` property |
| `@` references anywhere in the prompt | the `references` property |

```html
<ai-composer attachments voice default-mode="auto" default-model="sonnet-5.5" default-thinking="medium"></ai-composer>
```

### Where files can be dropped

With `attachments`, files dropped on the box are attached, and the box's border turns dashed while they're dragged over it. On a big page that's a small target, so `drop-target` can widen it:

| `drop-target` | Files can be dropped |
| --- | --- |
| `box` (the default) | on the box |
| a CSS selector, like `.panel` | anywhere on that element: the nearest match around the composer, else the first on the page |
| `page` | anywhere on the page |

```html
<section class="panel">
  <ai-composer attachments drop-target=".panel"></ai-composer>
</section>
```

While files are dragged over a wider area, **Drop files to attach** shows over it, in the top layer, so it covers the whole area, the box included, and the area and the composer get `data-drop-active`. It's a second ui-sdk drop zone in the composer's File Input, `[data-part="drop-overlay"]`, so ui-sdk takes the drop: dropped files go through the same `accept`, `max-files` and `max-size` checks as the Attach button, a dropped folder brings the files in it, and the zone gets ui-sdk's `data-dragging`, `data-drag-accept` and `data-drag-reject` while files are over it. With `page`, it's ui-sdk's page-wide zone (`target="document"`), which lets the pointer through, so a drop on the box is still the box's.

When areas sit inside each other, like a chat's inside a page's, the innermost takes the drop. Anything in the area that takes files itself, like another composer's box or a file input, keeps its own drops: the zone steps aside when files are dragged over it. Images or links dragged from the page aren't attached. Dropping is for a mouse or a pen; keyboard users attach with the Attach button, which is always there. [`<ai-chat>`](../ai-chat/README.md)'s `drop-target="chat"` makes the whole chat the area.

```ts
import { defaultModes, defaultModels, defaultThinkingLevels } from "@samyakbhuta/ui-components/ai-composer";

composer.modes = defaultModes; // Auto, Plan, Accept-edits
composer.models = defaultModels; // Opus 5.5, Sonnet 5.5, Haiku 5.5
composer.thinkingLevels = defaultThinkingLevels; // Off, Low, Medium, High
composer.commands = [{ value: "summarize", label: "summarize" }];
composer.references = ["README.md", "package.json"];
```

Setting a list to `[]` takes its control away again. If the browser can't recognize speech, the voice button shows greyed out, with a tooltip that says why; it stays in the tab order, marked `aria-disabled`, so the tooltip shows from the keyboard too. Use `voice="hide"` to leave it out instead.

### While voice input listens

It's plain that the microphone is on, so nobody wonders whether they're being heard:

- **The mic button turns red, with a pulsing ring, and shows a Stop square.** Pressing it again stops listening. Its tooltip says "Stop voice input". With reduced motion, the ring stays still.
- **The box's border turns red, and the empty box says "Listening… speak now".** "Listening…" also shows under the box, in red, and screen readers hear it.
- **Words show as they're heard.** They come in while someone is still speaking, and settle into the recognised phrase when they pause. Typing while listening is fine: the next words follow what's typed. Words still being heard when listening stops are kept.
- **When listening stops because something went wrong, it says why** under the box, for a few seconds, and screen readers hear it. For example, "Microphone access is blocked. Allow it in your browser's site settings, then try again." or "Didn't hear anything." It also fires `voiceerror`.

The composer has the `listening` attribute meanwhile, for your own styles.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `attachments` | off | Turns on attachments. |
| `accept` | any file | The files to accept, like an `<input type="file">`'s `accept`: `image/*,.pdf`. |
| `max-files` | no limit | The most files attached at once. |
| `max-size` | no limit | The largest file, in bytes. |
| `drop-target` | `box` | Where files can be dropped: `box`, the box itself; `page`, anywhere on the page; or a CSS selector for an area around the box, like `.panel`, where its nearest match around the composer wins, else the first on the page. See [Where files can be dropped](#where-files-can-be-dropped). |
| `voice` | off | Turns on voice input. `voice="hide"` leaves the button out where speech isn't supported, instead of greying it out. |
| `voice-lang` | the nearest `lang`, then the browser's language | The language people speak in, like `fr-FR`. |
| `listening` | set by the element | Present while voice input listens. Style it, don't set it. |
| `default-mode`, `default-model`, `default-thinking` | the first choice that isn't disabled | The choice each control starts on. |
| `model-search` | `auto` | A search field at the top of the Model menu, which matches each model's label and description. `auto` shows it past 10 models; `model-search` (or `true`) always, `false` never. See [A long model list](#a-long-model-list). |
| `label` | `Prompt` | The prompt's accessible name. It also names the group around the composer, which tells two composers apart. |
| `placeholder` | `Ask anything…` | The prompt's placeholder. |
| `hint` | depends on `submit-on` | The line under the box. `hint=""` hides it. |
| `submit-on` | `enter` | `enter`: Enter sends and Shift+Enter adds a line. `mod-enter`: Ctrl+Enter (⌘+Enter on a Mac) sends and Enter adds a line. On a touch-only device (no `any-pointer: fine`, like a phone) it's always `mod-enter`, since a touch keyboard has no Shift+Return: Return adds a line and Send sends. |
| `rows` | `1` | How many lines tall the prompt starts. It grows as people type, up to `--ai-composer-max-height`. |
| `max-length` | no limit | The most characters the prompt holds. A counter appears from 80% of the limit, and screen readers hear when it's reached. |
| `history` | off | ArrowUp on the first line of the box brings back earlier prompts; ArrowDown on the last line goes forward, and past the newest, back to what you were typing. It's ui-sdk's `createInputHistory`, so it counts the lines a long prompt wraps onto, and leaves the arrows to the `/` and `@` suggestions while they're open. Sent prompts are added to the history, up to 100, which `api.getHistory()` and `api.setHistory()` read and seed, and `persist` saves. |
| `persist` | off | Saves the draft, the choices and the history in `localStorage` under this name, like `persist="chat"`, so a reload doesn't lose them. Sending clears the saved draft. |
| `quote-style` | `card` | How `api.addQuote()` adds words quoted from the conversation: `card`, a card above the text, sent in `quotes`; or `markdown`, `> ` lines in the text. See [Quotes](#quotes). |
| `paste-as-file` | off | With `attachments`, a paste of at least this many characters becomes a text file attachment instead of filling the box. Without a number, 2,000. |
| `busy` | off | The AI is responding. Send becomes **Stop**, which fires `promptstop`, and nothing can be sent. People can keep typing. |
| `disabled` | off | Locks every control. |

Every attribute can change at any time, and what people have typed, attached and chosen is kept. The `default-*` attributes pick the starting choice when a control first appears.

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `modes`, `models`, `thinkingLevels` | `ComposerOption[]` | The choices for each control. `[]` (the default) leaves the control out. |
| `commands` | `ComposerCommands` | `/` commands, as [Trigger Menu data](../../../../node_modules/@ui-sdk/web/docs/components/trigger-menu.md#triggers-as-data). Commands can ask for `arguments` and send at once with `after: "submit"`. |
| `references` | `ComposerReferences` | `@` references: a list (strings, `{ value, label }` objects or groups), or a search function `(query, { signal }) => items`. |
| `strings` | `Partial<ComposerStrings>` | Words to replace. See [Translation](#translation). |
| `icons` | `Partial<ComposerIcons>` | SVG markup for `attach`, `voice`, `send`, `stop`, `chevron`, `file` (on an attachment that isn't an image, and over a `drop-target` area) and `remove` (an attachment's ×). Each must be an `<svg>`: the menus' `chevron` goes straight in their trigger, which is how ui-sdk's stylesheet knows not to draw its own arrow too. |
| `speechRecognizer` | `SpeechRecognizer` | The speech engine. Defaults to the browser's own; see [Recipes](#use-a-cloud-speech-service). |
| `value` | `string` | The prompt's text. Setting it fires nothing. |
| `mode`, `model`, `thinking` | `string \| undefined` | The chosen values, or `undefined` while that control is off. Setting one shows it and fires nothing. |
| `attachments`, `busy`, `disabled`, `history` | `boolean` | The same as the attributes. |
| `dropTarget` | `string` | The same as `drop-target`: `"box"`, `"page"` or a CSS selector. |
| `voice` | `boolean \| "hide"` | The same as the attribute. `false` turns it off. Reads back as the attribute's words. |
| `quoteStyle` | `"card" \| "markdown"` | The same as `quote-style`. |
| `quotes` | `ComposerQuote[]` | The quote cards, in order, as `{ text, from?, id?, source?, at? }`. Set `value` first and then `quotes`, and quotes with `at` go back between the words. `source` says which card the words came from, like "Plan: Surprise party", and shows above them. Set it to restore them, or `[]` to clear them. |
| `pasteAsFile` | `boolean \| number` | The same as `paste-as-file`: `true` for the default of 2,000 characters, or a number. `false` turns it off. Reads back as the attribute's words. |

`ComposerOption` is `{ value, label, description?, disabled?, group? }`. A `description` shows under the label in the Model and Thinking menus (on a phone's sheet, at the end of the label's line), and as a tooltip on a mode. A `disabled` option shows but can't be chosen. Models and thinking levels with a `group`, like `"Free"` or `"Paid"`, show under that heading in their menu (a `description` that only repeats its group, like `"Free"` in Free, isn't shown, though search still matches it), the groups in the order they first come, after any without one; the narrow composer's Options menu and the Mode control leave groups out. The Model menu opens lined up with the Model button's end and is never wider than the composer; with search, a group's heading stays pinned at the top of the list while its rows scroll, and the menu opens with the chosen model and whole rows above it.

Properties and attributes set before the element is on the page, or straight after, are all applied together. Like ui-sdk's options, the lists, `strings`, `icons`, `speechRecognizer` and the attributes' properties read back `undefined` when unset.

## Methods

`focus()` is on the element. The rest are on its `api`, which is there once the composer is on the page.

| Method | What it does |
| --- | --- |
| `focus()` | Moves focus to the prompt, even before the composer has rendered. |
| `api.submit()` | Sends what's in the box, like pressing Send. Returns `false` when nothing was sent: the box was empty, the composer was busy or disabled, or a listener cancelled the event. |
| `api.clear()` | Empties the prompt and removes the attachments and quotes. |
| `api.insert(text)` | Types `text` at the caret, replacing any selection. Use it to add a reference chosen elsewhere in your app. |
| `api.addFiles(files)` | Attaches files through the same checks as a drop. Returns `false` when attachments are off. |
| `api.getFiles()` | The attached files. Image attachments show a thumbnail. |
| `api.addQuote(quote)` | Quotes words from the conversation into the prompt, as a card or `> ` lines (see `quote-style`), and moves focus to the box. Takes a string or `{ text, from?, id? }`. Returns `false` while disabled, or for empty text. |
| `api.getHistory()`, `api.setHistory(prompts)` | Sent prompts, oldest first, up to 100. Set them to seed or clear the history. |
| `api.openChoice(part)` | Opens the `"model"` or `"thinking"` menu, as pressing it does, or the Options menu it's folded into where the composer is narrow. Returns `false` while that control is off or the composer is disabled. |
| `api.startVoice()`, `api.stopVoice()` | Starts or stops voice input, as the microphone button does. |

## Events

Each `detail` is `{ value, reason, source }`, as ui-sdk's events are: what happened, why, and how (`"mouse"`, `"keyboard"`, `"touch"`, `"agent"` or `"programmatic"`). Like ui-sdk's events, they don't bubble: listen on the composer, or with `{ capture: true }` around it.

| Event | `value` | When |
| --- | --- | --- |
| `promptsubmit` | the prompt, a `ComposerPrompt` | Send, Enter or `api.submit()`. `reason` is `"press"`, `"enter-key"`, `"command"` (a `/` command that sends) or `"imperative"`. Cancelable: `preventDefault()` keeps the prompt in the box. |
| `promptstop` | `null` | Stop was pressed while `busy`. |
| `valuechange` | the text | The prompt's text changed: `reason` is `"input"`, `"voice"`, `"history"` or `"imperative"`. Setting `value` fires nothing. |
| `modechange`, `modelchange`, `thinkingchange` | the choice | A control is about to change. Cancelable: `preventDefault()` keeps the old one. Setting `mode`, `model` or `thinking` fires nothing. |
| `fileschange` | `File[]` | Files were attached or removed. |
| `filereject` | `{ file, reasons }[]` | Files broke `accept`, `max-size` or `max-files`. The composer also says why, under the box. |
| `voicestart`, `voiceend` | `null` | Voice input started or stopped listening. |
| `quoteschange` | `ComposerQuote[]` | A quote card was added or removed, or the cards were cleared. Setting `quotes` fires nothing. |
| `voiceerror` | the error | Voice input stopped because something went wrong, just before `voiceend`. `value` is the speech engine's code, like `"not-allowed"` (the microphone is blocked), `"no-speech"`, `"audio-capture"` (no microphone) or `"network"`. The composer already says why under the box. |

```ts
type ComposerPrompt = {
  text: string; // trimmed
  mode?: string; // undefined while Mode is off
  model?: string;
  thinking?: string;
  files: File[];
  command?: string; // the /command at the start, when it's one of `commands`
  references: { value: string; label: string }[]; // the @references still in the text
  quotes?: { text: string; from?: "user" | "assistant"; id?: string; source?: string; at?: number }[]; // the quote cards, in order; always set, [] when none
};
```

## Quotes

People can quote words from the conversation and ask about them. [`<ai-transcript quotable>`](../ai-transcript/README.md) offers a Quote button over words selected in a message, and calls `api.addQuote()` on the composer named by its `for`. You can also call it yourself:

```ts
composer.api.addQuote({ text: "Custom elements are your own HTML tags.", from: "assistant" });
```

- **`quote-style="card"`** (the default): each quote is a card above the text, a few lines long, with × to remove it. Several can be added. They're sent in `promptsubmit`'s `quotes`, apart from the text, so your app decides how the model sees them, and a quote alone can be sent.
  - **Writing between quotes:** quote, write about it, then quote again, and what you wrote stays above the new card, with the box empty under it for more. So the box reads in order: quote, words, quote, words. The words between are text boxes of their own, which can still be changed; Backspace in an empty one removes it. Removing a card joins the words on either side.
  - **Sent:** `text` is all the words, in order, with a blank line between parts, and each quote's `at` says how many characters of `text` come before it (absent when it comes first). `quotesToMarkdown(text, quotes)`, exported from this module, puts them back together as `> ` lines, for a model's prompt or an export. To restore a draft or Edit a message, set `value` to the text and then `quotes`.
- **`quote-style="markdown"`**: the quote goes into the text at the caret as `> ` lines, on a line of its own, and is sent as part of `text`. People can edit it like any other text.

Either way, focus moves to the box, ready to ask, and screen readers hear "Quote added".

## Slots

Children with a `slot` attribute move into place, whether they're there at the start or added later:

| `slot` | Where it goes |
| --- | --- |
| `header` | In the box, over the prompt, attachments and quotes. |
| `start` | The left of the bar, after Attach and Mode. |
| `end` | The right of the bar, before Voice and Send. Send always comes last. |
| `footer` | Under the box, replacing the hint. |

```html
<ai-composer>
  <ui-toggle slot="start"><button type="button" data-button="ghost">Web search</button></ui-toggle>
  <small slot="footer">AI can make mistakes. Check important info.</small>
</ai-composer>
```

`data-button="ghost"` or `data-button="icon"` gives your buttons the composer's button styles. Children without a `slot` are replaced when the composer renders.

## Styling

The CSS is imported with the component and sits in the `ai-composer` cascade layer, so any unlayered rule on your page wins over it. It uses system colors, so it follows light and dark mode.

Set its custom properties on `ai-composer` itself, or once on an element around it, like `ai-chat` or `:root`, and every `<ai-composer>` inside takes them.

| Custom property | Default |
| --- | --- |
| `--ai-composer-background` | `Field`; `--ui-surface`, then `--ui-background`, when set |
| `--ai-composer-color` | `FieldText` |
| `--ai-composer-border` | `1px solid` a mix of the two |
| `--ai-composer-radius` | `1.25rem` |
| `--ai-composer-accent` | `FieldText`: Send's background |
| `--ai-composer-accent-text` | `Field` |
| `--ai-composer-font` | `inherit` |
| `--ai-composer-max-height` | `12rem`: how tall the prompt grows before it scrolls |
| `--ai-composer-recording` | red, `#c62828` in light and `#ff7a70` in dark: the mic button, the box's border and "Listening…" while voice input listens |
| `--ai-composer-recording-text` | the Stop icon on it, at 4.5:1 or more |
| `--ai-composer-attachment-size` | `3.5rem`: how tall each attachment is, and how wide an image's thumbnail |
| `--ai-composer-drop-radius` | `1rem`: the corners of **Drop files to attach**, over a `drop-target` area |

```css
.branded {
  --ai-composer-accent: #6d28d9;
  --ai-composer-accent-text: white;
  --ai-composer-radius: 0.5rem;
}
```

For anything else, target the parts by `data-part`: `card`, `attachments` (the row of files, which scrolls sideways), `attachment` (with `data-kind="image"` or `"file"`), `attachment-thumb`, `attachment-preview` (an image's `img`), `attachment-icon` and `attachment-type` (the file icon and its type, like PDF), `attachment-text`, `attachment-name`, `attachment-size`, `attachment-remove`, `drop-overlay` (**Drop files to attach**: the drop zone over a `drop-target` area, with `target="document"` over the page), `drop-icon`, `drop-label`, `quotes`, `quote`, `quote-source`, `quote-text`, `quote-remove`, `quote-note` and `note` (words written between quotes), `prompt` (the `ui-textarea`), `bar`, `start`, `end`, `attach`, `mode`, `model`, `thinking`, `options` (the menu that holds them when narrow), `options-trigger`, `options-summary`, `options-search-group`, `options-search` (the Model row in Options when Model has a search) and `options-search-hint`, `voice`, `send`, `send-button`, `popup`, `option-description`, `footer`, `status` and `hint`. ui-sdk's own `data-slot` and state attributes, like `[data-checked]` and `[data-highlighted]`, work too. The send button gets `data-busy` while it's Stop, and the card gets `data-dragging` while files are dragged over it.

The composer is a size container: below `34rem` wide it hides the hint and the "Model" prefix. Without a mouse or trackpad (`not (any-pointer: fine)`) the hint is hidden at any width. Where the window is `30rem` tall or less, like a phone turned sideways, the composer is compact: the prompt sits on one row between Attach and Send, Mode, Model and Thinking fold into Options at any width, the hint is hidden, and the box grows to `5rem` before it scrolls (`--ai-composer-max-height` still wins). Below `42rem`, the bar keeps to one row with Send at its end, and a lone Model or Thinking menu cuts its choice short with an ellipsis (the full name stays in the menu). Also below `42rem`, when it offers two or more of Mode, Model and Thinking, they fold into one **Options** button that shows what's chosen ("Auto · Sonnet 5.5 · Medium") and opens a menu with a group for each, so the bar keeps to one row and Send stays beside the prompt. The button is named "Options: Auto, Sonnet 5.5, Medium". Choices made there fire the same `modechange`, `modelchange` and `thinkingchange`, and can be cancelled the same way. It lays out right to left under `dir="rtl"`.

## Translation

`strings` replaces any built-in word. Keys you leave out keep their English default.

```ts
composer.strings = {
  send: "Envoyer",
  stop: "Arrêter",
  attach: "Joindre des fichiers",
  voice: "Dictée",
  listening: "Écoute…",
  enterHint: "Entrée pour envoyer · Maj+Entrée pour un saut de ligne",
  fileRejected: (file, reason) => `${file.name} n'a pas été joint.`,
};
```

| Key | Default |
| --- | --- |
| `prompt` | `Prompt`. The `label` attribute wins over it. |
| `placeholder` | `Ask anything…`. The `placeholder` attribute wins over it. |
| `send`, `stop` | `Send message`, `Stop` |
| `sendDisabled` | `Type a prompt or attach a file to send`: Send's tooltip while there's nothing to send |
| `attach`, `attachments` | `Attach files`, `Attachments` |
| `mode`, `model`, `thinking` | `Mode`, `Model`, `Thinking`. They also head the groups in the narrow composer's Options menu. |
| `options` | `Options`: the button that holds Mode, Model and Thinking where the composer is narrow |
| `voice`, `voiceUnsupported`, `listening` | `Voice input`, `Voice input isn't supported in this browser`, `Listening…` |
| `listeningPlaceholder` | `Listening… speak now`: the empty box while listening |
| `stopVoice` | `Stop voice input`: the mic button's tooltip while listening |
| `voiceError(error)` | what's shown when listening stops because something went wrong, by `error` code: `Microphone access is blocked. Allow it in your browser's site settings, then try again.`, `Didn't hear anything. Try again, a little closer to the microphone.`, `No microphone was found.`, `Voice input needs an internet connection.`, or `Voice input stopped.` for anything else |
| `noMatches` | `No matches`: shown when `/` or `@` finds nothing |
| `searchModels` | `Search models`: the Model menu's search field, with `model-search`, and the Model row in the narrow composer's Options menu |
| `noModels` | `No models found`: shown when the Model search matches nothing |
| `enterHint` | `Enter to send · Shift+Enter for a new line` |
| `modEnterHint(modifier)` | `${modifier}+Enter to send · Enter for a new line` |
| `fileRejected(file, reason, limits)` | `notes.exe wasn't attached: that type of file isn't accepted.` `reason` is `file-type`, `file-too-large` or `too-many-files`. |
| `pastedAsFile`, `pastedFileName` | `Long paste added as an attachment`, `Pasted text.txt` |
| `fileSize(bytes)` | `11 B`, `56 KB`, `3.2 MB`: an attachment's size, under its name |
| `removeFile(name)` | `Remove sunset.png`: an attachment's × button |
| `dropHere` | `Drop files to attach`: shown over a `drop-target` area while files are dragged over it |
| `counter(length, max)` | `3,500 / 4,000` |
| `limitReached` | `Character limit reached` |
| `quotes` | `Quoted`: the name of the list of quote cards |
| `removeQuote(text)` | `Remove quote: …`: a quote card's × button |
| `quoteAdded` | `Quote added`: announced when a quote is added |
| `quoteNote(n)` | `Text before quote 2`: the name of words written between quotes |

The labels of the modes, models and thinking levels come from your own lists.

## Keyboard

| Keys | In | What happens |
| --- | --- | --- |
| Enter | the prompt | Sends. With `submit-on="mod-enter"`, or on a touch-only device, adds a line. |
| Shift+Enter | the prompt | Adds a line. |
| Ctrl+Enter or ⌘+Enter | the prompt | Sends, with `submit-on="mod-enter"`. |
| `/` at the start, `@` anywhere | the prompt | Opens the suggestions. |
| ↑ ↓, Enter or Tab, Esc | the suggestions | Move, choose (without sending), close. |
| ↑ on the first line, ↓ on the last | the prompt, with `history` | Bring back earlier prompts, and go forward again to what you were typing. Edits to a prompt brought back stay while you step through the others. |
| ← → | Mode | Switch modes. |
| Tab | anywhere | Prompt, Attach, Mode, your `start` buttons, Model, Thinking, your `end` buttons, Voice, Send. |

Input methods for Chinese, Japanese and Korean are left alone: Enter that confirms a composition doesn't send.

## Accessibility

- The composer is a `group` named by `label`, and the prompt has the same name.
- Where the composer is narrow, the Options menu is a ui-sdk Menu with a radio group for each choice, shown as a row of chips with the chosen one filled in; it stays open while you choose, and Escape closes it. On a small touch screen it opens as a sheet too.
- On a small touch screen, Model and Thinking open as a sheet from the bottom of the screen (ui-sdk's `presentation="auto"`), with rows at least 44px tall. A swipe down closes it. Elsewhere they open as a list beside the button.
- Every button has a name from `strings`; the icons are hidden from screen readers.
- Attach, Voice, Send and each quote's × show their name in a ui-sdk Tooltip on hover and on keyboard focus, which gives the button its name, so it isn't heard twice. Where the tooltip says something else, like why Send can't send yet or "Stop voice input" while listening, it describes the button instead, beside its name.
- Send stays in the tab order while there's nothing to send, marked `aria-disabled`, with a tooltip that says why. So does Voice where speech isn't supported.
- Voice status ("Listening…", or why listening stopped), rejected files and the character limit show under the box, and are announced through ui-sdk's shared polite live region. While listening, the mic button is still named "Voice input" and reports `aria-pressed="true"`, so screen readers hear "Voice input, pressed"; pressing it again stops. The suggestions announce how many results there are.
- Attachments are ui-sdk's File Input list, named "Attachments", with one tab stop: arrow keys move between files, and Delete or Backspace removes one. An image shows as its thumbnail, with its name kept for screen readers; any other file shows its type, name and size. Each × is named "Remove" and the file's name, shown in a tooltip on hover, and stays out of the tab order.
- Quote cards are a list named "Quoted". Each × is named "Remove quote:" and the start of the quote; removing one moves focus back to the box. "Quote added" is announced.
- Mode is a radio group; Model and Thinking are select menus. All of them work by keyboard.
- When Stop or Send is pressed, focus goes back to the prompt.
- The page can mark its conversation `aria-busy` while the AI responds; see [Recipes](#stream-a-reply-with-stop).

## AI agents

ui-sdk's agent bridge (`createAgent` from `@ui-sdk/web/agent`) sees the prompt, Send message, Attach files, Mode, Model and Thinking by name, and each quote's Remove button and the text boxes between quotes. Agents can set values (`setValue`) and press buttons (`press`). Voice input and the suggestion list are hidden from agents (`data-agent-hidden`): agents type `/command` and `@reference` straight into the prompt.

With two composers on a page, controls with the same name report the composer's `label` as their `section`, like `"Reply"`. Use their `ref` from the snapshot to act on the right one.

## Recipes

### Stream a reply with Stop

```ts
composer.addEventListener("promptsubmit", async (event) => {
  const controller = new AbortController();
  const stop = () => controller.abort();
  composer.addEventListener("promptstop", stop, { once: true });

  const thinking = document.createElement("ai-thinking"); // see ../ai-thinking/README.md
  thinking.timer = true;
  transcript.append(thinking);
  transcript.setAttribute("aria-busy", "true");
  composer.busy = true;
  try {
    for await (const chunk of streamFromYourServer(event.detail.value, controller.signal)) {
      thinking.api.done(); // the first chunk ends the thinking
      // …append chunk to the reply
    }
  } catch {
    thinking.remove(); // stopped
  } finally {
    composer.removeEventListener("promptstop", stop);
    transcript.removeAttribute("aria-busy");
    composer.busy = false;
  }
});
```

### Keep the prompt until the server accepts it

```ts
composer.addEventListener("promptsubmit", (event) => {
  event.preventDefault(); // keep the text and files
  composer.busy = true;
  send(event.detail.value)
    .then(() => composer.api.clear())
    .finally(() => (composer.busy = false));
});
```

### Search references as people type

```ts
composer.references = async (query, { signal }) => {
  const response = await fetch(`/api/files?q=${encodeURIComponent(query)}`, { signal });
  return response.json(); // ["README.md", …] or [{ value: "file-7", label: "README.md" }]
};
```

The search runs once typing pauses, and a newer query cancels the older one. The chosen references come back in `promptsubmit` with their `value`.

### Commands with arguments

```ts
composer.commands = [
  {
    value: "translate",
    label: "translate",
    arguments: [{ name: "language", hint: "<language>", required: true, items: ["French", "Hindi"] }],
  },
  { value: "clear", label: "clear", after: "submit" }, // sends as soon as it's chosen
];
```

### Use a cloud speech service

```ts
composer.speechRecognizer = {
  supported: true,
  start({ lang, onText, onInterim, onError, onEnd }) {
    const session = startMyTranscription({
      lang,
      onPartial: onInterim, // optional: the words so far, as they change
      onPhrase: onText,
      onFailure: (code) => onError?.(code), // optional
      onClose: onEnd,
    });
    return { stop: () => session.close() };
  },
};
```

Call `onText` with each finished phrase, and `onEnd` once listening stops for any reason. Two are optional:
- `onInterim` shows the words of the phrase being spoken as they change, and `""` clears them;
- `onError`, called before `onEnd`, says why listening stopped. Web Speech API codes, like `"not-allowed"`, get their own messages through `strings.voiceError`; any other code gets "Voice input stopped." unless you translate it.

### Remember drafts and earlier prompts

```html
<ai-composer history persist="support-chat" attachments paste-as-file max-length="8000"></ai-composer>
```

Each composer with its own `persist` name keeps its own draft. When `accept` is set, make sure it allows `.txt` files if you use `paste-as-file`.

### Your own model list

```ts
composer.models = [
  { value: "opus-5.5", label: "Opus 5.5", description: "Most capable" },
  { value: "haiku-5.5", label: "Haiku 5.5", description: "Fastest" },
  { value: "legacy", label: "Legacy", description: "Retired", disabled: true },
];
composer.addEventListener("modelchange", (event) => localStorage.setItem("model", event.detail.value));
composer.model = localStorage.getItem("model") ?? "haiku-5.5";
```

### A long model list

Past 10 models, like a router's list, the Model menu gets a search field at the top. Typing filters the models by label and description, so "code" finds a model described as "Good at code", and groups with nothing left hide. It's ui-sdk's Select search (`ui-select-input`), so the arrow keys still move through the models while the field keeps focus, Enter chooses, and screen readers hear how many match. Closing the menu empties the search.

```ts
composer.models = [
  { value: "nova-mini", label: "Nova Mini", description: "Fast, 128K context", group: "Free" },
  { value: "atlas-small", label: "Atlas Small", description: "Good at code", group: "Free" },
  // …hundreds more
  { value: "atlas-large", label: "Atlas Large", description: "$3 / M tokens", group: "Paid" },
];
```

Set `model-search` to show the field on a shorter list, or `model-search="false"` to leave it out. Where the composer is narrow and Model folds into **Options**, a searchable Model is one row there, with the chosen model and "Search models…", that opens the same menu beside the Options button (a sheet on a phone); focus goes back to Options when it closes. Every model is still in the page, so for thousands, pass a shorter list, like the models people use most plus the one chosen.

## Files

- `composer.ts`: the primitive, with its state, events, types, and the default lists, strings and icons.
- `ai-composer.ts`: the element, which renders the primitive's parts.
- `ai-composer.css`: its styles.
- `ai-composer.test.ts`: tests for every attribute, property, method, event and slot, the extras (history, drafts, long pastes, thumbnails, the counter), plus agent use.
