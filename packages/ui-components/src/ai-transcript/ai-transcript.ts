import "@ui-sdk/web/button";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { setText } from "../text.ts";
import {
  transcript,
  waitingCards,
  type QuoteSourceKind,
  type TranscriptQuote,
  type TranscriptQuoteReason,
  type TranscriptStrings,
  type WaitingKind,
} from "./transcript.ts";
import styles from "./ai-transcript.css?inline";

export { defaultTranscriptStrings, transcript } from "./transcript.ts";
export type { QuoteSourceKind, TranscriptOptions, TranscriptQuote, TranscriptQuoteReason, TranscriptStrings, WaitingKind } from "./transcript.ts";

/**
 * What `messagequote` carries in `event.detail`: as `value`, the words selected, the message
 * they're in, who wrote it, and, for words in a card like a plan, where they came from.
 */
export type MessageQuoteDetail = { value: TranscriptQuote; reason: TranscriptQuoteReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type TranscriptEvents = {
  messagequote: CustomEvent<MessageQuoteDetail>;
};

/** Every event `<ai-transcript>` takes listeners for: its own and the usual HTML ones. */
export interface TranscriptElementEventMap extends HTMLElementEventMap, TranscriptEvents {}

/**
 * `<ai-transcript>`: the scrolling conversation. It follows new text while you're at the bottom,
 * stays put when you scroll up, offers "Jump to latest", and tells screen readers about each
 * finished reply once. It's ui-sdk's `transcript` primitive (`transcript.ts`) rendered as custom
 * elements, following its end with ui-sdk's `createStickToBottom`. See README.md beside this file.
 */
export interface AiTranscriptElement extends HTMLElement {
  /** Whether selecting words in a message offers a Quote button. */
  quotable: boolean;
  strings: Partial<TranscriptStrings> | undefined;
  api: {
    /** Scrolls to the newest message and follows new content again. */
    scrollToLatest(options?: { smooth?: boolean }): void;
    /** Whether it follows new content: true at the bottom, false once scrolled up. */
    isFollowing(): boolean;
    /** Stops following, as scrolling up does. */
    release(): void;
    /** The newest card waiting on the person, like a question not yet answered, or null. */
    getWaiting(): HTMLElement | null;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof TranscriptElementEventMap>(
    type: K,
    listener: (this: AiTranscriptElement, event: TranscriptElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof TranscriptElementEventMap>(
    type: K,
    listener: (this: AiTranscriptElement, event: TranscriptElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

const sourceCards: Record<string, QuoteSourceKind> = {
  "ai-plan": "plan",
  "ai-tool-call": "tool",
  "ai-approval": "approval",
  "ai-questions": "questions",
  "ai-question": "question",
  "ai-notice": "notice",
  "ai-sources": "sources",
  "ai-thinking": "thinking",
};

/** Controls and the message's own chrome: selecting in them offers no Quote. */
const notQuotable =
  "button, input, textarea, select, [contenteditable], ai-message > [data-part='actions'], ai-message > [data-part='meta'], ai-message > [data-part='quotes'], ai-message > [data-part='announcement']";

/** Keys a widget in a message uses, like a question's choices, which also mean "scroll up" to the follower. */
const widgetKeys = ["ArrowUp", "PageUp", "Home"];

/** What the person does in the conversation that makes where it's scrolled theirs. */
const settling = ["pointerdown", "wheel", "keydown", "focusin"];

const kindOf = (card: Element): WaitingKind =>
  card.localName === "ai-approval" ? "approval" : card.localName === "ai-plan" ? "review" : card.localName === "ai-notice" ? "notice" : "answer";

/**
 * What to focus in a card, so it can be answered at once: its first choice, else its first button
 * or link (like Allow once), else a text box. Not a box that's only focusable to scroll, like a command.
 */
function firstControl(card: HTMLElement): HTMLElement | null {
  const usable = (control: HTMLElement) =>
    !(control as HTMLButtonElement).disabled && !control.closest("[inert], [hidden]") && control.getClientRects().length > 0;
  for (const selector of [
    "input[type='radio'], input[type='checkbox'], [role='radio'], [role='checkbox']",
    "button, a[href]",
    "input:not([type='hidden']), textarea, select",
  ]) {
    const controls = [...card.querySelectorAll<HTMLElement>(selector)].filter(usable);
    // In a radio group only the checked choice, or else the first, takes focus.
    const checked = controls.find((control) => (control as HTMLInputElement).checked || control.getAttribute("aria-checked") === "true");
    if (controls.length) return checked && /radio/.test(selector) ? checked : controls[0];
  }
  return null;
}

type Message = HTMLElement & { from?: string; streaming?: boolean };
type Instance = ReturnType<typeof transcript>;
type Selected = { text: string; message: Message; range: Range; source?: string };

/** Builds the jump bar and the Quote button once, then keeps them in line with the state and the page. */
function render(el: HTMLElement, instance: Instance) {
  // What the render keeps between runs: ui-sdk runs it again whenever a property is set.
  const memory = remember(el, () => ({
    jumpBar: null as HTMLElement | null,
    jump: null as HTMLButtonElement | null,
    quote: null as HTMLButtonElement | null,
    /** How the last selection was made: by touch, the Quote button docks at the bottom. */
    touch: false,
    /** The selection the Quote button was shown for, kept while it's pressed: a tap can clear the selection first. */
    lastSelected: null as Omit<Selected, "range"> | null,
    pressing: false,
    /** The waiting card the jump button names, if it does. */
    pointsTo: null as HTMLElement | null,
    /** What must show from its start: the newest waiting card, or the transcript itself while it's empty. */
    opening: null as HTMLElement | null,
    /** The person has touched the conversation since, so where it's scrolled is theirs. */
    settled: false,
    /** It rests at the top of `opening`, a card too tall to show whole, rather than at the end. */
    resting: false,
  }));
  const s = () => instance.get().strings;

  const messages = () =>
    [...el.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child !== memory.jumpBar && child.slot !== "empty");

  /** The selected words, and the message they're in, when they're all in one message's text here. */
  const selected = (): Selected | null => {
    const selection = document.getSelection();
    if (!instance.get().quotable || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    const element = (node: Node) => (node instanceof Element ? node : node.parentElement);
    // The message here that holds a node: a child of the transcript.
    const messageOf = (node: Node) => {
      let message = element(node)?.closest("ai-message") ?? null;
      while (message && message.parentElement !== el) message = message.parentElement?.closest("ai-message") ?? null;
      return message;
    };
    const start = element(range.startContainer);
    const end = element(range.endContainer);
    const message = messageOf(range.startContainer);
    if (!start || !end || !message || message !== messageOf(range.endContainer)) return null;
    if (start.closest(notQuotable) || end.closest(notQuotable)) return null;
    const text = selection.toString().trim();
    if (!text) return null;
    // Words in a card, like a plan, say which card.
    const card = element(range.commonAncestorContainer)?.closest(Object.keys(sourceCards).join(","));
    let source: string | undefined;
    if (card && message.contains(card)) {
      const kind = sourceCards[card.localName];
      const set = kind === "question" ? card.parentElement?.closest("ai-questions") : null;
      const from = set ?? card;
      const fromKind = set ? "questions" : kind;
      const name =
        from.getAttribute("heading") ||
        from.querySelector(":scope [data-part='heading']")?.textContent?.trim() ||
        from.getAttribute("question") ||
        from.getAttribute("label") ||
        from.getAttribute("name") ||
        "";
      source = s().quoteSource(fromKind, name.length > 60 ? `${name.slice(0, 60)}…` : name) || undefined;
    }
    return { text, message: message as Message, range, source };
  };

  /** The waiting card, when all of it is below what's in view. Any of it showing already says it waits. */
  const waitingBelow = (): HTMLElement | null => {
    const card = instance.api.getWaiting();
    if (!card || card.getClientRects().length === 0) return null;
    return card.getBoundingClientRect().top >= el.getBoundingClientRect().bottom ? card : null;
  };

  /**
   * Where to scroll to show a card from its top, clear of the faded edge, or null when it already
   * does with the end of its message in view.
   */
  const topOf = (card: HTMLElement, message: HTMLElement): number | null => {
    const style = getComputedStyle(el);
    const view = el.getBoundingClientRect().top + el.clientTop - el.scrollTop;
    const top = card.getBoundingClientRect().top - view - (parseFloat(style.scrollPaddingTop) || 0);
    const last = el.scrollHeight - el.clientHeight;
    const end =
      message === messages().at(-1)
        ? last
        : Math.min(last, message.getBoundingClientRect().bottom - view - el.clientHeight + (parseFloat(style.scrollPaddingBottom) || 0));
    return top < end ? Math.max(0, top) : null;
  };

  const inView = (card: HTMLElement) => {
    const view = el.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    return box.bottom > view.top && box.top < view.bottom;
  };

  /**
   * The end is the wrong place to open on when its start is what matters: an empty chat's greeting,
   * or what a new card asks. Keeps that start in view as things load and resize, until the person
   * touches the conversation.
   */
  const showStart = () => {
    const all = messages();
    const message = all.at(-1);
    instance.api.setEmpty(!message);
    const waiting = instance.api.getWaiting();
    const opening = !message ? el : waiting && message.contains(waiting) ? waiting : null;
    if (opening !== memory.opening) {
      const answered = memory.resting && memory.opening?.isConnected && inView(memory.opening);
      // The card it rested at was answered: follow what comes next.
      if (answered) instance.api.scrollToLatest();
      memory.opening = opening;
      memory.resting = false;
      // Someone reading further up stays there.
      memory.settled = !instance.api.isFollowing();
      watchSizes();
    }
    if (!opening || memory.settled) return;
    if (!message) {
      instance.api.restAt(0);
      return;
    }
    if (opening.getClientRects().length === 0) return;
    const top = topOf(opening, message);
    if (top !== null) {
      memory.resting = true;
      if (Math.abs(el.scrollTop - top) >= 1 || instance.api.isFollowing()) instance.api.restAt(top);
    } else if (memory.resting) {
      memory.resting = false;
      instance.api.scrollToLatest();
    }
  };

  const updateJump = () => {
    const jump = memory.jump!;
    const quote = memory.quote!;
    if (memory.resting && memory.settled && instance.get().following) memory.resting = false;
    const card = waitingBelow();
    // Keep pointing at the card while the button has focus, so pressing it still goes there.
    if (card || !jump.matches(":focus") || !memory.pointsTo?.matches(waitingCards)) memory.pointsTo = card;
    if (!card && memory.pointsTo) return;
    const { following, atBottom } = instance.get();
    // A docked Quote button takes Jump to latest's place while it shows.
    const quoting = !quote.hidden && quote.hasAttribute("data-docked");
    // Resting at a tall card, the card itself says it waits, and the button would cover its choices.
    const resting = memory.resting && inView(memory.opening!);
    const hidden = quoting || (!card && (following || atBottom || resting));
    // Only touch what changed: the observer watches `hidden`.
    if (jump.hidden !== hidden) jump.hidden = hidden;
    if (jump.hasAttribute("data-waiting") !== Boolean(card)) jump.toggleAttribute("data-waiting", Boolean(card));
    const label = jump.querySelector("[data-part='jump-label']");
    const words = card ? s().jumpWaiting(kindOf(card)) : s().jump;
    if (label) setText(label, words);
  };

  /**
   * Scrolls the whole message holding the waiting card into view, down to its time and buttons, or
   * the card from its top when it's too tall for that, and focuses the card's first control so it can be answered at once.
   */
  const goTo = (card: HTMLElement) => {
    const message = messages().find((child) => child.contains(card)) ?? card;
    const top = topOf(card, message);
    if (top !== null) {
      memory.resting = card === memory.opening;
      memory.settled = true;
      instance.api.restAt(top, { smooth: true });
    } else if (message === messages().at(-1)) {
      // The newest message: go to the bottom, and follow new content again.
      instance.api.scrollToLatest({ smooth: true });
    } else {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      message.scrollIntoView({ block: "end", behavior: reduce ? "auto" : "smooth" });
    }
    const control = firstControl(card);
    if (control) control.focus({ preventScroll: true });
    else el.focus({ preventScroll: true });
  };

  /** Floats the Quote button just above the selection, or below it when there's no room above. */
  const placeQuote = () => {
    const quote = memory.quote!;
    const words = selected();
    if (!words) return void (quote.hidden = true);
    // Placed through custom properties the stylesheet reads, and hidden while out of view.
    const place = (top: number, left: number) => {
      quote.style.setProperty("--_quote-top", `${Math.round(top)}px`);
      quote.style.setProperty("--_quote-left", `${Math.round(left)}px`);
      quote.toggleAttribute("data-offscreen", false);
    };
    const view = el.getBoundingClientRect();
    const button = quote.getBoundingClientRect();
    if (quote.hasAttribute("data-docked")) {
      // Centred at the bottom edge of the conversation, however long it is. Its scroll-padding at the
      // bottom is what something floats over, like <ai-chat floating>'s message box: dock above that.
      const covered = parseFloat(getComputedStyle(el).scrollPaddingBottom) || 0;
      return place(view.bottom - covered - button.height - 12, view.left + (view.width - button.width) / 2);
    }
    const range = words.range;
    // Some environments, like jsdom, can't measure a range; leave it where it is there.
    if (typeof range.getClientRects !== "function") return;
    const rects = [...range.getClientRects()];
    const first = rects[0] ?? range.getBoundingClientRect();
    const gap = 6;
    let top = first.top - button.height - gap;
    if (top < view.top) top = (rects.at(-1) ?? first).bottom + gap;
    // Out of view altogether: hide it until the words come back.
    if (top < view.top - button.height || top > view.bottom) return void quote.toggleAttribute("data-offscreen", true);
    place(top, Math.min(Math.max(first.left, view.left + gap), view.right - button.width - gap));
  };

  /** Fires `messagequote` with the selected words; unless cancelled, quotes them into the composer named by `for`. */
  const quoteSelection = (source?: ChangeSource) => {
    const quote = memory.quote!;
    memory.pressing = false;
    const current = selected();
    const kept = memory.lastSelected?.message.isConnected ? memory.lastSelected : null;
    const words = current ?? kept;
    memory.lastSelected = null;
    quote.hidden = true;
    updateJump();
    if (!words) return;
    const value: TranscriptQuote = {
      text: words.text,
      message: words.message,
      from: words.message.getAttribute("from") === "user" ? "user" : "assistant",
      ...(words.source ? { source: words.source } : {}),
    };
    const go = instance.api.quote(value, { source });
    document.getSelection()?.removeAllRanges();
    const id = instance.get().for;
    const composer = id ? (el.getRootNode() as Document | ShadowRoot).getElementById?.(id) : null;
    type Quotable = HTMLElement & { api?: { addQuote?(quote: { text: string; from: string; source?: string }): boolean } };
    const target = (composer as Quotable | null)?.api;
    if (go && target && typeof target.addQuote === "function") {
      target.addQuote({
        text: value.text,
        from: value.from,
        ...(value.source ? { source: value.source } : {}),
      });
    }
  };

  if (!memory.jumpBar) {
    if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
    const jumpBar = document.createElement("div");
    jumpBar.dataset.part = "jump-bar";
    const jump = document.createElement("button");
    jump.type = "button";
    jump.dataset.part = "jump";
    jump.hidden = true;
    const dot = document.createElement("span");
    dot.dataset.part = "jump-dot";
    dot.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.dataset.part = "jump-label";
    jump.append(dot, label);
    const jumpButton = document.createElement("ui-button");
    jumpButton.append(jump);
    jumpButton.addEventListener("action", () => {
      // The card the button named, even if focusing the button scrolled a little since.
      const card = memory.pointsTo;
      if (card?.isConnected && card.matches(waitingCards)) return goTo(card);
      instance.api.scrollToLatest({ smooth: true });
      // Keep keyboard focus in the conversation rather than on a button that's about to hide.
      el.focus({ preventScroll: true });
    });

    const quote = document.createElement("button");
    quote.type = "button";
    quote.dataset.part = "quote-button";
    quote.hidden = true;
    // Pressing it mustn't clear the selection it quotes.
    quote.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      memory.pressing = true;
    });
    // A press that ends without a click, like a drag away, lets go after a moment.
    for (const type of ["pointercancel", "pointerup"]) {
      quote.addEventListener(type, () =>
        setTimeout(() => {
          if (!memory.pressing) return;
          memory.pressing = false;
          document.dispatchEvent(new Event("selectionchange"));
        }, 400),
      );
    }
    quote.addEventListener("mousedown", (event) => event.preventDefault());
    // ui-sdk Buttons, so agents see them too.
    const quoteButton = document.createElement("ui-button");
    quoteButton.append(quote);
    quoteButton.addEventListener("action", (event) => quoteSelection((event as CustomEvent<UiActionDetail>).detail.source));
    jumpBar.append(jumpButton, quoteButton);
    el.append(jumpBar);
    Object.assign(memory, { jumpBar, jump, quote });
  }

  const quote = memory.quote!;
  let frame = 0;

  const watchSizes = () => {
    const last = messages().at(-1);
    instance.api.watchSizes([el, ...(last ? (memory.opening ? [last] : []) : el.children)], () => {
      showStart();
      updateJump();
    });
  };
  const settle = () => {
    memory.settled = true;
  };

  const onSelection = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const words = selected();
      // Pressing the button can clear the selection before the click: keep it up until then.
      if (!words && memory.pressing) return;
      memory.lastSelected = words ? { text: words.text, message: words.message, source: words.source } : null;
      // On a touch screen the phone draws its own menu over the selection, so the button docks
      // at the bottom of the conversation instead, where Jump to latest goes.
      const docked = Boolean(words) && (memory.touch || window.matchMedia?.("(hover: none)").matches === true);
      quote.toggleAttribute("data-docked", docked);
      quote.textContent = docked ? s().quoteSelection : s().quote;
      quote.hidden = !words;
      if (words) placeQuote();
      updateJump();
    });
  };
  /** Escape hides Quote, wherever focus is: after selecting with a mouse, it's usually on the page. */
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !quote.hidden) {
      quote.hidden = true;
      updateJump();
    }
  };
  const onPointer = (event: PointerEvent) => {
    if (event.target !== quote) memory.touch = event.pointerType === "touch" || event.pointerType === "pen";
  };
  const onScroll = () => {
    updateJump();
    if (!quote.hidden) placeQuote();
  };
  // A question's choices and other widgets use the arrow keys, which the follower takes as the
  // reader scrolling up. A key a widget uses keeps following, as ui-sdk's Scroll Area does.
  const onWidgetKey = (event: KeyboardEvent) => {
    if (event.target === el || !widgetKeys.includes(event.key) || !instance.api.isFollowing()) return;
    queueMicrotask(() => {
      if (!instance.api.isFollowing()) instance.api.scrollToLatest();
    });
  };

  // A message shows `data-streaming` while its reply comes in.
  const syncBusy = () => instance.api.setBusy(messages().some((message) => message.hasAttribute("data-streaming")));

  const announceReply = (message: Message) => {
    if (message.getAttribute("from") === "user") return;
    syncBusy();
    const strings = s();
    // Without what sits between its words, like tool calls, which say their own news.
    const text = [...(message.querySelector("[data-part='body']") ?? message).childNodes]
      .map((node) => (node instanceof Element && node.hasAttribute("data-insert") ? " " : node.textContent))
      .join("")
      .trim();
    // A question, an approval or a plan the reply asks for is read after it, so people know the
    // agent is waiting on them; so is a notice, like a usage limit.
    const waiting = [...message.querySelectorAll("ai-question:not([answered]), ai-approval:not([decided]), ai-plan:not([decided]), ai-questions:not([answered]), ai-notice:not([expired]):not([hidden])")]
      .map((element) => {
        // A set's questions are read as the set.
        if (element.localName === "ai-question" && element.parentElement?.closest("ai-questions")) return "";
        if (element.localName === "ai-questions") {
          const questions = element.querySelectorAll("ai-question");
          const first = questions[0]?.getAttribute("question")?.trim();
          return first ? strings.questions(first, questions.length) : "";
        }
        if (element.localName === "ai-question") {
          const question = element.getAttribute("question")?.trim();
          return question ? strings.waiting(question) : "";
        }
        const heading = element.querySelector("[data-part='heading']")?.textContent?.trim();
        if (!heading) return "";
        if (element.localName === "ai-notice") {
          const read = (part: string) => element.querySelector<HTMLElement>(`[data-part='${part}']:not([hidden])`)?.textContent?.trim() ?? "";
          return strings.notice(heading, read("text"), read("resets"));
        }
        return element.localName === "ai-plan" ? strings.plan(heading) : strings.approval(heading);
      })
      .filter(Boolean);
    instance.api.say([text && strings.reply(text), ...waiting].filter(Boolean).join(" "));
  };
  const onComplete = (event: Event) => announceReply(event.target as Message);

  const mutations = new MutationObserver((records) => {
    // The jump button's own changes need nothing more.
    records = records.filter((record) => !memory.jumpBar!.contains(record.target));
    if (!records.length) return;
    let busyChanged = false;
    for (const record of records) {
      if (record.type === "attributes") {
        if (record.attributeName === "data-streaming") busyChanged = true;
        continue;
      }
      if (record.target !== el) continue;
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement) || node === memory.jumpBar || node.slot === "empty") continue;
        busyChanged = true;
        // Your own new message always brings the conversation to the bottom.
        if ((node as Message).from === "user" || node.getAttribute("from") === "user") instance.api.scrollToLatest();
      }
    }
    // Keep the jump bar last, after anything appended.
    if (el.lastElementChild !== memory.jumpBar) el.append(memory.jumpBar!);
    if (busyChanged) syncBusy();
    showStart();
    updateJump();
  });

  const sync = () => {
    const strings = s();
    if (!el.hasAttribute("role")) el.setAttribute("role", "region");
    if (!el.hasAttribute("aria-label") || el.dataset.labelled === "auto") {
      el.setAttribute("aria-label", strings.label);
      el.dataset.labelled = "auto";
    }
    quote.textContent = quote.hasAttribute("data-docked") ? strings.quoteSelection : strings.quote;
    updateJump();
  };

  mutations.observe(el, {
    childList: true,
    attributes: true,
    subtree: true,
    // Streaming, for aria-busy; the rest, for when a waiting card is answered or goes.
    attributeFilter: ["data-streaming", "answered", "decided", "expired", "hidden"],
  });
  el.addEventListener("scroll", onScroll, { passive: true });
  for (const type of settling) el.addEventListener(type, settle, { capture: true, passive: true });
  el.addEventListener("keydown", onWidgetKey, true);
  // A message's events don't bubble, so they're caught on their way down to it.
  el.addEventListener("messagecomplete", onComplete, true);
  document.addEventListener("selectionchange", onSelection);
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onPointer, true);
  if (el.lastElementChild !== memory.jumpBar) el.append(memory.jumpBar!);
  syncBusy();
  showStart();
  // Render can run again on the same element, with a new observer to point at what it shows.
  watchSizes();
  sync();
  const unsubscribe = instance.subscribe(sync);
  return () => {
    unsubscribe();
    mutations.disconnect();
    cancelAnimationFrame(frame);
    el.removeEventListener("scroll", onScroll);
    instance.api.watchSizes([]);
    for (const type of settling) el.removeEventListener(type, settle, true);
    el.removeEventListener("keydown", onWidgetKey, true);
    el.removeEventListener("messagecomplete", onComplete, true);
    document.removeEventListener("selectionchange", onSelection);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("pointerdown", onPointer, true);
  };
}

const parts = createParts(transcript, {
  root: {
    tag: "ai-transcript",
    display: "block",
    events: { onQuote: "messagequote" },
    api: ["scrollToLatest", "isFollowing", "release", "getWaiting"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiTranscriptElement = parts.Root as unknown as { new (): AiTranscriptElement; prototype: AiTranscriptElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-transcript": AiTranscriptElement;
  }
}
