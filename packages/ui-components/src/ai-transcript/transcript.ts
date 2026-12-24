import { announce, createStickToBottom, definePrimitive, dispatch, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** What the conversation can be waiting on the person for. */
export type WaitingKind = "answer" | "approval" | "review" | "notice";

/** The cards in a message that words can be quoted from. */
export type QuoteSourceKind = "plan" | "tool" | "approval" | "question" | "questions" | "notice" | "sources" | "thinking";

/** Every word `<ai-transcript>` shows or announces. Override any of them through `strings`. */
export type TranscriptStrings = {
  /** The conversation's accessible name, unless the page sets `aria-label`. */
  label: string;
  jump: string;
  /** The button over selected words in a message, with `quotable`. */
  quote: string;
  /** The same button on a touch screen, at the bottom of the conversation, clear of the phone's own menu. */
  quoteSelection: string;
  /** Where words quoted from a card came from, like "Plan: Surprise party". `name` is the card's heading or name. */
  quoteSource: (kind: QuoteSourceKind, name: string) => string;
  /** What screen readers hear when a reply finishes. Return "" to say nothing. */
  reply: (text: string) => string;
  /** Read after the reply for each `<ai-question>` in it still waiting for an answer. */
  waiting: (question: string) => string;
  /** Read after the reply for each `<ai-approval>` in it still waiting for a decision. */
  approval: (label: string) => string;
  /** Read after the reply for each `<ai-plan>` in it still waiting for a decision. */
  plan: (heading: string) => string;
  /** Read after the reply for each `<ai-questions>` set in it still waiting: its first question, and how many. */
  questions: (first: string, count: number) => string;
  /** Read after the reply for each `<ai-notice>` in it that still applies: its heading, message and reset line. */
  notice: (heading: string, text: string, resets: string) => string;
  /** The jump button while something below waits on the person: a question, an approval, a plan or a notice. */
  jumpWaiting: (kind: WaitingKind) => string;
};

export const defaultTranscriptStrings: TranscriptStrings = {
  label: "Conversation",
  jump: "Jump to latest",
  quote: "Quote",
  quoteSelection: "Quote selection",
  quoteSource: (kind, name) =>
    kind === "plan"
      ? `Plan: ${name}`
      : kind === "question"
        ? `Question: ${name}`
        : kind === "questions"
          ? "Questions"
          : kind === "sources"
            ? "Sources"
            : kind === "thinking"
              ? "Thinking"
              : name,
  reply: (text) => text,
  waiting: (question) => `${question} Waiting for your answer.`,
  approval: (label) => `${label} Waiting for your approval.`,
  plan: (heading) => `${heading} Waiting for your review.`,
  questions: (first, count) => `${count} questions, starting with: ${first} Waiting for your answers.`,
  jumpWaiting: (kind) =>
    kind === "approval" ? "Waiting for your approval" : kind === "review" ? "Waiting for your review" : kind === "notice" ? "Sending is paused" : "Waiting for your answer",
  notice: (heading, text, resets) => [heading, text, resets].filter(Boolean).map((part) => (/[.!?]$/.test(part) ? part : `${part}.`)).join(" "),
};

/** The words quoted: what they say, the message they're in, who wrote it, and the card they came from. */
export type TranscriptQuote = { text: string; message: HTMLElement; from: "user" | "assistant"; source?: string };

/** What quoted the words: the Quote button, or code. */
export type TranscriptQuoteReason = "press" | "imperative";

export type TranscriptOptions = {
  /** Whether selecting words in a message offers a Quote button. */
  quotable?: boolean;
  /** "none" keeps finished replies quiet for screen readers. */
  announce?: string;
  /** The id of the `<ai-composer>` that quoted words go to. */
  for?: string;
  strings?: Partial<TranscriptStrings>;
  /** Words are being quoted. `details.cancel()` keeps them from the composer named by `for`. */
  onQuote?: (value: TranscriptQuote, details: ChangeDetails<TranscriptQuoteReason>) => void;
};

/** Cards that wait on the person, as long as they're open. A set's own questions count as the set. */
export const waitingCards =
  "ai-question:not([answered]):not(ai-questions ai-question), ai-questions:not([answered]), ai-approval:not([decided]), ai-plan:not([decided]), ai-notice:not([expired]):not([hidden]):not([tone='info'])";

/** How close to the bottom, in pixels, still counts as "at the bottom". */
const nearBottom = 24;

/** How long after a press or a key, in milliseconds, a scroll can still be its doing. */
const inputTail = 150;

/**
 * Tells the reader's scroll up from one the browser makes. When the content shrinks and grows back
 * between two frames, as a reply that ends while the chat narrows can, the browser moves the scroll
 * position up to fit, and ui-sdk's follower takes that for the reader's.
 */
function watchReader(el: HTMLElement) {
  const page = el.ownerDocument;
  const view = page.defaultView!;
  let held = false;
  let lastInput = -Infinity;
  /** What changed in the conversation since the last frame, and whether its own box did. */
  const changed = new Set<Element>();
  let resized = false;
  let frame = 0;
  let width = el.clientWidth;
  let height = el.clientHeight;
  let top = el.scrollTop;

  const input = () => {
    lastInput = performance.now();
  };
  const press = () => {
    held = true;
    input();
  };
  const lift = () => {
    if (held) input();
    held = false;
  };
  const wheel = (event: WheelEvent) => {
    if (event.deltaY < 0) input();
  };
  // Letting go of a scrollbar doesn't always fire pointerup.
  const move = (event: PointerEvent) => {
    if (held && event.pointerType === "mouse" && event.buttons === 0) lift();
  };
  const measure = () => {
    if (el.clientWidth !== width || el.clientHeight !== height) resized = true;
    width = el.clientWidth;
    height = el.clientHeight;
  };
  // Runs before the follower's own scroll listener, so a box that changed just now counts.
  const scrolled = () => {
    top = el.scrollTop;
    measure();
    if (resized) forgetSoon();
  };
  const forget = () => {
    changed.clear();
    resized = false;
  };
  // A frame fires its scroll events before its animation frames, so by then a change has shown. But
  // the event for a move already made can still come a frame later.
  const forgetSoon = () => {
    view.cancelAnimationFrame(frame);
    frame = view.requestAnimationFrame(() => {
      if (el.scrollTop < top) frame = view.requestAnimationFrame(forget);
      else forget();
    });
  };

  const passive = { capture: true, passive: true };
  // Once a touch scrolls, its pointer is cancelled and only the touch events tell when it ends.
  const listeners: [EventTarget, string, (event: never) => void][] = [
    [el, "scroll", scrolled],
    [el, "pointerdown", press],
    [el, "touchstart", press],
    [el, "wheel", wheel],
    [el, "keydown", input],
    [el, "focusin", input],
    [page, "pointermove", move],
    [page, "pointerup", lift],
    [page, "touchend", lift],
    [page, "touchcancel", lift],
  ];
  for (const [target, type, listener] of listeners) target.addEventListener(type, listener as EventListener, passive);
  const mutations = new MutationObserver((records) => {
    for (const { type, target, addedNodes } of records) {
      const element = target instanceof Element ? target : target.parentElement;
      // Its own state attributes and its floating buttons move nothing.
      if (!element || (element === el && type === "attributes") || element.closest("[data-part='jump-bar']")) continue;
      if (element !== el) changed.add(element);
      else for (const node of addedNodes) if (node instanceof Element) changed.add(node);
    }
    if (changed.size) forgetSoon();
  });
  mutations.observe(el, { childList: true, characterData: true, attributes: true, subtree: true });
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
    measure();
    if (resized) forgetSoon();
  });
  sizes?.observe(el);

  return {
    /** Whether a scroll up now comes from the content or the box changing, with the reader's hands off. */
    movedByLayout() {
      if (held || performance.now() - lastInput <= inputTail) return false;
      if (resized) return true;
      // Content that shrank and grew back moves the view by its own height at most. Further than
      // that, something else scrolled, like the app or a screen reader.
      let most = 0;
      for (const element of changed) {
        const { marginTop, marginBottom } = view.getComputedStyle(element);
        most += element.getBoundingClientRect().height + (parseFloat(marginTop) || 0) + (parseFloat(marginBottom) || 0);
      }
      return el.scrollHeight - el.clientHeight - el.scrollTop <= most;
    },
    disconnect() {
      for (const [target, type, listener] of listeners) target.removeEventListener(type, listener as EventListener, true);
      mutations.disconnect();
      sizes?.disconnect();
      view.cancelAnimationFrame(frame);
    },
  };
}

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: TranscriptOptions) => ({
  quotable: options.quotable ?? false,
  quiet: options.announce === "none",
  for: options.for ?? "",
  strings: { ...defaultTranscriptStrings, ...options.strings } as TranscriptStrings,
});

type State = ReturnType<typeof shown> & { following: boolean; atBottom: boolean; atTop: boolean; unseen: boolean; busy: boolean; empty: boolean };

export const transcript = definePrimitive({
  name: "transcript",
  options: {
    quotable: "boolean",
    announce: "string",
    for: "string",
    strings: "value",
    onQuote: "callback",
  },
  state: (options: TranscriptOptions): State => ({ ...shown(options), following: true, atBottom: true, atTop: true, unseen: false, busy: false, empty: false }),
  sync: (options) => shown(options),
  api: (context) => {
    // ui-sdk's own follow-the-end behavior: it follows new content while the reader is at the
    // bottom, and lets go once they scroll up.
    const stick = createStickToBottom({ threshold: nearBottom });
    /** Let go from code while empty, so the first message doesn't bring the end into view. */
    let letGo = false;
    const reflect = () => {
      const { following, atBottom, unseen } = stick.get();
      // An empty conversation rests at its top, but its first message is still followed.
      context.store.set({ following: following || (context.store.get().empty && !letGo), atBottom, unseen });
    };
    let reader: ReturnType<typeof watchReader> | null = null;
    let wasFollowing = stick.get().following;
    /** Code asked it to let go, so it stays let go. */
    let releasing = false;
    const letStickGo = () => {
      releasing = true;
      stick.release();
      releasing = false;
    };
    stick.subscribe(() => {
      const { following } = stick.get();
      const lost = wasFollowing && !following;
      wasFollowing = following;
      if (lost && !releasing && reader?.movedByLayout()) stick.scrollToBottom();
      reflect();
    });

    const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    let host: HTMLElement | null = null;

    let sizes: ResizeObserver | null = null;
    let sized: { elements: Element[]; listener?: () => void } = { elements: [] };
    const observeSizes = () => {
      sizes?.disconnect();
      for (const element of sized.elements) sizes?.observe(element);
    };

    return {
      /** Follows the end of the scroller once it's on the page, and prepares the live region. */
      watch(el: HTMLElement) {
        host = el;
        prepareAnnouncements(el.ownerDocument);
        const watching = watchReader(el);
        reader = watching;
        const disconnect = stick.connect(el);
        // Made after the follower's own observer, so it runs after it, and still before a paint.
        if (typeof ResizeObserver !== "undefined") sizes = new ResizeObserver(() => sized.listener?.());
        observeSizes();
        reflect();
        // Whether anything is above the view, for the fade at the top edge. Scrolling fires when the
        // content shrinks under it too, so the scroll event alone keeps this right.
        const edge = () => {
          const atTop = el.scrollTop <= 1;
          if (context.store.get().atTop !== atTop) context.store.set({ atTop });
        };
        el.addEventListener("scroll", edge, { passive: true });
        edge();
        return () => {
          el.removeEventListener("scroll", edge);
          disconnect();
          watching.disconnect();
          if (reader === watching) reader = null;
          sizes?.disconnect();
          sizes = null;
          if (host === el) host = null;
        };
      },
      /**
       * The newest card waiting on the person, like a question not yet answered, or null. While
       * it's below what's in view, the jump button says so, and takes you to it.
       */
      getWaiting: () => [...(host?.querySelectorAll<HTMLElement>(waitingCards) ?? [])].at(-1) ?? null,
      /** Scrolls to the newest message and follows new content again. */
      scrollToLatest(options: { smooth?: boolean } = {}) {
        stick.scrollToBottom({ behavior: options.smooth && !reducedMotion() ? "smooth" : "auto" });
        reflect();
      },
      /** Whether it follows new content: true at the bottom, false once scrolled up. */
      isFollowing: () => context.store.get().following,
      /** Stops following, as scrolling up does. */
      release() {
        letGo = context.store.get().empty;
        letStickGo();
        reflect();
      },
      /** Whether there are no messages yet: once the first arrives, it follows from there. */
      setEmpty(empty: boolean) {
        if (context.store.get().empty === empty) return;
        const follow = !empty && !letGo;
        letGo = false;
        context.store.set({ empty });
        if (follow) stick.scrollToBottom();
        reflect();
      },
      /** Rests at a place above the end, like the top of a card too tall to show whole. */
      restAt(top: number, options: { smooth?: boolean } = {}) {
        letStickGo();
        if (options.smooth && !reducedMotion()) host?.scrollTo({ top, behavior: "smooth" });
        else if (host) host.scrollTop = top;
        reflect();
      },
      /** Calls `listener` when any of these changes size, once the follower has scrolled for it. */
      watchSizes(elements: Element[], listener?: () => void) {
        sized = { elements, listener };
        observeSizes();
      },
      setBusy: (busy: boolean) => context.store.set({ busy }),
      /** Reports quoted words. Returns false when a listener cancelled it. */
      quote: (value: TranscriptQuote, options: { source?: ChangeSource; event?: Event } = {}) =>
        !dispatch(context, "onQuote", value, { reason: options.source || options.event ? "press" : "imperative", source: options.source, event: options.event }),
      /** Says words through ui-sdk's shared live region, unless replies are kept quiet. */
      say(words: string) {
        if (words && !context.store.get().quiet) announce(words);
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "aria-busy": state.busy ? "true" : undefined,
        "data-following": state.following ? "" : undefined,
        // As ui-sdk's Scroll Area names it: scrolled to the top, with nothing above.
        "data-at-y-start": state.atTop ? "" : undefined,
      }),
      bind: (el, part) => part.api.watch(el),
    }),
  }),
  // Jump to latest and Quote are ui-sdk Buttons agents press while they show, and the messages
  // and their cards are theirs to use. The scroller itself has nothing more to do.
  agent: { actions: [], shown: () => false },
});
