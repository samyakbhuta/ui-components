import "../ai-approval/ai-approval.ts";
import "../ai-card/ai-card.ts";
import "../ai-card-list/ai-card-list.ts";
import "../ai-composer/ai-composer.ts";
import "../ai-message/ai-message.ts";
import "../ai-notice/ai-notice.ts";
import "../ai-plan/ai-plan.ts";
import "../ai-question/ai-question.ts";
import "../ai-questions/ai-questions.ts";
import "../ai-sources/ai-sources.ts";
import "../ai-suggestions/ai-suggestions.ts";
import "../ai-thinking/ai-thinking.ts";
import "../ai-tool-call/ai-tool-call.ts";
import "../ai-transcript/ai-transcript.ts";
import { announce, type ChangeSource } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import type { AiApprovalElement } from "../ai-approval/ai-approval.ts";
import type { AiCardElement, CardActionDetail } from "../ai-card/ai-card.ts";
import type { AiCardListElement, CardOpenDetail } from "../ai-card-list/ai-card-list.ts";
import type { AiComposerElement, ComposerPrompt, ComposerQuote } from "../ai-composer/ai-composer.ts";
import type { AiMessageElement, MessageAttachment, MessageErrorActionDetail, MessageInsert } from "../ai-message/ai-message.ts";
import { type AiNoticeElement, type NoticeActionDetail, resetDate } from "../ai-notice/ai-notice.ts";
import type { AiPlanElement } from "../ai-plan/ai-plan.ts";
import type { AiQuestionElement } from "../ai-question/ai-question.ts";
import type { AiQuestionsElement } from "../ai-questions/ai-questions.ts";
import type { Source } from "../ai-sources/ai-sources.ts";
import type { Suggestion } from "../ai-suggestions/ai-suggestions.ts";
import type { AiThinkingElement } from "../ai-thinking/ai-thinking.ts";
import type { AiToolCallElement } from "../ai-tool-call/ai-tool-call.ts";
import type { AiTranscriptElement } from "../ai-transcript/ai-transcript.ts";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import {
  chat,
  lockedBy,
  typedAnswer,
  type ChatAnswerReason,
  type ChatCardChanges,
  type ChatAnswerValue,
  type ChatEditValue,
  type ChatPressReason,
  type ChatSendReason,
  type ChatSlowAction,
} from "./chat.ts";
import { attachmentFile } from "./attachments.ts";
import { lastIndex } from "./runner.ts";
import type {
  ChatAnswer,
  ChatCardKind,
  ChatCardList,
  ChatChangeReason,
  ChatMessage,
  ChatModel,
  ChatPrompt,
  ChatRunner,
  ChatStatus,
  ChatStatusCard,
  ChatStrings,
  ChatWaiting,
} from "./types.ts";
import styles from "./ai-chat.css?inline";

export { chat, defaultChatStrings } from "./chat.ts";
export type { ChatAnswerReason, ChatAnswerValue, ChatCardChanges, ChatEditValue, ChatOptions, ChatPressReason, ChatSendReason, ChatSlowAction } from "./chat.ts";
export { createChatRunner } from "./runner.ts";
export { attachmentKind, attachmentType, readAttachment, storeAttachment } from "./attachments.ts";
export type { AttachmentData, AttachmentKind } from "./attachments.ts";
export type { ChatRunnerOptions } from "./runner.ts";
export type * from "./types.ts";

/** What `chatchange` carries in `event.detail`: the conversation as `value`, and why it changed. */
export type ChatChangeDetail = { value: ChatMessage[]; reason: ChatChangeReason; source: ChangeSource };
/** What `chaterror` carries in `event.detail`: what the model threw as `value`. */
export type ChatErrorDetail = { value: unknown; reason: "model"; source: ChangeSource };
/** What `chatsend` carries in `event.detail`: the prompt as `value`. */
export type ChatSendDetail = { value: ChatPrompt; reason: ChatSendReason; source: ChangeSource };
/** What `chatanswer` carries in `event.detail`: which message's card, and the answer. */
export type ChatAnswerDetail = { value: ChatAnswerValue; reason: ChatAnswerReason; source: ChangeSource };
/** What `chatstop` carries in `event.detail`. */
export type ChatStopDetail = { value: null; reason: ChatPressReason; source: ChangeSource };
/** What `chatretry` carries in `event.detail`: the index of the reply asked again. */
export type ChatRetryDetail = { value: number; reason: ChatPressReason; source: ChangeSource };
/** What `chatedit` carries in `event.detail`: which message is replaced, and the prompt that replaces it. */
export type ChatEditDetail = { value: ChatEditValue; reason: ChatSendReason; source: ChangeSource };
/** What `slowaction` carries in `event.detail`: which button on the slow-reply line, `"model"` or `"stop"`. */
export type ChatSlowActionDetail = { value: ChatSlowAction; reason: ChatPressReason; source: ChangeSource };

/** The events this element fires, by name. Like ui-sdk's, they don't bubble: listen on the chat. */
export type ChatEvents = {
  chatchange: CustomEvent<ChatChangeDetail>;
  chaterror: CustomEvent<ChatErrorDetail>;
  /** A prompt is about to be sent. Cancelable. */
  chatsend: CustomEvent<ChatSendDetail>;
  /** A card is about to be answered. Cancelable. */
  chatanswer: CustomEvent<ChatAnswerDetail>;
  chatstop: CustomEvent<ChatStopDetail>;
  /** Retry was pressed. Cancelable. */
  chatretry: CustomEvent<ChatRetryDetail>;
  /** An edited message is about to replace the one it was, and everything after it. Cancelable. */
  chatedit: CustomEvent<ChatEditDetail>;
  /** Try another model or Stop was pressed on the slow-reply line. Cancelable. */
  slowaction: CustomEvent<ChatSlowActionDetail>;
  /** A failed reply's error action was pressed, like Connect AI, passed on with the message's `index`. Cancelable. */
  erroraction: CustomEvent<ChatErrorActionDetail>;
  /** A notice's button or link was pressed, passed on from the `<ai-notice>`. Cancelable. */
  noticeaction: CustomEvent<NoticeActionDetail>;
  /** A status card's button was pressed, passed on from the `<ai-card>` with which card. Cancelable. */
  cardaction: CustomEvent<ChatCardActionDetail>;
  /** A row of a list of cards was opened, passed on from the `<ai-card-list>` with which list. Cancelable. */
  cardopen: CustomEvent<ChatCardOpenDetail>;
};

/** What the chat's `erroraction` carries: the action's `value`, and the failed reply's `index`. */
export type ChatErrorActionDetail = MessageErrorActionDetail & { index: number };
/** What the chat's `cardaction` carries: the action's `value`, the card's `id`, and the message's `index`. */
export type ChatCardActionDetail = CardActionDetail & { card: string; index: number };
/** What the chat's `cardopen` carries: the row's `value`, the list's `id`, and the message's `index`. */
export type ChatCardOpenDetail = CardOpenDetail & { list: string; index: number };

/** Every event `<ai-chat>` takes listeners for: its own and the usual HTML ones. */
export interface ChatElementEventMap extends HTMLElementEventMap, ChatEvents {}

/**
 * `<ai-chat>`: a whole chat in one tag. It's ui-sdk's `chat` primitive (`chat.ts`), whose state is
 * the conversation as plain data, rendered with the other components. Give it a `model`, or a
 * `runner` from `createChatRunner()`, and the runner streams replies into it; or drive `messages`
 * and `status` yourself from its events. See README.md beside this file.
 */
export interface AiChatElement extends HTMLElement {
  /** Your model. The chat makes a runner for it. */
  model: ChatModel | null | undefined;
  /** Runs the conversation. Set it to share one runner, or leave it and set `model`. */
  runner: ChatRunner | null | undefined;
  /** The conversation, as plain data. Set it to show a saved one; it stops any reply that's coming in. */
  messages: ChatMessage[];
  /** `idle`, `streaming` or `waiting`. With a runner it's the runner's; without one, set it yourself. */
  status: ChatStatus;
  /** Starters, shown while the chat is empty. */
  suggestions: Suggestion[] | undefined;
  /** The message box floats over the conversation, which scrolls on under it. */
  floating: boolean | undefined;
  /** Starts wide code in replies wrapped, instead of scrolling, as for `<ai-message>`. */
  wrapCode: boolean | undefined;
  /** Where files can be dropped, when the message box takes attachments: `"box"`, `"chat"` or `"page"`. Unset leaves it to the message box. */
  dropTarget: "box" | "chat" | "page" | undefined;
  /** Tools chosen with Always allow, which aren't asked about again. */
  alwaysAllowed: string[];
  /** Seconds a reply can show no words before the chat says it's slow. Defaults to 20; 0 turns it off. */
  slowAfter: number | undefined;
  /** The actions each reply offers, as for `<ai-message>`. Defaults to `copy retry`. */
  actions: string | string[] | undefined;
  strings: Partial<ChatStrings> | undefined;
  /** True while a reply comes in. */
  readonly busy: boolean;
  /** True while a question, an approval or a plan waits on the person. */
  readonly waiting: boolean;
  /** True while a notice locks the message box. */
  readonly locked: boolean;
  /** True while a reply has shown no words for `slowAfter` seconds, and the chat says so. */
  readonly slow: boolean;
  /** The composer inside, to set up modes, models, attachments and the like. */
  readonly composer: AiComposerElement;
  /** The transcript inside. */
  readonly transcript: AiTranscriptElement;
  /** Sends a prompt, as typing it and pressing Send does. Returns false when nothing was sent. */
  send(text: string): boolean;
  /** Stops the reply that's coming in. */
  stop(): void;
  /** Asks again for the newest reply. Returns false when there's nothing to retry. */
  retry(): boolean;
  /** Empties the conversation. */
  clear(): void;
  /** Unlocks the message box a notice locked. Returns false when it wasn't locked. */
  unlock(): boolean;
  /**
   * Changes a status card in place, like `updateCard("water", { status: "Paused", tone: "paused" })`:
   * the newest card or list with this `id`, or list row with this `value`. Returns false when there's none.
   */
  updateCard(id: string, changes: ChatCardChanges): boolean;
  api: {
    /** Sends a prompt; while a card waits, what's typed answers it. */
    send(prompt: ChatPrompt): boolean;
    /** Answers the card in the message at `index`. */
    answer(index: number, answer: ChatAnswer): boolean;
    stop(): void;
    retry(index?: number): boolean;
    /** Puts your message at `index` in the box to edit, as its Edit button does. */
    startEdit(index: number): boolean;
    /** Stops editing, and puts the box back as it was. */
    cancelEdit(): boolean;
    /** Replaces your message at `index`, drops everything after it and asks again. */
    edit(index: number, prompt: ChatPrompt): boolean;
    rate(index: number, feedback: "good" | "bad" | null): boolean;
    unlock(): boolean;
    updateCard(id: string, changes: ChatCardChanges): boolean;
    clear(): void;
    /** Presses a button on the slow-reply line: `"stop"` stops the reply; `"model"` only fires `slowaction`. */
    slowAction(value: ChatSlowAction): boolean;
    /** The card the conversation waits on, or null. */
    getWaiting(): ChatWaiting | null;
    /** The index of the message being edited in the box, or null. */
    getEditing(): number | null;
    getRunner(): ChatRunner | null;
  };
  addEventListener<K extends keyof ChatElementEventMap>(
    type: K,
    listener: (this: AiChatElement, event: ChatElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ChatElementEventMap>(
    type: K,
    listener: (this: AiChatElement, event: ChatElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

/** The parts the chat makes, and which key of `strings` holds each one's words. */
const partWords = {
  "ai-message": "message",
  "ai-thinking": "thinking",
  "ai-tool-call": "toolCall",
  "ai-sources": "sources",
  "ai-question": "question",
  "ai-approval": "approval",
  "ai-plan": "plan",
  "ai-questions": "questions",
  "ai-notice": "notice",
  "ai-card": "card",
  "ai-card-list": "cardList",
} as const;
type Part = keyof typeof partWords;

/** What each message element last showed, so a render only touches what changed. */
type Shown = {
  data: ChatMessage;
  element: AiMessageElement;
  keys: Record<string, string>;
  thinking: AiThinkingElement | null;
  tools: Map<string, AiToolCallElement>;
  cards: Map<string, HTMLElement>;
};

/** What was typed, quoted and attached in the box. */
type Draft = { text: string; quotes: ComposerQuote[]; files: File[] };

type Instance = ReturnType<typeof chat>;

const json = (value: unknown) => {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return String(Math.random());
  }
};

let count = 0;

/** Builds the chat once, then keeps its messages, cards and composer in line with the state. */
function render(el: AiChatElement, instance: Instance) {
  // The element's own getters may not be on it yet: a chat already in the page upgrades, and
  // renders, as the tag is defined, before the lines below `createParts` run.
  const composerOf = () => el.querySelector<AiComposerElement>(":scope > ai-composer")!;
  const transcriptOf = () => el.querySelector<AiTranscriptElement>(":scope > ai-transcript")!;
  const memory = remember(el, () => ({
    instance,
    built: false,
    id: `ai-chat-${++count}`,
    shown: [] as Shown[],
    strings: null as ChatStrings | null,
    placeholder: null as string | null,
    lock: null as { index: number; disabled: boolean; hint: string | null } | null,
    highlight: undefined as ReturnType<typeof setTimeout> | undefined,
    /** The drop-target the chat last gave its composer. */
    dropTarget: undefined as string | undefined,
    /** A reply shown before the runner adds one, while the model hasn't sent anything yet. */
    early: null as Shown | null,
    /** The slow-reply line, while a reply is slow. */
    slow: null as HTMLElement | null,
    /** The message being edited, and what was in the box before it. `kept` are its attachments the box can't hold. */
    edit: null as { index: number; draft: Draft; kept: MessageAttachment[]; line: HTMLElement } | null,
    /** An edit is being sent, so the box is about to empty by itself. */
    sending: false,
  }));
  memory.instance = instance;
  const api = () => memory.instance.api;
  const words = () => memory.instance.get().strings;
  const indexOf = (element: Element) => memory.shown.findIndex((shown) => shown.element === element || shown.element.contains(element));
  /** The label of the model chosen in the composer, for the reply's line. */
  const chosenModel = () => {
    const composer = composerOf();
    return composer.models?.find((option) => option.value === composer.model)?.label;
  };

  if (!memory.built) {
    memory.built = true;
    // Use a transcript and a composer written inside, so they can be set up in markup.
    let transcript = el.querySelector<AiTranscriptElement>(":scope > ai-transcript");
    let composer = el.querySelector<AiComposerElement>(":scope > ai-composer");
    if (!transcript) transcript = document.createElement("ai-transcript");
    if (!composer) composer = document.createElement("ai-composer");
    if (!composer.id) composer.id = `${memory.id}-composer`;
    for (const empty of el.querySelectorAll<HTMLElement>(":scope > [slot='empty']")) transcript.append(empty);
    const starters = document.createElement("ai-suggestions");
    starters.dataset.part = "starters";
    starters.slot = "empty";
    starters.for = composer.id;
    transcript.append(starters);
    el.append(transcript, composer);

    composer.addEventListener("promptsubmit", (event) => {
      if (memory.edit) {
        // Refused, the edited text stays in the box.
        if (!sendEdit(event.detail.value, event.detail.source)) event.preventDefault();
      } else submit(event.detail.value, event.detail.source);
    });
    composer.addEventListener("keydown", (event) => {
      // A menu over the box takes Escape first, and marks it handled.
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || !(event.target instanceof HTMLTextAreaElement)) return;
      if (!api().cancelEdit()) return;
      event.preventDefault();
      composer.focus();
    });
    // A suggestion is a message of its own, not the edit. This runs before it's put in the box.
    el.addEventListener("suggestionselect", () => void api().cancelEdit(), { capture: true });
    composer.addEventListener("promptstop", (event) => api().stop({ source: event.detail.source }));
    // Selected words in a message can be quoted into the box, and a quote takes you back to them.
    transcript.quotable = true;
    transcript.addEventListener("messagequote", (event) => {
      event.preventDefault();
      const { text, from, source, message } = event.detail.value;
      const index = indexOf(message);
      composerOf().api.addQuote({ text, from, ...(source ? { source } : {}), ...(index >= 0 ? { id: String(index) } : {}) });
    });
  }

  /** What's sent goes to the primitive; with a set of questions waiting, what's typed answers the one showing. */
  function submit(prompt: ComposerPrompt, source: ChangeSource) {
    const waiting = api().getWaiting();
    if (waiting?.kind === "questions") {
      const set = memory.shown[waiting.index]?.cards.get("questions") as AiQuestionsElement | undefined;
      const question = set?.querySelectorAll<AiQuestionElement>("ai-question")[set.index];
      if (!question) return;
      const answer = typedAnswer({ options: question.options, multiple: question.multiple }, prompt.text);
      if ("skipped" in answer) return;
      question.value = answer.value;
      question.api.submit();
      return;
    }
    api().send(prompt, { source, model: chosenModel() });
  }

  function sendEdit(prompt: ComposerPrompt, source: ChangeSource) {
    const { index, kept } = memory.edit!;
    memory.sending = true;
    try {
      return api().edit(index, prompt, { source, model: chosenModel(), attachments: kept });
    } finally {
      memory.sending = false;
    }
  }

  const readBox = (): Draft => {
    const composer = composerOf();
    return { text: composer.value, quotes: composer.quotes, files: composer.api.getFiles() };
  };
  function fillBox({ text, quotes, files }: Draft) {
    const composer = composerOf();
    composer.api.stopVoice();
    composer.api.clear();
    composer.value = text;
    if (quotes.length) composer.quotes = quotes;
    if (files.length) composer.api.addFiles(files);
  }

  /** Puts the message being edited in the box, with a line over it, or puts back what was there before. */
  function editBox(index: number | null, messages: ChatMessage[], strings: ChatStrings) {
    if (memory.edit && memory.edit.index !== index) {
      const { draft, line } = memory.edit;
      line.remove();
      memory.edit = null;
      if (index !== null) startEditing(index, messages[index], draft, strings);
      // Once sent, the composer empties the box after this, so the draft waits for that.
      else if (memory.sending) queueMicrotask(() => !memory.edit && fillBox(draft));
      else fillBox(draft);
    } else if (!memory.edit && index !== null) startEditing(index, messages[index], null, strings);

    if (memory.edit) {
      const label = memory.edit.line.querySelector("ai-chat-editing-label")!;
      if (label.textContent !== strings.editing) label.textContent = strings.editing;
      const cancel = memory.edit.line.querySelector("button")!;
      if (cancel.textContent !== strings.editingCancel) cancel.textContent = strings.editingCancel;
    }
    el.toggleAttribute("data-editing", index !== null);
    memory.shown.forEach(({ element }, at) => element.toggleAttribute("data-editing", at === index));
  }

  function startEditing(index: number, message: ChatMessage, draft: Draft | null, strings: ChatStrings) {
    const line = document.createElement("ai-chat-editing");
    line.slot = "header";
    const wrapper = document.createElement("ui-button");
    const press = document.createElement("button");
    press.type = "button";
    wrapper.append(press);
    wrapper.addEventListener("action", () => {
      api().cancelEdit();
      composerOf().focus();
    });
    line.append(document.createElement("ai-chat-editing-label"), wrapper);

    const files = (message.attachments ?? []).map((attachment) => ({ attachment, file: attachmentFile(attachment) }));
    memory.edit = { index, draft: draft ?? readBox(), kept: [], line };
    fillBox({ text: message.text, quotes: message.quotes ?? [], files: files.flatMap(({ file }) => file ?? []) });
    const held = new Set(composerOf().api.getFiles());
    memory.edit.kept = files.filter(({ file }) => !file || !held.has(file)).map(({ attachment }) => attachment);
    composerOf().append(line);
    announce(strings.editing);
  }

  /** A button on the slow-reply line was pressed. */
  function pressSlow(value: ChatSlowAction, source: ChangeSource) {
    // Try another model only fires slowaction: what fits is the app's to decide.
    if (api().slowAction(value, { source }) && value === "stop") composerOf().focus();
  }

  /** Puts the slow-reply line under the reply that's slow, or takes it away. */
  function slowLine(slow: boolean, strings: ChatStrings) {
    const reply = slow ? (memory.early ?? memory.shown.at(-1)) : null;
    if (!reply || reply.data.role !== "assistant") {
      memory.slow?.remove();
      memory.slow = null;
      return;
    }
    let line = memory.slow;
    if (!line) {
      line = memory.slow = document.createElement("ai-chat-slow");
      line.slot = "header";
      const label = document.createElement("ai-chat-slow-label");
      // ui-sdk Buttons, so people and agents press them by their labels.
      const button = (value: ChatSlowAction) => {
        const wrapper = document.createElement("ui-button");
        wrapper.dataset.action = value;
        const press = document.createElement("button");
        press.type = "button";
        wrapper.append(press);
        wrapper.addEventListener("action", (event) => pressSlow(value, (event as CustomEvent<{ source: ChangeSource }>).detail.source));
        return wrapper;
      };
      line.append(label, button("model"), button("stop"));
      announce(strings.slow);
    }
    if (line.parentElement !== reply.element) {
      // Under the thinking row or the Working… line, above the reply's words.
      const headers = reply.element.querySelectorAll(":scope > [slot='header']");
      const after = [...headers].filter((header) => header !== line).at(-1);
      if (after) after.after(line);
      else reply.element.prepend(line);
    }
    const label = line.querySelector("ai-chat-slow-label")!;
    if (label.textContent !== strings.slow) label.textContent = strings.slow;
    const model = line.querySelector<HTMLElement>("[data-action='model']")!;
    // Only where there's another model to pick.
    model.hidden = (composerOf().models?.length ?? 0) < 2;
    for (const [action, text] of [["model", strings.slowModel], ["stop", strings.slowStop]] as const) {
      const press = line.querySelector(`[data-action='${action}'] > button`)!;
      if (press.textContent !== text) press.textContent = text;
    }
  }

  /** Makes one of the chat's parts, with the words `strings` has for it. */
  function part<T extends Part>(tag: T): HTMLElementTagNameMap[T] {
    const element = document.createElement(tag);
    if (words()[partWords[tag]]) giveWords(element);
    return element;
  }
  function giveWords(element: Element) {
    const value = words()[partWords[element.localName as Part]];
    (element as Element & { strings: object }).strings = value ?? {};
  }

  /** Scrolls to a message and marks it for a moment, moving focus there so screen readers read it. */
  function highlight(message: AiMessageElement) {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    message.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    if (!message.hasAttribute("tabindex")) message.tabIndex = -1;
    message.focus({ preventScroll: true });
    message.setAttribute("data-highlighted", "");
    clearTimeout(memory.highlight);
    memory.highlight = setTimeout(() => message.removeAttribute("data-highlighted"), 2000);
  }

  function messageElement(data: ChatMessage): Shown {
    const element = part("ai-message");
    element.from = data.role;
    // A message's events don't bubble, so each one the chat makes is listened to here.
    element.addEventListener("messageaction", (event) => {
      if (event.detail.value === "retry") api().retry(indexOf(element), { source: event.detail.source, model: chosenModel() });
      else if (event.detail.value === "edit") {
        // The box holds the message until it's sent or cancelled.
        if (api().startEdit(indexOf(element))) composerOf().focus();
      }
    });
    // The app does what the error's action asks, like connecting a service, then may retry.
    element.addEventListener("erroraction", (event) => {
      const passed = new CustomEvent("erroraction", { detail: { ...event.detail, index: indexOf(element) }, cancelable: true });
      if (!el.dispatchEvent(passed)) event.preventDefault();
    });
    element.addEventListener("quoteopen", (event) => {
      const target = memory.shown[Number(event.detail.value.quote.id)];
      if (target?.element.isConnected) highlight(target.element);
    });
    element.addEventListener("messagefeedback", (event) => {
      const { value, source } = event.detail;
      queueMicrotask(() => api().rate(indexOf(element), value ?? null, { source }));
    });
    return { data, element, keys: {}, thinking: null, tools: new Map(), cards: new Map() };
  }

  /** Answers the card from its own event, once the card shows the answer. */
  const answerFrom = (card: HTMLElement, answer: ChatAnswer, source: ChangeSource) =>
    queueMicrotask(() => {
      const index = indexOf(card);
      if (index >= 0) api().answer(index, answer, { source });
    });

  function cardElement(kind: ChatCardKind, data: ChatMessage): HTMLElement {
    if (kind === "question") {
      const chunk = data.question!;
      const card = part("ai-question");
      card.question = chunk.question;
      card.options = chunk.options ?? [];
      card.multiple = chunk.multiple ?? false;
      card.other = chunk.other ?? false;
      card.max = chunk.max ?? null;
      card.skippable = chunk.skippable ?? false;
      card.placeholder = chunk.placeholder ?? "";
      card.label = chunk.label ?? "";
      card.inputMode = chunk.inputMode ?? "";
      card.addEventListener("answerchange", (event) => event.detail.value && answerFrom(card, event.detail.value, event.detail.source));
      return card;
    }
    if (kind === "approval") {
      const chunk = data.approval!;
      const card = part("ai-approval");
      card.name = chunk.name;
      if (chunk.label) card.label = chunk.label;
      if (chunk.description) card.description = chunk.description;
      card.input = chunk.input;
      card.always = chunk.always ?? false;
      card.reason = chunk.reason ?? false;
      card.addEventListener("decisionchange", (event) => event.detail.value && answerFrom(card, event.detail.value, event.detail.source));
      return card;
    }
    if (kind === "questions") {
      const chunk = data.questions!;
      const card = part("ai-questions");
      if (chunk.label) card.label = chunk.label;
      card.questions = chunk.questions;
      card.addEventListener("answerschange", (event) => {
        const answers = event.detail.value;
        if (answers) answerFrom(card, { answers }, event.detail.source);
      });
      return card;
    }
    const chunk = data.plan!;
    const card = part("ai-plan");
    if (chunk.heading) card.heading = chunk.heading;
    if (chunk.summary) card.summary = chunk.summary;
    if (chunk.href) card.href = chunk.href;
    card.plan = chunk.plan ?? "";
    card.accepts = chunk.accepts ?? [];
    card.addEventListener("decisionchange", (event) => {
      const decision = event.detail.value;
      if (!decision) return;
      // Accepting with a mode switches the composer to it, when it offers that mode.
      const { mode } = decision;
      if (mode && composerOf().modes?.some((option) => option.value === mode)) composerOf().mode = mode;
      answerFrom(card, decision, event.detail.source);
    });
    return card;
  }

  function noticeElement(data: ChatMessage): AiNoticeElement {
    const chunk = data.notice!;
    const card = part("ai-notice");
    card.heading = chunk.heading;
    if (chunk.tone) card.tone = chunk.tone;
    card.text = chunk.text ?? "";
    card.actions = chunk.actions ?? [];
    card.dismissible = chunk.dismissible ?? false;
    if (chunk.resetsAt) card.resetsAt = chunk.resetsAt;
    // Once it's over or dismissed, the box unlocks, if this notice is the one locking it.
    const release = () => {
      const index = indexOf(card);
      if (memory.lock && memory.lock.index === index) api().unlock({ index });
    };
    card.addEventListener("noticeexpire", release);
    card.addEventListener("openchange", (event) => {
      if (!event.detail.value) queueMicrotask(() => !event.defaultPrevented && release());
    });
    // ui-sdk events don't bubble, so the chat passes notice actions on: apps listen on the chat.
    card.addEventListener("noticeaction", (event) => {
      const passed = new CustomEvent("noticeaction", { detail: event.detail, cancelable: true });
      if (!el.dispatchEvent(passed)) event.preventDefault();
    });
    return card;
  }

  /**
   * Puts the status cards in place. A card already shown is changed in place, not made again, so
   * a press that updates it keeps focus on the button.
   */
  function statusCards(shown: Shown, cards: (ChatStatusCard | ChatCardList)[]) {
    const tags = { card: "ai-card", cards: "ai-card-list" } as const;
    cards.forEach((data, at) => {
      const name = `card:${at}`;
      let element = shown.cards.get(name);
      if (element?.localName !== tags[data.type]) {
        element?.remove();
        element = data.type === "card" ? statusCard(shown, at) : cardList(shown, at);
        element.slot = "footer";
        shown.cards.set(name, element);
        // Before Stopped and the follow-ups, which stay last.
        const after = [...shown.cards.entries()].find(([key]) => key === "stopped" || key === "follow-ups")?.[1];
        shown.element.insertBefore(element, after?.parentNode === shown.element ? after : null);
      }
      const key = json(data);
      if (shown.keys[name] === key) return;
      shown.keys[name] = key;
      if (data.type === "card") {
        const card = element as AiCardElement;
        card.heading = data.heading ?? "";
        card.status = data.status ?? "";
        card.tone = data.tone ?? "neutral";
        card.text = data.text ?? "";
        card.facts = data.facts ?? [];
        card.actions = data.actions ?? [];
        card.details = data.details ?? "";
      } else {
        const list = element as AiCardListElement;
        list.heading = data.heading ?? "";
        list.items = data.items ?? [];
      }
    });
    for (const [name, element] of shown.cards) {
      if (!name.startsWith("card:") || Number(name.slice(5)) < cards.length) continue;
      element.remove();
      shown.cards.delete(name);
      delete shown.keys[name];
    }
  }

  /** The card's own data, as the chat holds it now: it may have been updated since the card was made. */
  const cardData = (element: Element, at: number) => {
    const index = indexOf(element);
    return { index, data: memory.shown[index]?.data.cards?.[at] };
  };

  // ui-sdk events don't bubble, so the chat passes card events on, saying which card: apps listen on the chat.
  function statusCard(_shown: Shown, at: number) {
    const card = part("ai-card");
    card.addEventListener("cardaction", (event) => {
      const { index, data } = cardData(card, at);
      const passed = new CustomEvent("cardaction", { detail: { ...event.detail, card: data?.id ?? "", index }, cancelable: true });
      if (!el.dispatchEvent(passed)) event.preventDefault();
    });
    return card;
  }

  function cardList(_shown: Shown, at: number) {
    const list = part("ai-card-list");
    list.addEventListener("cardopen", (event) => {
      const { index, data } = cardData(list, at);
      const passed = new CustomEvent("cardopen", { detail: { ...event.detail, list: data?.id ?? "", index }, cancelable: true });
      if (!el.dispatchEvent(passed)) event.preventDefault();
    });
    return list;
  }

  /** Puts a footer part in place: made again when its key changes, removed when there's none. */
  function footer(shown: Shown, name: string, key: string | null, make: () => HTMLElement) {
    if (shown.keys[name] === (key ?? "")) return;
    shown.keys[name] = key ?? "";
    shown.cards.get(name)?.remove();
    shown.cards.delete(name);
    if (key === null) return;
    const element = make();
    element.slot = "footer";
    shown.cards.set(name, element);
    shown.element.append(element);
  }

  /** Brings one message element in line with its data. */
  function patch(shown: Shown, data: ChatMessage, index: number, followUps: boolean) {
    const { element } = shown;
    if (element.time?.toISOString() !== (data.createdAt ? new Date(data.createdAt).toISOString() : undefined)) element.time = data.createdAt ?? null;
    if ((element.model ?? undefined) !== data.model) element.model = data.model ?? null;

    if (shown.keys.errorAction !== json(data.errorAction)) {
      shown.keys.errorAction = json(data.errorAction);
      element.errorAction = data.errorAction ?? null;
    }
    // Text: streamed in while `streaming`, then finished, or failed.
    if (data.streaming) {
      if (!element.streaming) element.streaming = true;
      if (element.text !== data.text) element.text = data.text;
    } else if (element.streaming) {
      if (element.text !== data.text) element.text = data.text;
      if (data.error !== undefined) element.fail(data.error);
      else element.done();
    } else {
      if (element.text !== data.text) element.text = data.text;
      if ((data.error ?? null) !== element.error) element.error = data.error ?? null;
    }
    if (shown.keys.quotes !== json(data.quotes)) {
      shown.keys.quotes = json(data.quotes);
      element.quotes = data.quotes?.length ? data.quotes : undefined;
    }
    if (shown.data.attachments !== data.attachments || !shown.keys.attachments) {
      shown.keys.attachments = "1";
      if (data.attachments?.length || element.attachments) element.attachments = data.attachments?.length ? data.attachments : undefined;
    }
    if ((element.feedback ?? null) !== (data.feedback ?? null)) element.feedback = data.feedback ?? null;

    // Thinking, above the reply.
    if (data.thinking) {
      let thinking = shown.thinking;
      if (!thinking) {
        thinking = shown.thinking = part("ai-thinking");
        thinking.slot = "header";
        thinking.timer = true;
        if (data.thinking.done !== false) {
          thinking.status = "done";
          if (data.thinking.seconds !== undefined) thinking.duration = data.thinking.seconds;
        }
        element.prepend(thinking);
      }
      if ((thinking.reasoning ?? "") !== data.thinking.text) thinking.reasoning = data.thinking.text;
      if (data.thinking.done !== false && thinking.status !== "done") thinking.api.done();
    } else if (shown.thinking) {
      shown.thinking.remove();
      shown.thinking = null;
    }

    // Tool calls, by id: above the words, or between them where the model ran them.
    const ids = new Set<string>();
    const inserts: MessageInsert[] = [];
    for (const tool of data.tools ?? []) {
      ids.add(tool.id);
      let call = shown.tools.get(tool.id);
      if (!call) {
        call = part("ai-tool-call");
        call.name = tool.name;
        if (tool.label) call.label = tool.label;
        call.input = tool.input;
        shown.tools.set(tool.id, call);
      }
      if (tool.at && data.text.slice(0, tool.at).trim()) {
        call.removeAttribute("slot");
        inserts.push({ element: call, at: tool.at });
      } else if (call.slot !== "header") {
        call.slot = "header";
        element.append(call);
      }
    }
    for (const [id, call] of shown.tools) if (!ids.has(id)) {
      call.remove();
      shown.tools.delete(id);
    }
    const places = json(data.tools?.map(({ id, at }) => [id, at]));
    if (inserts.length || element.inserts?.length) {
      if (shown.keys.inserts !== places || inserts.length !== element.inserts?.length) element.inserts = inserts;
    }
    shown.keys.inserts = places;
    // Once each is on the page: before that, a call has no state to finish.
    for (const tool of data.tools ?? []) {
      const call = shown.tools.get(tool.id)!;
      if (tool.summary && call.summary !== tool.summary) call.summary = tool.summary;
      if (!tool.running && call.status === "running") {
        if (tool.error !== undefined) call.api.fail(tool.error);
        else call.api.done(tool.output);
      }
    }

    // Before anything arrives: a waiting line, so people see the reply is on its way.
    const empty =
      data.streaming &&
      !data.text &&
      !data.thinking &&
      !data.tools?.length &&
      !data.sources?.length &&
      !data.question &&
      !data.approval &&
      !data.questions &&
      !data.plan &&
      !data.notice &&
      !data.cards?.length;
    const pending = element.querySelector(":scope > ai-chat-pending");
    if (empty && !pending) {
      const line = document.createElement("ai-chat-pending");
      line.slot = "header";
      const label = document.createElement("ai-chat-pending-label");
      label.textContent = words().working;
      line.append(document.createElement("ai-chat-pending-indicator"), label);
      element.prepend(line);
    } else if (!empty) pending?.remove();

    // Under the reply: sources, the cards, Stopped and follow-ups, each made again only when it changes.
    footer(shown, "sources", data.sources?.length ? json(data.sources) : null, () => {
      const sources = part("ai-sources");
      sources.sources = data.sources as Source[];
      return sources;
    });
    for (const kind of ["question", "approval", "questions", "plan"] as ChatCardKind[]) {
      const asked = data[kind];
      if (!asked) {
        footer(shown, kind, null, () => document.createElement("div"));
        continue;
      }
      const { answer: _a, decision: _d, answers: _s, ...definition } = asked as Record<string, unknown>;
      footer(shown, kind, json(definition), () => cardElement(kind, data));
      const card = shown.cards.get(kind)!;
      // Show the answer, unless the card already does, as after a press on it.
      if (kind === "question" && data.question!.answer && json((card as AiQuestionElement).answer) !== json(data.question!.answer)) {
        (card as AiQuestionElement).answer = data.question!.answer;
      }
      if (kind === "approval" && data.approval!.decision && json((card as AiApprovalElement).decision) !== json(data.approval!.decision)) {
        (card as AiApprovalElement).decision = data.approval!.decision;
      }
      if (kind === "questions" && data.questions!.answers && json((card as AiQuestionsElement).answers) !== json(data.questions!.answers)) {
        (card as AiQuestionsElement).answers = data.questions!.answers;
      }
      if (kind === "plan" && data.plan!.decision && json((card as AiPlanElement).decision) !== json(data.plan!.decision)) {
        (card as AiPlanElement).decision = data.plan!.decision;
      }
    }
    if (data.notice) {
      const { unlocked: _unlocked, ...definition } = data.notice;
      footer(shown, "notice", json(definition), () => noticeElement(data));
    } else footer(shown, "notice", null, () => document.createElement("div"));
    statusCards(shown, data.cards ?? []);
    footer(shown, "stopped", data.stopped ? words().stopped : null, () => {
      const note = document.createElement("ai-chat-stopped");
      note.textContent = words().stopped;
      return note;
    });
    footer(shown, "follow-ups", followUps && data.suggestions?.length ? json(data.suggestions) + words().followUps : null, () => {
      const offer = document.createElement("ai-suggestions");
      offer.dataset.part = "follow-ups";
      offer.layout = "list";
      offer.setAttribute("label", words().followUps);
      offer.for = composerOf().id;
      offer.suggestions = data.suggestions!;
      return offer;
    });
    void index;
    shown.data = data;
  }

  // How tall the message box is, as --ai-chat-composer-height, so a floating box never covers the
  // last message or Jump to latest, however tall what's typed makes it.
  const measure =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(([entry]) => {
          const height = entry.borderBoxSize?.[0]?.blockSize ?? (entry.target as HTMLElement).offsetHeight;
          el.style.setProperty("--ai-chat-composer-height", `${Math.ceil(height)}px`);
        });
  measure?.observe(composerOf());

  const sync = () => {
    const { messages, status, strings, suggestions, actions, floating, wrapCode, dropTarget, slow, editing } = memory.instance.get();
    const transcript = transcriptOf();
    const composer = composerOf();
    el.toggleAttribute("data-floating", floating);

    // Where files can be dropped: the composer takes them over this chat, as its nearest ai-chat.
    // Unset leaves the composer's own drop-target alone.
    const drop = dropTarget === "chat" ? "ai-chat" : dropTarget;
    if (drop !== memory.dropTarget) {
      if (drop || memory.dropTarget) composer.dropTarget = drop;
      memory.dropTarget = drop;
    }

    // Starters.
    const starters = transcript.querySelector<HTMLElementTagNameMap["ai-suggestions"]>(":scope > ai-suggestions[data-part='starters']");
    if (starters) {
      if (starters.suggestions !== suggestions) starters.suggestions = suggestions;
      if (starters.getAttribute("label") !== strings.starters) starters.setAttribute("label", strings.starters);
    }

    // New words go to the parts already shown, but only where those changed.
    const previous = memory.strings;
    memory.strings = strings;
    if (previous && previous !== strings) {
      if (previous.working !== strings.working) {
        for (const label of transcript.querySelectorAll("ai-chat-pending-label")) label.textContent = strings.working;
      }
      for (const [tag, key] of Object.entries(partWords) as [Part, (typeof partWords)[Part]][]) {
        if (previous[key] === strings[key]) continue;
        for (const { element } of memory.shown) {
          for (const found of element.localName === tag ? [element] : element.querySelectorAll(tag)) {
            // The questions in a set take their button words from the set.
            if (!found.parentElement?.closest("ai-questions")) giveWords(found);
          }
        }
      }
    }

    // Messages: each element follows its data, made anew only when the role changes.
    const followUpsAt = lastIndex(messages, (message) => Boolean(message.suggestions?.length));
    messages.forEach((data, index) => {
      let shown = memory.shown[index];
      if (shown && shown.data === data && index !== followUpsAt && !shown.keys["follow-ups"]) return;
      // The reply shown early becomes the real one, so nothing jumps as its first word arrives.
      if (!shown && memory.early && data.role === "assistant") {
        memory.shown[index] = shown = memory.early;
        memory.early = null;
      }
      if (!shown || shown.data.role !== data.role) {
        const fresh = messageElement(data);
        if (data.streaming) fresh.element.streaming = true;
        if (shown) shown.element.replaceWith(fresh.element);
        else transcript.append(fresh.element);
        memory.shown[index] = shown = fresh;
      }
      patch(shown, data, index, index === followUpsAt);
    });
    for (const old of memory.shown.splice(messages.length)) old.element.remove();

    // A turn under way with no reply yet (a runner adds it with the model's first chunk): show
    // one early, with only the Working… line in it, so people see something is happening.
    const early = status === "streaming" && messages.at(-1)?.role === "user";
    if (early && !memory.early) {
      const data: ChatMessage = { role: "assistant", text: "", streaming: true };
      const shown = (memory.early = messageElement(data));
      shown.element.streaming = true;
      transcript.append(shown.element);
      patch(shown, data, messages.length, false);
    } else if (!early && memory.early) {
      memory.early.element.remove();
      memory.early = null;
    }

    for (const shown of [...memory.shown, memory.early]) {
      if (shown && Boolean(shown.element.wrapCode) !== wrapCode) shown.element.wrapCode = wrapCode;
    }

    slowLine(slow, strings);
    el.toggleAttribute("data-slow", slow);

    editBox(editing, messages, strings);
    const locking = lockedBy(messages);

    // Only the newest turn can be retried, so earlier replies drop Retry. Nothing can be edited
    // while a notice locks the box.
    const lastUser = lastIndex(messages, (message) => message.role === "user");
    memory.shown.forEach(({ data, element }, index) => {
      if (data.role !== "assistant") {
        if (locking < 0) element.removeAttribute("actions");
        else if (element.getAttribute("actions") !== "copy") element.setAttribute("actions", "copy");
        return;
      }
      const offered = (index > lastUser ? actions : actions.filter((word) => word !== "retry")).join(" ");
      if (element.getAttribute("actions") !== offered) element.setAttribute("actions", offered);
    });

    // The composer: busy while a reply streams, and saying how to answer while a card waits.
    const busy = status === "streaming";
    if (composer.busy !== busy) composer.busy = busy;
    const waiting = memory.instance.api.getWaiting();
    if (waiting) {
      if (memory.placeholder === null) memory.placeholder = composer.getAttribute("placeholder") ?? "";
      const placeholders: Record<ChatCardKind, string> = {
        question: strings.answerPlaceholder,
        questions: strings.answerPlaceholder,
        approval: strings.approvalPlaceholder,
        plan: strings.planPlaceholder,
      };
      if (composer.getAttribute("placeholder") !== placeholders[waiting.kind]) composer.setAttribute("placeholder", placeholders[waiting.kind]);
    } else if (memory.placeholder !== null) {
      if (memory.placeholder) composer.setAttribute("placeholder", memory.placeholder);
      else composer.removeAttribute("placeholder");
      memory.placeholder = null;
    }
    el.toggleAttribute("waiting", waiting !== null);
    // What's typed while an approval or a plan waits decides it, so an agent's Send needs the person
    // too. An edit decides nothing: it drops the card.
    const send = composer.querySelector<HTMLElement>(":scope [data-part='send']");
    if (send) {
      const name = waiting?.kind === "approval" ? messages[waiting.index].approval!.name : "";
      needsPerson(send, editing !== null ? "" : waiting?.kind === "approval" ? strings.approvalSendConfirm(name) : waiting?.kind === "plan" ? strings.planSendConfirm : "");
    }

    // A notice that locks the box, until it resets, it's dismissed or the app unlocks it.
    if (locking >= 0) {
      const lock = (memory.lock ??= { index: locking, disabled: composer.disabled, hint: composer.getAttribute("hint") });
      lock.index = locking;
      if (!composer.disabled) composer.disabled = true;
      const hint = strings.locked(resetDate(messages[locking].notice!.resetsAt));
      if (composer.getAttribute("hint") !== hint) composer.setAttribute("hint", hint);
    } else if (memory.lock) {
      const lock = memory.lock;
      memory.lock = null;
      composer.disabled = lock.disabled;
      if (lock.hint === null) composer.removeAttribute("hint");
      else composer.setAttribute("hint", lock.hint);
    }
    el.toggleAttribute("locked", locking >= 0);
  };
  sync();
  const unsubscribe = memory.instance.subscribe(sync);
  return () => {
    unsubscribe();
    measure?.disconnect();
  };
}

const parts = createParts(chat, {
  root: {
    tag: "ai-chat",
    events: {
      onMessagesChange: "chatchange",
      onError: "chaterror",
      onSend: "chatsend",
      onAnswer: "chatanswer",
      onStop: "chatstop",
      onRetry: "chatretry",
      onEdit: "chatedit",
      onSlowAction: "slowaction",
    },
    state: {
      messages: { get: (api) => api.getMessages(), set: (api, value) => api.setMessages(value as ChatMessage[]) },
      status: { get: (api) => api.getStatus(), set: (api, value) => api.setStatus(value as ChatStatus) },
      alwaysAllowed: { get: (api) => api.getAlwaysAllowed(), set: (api, value) => api.setAlwaysAllowed(value as string[]) },
    },
    api: ["send", "answer", "stop", "retry", "startEdit", "cancelEdit", "edit", "getEditing", "rate", "unlock", "updateCard", "clear", "slowAction", "getWaiting", "getRunner", "isBusy", "isWaiting", "isLocked", "isSlow"],
    render: (el, instance) => render(el as unknown as AiChatElement, instance),
  },
  pending: { tag: "ai-chat-pending" },
  "pending-indicator": { tag: "ai-chat-pending-indicator" },
  "pending-label": { tag: "ai-chat-pending-label" },
  stopped: { tag: "ai-chat-stopped", display: "block" },
  slow: { tag: "ai-chat-slow", display: "block" },
  "slow-label": { tag: "ai-chat-slow-label" },
  editing: { tag: "ai-chat-editing", display: "block" },
  "editing-label": { tag: "ai-chat-editing-label" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiChatElement = parts.Root as unknown as { new (): AiChatElement; prototype: AiChatElement } | undefined;

// The chat's own handles, kept on the element as well as on `api`, as the recipes use them.
if (AiChatElement) {
  type Api = AiChatElement["api"] & {
    isBusy(): boolean;
    isWaiting(): boolean;
    isLocked(): boolean;
    isSlow(): boolean;
  };
  const apiOf = (chat: AiChatElement) => chat.api as Api | undefined;
  const getters: Record<string, (chat: AiChatElement) => unknown> = {
    busy: (chat) => apiOf(chat)?.isBusy() ?? false,
    waiting: (chat) => apiOf(chat)?.isWaiting() ?? false,
    locked: (chat) => apiOf(chat)?.isLocked() ?? false,
    slow: (chat) => apiOf(chat)?.isSlow() ?? false,
    composer: (chat) => chat.querySelector(":scope > ai-composer"),
    transcript: (chat) => chat.querySelector(":scope > ai-transcript"),
  };
  for (const [name, get] of Object.entries(getters)) {
    Object.defineProperty(AiChatElement.prototype, name, {
      configurable: true,
      get(this: AiChatElement) {
        return get(this);
      },
    });
  }
  const methods: Record<string, (chat: AiChatElement, ...args: never[]) => unknown> = {
    send: (chat, text: string) => {
      // A message of its own, even while another is being edited.
      apiOf(chat)?.cancelEdit();
      chat.composer.value = text;
      return chat.composer.api.submit();
    },
    stop: (chat) => apiOf(chat)?.stop(),
    retry: (chat) => apiOf(chat)?.retry() ?? false,
    clear: (chat) => apiOf(chat)?.clear(),
    unlock: (chat) => apiOf(chat)?.unlock() ?? false,
    updateCard: (chat, id: string, changes: ChatCardChanges) => apiOf(chat)?.updateCard(id, changes) ?? false,
  };
  for (const [name, method] of Object.entries(methods)) {
    Object.defineProperty(AiChatElement.prototype, name, {
      configurable: true,
      writable: true,
      value(this: AiChatElement, ...args: never[]) {
        return method(this, ...args);
      },
    });
  }
}

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-chat": AiChatElement;
    "ai-chat-pending": HTMLElement;
    "ai-chat-pending-indicator": HTMLElement;
    "ai-chat-pending-label": HTMLElement;
    "ai-chat-stopped": HTMLElement;
    "ai-chat-slow": HTMLElement;
    "ai-chat-slow-label": HTMLElement;
    "ai-chat-editing": HTMLElement;
    "ai-chat-editing-label": HTMLElement;
  }
}
