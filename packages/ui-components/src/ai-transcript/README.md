# `<ai-transcript>`

The scrolling conversation. It follows a reply as it streams while you're at the bottom, stays where you put it when you scroll up to read, and offers **Jump to latest**. Screen readers hear each finished reply once, not every word as it arrives. If the reply asks an [`<ai-question>`](../ai-question/README.md) asks for approval with an [`<ai-approval>`](../ai-approval/README.md), or proposes an [`<ai-plan>`](../ai-plan/README.md), they hear that too, and that it's waiting on them. A reply with an [`<ai-notice>`](../ai-notice/README.md), like a usage limit, is read with the notice.

Its children are your messages, usually [`<ai-message>`](../ai-message/README.md) elements: `transcript.append(message)`.

It's built as a ui-sdk primitive, `transcript` (in `transcript.ts`), rendered as custom elements with ui-sdk's `createParts`. It follows its end with ui-sdk's `createStickToBottom`, and reads replies out through ui-sdk's shared live region.

Live examples: run `npm run dev` and open [`/experiments/ai-composer.html#transcript`](../../../../experiments/ai-composer.html).

## Quick start

```ts
import "@samyakbhuta/ui-components/ai-transcript"; // registers <ai-transcript> and loads its CSS
```

```html
<ai-transcript style="height: 30rem">
  <p slot="empty">What can I help with?</p>
</ai-transcript>
```

```ts
transcript.append(Object.assign(document.createElement("ai-message"), { from: "user", text: "Hi" }));
```

The element is the scroll container, so give it a height, or put it in a grid or flex row that gives it one, as the chat shell does.

## Behavior

- **A soft top edge.** Once you scroll down, the top edge fades, so a heading half out of view looks scrolled rather than cut. At the top, with nothing above, it doesn't.
- **Following.** While you're at the bottom, growing content keeps the newest line in view. Scroll up, with the wheel, a swipe, the scrollbar or PageUp, and it stops following; scroll back down and it follows again. Keys a widget in a message uses, like the arrow keys on a question's choices, keep it following. So does the browser moving the text as it rewraps, like when a page opens beside the chat and narrows it.
- **A card too tall to show whole.** When a card that waits on you arrives at the bottom, like a question or an approval, and there's no room for all of it, the conversation rests at the card's top, so you read what it asks first. It keeps to that as the room changes, like when a phone's keyboard opens, until you touch, scroll or tab into the conversation. Jump to latest stays out of the way while the card shows, and once it's answered, the conversation follows again. If you've scrolled up to read, a new card doesn't move you.
- **Your messages.** A new message with `from="user"` always brings the conversation back to the bottom.
- **Jump to latest.** When you've scrolled away from the bottom, a button floats above it. It scrolls smoothly, or instantly with Reduce motion, and keeps focus in the conversation.
- **Waiting for your answer.** When something below waits on you and none of it is in view, the same button says so instead, in the accent colour with a pulsing dot: "Waiting for your answer" for an [`<ai-question>`](../ai-question/README.md) or [`<ai-questions>`](../ai-questions/README.md), "Waiting for your approval" for an [`<ai-approval>`](../ai-approval/README.md), "Waiting for your review" for an [`<ai-plan>`](../ai-plan/README.md), and "Sending is paused" for an [`<ai-notice>`](../ai-notice/README.md) that isn't `info`. While any of the card shows, the card says it waits, so the button doesn't repeat it. Pressing it scrolls the whole message with the card into view, down to its time and buttons (to the bottom, following again, when it's the newest message), or the card from its top when it's too tall for that, and focuses the card, so it can be answered at once: its first choice, or else its first button or link, or else its text box. Once the card is answered, decided or gone, the button is Jump to latest again.
- **Empty state.** A child with `slot="empty"` shows, centred, until the first message arrives. When it's taller than the room, like a greeting with starters on a small phone, it opens at its top.
- **Busy.** While any message has `streaming`, the transcript is `aria-busy="true"`.
- **Announcements.** When an assistant message fires `messagecomplete`, which the transcript hears on its way down to the message, its text is read out once through ui-sdk's shared polite live region. The transcript itself isn't a live region, so streaming text isn't read word by word.

## Attributes, properties and methods

| Member | What it does |
| --- | --- |
| `announce="none"` | Stops reading finished replies out. |
| `quotable` | Selecting words in a message offers a Quote button over them. See [Quoting](#quoting). `quotable` is also a property. |
| `for` | The id of an [`<ai-composer>`](../ai-composer/README.md): Quote adds the words to it with `api.addQuote()`. |
| `aria-label` | Names the conversation. It defaults to `strings.label`. |

| `strings` | Words to replace: `label` (`Conversation`), `jump` (`Jump to latest`), `quote` (`Quote`), `quoteSelection` (`Quote selection`, on a touch screen), `quoteSource(kind, name)`, the label for words from a card, with `kind` being `plan`, `tool`, `approval`, `question`, `questions`, `notice`, `sources` or `thinking` (`Plan: …`, the tool or notice's name, `Question: …`, `Questions`, `Sources`, `Thinking`), `jumpWaiting(kind)`, the button while a card below waits, with `kind` being `answer`, `approval`, `review` or `notice` (`Waiting for your answer`, `Waiting for your approval`, `Waiting for your review`, `Sending is paused`), `reply(text)`, what's read out for a finished reply, `waiting(question)`, read after it for each [`<ai-question>`](../ai-question/README.md) in the reply still waiting for an answer (`${question} Waiting for your answer.`), `approval(label)`, the same for each [`<ai-approval>`](../ai-approval/README.md) still waiting for a decision (`${label} Waiting for your approval.`), `plan(heading)`, the same for each [`<ai-plan>`](../ai-plan/README.md) (`${heading} Waiting for your review.`), `questions(first, count)`, for each [`<ai-questions>`](../ai-questions/README.md) set (`${count} questions, starting with: ${first} Waiting for your answers.`), and `notice(heading, text, resets)`, for each [`<ai-notice>`](../ai-notice/README.md) that still applies (each part, as a sentence). |

Its methods are on `api`, like ui-sdk's elements:

| Method | What it does |
| --- | --- |
| `api.scrollToLatest({ smooth })` | Scrolls to the newest message and follows again. |
| `api.isFollowing()` | `true` while it follows new content, and while it's empty, since the first message is followed. The element also has `data-following` then. |
| `api.release()` | Stops following, as scrolling up does. |
| `api.getWaiting()` | The newest card still waiting on the person (a question, an approval, a plan, or a notice that isn't `info`), or `null`. |

| Event | `detail` | When |
| --- | --- | --- |
| `messagequote` | `{ value, reason, source }` | Quote was pressed over words selected in a message. `value` is `{ text, message, from, source? }`: the words, the message, who wrote it, and the card they came from. `reason` is `"press"`, and `source` how it was pressed, like `"mouse"` or `"agent"`. Cancelable: `preventDefault()` stops them going into the composer named by `for`, so you can add them your own way. It doesn't bubble: listen on the transcript. |

```ts
transcript.strings = {
  label: "Conversation avec l'assistant",
  jump: "Aller au dernier message",
  reply: (text) => `Réponse : ${text}`,
};
```

## Quoting

With `quotable`, selecting words in one message, by mouse, touch or keyboard, shows a **Quote** button just above them (below, when there's no room above). On a touch screen, where the phone draws its own Copy and Translate menu over the selection, it shows as a **Quote selection** pill at the bottom of the conversation instead, in Jump to latest's place, and the selection is kept even if the tap clears it. Pressing it fires `messagequote`, adds the words to the composer named by `for`, and clears the selection. Escape hides it. Words anywhere in one message count, including its cards: a plan, a tool call's input and result, a question, an approval, a notice, sources or thinking. Words across two messages don't, nor words in buttons, text boxes, or the message's own time and action row. Words from a card are labelled with it, in `detail.value.source`, like "Plan: Surprise party" or "run_command", from `strings.quoteSource`.

```html
<ai-transcript quotable for="box">…</ai-transcript>
<ai-composer id="box"></ai-composer>
```

[`<ai-chat>`](../ai-chat/README.md) turns it on for you, and links each quote back to its message.

## Styling

The CSS sits in the `ai-transcript` cascade layer. `--ai-transcript-gap` sets the space between messages (`1.25rem`), and `--ai-transcript-waiting` the button's colour while something waits (blue, at least 4.5:1 in light and dark). `--ai-transcript-max-width` keeps the messages to a centred column inside the scroll area (`100%`), and `--ai-transcript-inset` is the least room on each side (`0`): let the element span the pane and set these, and its scrollbar sits at the pane's edge instead of over the messages. Both work out from the width of the element's container, so the element should fill it. A page rule that sets `padding-inline` replaces them. Parts: `[data-part="jump-bar"]` (a zero-height sticky bar at the bottom), `jump` (the button, with `data-waiting` while it points to a waiting card), `jump-dot`, `jump-label`, `quote-button` (the floating Quote button, with `data-docked` on a touch screen, and `data-offscreen` while its words are scrolled out of view). The element works out where Quote goes and hands it to the stylesheet as `--_quote-top` and `--_quote-left`. The element has `aria-busy` while a message streams, `data-following` while it follows, and `data-at-y-start` while it's scrolled to the top (the name ui-sdk's Scroll Area uses). Without it, there's content above, so the top edge fades in over `--ai-transcript-fade` (`1.5rem`) with a `mask-image`, and a line scrolled half out of view looks scrolled rather than cut. `0` turns the fade off. The same length is its `scroll-padding-block-start`, so a card scrolled to by its top lands clear of the fade. Being a mask, it suits any background, and the top of the scrollbar fades with it.

Set its custom properties on `ai-transcript` itself, or once on an element around it, like `ai-chat` or `:root`, and every `<ai-transcript>` inside takes them.

## Accessibility

- It's a region named "Conversation", and it can take focus so it scrolls from the keyboard.
- Finished replies are announced once, after `aria-busy` clears, through ui-sdk's shared live region.
- Jump to latest is a real button, and it shows only when there's something below.
- Jump to latest and Quote are ui-sdk Buttons, so AI agents can press them too, by their text, while they show.
- Quote is a real button, after the messages in the tab order, so it can be reached from the keyboard once words are selected. Pressing it keeps the selection it quotes, and Escape hides it.
- While something waits, the button's name says what for, in words, not only by colour and the dot. Pressing it moves focus into the card. The dot keeps still with Reduce motion, and in Windows high contrast mode the button takes system colours.

## Files

- `transcript.ts`: the primitive: its options, state, `api` and slots, following its end with `createStickToBottom`.
- `ai-transcript.ts`: the elements, rendered from the primitive: the jump button, quoting and announcements.
- `ai-transcript.css`: its styles.
- `ai-transcript.test.ts`: tests for naming, part order, busy state, announcements, following (and widget keys that keep it, and starting empty), the waiting card, quoting and what it reports, and the primitive on a server.
