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
    stick.subscribe(reflect);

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
        stick.release();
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
        stick.release();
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
