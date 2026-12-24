# `<ai-chat>`

A whole chat in one tag. Give it a `model`, a function that streams a reply, and it runs the conversation:
- your messages, and the replies streaming in, with a **Working…** line until the first word, thought or tool call arrives;
- **Stop**, **Retry**, and errors;
- thinking, tool calls, cited sources and follow-up questions;
- questions, approvals and plans that wait for the person.

It's built from the other components: [`<ai-transcript>`](../ai-transcript/README.md), [`<ai-composer>`](../ai-composer/README.md), [`<ai-message>`](../ai-message/README.md), and the parts a reply can hold. Like each of those, the chat is a ui-sdk primitive, `chat` (`chat.ts`), rendered with `createParts`. Its state is the conversation as plain data: `messages`, and a `status` of `idle`, `streaming` or `waiting`.

Running the model is a separate piece, the runner (`runner.ts`), which has no DOM. Give the chat a `model` and it makes a runner for it. Or make one with [`createChatRunner()`](#the-runner) to share it or test it on its own, or set `runner` to `null` and [drive the chat yourself](#driving-it-yourself).

```ts
import "@samyakbhuta/ui-components/ai-chat"; // registers <ai-chat> and the parts it uses
```

```html
<ai-chat style="height: 80vh"></ai-chat>
```

```ts
const chat = document.querySelector("ai-chat")!;
chat.model = async function* ({ messages, signal }) {
  const response = await fetch("/api/chat", { method: "POST", body: JSON.stringify({ messages }), signal });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) yield part.value;
};
```

Give the chat a height, or put it in a grid or flex layout that gives it one. The conversation scrolls within it, and the composer stays at the bottom.

New to it? [Making `<ai-chat>` your own](https://github.com/samyakbhuta/ui-components/blob/main/docs/making-ai-chat-your-own.md) walks through eight recipes, from a model picker to a sidebar of saved chats, each a page you can copy and see running. [Connecting a real model](https://github.com/samyakbhuta/ui-components/blob/main/docs/connecting-a-real-model.md) connects Anthropic's API or an OpenAI-compatible one, with a small server that keeps the key secret.

## The model

`model` gets `{ messages, prompt, signal }`:
- `messages` is the conversation so far, newest last, as plain data ([`ChatMessage`](#saving-and-restoring)).
- `prompt` is what was sent, from the composer: `text`, `files`, and the chosen `mode`, `model` and `thinking` level, if those are on.
- `signal` aborts when Stop is pressed. Pass it to `fetch`.

It returns an async generator (or any async iterable) of chunks, or a promise of the whole text. When it throws, the reply shows the error's `message` with Retry, and the error's `action`, if it has one, as a button beside it: see [Errors that need more than Retry](#errors-that-need-more-than-retry). A chunk is a string of text to add, or one of these:

| Chunk | What it shows |
| --- | --- |
| `"text"` or `{ type: "text", text }` | Text added to the reply, as Markdown. |
| `{ type: "thinking", text?, done? }` | An [`<ai-thinking>`](../ai-thinking/README.md) above the reply, with `text` added to its reasoning. It finishes at `done: true`, or when text or a tool call arrives. |
| `{ type: "tool", id, name, label?, input? }` | An [`<ai-tool-call>`](../ai-tool-call/README.md), running. It shows where it happened: between the words before it and the words after, or above the text when it comes first. |
| `{ type: "tool-result", id, summary?, output?, error? }` | Finishes the tool call with that `id`, or fails it with `error`. |
| `{ type: "sources", sources }` | An [`<ai-sources>`](../ai-sources/README.md) under the reply, linking its `[1]` markers. |
| `{ type: "suggestions", suggestions }` | Follow-up questions under the reply, which send when pressed. Only the newest reply keeps them. |
| `{ type: "model", name }` | Which model answered, like `Haiku 5.5`, shown beside the reply's time. Without it, the reply shows the label of the model chosen in the composer, if it has models. Use it when your server picks the model. |
| `{ type: "question", question, options?, multiple?, other?, max?, skippable?, placeholder?, label?, inputMode? }` | An [`<ai-question>`](../ai-question/README.md). The model waits, and the answer comes back as the value of the `yield`. Leave out `options` with `other: true` for a question answered by typing: just a text box, with `placeholder`, `label` and `inputMode` (`"url"`, `"email"`, `"numeric"`…) for its words and phone keyboard. |
| `{ type: "questions", label?, questions }` | An [`<ai-questions>`](../ai-questions/README.md) set: several questions, one at a time. The model waits, and `{ answers }` comes back as the value of the `yield`, one per question. Typing in the box answers the question showing. |
| `{ type: "approval", name, label?, description?, input?, always?, reason? }` | An [`<ai-approval>`](../ai-approval/README.md). The model waits, and the decision comes back as the value of the `yield`. |
| `{ type: "plan", heading?, summary?, plan?, href?, accepts? }` | An [`<ai-plan>`](../ai-plan/README.md): a plan to review, with `plan` as Markdown. The model waits, and the decision comes back as the value of the `yield`. |
| `{ type: "notice", heading, text?, tone?, resetsAt?, actions?, dismissible?, lock? }` | An [`<ai-notice>`](../ai-notice/README.md): something that stops the chat and needs action, like a usage limit. The message box locks until `resetsAt` (an ISO time), until it's dismissed, or until you call `unlock()`. `lock: false` doesn't lock; an `info` notice locks only with `lock: true`. Yield it and return. See [Limits and other notices](#limits-and-other-notices). |
| `{ type: "card", id?, heading, status?, tone?, text?, facts?, actions?, details? }` | An [`<ai-card>`](../ai-card/README.md): a status card, like a reminder the model set, with up to three buttons. It doesn't wait: yield it and carry on. A press fires `cardaction` on the chat with the card's `id`; `updateCard(id, changes)` changes it in place. |
| `{ type: "cards", id?, heading?, items }` | An [`<ai-card-list>`](../ai-card-list/README.md): status cards in short, like "Your reminders · 3", each row `{ value, title, text?, status?, tone? }`. It doesn't wait. Opening a row fires `cardopen` on the chat. |

## Questions and approvals

`yield` a question or an approval, and the model waits for the person:

```ts
chat.model = async function* () {
  const city = yield { type: "question", question: "Which city?", options: ["Paris", "Rome"], other: true };
  if ("skipped" in city) return yield "No problem, I'll pick one.";
  yield `${city.labels[0]} it is. `;

  const decision = yield { type: "approval", name: "book_hotel", label: "Book a hotel", input: { city: city.value }, always: true, reason: true };
  if (decision.decision === "deny") return yield `OK, I won't book it. ${decision.reason ?? ""}`;
  yield "Booked.";
};
```

- **The answer:** for a question, it's `{ value, labels, other }`, or `{ skipped: true }`. For an approval, it's `{ decision, reason }`, with `decision` being `"allow"`, `"always"` or `"deny"`.
- **What comes after:** the card ends the reply so far, and anything yielded after it starts a new reply below.
- **While it waits:**
  - the chat has the `waiting` attribute, and Stop gives way to the message box;
  - the message box says how to answer;
  - what's typed answers the question (a choice's name chooses it, anything else is "Other"), or denies the approval with what was typed as the reason.
- **Always allow:** a tool chosen with Always allow isn't asked about again. Its card shows "Always allowed", and the model gets `{ decision: "always" }` straight away. `alwaysAllowed` holds those tools, to save and restore.
- **After a reload:** when the last message of a restored conversation has a question, approval or plan that wasn't answered, the chat is waiting again (`status` is `"waiting"`), so what's typed answers it as above. Answering it, by pressing or typing, asks the model again. The answer is in the last message, as `question.answer`, `approval.decision` or `plan.decision`.
- **Stop while it waits:** `stop()` marks that reply stopped, and the chat goes back to idle, so what's typed next is a new message.

### Plans

`yield` a plan before a bigger task, and the model waits for the review:

```ts
chat.model = async function* () {
  let review = yield { type: "plan", heading: "Clean up the build", plan: "1. Look in `dist/`.\n2. Delete it.", accepts: [{ value: "auto", label: "auto mode" }] };
  while (review.decision === "revise") review = yield { type: "plan", heading: "Clean up, gently", plan: revisedPlan(review.feedback) };
  if (review.decision === "reject") return yield "OK, I'll leave it.";
  yield "Starting."; // review.mode is "auto" with Accept and use auto mode
};
```

- **The decision:** `{ decision, mode, feedback }`, with `decision` being `"accept"`, `"reject"` or `"revise"`.
- **Accept and use …:** each of `accepts` adds a button. Choosing one also switches the composer's Mode to its `value`, when the composer offers that mode, and `mode` comes back with the decision.
- **Typing while it waits:** what's typed asks for changes: `{ decision: "revise", feedback }`.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `actions` | `copy retry` | The actions each reply offers, from `copy`, `retry`, `edit` and `feedback`, separated by spaces. Only the newest turn offers Retry. |
| `drop-target` | unset | Where files can be dropped, when the message box takes attachments: `box`, `chat` (anywhere on the chat) or `page` (anywhere on the page). Unset leaves it to the message box's own `drop-target`. See [Attachments](#attachments). |
| `slow-after` | `20` | Seconds a reply can go with no words (only thinking, or nothing yet) before the chat says it's slow, with Try another model and Stop. `0` turns it off. See [Slow replies](#slow-replies). |
| `floating` | off | The message box floats over the bottom of the conversation, which scrolls on under it and shows around the box, as in many phone chat apps. The chat measures the box, so the last message always scrolls clear of it. See [A floating message box](#a-floating-message-box). |
| `wrap-code` | off | Code too wide for its box starts wrapped in replies, instead of scrolling sideways. Each block's Wrap button still changes that block. |
| `data-editing` | set by the element | Present while a message is being edited, on the chat and on that `<ai-message>`. Style it, don't set it. |
| `status` | `idle` | Where the conversation is, `idle`, `streaming` or `waiting`, when you [drive it yourself](#driving-it-yourself). With a runner, the runner's status wins. |
| `waiting` | set by the element | Present while a question, an approval or a plan waits for the person. Style it, don't set it. |
| `data-status` | set by the element | `idle`, `streaming` or `waiting`. Style it, don't set it. |
| `locked` | set by the element | Present while a notice locks the message box. Style it, don't set it. |
| `data-slow` | set by the element | Present while a reply is slow. Style it, don't set it. |

## A floating message box

```html
<ai-chat floating style="height: 100dvh"></ai-chat>
```

With `floating`, the box sits over the conversation instead of below it. Messages scroll on under it and fade out beneath it into `--ai-chat-background` (by default ui-sdk's `--ui-background`, else `Canvas`), so give that the colour behind your chat. Around the box the conversation blurs, fading in from nothing; `--ai-chat-blur` sets how much (`8px`, or `0px` for none). The chat measures the box into `--ai-chat-composer-height` as it grows with what's typed, and pads the conversation by it, so the last message and Jump to latest stay clear of the box. Below the box it keeps room for a phone's home bar, where your page draws under it with `viewport-fit=cover`.

On a phone, add `interactive-widget=resizes-content` to your viewport tag, so a chat that's `100dvh` tall shrinks when the keyboard opens and the box stays above it:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content" />
```

The themes float the box for every chat, with or without the attribute.

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `model` | `ChatModel \| null` | Your model. See [The model](#the-model). Without one, a reply says no model is connected. |
| `runner` | `ChatRunner \| null` | Runs the conversation. Left unset, the chat makes one for `model`. Give it one from [`createChatRunner()`](#the-runner), or `null` to [drive it yourself](#driving-it-yourself). |
| `messages` | `ChatMessage[]` | The conversation, as plain data. Set it to show a saved one; that stops any reply coming in, and fires nothing. |
| `defaultMessages` | `ChatMessage[]` | The conversation to start with, read once. |
| `status` | `"idle" \| "streaming" \| "waiting"` | The same as the attribute. Reads back the runner's status when there is one. |
| `suggestions` | `Suggestion[]` | Starters, shown while the chat is empty, as for [`<ai-suggestions>`](../ai-suggestions/README.md). |
| `alwaysAllowed` | `string[]` | Tools chosen with Always allow. |
| `actions` | `string` | The same as the attribute. |
| `floating` | `boolean` | The same as the attribute. |
| `wrapCode` | `boolean` | The same as `wrap-code`. |
| `dropTarget` | `"box" \| "chat" \| "page"` | The same as `drop-target`. |
| `slowAfter` | `number` | The same as `slow-after`. |
| `strings` | `Partial<ChatStrings>` | Words to replace; see below. |
| `busy` | `boolean` (read-only) | `true` while a reply comes in. |
| `waiting` | `boolean` (read-only) | `true` while a question, an approval or a plan waits. |
| `locked` | `boolean` (read-only) | `true` while a notice locks the message box. |
| `slow` | `boolean` (read-only) | `true` while a reply is slow and the chat says so. |
| `composer`, `transcript` | (read-only) | The [`<ai-composer>`](../ai-composer/README.md) and [`<ai-transcript>`](../ai-transcript/README.md) inside, to set up. For example, `chat.composer.models = defaultModels`. |

## Methods

| Method | What it does |
| --- | --- |
| `send(text)` | Sends a prompt, as typing it and pressing Send does. Returns `false` when nothing was sent. |
| `stop()` | Stops the reply coming in, as Stop does. |
| `retry()` | Asks again for the newest turn, as Retry does. Returns `false` when there's nothing to retry. |
| `clear()` | Empties the conversation. |
| `unlock()` | Unlocks the message box a notice locked, like once people choose a way round a limit. Returns `false` when it wasn't locked. |
| `updateCard(id, changes)` | Changes a status card in place, like `updateCard("water", { status: "Paused", tone: "paused" })`: the newest card or list whose `id` is this, or the newest list row whose `value` is. `changes` holds any of the card's fields (`heading`, `status`, `tone`, `text`, `facts`, `actions`, `details`), a list's `heading` and `items`, or a row's `title`, `text`, `status` and `tone`. Fires `chatchange` with `"card"`. Returns `false` when there's no such card. |
| `api.send(prompt)` | Sends a `ComposerPrompt`, as Send does. While a question, an approval or a plan waits, the text answers it. |
| `api.answer(index, answer)` | Answers the card in the message at `index`, as pressing it does. |
| `api.retry(index?)` | Asks again for the reply at `index`, or the newest. |
| `api.startEdit(index)` | Puts your message at `index` in the box to edit, as its Edit button does. Returns `false` when it isn't yours, or a notice locks the box. See [Editing a message](#editing-a-message). |
| `api.cancelEdit()` | Stops editing and puts the box back as it was, as Cancel does. |
| `api.getEditing()` | The index of the message being edited, or `null`. |
| `api.edit(index, prompt)` | Replaces your message at `index` with a `ComposerPrompt`, drops everything after it and asks again, without the box. Returns `false` while a reply comes in. |
| `api.rate(index, feedback)` | Rates the reply at `index`, `"good"`, `"bad"` or `null`. |
| `api.getWaiting()` | The card the conversation waits on, as `{ index, kind }`, or `null`. |
| `api.getRunner()` | The runner in use, or `null`. |
| `api.slowAction(value)` | Presses a button on the slow-reply line, `"model"` or `"stop"`, as a person does. Returns `false` when no reply is slow or a listener cancelled it. |
| `api.stop()`, `api.clear()`, `api.unlock()`, `api.updateCard(id, changes)` | The same as the methods on the element. |

## Events

Each `detail` is `{ value, reason, source }`, as ui-sdk's events are. Like theirs, the chat's events don't bubble: listen on the chat.

| Event | `value` | When |
| --- | --- | --- |
| `chatchange` | the conversation, as `messages` holds it | The conversation changed and is worth saving. `reason` says why: `"reply"` (a reply finished, stopped or failed), `"waiting"` (a question, approval or plan started waiting), `"feedback"` (a reply was rated), `"unlock"`, `"card"` (`updateCard()` changed a status card) or `"clear"`; and `"answer"` when there's no runner. Text streaming in doesn't fire it. |
| `chaterror` | what the model threw | The model threw, or its request failed. `reason` is `"model"`. The reply shows the error's message, with Retry, and its `action` if it has one. Stop doesn't fire it. A reply that ended with nothing in it fires it too, with an `Error` named `EmptyReplyError`. |
| `erroraction` | `{ value, reason, source, index }` | A failed reply's error action, like Connect AI, was pressed. `value` is the action's and `index` is the reply's. The chat passes it on from the `<ai-message>`. Cancelable. |
| `chatsend` | the `ComposerPrompt` | A prompt is about to be sent. `reason` is `"submit"` or `"imperative"`. Cancelable: `preventDefault()` keeps it from the runner. Without a runner, add the message yourself. A typed answer to a waiting card fires `chatanswer` instead. |
| `chatanswer` | `{ index, answer }` | A card is about to be answered: pressed (`"press"`), typed in the box (`"typed"`) or from code (`"imperative"`). Cancelable. |
| `chatstop` | `null` | Stop was pressed (`"press"`), or `stop()` called (`"imperative"`). |
| `chatretry` | the reply's index | Retry was pressed, or `retry()` called. Cancelable. |
| `chatedit` | `{ index, prompt }` | An edited message is about to replace the one at `index`, and everything after it. `reason` is `"submit"` or `"imperative"`. It fires instead of `chatsend`. Cancelable: `preventDefault()` keeps the conversation as it was, and the edited text in the box. Without a runner, change the messages yourself. |
| `slowaction` | `"model"` or `"stop"` | Try another model or Stop was pressed on the slow-reply line. For `"model"` the chat does nothing more: your app decides. For `"stop"`, `preventDefault()` keeps the reply going. See [Slow replies](#slow-replies). |
| `noticeaction` | `{ value, reason, source }` | A button or link on a notice in the chat was pressed. The chat passes it on from the `<ai-notice>`, since ui-sdk-style events don't bubble. Cancelable: on a link, `preventDefault()` keeps it from opening. |
| `cardaction` | `{ value, reason, source, card, index }` | A button on a status card was pressed. `value` is the action's, `card` is the card's `id` and `index` is its message's. The chat passes it on from the `<ai-card>`. Cancelable. |
| `cardopen` | `{ value, reason, source, list, index }` | A row of a list of cards was opened. `value` is the row's, `list` is the list's `id` and `index` is its message's. The chat passes it on from the `<ai-card-list>`. Cancelable. |

The composer's own events, like `promptsubmit`, don't bubble either: listen on `chat.composer`.

## The runner

The runner runs the model and writes the reply into plain data as it streams. It has no DOM, so it runs anywhere, like in a test or a worker of your own:

```ts
import { createChatRunner } from "@samyakbhuta/ui-components/ai-chat";

const runner = createChatRunner({ model: myModel, messages: saved, alwaysAllowed: ["web_search"] });
chat.runner = runner; // or drive your own view from runner.subscribe()
```

| Method or property | What it does |
| --- | --- |
| `getState()` | `{ messages, status }`. Treat it as read-only: each change is a new array, with new objects only for the messages that changed. |
| `subscribe(listener)` | Calls `listener(state, { reason, source, error? })` after every change, including each piece of streamed text (`"stream"`). Returns a function that stops it. |
| `send(prompt, { model? })` | Adds a message of yours and runs the model. `model` is a label for the reply. Returns `false` while a reply comes in or a card waits. |
| `answer(index, answer)` | Answers the card in the message at `index`. While the model waits on it, the answer comes back from its `yield`; for a card in a saved chat, the model is asked again. |
| `stop()`, `retry(index?)` | Stop and Retry. |
| `edit(index, prompt, { model?, attachments? })` | Replaces your message at `index`, drops everything after it and runs the model from there. A card waiting for an answer is dropped too. `attachments` are ones the message keeps, beside the prompt's files. Returns `false` while a reply comes in. |
| `setMessages(messages, { reason? })` | Replaces the conversation. With `"replace"` (the default) or `"clear"`, a reply coming in stops. |
| `model`, `alwaysAllowed` | The model it runs, and the tools chosen with Always allow. |

One runner can feed more than one chat, like a main view and a picture-in-picture one: each shows the same conversation.

## Driving it yourself

Set `runner` to `null` and nothing runs: the chat shows the `messages` and `status` you set, and reports what people do. That fits a conversation that runs on your server, or state you already keep, like a store in your framework.

```ts
chat.runner = null;
chat.addEventListener("chatsend", (event) => {
  chat.messages = [...chat.messages, { role: "user", text: event.detail.value.text }];
  chat.status = "streaming";
  myBackend.send(event.detail.value);
});
chat.addEventListener("chatedit", (event) => {
  const { index, prompt } = event.detail.value;
  chat.messages = [...chat.messages.slice(0, index), { role: "user", text: prompt.text }];
  chat.status = "streaming";
  myBackend.edit(index, prompt);
});
myBackend.onUpdate((messages, busy) => {
  chat.messages = messages; // a streaming reply has `streaming: true`
  chat.status = busy ? "streaming" : "idle";
});
```

While `status` is `streaming` and the last message is the person's, or the reply is still empty, the chat shows **Working…** in the reply until something arrives in it.

Answers to cards are written into `messages` for you, firing `chatchange` with `"answer"`, and `chatanswer` says which card. Stop and Retry fire `chatstop` and `chatretry`; ratings, unlocking and clearing fire `chatchange`.

## Limits and other notices

When the person can't carry on, like at a usage limit, yield a notice from where the model handles the failed request, and return:

```ts
chat.model = async function* ({ messages, signal }) {
  const response = await fetch("/api/chat", { method: "POST", body: JSON.stringify({ messages }), signal });
  if (response.status === 429) {
    const { resetsAt } = await response.json();
    yield {
      type: "notice",
      heading: "You've reached your usage limit",
      text: "Upgrade, or carry on another way.",
      resetsAt,
      actions: [
        { value: "upgrade", label: "Upgrade plan", href: "/pricing", primary: true },
        { value: "smaller-model", label: "Switch to a smaller model" },
      ],
    };
    return;
  }
  // …stream the reply
};

chat.addEventListener("noticeaction", (event) => {
  if (event.detail.value === "smaller-model") {
    chat.composer.model = "haiku-5.5";
    chat.unlock();
  }
});
```

The reply shows the card, and the message box locks, saying "Sending is paused until 3:00 PM" underneath. It unlocks by itself at the reset time, or when the notice is dismissed. A button press only tells you: call `unlock()` once the way round has worked. `messages` keeps the notice, and a saved chat locks again only while it still applies.

## Errors that need more than Retry

Retry can't fix a missing key or a sign-in. Give the error an `action`, `{ value, label }`, and the reply shows it as a button beside the error, with Retry still in its place:

```ts
chat.model = async function* ({ messages, signal }) {
  const key = localStorage.getItem("api-key");
  if (!key) {
    throw Object.assign(new Error("Connect an AI service to start."), { action: { value: "connect", label: "Connect AI" } });
  }
  // …stream the reply
};

chat.addEventListener("erroraction", async (event) => {
  if (event.detail.value !== "connect") return;
  if (await openConnectDialog()) chat.retry(event.detail.index);
});
```

The button only tells you: the error stays until a retry or a new message replaces the reply. The action is plain data, saved in the reply's `errorAction`, so a function on it, like an `onSelect`, isn't kept; do the work in `erroraction`. For a failure that should stop the chat until it's sorted, like a usage limit, yield a notice instead.

## Slow replies

Some models think for minutes before their first word, and "Thinking… 163s" alone doesn't say whether it's slow or stuck. After `slow-after` seconds (20 by default) with no words in the reply, the chat says so under the thinking row: "Still thinking. This model can be slow.", with **Try another model** and **Stop**. Screen readers hear the line once. It goes as soon as words arrive. A running tool call doesn't count as waiting, and the wait starts again when one finishes.

Stop stops the reply, as the message box's Stop does. Try another model only fires `slowaction` with `"model"`, because what's right differs by app: open the Model menu, retry with a model you suggest, or something else. It shows only when the message box offers two or more models.

```ts
chat.addEventListener("slowaction", (event) => {
  if (event.detail.value !== "model") return;
  // Let the person pick: opens the Model menu, or Options where it's folded in.
  chat.composer.api.openChoice("model");
  // Or stop, switch, and ask again:
  // chat.stop(); chat.composer.model = "fast"; …then chat.retry() once chat.busy is false.
});
```

A reply that ends with nothing in it (no words, card or tool call, even if it thought) shows "The model ended without a reply. Press Retry to try again." as its error, with Retry, instead of an empty bubble.

## Editing a message

**Edit** on a message of yours puts it in the box, with its quotes and files, under "Editing your message. Later messages will be removed." and a **Cancel** button. The message is outlined in the conversation meanwhile. Sending replaces that message, drops every message after it, and the model answers from there. Your model gets the conversation as it now is, ending with the edited message.

- **Cancel**, or Escape in the box, leaves the conversation alone.
- Whatever was in the box before Edit comes back, after Cancel and after sending.
- A file saved without its contents (by name only), or one the box doesn't take, can't go back in the box. It stays on the message.
- While a question, approval or plan waits, sending an edit drops that card instead of answering it.
- While a reply comes in, you can start an edit, and send it once the reply ends. While a notice locks the box, messages don't offer Edit.
- A suggestion, or `chat.send()`, is a message of its own: it ends the edit first.

The messages it drops are gone. To keep them, copy `chat.messages` in `chatedit`, which fires first:

```ts
chat.addEventListener("chatedit", (event) => {
  saveVersion(chat.messages, event.detail.value.index); // your own function
});
```

## Quoting

Selecting words anywhere in a message, its cards included, shows a **Quote** button. Words from a card, like a plan's step or a failed command's output, are labelled with it. Pressing it adds them to the box as a card, and several can be added; then people type what they want to ask. The sent message shows the quotes in it, in the order written, between your words, and pressing one scrolls back to the message it came from and marks it for a moment.

Your model gets the quotes on the last message:

```ts
import { quotesToMarkdown } from "@samyakbhuta/ui-components/ai-composer";

chat.model = async function* ({ messages }) {
  const asked = messages.at(-1);
  // The text, with each quote where it was written, as > lines.
  yield* streamFromYourServer(quotesToMarkdown(asked.text, asked.quotes));
};
```

- `chat.composer.quoteStyle = "markdown"` puts quotes into the text as `> ` lines instead, so they arrive in `text`.
- `chat.transcript.quotable = false` turns quoting off.
- [Edit](#editing-a-message) on a message brings its quotes back into the box.
- While a question, approval or plan waits, what's typed answers it, and answers have no room for cards: quotes go into the answer's text as `> ` lines, after their label.

## Saving and restoring

`messages` is plain data: save it on `chatchange`, and set it again later.

```ts
chat.addEventListener("chatchange", (event) => localStorage.setItem("chat", JSON.stringify(event.detail.value)));
chat.messages = JSON.parse(localStorage.getItem("chat") ?? "[]");
```

Each `ChatMessage` is `{ role, text, createdAt }`, plus what the reply held:
- `createdAt`: when it was sent, or when the reply started, as an ISO time. Each message shows it as "5 minutes ago" on hover or focus (see [`<ai-message>`'s Time and model](../ai-message/README.md#time-and-model));
- `model`: on a reply, the label of the model that wrote it;
- `quotes`: on a message of yours, the words it quoted, as `{ text, from, id, source?, at? }`, with `at` saying where in `text` each sits when people wrote between quotes, with `source` naming the card for words from one, like "Plan: Surprise party", where `id` is the quoted message's index in `messages`. The model gets them too, apart from `text`, so you decide how to put them in its prompt;
- `error`, `errorAction` (the `{ value, label }` of the error's action, if it had one), `stopped` and `feedback`;
- `thinking` and `sources`, and `suggestions`, the follow-ups, which only the newest message that has them shows;
- `tools`, the tool calls. One that ran partway through the words has `at`, how many characters of `text` came before it, and shows there; without `at` it shows above the text;
- while a reply streams in, `streaming: true`, `thinking.done: false` and `running: true` on a tool still running. A finished conversation has none of them;
- a `question` with its `answer`, a set of `questions` with its `answers`, an `approval` with its `decision`, or a `plan` with its `decision`.

Attachments are kept as they were sent: `File` objects, which don't survive `JSON.stringify`. See [Attachments](#attachments) for saving them.

## Attachments

Turn on the composer's attachments, and people can attach files with **+**, by dropping them on the box, or by pasting them. They show in the box before sending, as thumbnails for images and cards with the type and size for other files, each with a × to remove it. `drop-target` picks where files can be dropped: on the box (`box`, the default), anywhere on the chat (`chat`), or anywhere on the page (`page`). While files are dragged over the chat or the page, **Drop files to attach** shows over it. Once sent, they show above the message, and an image opens full size when pressed.

```html
<ai-chat drop-target="chat">
  <ai-composer attachments accept="image/*,application/pdf,text/*" max-files="5" max-size="5000000"></ai-composer>
</ai-chat>
```

The model gets them twice: as `prompt.files`, the `File` objects just sent, and in `messages`, as each message's `attachments`, so earlier files can go with each request. `readAttachment(attachment)` reads one for an API: it resolves to `{ name, type, size, data, url, text? }`, with the bytes as base64 in `data`, a `data:` address in `url`, and the contents in `text` for a text file. `attachmentKind(attachment)` says whether it's an `"image"` a model can see (PNG, JPEG, GIF or WebP), a `"pdf"`, `"text"` or another `"file"`.

```ts
import { attachmentKind, readAttachment } from "@samyakbhuta/ui-components/ai-chat";

// Anthropic's content blocks for a message of yours: images and PDFs as themselves, text as text.
async function content(message: ChatMessage) {
  const blocks = [];
  for (const attachment of message.attachments ?? []) {
    const file = await readAttachment(attachment);
    if (!file) continue; // saved by name only
    const kind = attachmentKind(attachment);
    if (kind === "image") blocks.push({ type: "image", source: { type: "base64", media_type: file.type, data: file.data } });
    else if (kind === "pdf") blocks.push({ type: "document", source: { type: "base64", media_type: file.type, data: file.data } });
    else if (file.text !== undefined) blocks.push({ type: "text", text: `<file name="${file.name}">\n${file.text}\n</file>` });
  }
  return [...blocks, { type: "text", text: message.text }];
}
```

[Connecting a real model](https://github.com/samyakbhuta/ui-components/blob/main/docs/connecting-a-real-model.md#images-and-files) does the same for Anthropic's API and OpenAI-compatible ones.

`connectChats()` from `ai-chat-list` already does this for saved chats. To save a chat yourself with its files, turn each into plain data first with `storeAttachment(attachment, { maxSize })`: `{ name, type, size, url }`, with the file as a `data:` address when it's at most `maxSize` bytes (1 MB by default). A bigger file keeps its name, type and size, so it still shows in the message, without its contents. `readAttachment()` reads a stored one back from its `url`.

```ts
import { storeAttachment } from "@samyakbhuta/ui-components/ai-chat";

chat.addEventListener("chatchange", async (event) => {
  const messages = await Promise.all(
    event.detail.value.map(async (message) =>
      message.attachments ? { ...message, attachments: await Promise.all(message.attachments.map((file) => storeAttachment(file))) } : message,
    ),
  );
  localStorage.setItem("chat", JSON.stringify(messages));
});
```

`localStorage` holds about 5 MB per site, so keep `maxSize` small there, or store files in IndexedDB or on your server and save their addresses as `url`.

## Setting it up in markup

An `<ai-composer>` or `<ai-transcript>` written inside is used instead of a new one, so you can set it up with attributes. A child with `slot="empty"` shows while the chat is empty, above the starters:

```html
<ai-chat style="height: 80vh">
  <h2 slot="empty">What can I help with?</h2>
  <ai-composer attachments voice history></ai-composer>
</ai-chat>
```

## Translation

| String | Default |
| --- | --- |
| `stopped` | `Stopped` |
| `working` | `Working…`: in a reply, after three pulsing dots, until anything arrives in it |
| `error` | `Something went wrong. Press Retry to try again.`: for errors with no message |
| `empty` | `The model ended without a reply. Press Retry to try again.`: a reply that ended with nothing in it |
| `slow` | `Still thinking. This model can be slow.`: under a reply with no words after `slow-after` seconds |
| `slowModel` | `Try another model` |
| `slowStop` | `Stop` |
| `editing` | `Editing your message. Later messages will be removed.`: over the prompt while a message is edited |
| `editingCancel` | `Cancel` |
| `noModel` | `No model is connected. Set the chat's model property.` |
| `starters` | `Suggestions`: the starters' accessible name |
| `followUps` | `Follow-up questions` |
| `answerPlaceholder` | `Answer the question above, or type your answer` |
| `approvalPlaceholder` | `Allow or deny above, or tell it what to do instead` |
| `planPlaceholder` | `Accept or reject the plan above, or say what to change` |
| `approvalSendConfirm(name)` | `Denies ${name}, and tells it what's typed instead`: while an approval waits, what's typed denies it, so an agent pressing Send message asks the person first. `""` lets it |
| `planSendConfirm` | `Asks for changes to the plan, as typed`: the same while a plan waits |
| `locked(resetsAt)` | `Sending is paused until 3:00 PM.`, or `Sending is paused. See the notice above.` without a reset time: under the box while a notice locks it |

The parts the chat makes have words of their own. Give them in `strings` too, under the part's name, and the chat passes them on to every one it shows, including those already on the page:

```ts
chat.strings = {
  stopped: "Arrêté",
  message: { copy: "Copier", copied: "Copié", retry: "Réessayer", edit: "Modifier" },
  thinking: { thinking: "Réflexion…", thoughtFor: (duration) => `Réflexion : ${duration}` },
  toolCall: { running: (name) => `${name} en cours…`, done: (name) => `${name} : terminé` },
  sources: { heading: "Sources" },
  question: { send: "Envoyer", other: "Autre" },
  approval: { allow: "Autoriser une fois", always: "Toujours autoriser", deny: "Refuser" },
  plan: { accept: "Accepter", reject: "Refuser", revise: "Modifier…", acceptWith: (label) => `Accepter en ${label}` },
};
```

| Key | Words for |
| --- | --- |
| `message` | Every message: Copy, Retry, Edit and the rest. See [`<ai-message>`'s Translation](../ai-message/README.md#translation). |
| `thinking` | The thinking line. See [`<ai-thinking>`'s](../ai-thinking/README.md#translation). |
| `toolCall` | Tool calls. See [`<ai-tool-call>`'s](../ai-tool-call/README.md#translation). |
| `sources` | Sources. See [`<ai-sources>`'s](../ai-sources/README.md#translation). |
| `question` | Questions. See [`<ai-question>`'s](../ai-question/README.md#translation). |
| `approval` | Approvals. See [`<ai-approval>`'s](../ai-approval/README.md#translation). |
| `plan` | Plans. See [`<ai-plan>`'s](../ai-plan/README.md#translation). |
| `questions` | Sets of questions: the arrows, Continue and the summary. See [`<ai-questions>`'s](../ai-questions/README.md#translation). |
| `notice` | Notices: the reset line, Dismiss and the tone's word. See [`<ai-notice>`'s](../ai-notice/README.md#translation). |
| `card` | Status cards: Details and the tone's word. See [`<ai-card>`'s](../ai-card/README.md#translation). |
| `cardList` | Lists of cards: the heading with its count. See [`<ai-card-list>`'s](../ai-card-list/README.md#translation). |

Leave a key out and that part keeps its own defaults. The composer and the transcript have theirs through `chat.composer.strings` and `chat.transcript.strings`.

## Safety

Replies render with `<ai-message>`'s Markdown renderer, which never parses text as HTML. Tool input and output, questions, choices and approvals are shown as text. A model's output can't add markup or run script.

## Browser agents (WebMCP)

Everything inside is a ui-sdk part, so ui-sdk's `registerTools` can offer the chat to the agent built into a browser, through [WebMCP](https://webmachinelearning.github.io/webmcp/)'s `document.modelContext`. The agent gets three tools, `snapshot`, `query` and `act`, and with them types a prompt, presses Send message, answers a question or presses Stop:

```js
import { createAgent, registerTools } from "@ui-sdk/web/agent";

// A step on a control marked for the person, like Allow once, runs only if they say yes.
registerTools(createAgent(), {
  allow: (step) => !step.confirm || askThePerson(step.confirm),
});
```

`step.confirm` is the mark's sentence, like "Allows run_command to run, this once". `askThePerson` is yours: return `true`, `false` or a promise of one. The chat shell asks in a ui-sdk Alert Dialog marked `data-agent-hidden`, so the agent can't answer it; see `src/experiments/chat-shell/webmcp.ts`. Return `false` instead to refuse those steps outright.

The guide's [recipe 9](../../../../docs/making-ai-chat-your-own.md#9-letting-a-browsers-agent-use-it) is a whole page that does this, asking with ui-sdk's `confirm()`.

In a browser without WebMCP it does nothing. WebMCP is still a draft, behind a flag in Chrome. To try it in any browser, load the [W3C polyfill](https://github.com/w3c-oss/webmcp-polyfill) first and call the tools with `document.modelContext.executeTool()`. Chrome's own WebMCP takes the input as a JSON string, so pass `JSON.stringify({ steps: [...] })`; the polyfill, like the draft, takes the object itself. The chat shell registers its tools this way, and its browser test loads the polyfill to drive them.

## Accessibility

- **Screen readers:**
  - The transcript reads each finished reply out once, not every word as it streams in.
  - It reads out the slow-reply line once, as it appears.
  - Edit reads out that you're editing, and what sending does.
  - It also reads out a question, an approval or a plan that's waiting, with "Waiting for your answer", "Waiting for your approval" or "Waiting for your review".
- **Focus:**
  - It stays in the message box while you chat. Edit moves it there, and Cancel leaves it there.
  - A question, an approval or a plan doesn't take it. People move to the card, or type their answer.
- Everything inside is a ui-sdk part, so keyboard use, ARIA and ui-sdk's agent bridge work as they do for each component.
- An agent decides nothing on an approval or a plan by itself: each choice asks the person first, and so does Send message while one waits, since what's typed then decides it.

## Styling

The CSS sits in the `ai-chat` cascade layer.
- **Custom properties:** `--ai-chat-gap`, the space between the conversation and the composer (`0.75rem`), and `--ai-chat-muted`. `--ai-chat-max-width` keeps the messages and the composer to a centred column (`100%`), and `--ai-chat-inset` is the least room on each side of it (`0.75rem`). The conversation still scrolls the chat's full width, so give the chat the whole pane and set a column width: the scrollbar then sits at the pane's edge, clear of the messages, even where it is drawn over the content (macOS, phones).
- **Parts:** `[data-part="starters"]` and `follow-ups`.
- **Slot parts**, from the `chat` primitive's slots, each with its `data-slot`:
  - `<ai-chat-pending>` (`chat-pending`): the Working… line in a reply that has nothing in it yet. It holds `<ai-chat-pending-indicator>` (`chat-pending-indicator`), three dots that pulse in turn (the element and its `::before` and `::after`), hidden from screen readers, and `<ai-chat-pending-label>` (`chat-pending-label`), with `strings.working`. The dots stop pulsing with reduced motion.
  - `<ai-chat-stopped>` (`chat-stopped`): Stopped, under a reply that was stopped.
  - `<ai-chat-slow>` (`chat-slow`): the slow-reply line, holding `<ai-chat-slow-label>` (`chat-slow-label`) with `strings.slow`, and two ui-sdk Buttons, `[data-action="model"]` and `[data-action="stop"]`. On a touch screen each takes a 44px tap.
- `ai-chat[waiting]` styles a chat that's waiting on the person.

Set its custom properties on `ai-chat` itself, or once on an element around it, like `:root`. Custom properties for the parts inside, like `--ai-composer-accent` or `--ai-message-bubble`, can go on `ai-chat` too, to style just that chat.

Style the parts inside through their own custom properties and parts.

**Before the script loads.** The chat adds its CSS when its script runs, so until then the browser lays `<ai-chat>` out as plain text and the page jumps once it loads. To keep the chat at its size from the first paint, also link its stylesheet in the page's head: `<link rel="stylesheet" href="node_modules/@samyakbhuta/ui-components/dist/css/ai-chat.css">`, or `import "@samyakbhuta/ui-components/ai-chat.css"`. It keeps what's inside the chat hidden until the script runs.

## Tests

`runner.test.ts` covers the runner without any DOM: streaming into plain data, a question answered through `answer()`, Stop, Retry, errors and their actions, Always allow and answering a saved card.

`ai-chat.test.ts` covers:
- streaming, a promise, Stop and the signal;
- errors with `chaterror`, and Retry, and an error's action with `erroraction`, saved and restored;
- the slow-reply line, its buttons and `slowaction`, and a reply that ended empty;
- thinking, tools, sources and follow-ups;
- each message's time, and the reply's model, from the composer or a `model` chunk;
- quoting into the box, quotes sent and saved, and going back to the quoted message;
- questions, approvals and plans, pressed and typed;
- Always allow;
- restoring a saved chat and answering its open question;
- no model;
- starters, and setting it up in markup;
- `chatchange`'s and `chaterror`'s details, and that they don't bubble;
- an agent using the whole chat: everything it sees is named, it types and sends, answers a question, and is refused, then allowed, an approval;
- a runner made outside the chat, and two chats sharing one;
- driving the chat without a runner, from its events.
