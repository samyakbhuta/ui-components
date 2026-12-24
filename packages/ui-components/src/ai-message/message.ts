import { announce, definePrimitive, dispatch, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import { type Highlighter, highlight } from "./highlight.ts";

export type MessageAction = "copy" | "retry" | "edit";

/** What `actions` can hold: the buttons, and "feedback" for Good response and Bad response. */
export type MessageActionName = MessageAction | "feedback";

export type MessageFeedback = "good" | "bad";

/**
 * A way out of a failed reply that the app supplies, like "Connect AI" when no service is
 * connected: a button beside the error. Pressing it fires `erroraction` with its `value`.
 */
export type MessageErrorAction = { value: string; label: string };

/** Words this message quotes from earlier in the conversation. With an `id`, the quote is a button that fires `quoteopen`. */
export type MessageQuote = {
  text: string;
  from?: "user" | "assistant";
  id?: string;
  source?: string;
  /** Where it sits in the message's text: how many characters come before. Absent or 0: before the words. */
  at?: number;
};

/** An element of yours shown between the message's words, like an `<ai-tool-call>` where the model ran it. */
export type MessageInsert = {
  element: HTMLElement;
  /** Where it sits in the message's text: how many characters come before. Absent or 0: before the words. */
  at?: number;
};

/** A file shown with the message. A `File` works as it is, like the ones `<ai-composer>` sends. */
export type MessageAttachment = File | { name: string; type?: string; size?: number; url?: string };

/** The attachment `attachmentopen` reports: the attachment, where it is in `attachments`, and how it opens. */
export type MessageAttachmentOpen = { attachment: MessageAttachment; index: number; kind: "image" | "file" };

/** The quote `quoteopen` reports, and where it is in `quotes`. */
export type MessageQuoteOpen = { quote: MessageQuote; index: number };

/** What pressed an action: its button, or code. Agents press the buttons too. */
export type MessageActionReason = "press" | "imperative";
/** What rated the reply: Good response or Bad response, or code. */
export type MessageFeedbackReason = "toggle-press" | "imperative";
/** What asked for another version: Previous or Next, or code. */
export type MessageVersionReason = "previous-press" | "next-press" | "imperative";
/** What opened an attachment or a quote: a press, or code. */
export type MessageOpenReason = "press" | "imperative";
/** How the reply ended: `done()`, `fail()` or setting `streaming` to false. */
export type MessageCompleteReason = "imperative";

/** Every word `<ai-message>` shows or announces. Override any of them through `strings`. */
export type MessageStrings = {
  copy: string;
  copied: string;
  copyFailed: string;
  retry: string;
  edit: string;
  copyCode: string;
  copyCodeName: (language: string) => string;
  /** The name of code that scrolls sideways, which takes focus. */
  codeName: (language: string) => string;
  /** The toggle that wraps code too wide for its box, and its accessible name. */
  wrapCode: string;
  wrapCodeName: (language: string) => string;
  codeCopied: string;
  actions: string;
  good: string;
  bad: string;
  feedback: string;
  error: string;
  previousVersion: string;
  nextVersion: string;
  version: (version: number, versions: number) => string;
  versionName: (version: number, versions: number) => string;
  attachments: string;
  fileSize: (bytes: number) => string;
  viewImage: (name: string) => string;
  openFile: (name: string) => string;
  /** The image viewer's carousel of images, said by screen readers. */
  images: string;
  previousImage: string;
  nextImage: string;
  imagePosition: (index: number, count: number) => string;
  closeViewer: string;
  /** Said before each quote, for screen readers. */
  quoted: string;
  /** A quote's tooltip, when it can take you to where it was said. */
  goToQuote: string;
  /** How long ago it was sent, like "5 minutes ago". `lang` is the element's language. */
  time: (at: Date, now: Date, lang: string) => string;
  /** The full date and time, shown on hover over the time. */
  fullTime: (at: Date, lang: string) => string;
};

/** "just now" under a minute, then "5 minutes ago", "yesterday", "3 weeks ago" and so on. Never a future time. */
export function timeAgo(at: Date, now: Date, lang: string) {
  const seconds = Math.max(0, (now.getTime() - at.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["minute", 60],
    ["hour", 3600],
    ["day", 86400],
    ["week", 604800],
    ["month", 2629800],
    ["year", 31557600],
  ];
  let [unit, size] = units[0];
  for (const [next, length] of units) if (seconds >= length) [unit, size] = [next, length];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(-Math.floor(seconds / size), unit);
}

export const defaultMessageStrings: MessageStrings = {
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Couldn't copy",
  retry: "Retry",
  edit: "Edit",
  copyCode: "Copy",
  copyCodeName: (language) => (language ? `Copy ${language} code` : "Copy code"),
  codeName: (language) => (language ? `${language} code` : "Code"),
  wrapCode: "Wrap",
  wrapCodeName: (language) => (language ? `Wrap ${language} code` : "Wrap code"),
  codeCopied: "Copied",
  actions: "Message actions",
  good: "Good response",
  bad: "Bad response",
  feedback: "Feedback",
  error: "Something went wrong.",
  previousVersion: "Previous version",
  nextVersion: "Next version",
  version: (version, versions) => `${version} / ${versions}`,
  versionName: (version, versions) => `Version ${version} of ${versions}`,
  attachments: "Attachments",
  fileSize: (bytes) =>
    bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`,
  viewImage: (name) => `View ${name}`,
  openFile: (name) => `Open ${name} in a new tab`,
  images: "Images",
  previousImage: "Previous image",
  nextImage: "Next image",
  imagePosition: (index, count) => `${index} of ${count}`,
  closeViewer: "Close",
  quoted: "Quoted:",
  goToQuote: "Show where this was said",
  time: timeAgo,
  fullTime: (at, lang) => new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short" }).format(at),
};

export type MessageIcons = Record<MessageAction | MessageFeedback | "copied" | "error" | "previous" | "next" | "file" | "close", string>;

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const defaultMessageIcons: MessageIcons = {
  copy: icon('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
  copied: icon('<path d="m5 12 5 5L20 7"/>'),
  retry: icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  edit: icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  good: icon('<path d="M7 10v11"/><path d="M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 7a2 2 0 0 1-2 1.7H7V10l4-8a3 3 0 0 1 4 3.9Z"/>'),
  bad: icon('<path d="M17 14V3"/><path d="M9 18.1 10 14H4.2a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 5.6 3H17v11l-4 8a3 3 0 0 1-4-3.9Z"/>'),
  error: icon('<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>'),
  previous: icon('<path d="m15 18-6-6 6-6"/>'),
  next: icon('<path d="m9 18 6-6-6-6"/>'),
  file: icon('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>'),
  close: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

const allActions: MessageActionName[] = ["copy", "retry", "edit", "feedback"];

/** The actions to offer, from an array or a string of words. Unset, Copy and Retry for replies, Copy and Edit for your own. */
export const actionsOf = (value: MessageOptions["actions"], from: "assistant" | "user"): MessageActionName[] => {
  const words = Array.isArray(value) ? value : String(value ?? (from === "user" ? "copy edit" : "copy retry")).split(/[\s,]+/);
  return allActions.filter((action) => words.includes(action));
};

/** A time as a `Date`, or null when it's unset or isn't a time. */
export const timeOf = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** An attribute as it's written, where "" means something, like `error=""`. */
const text = (attribute: string | null) => (attribute === null ? undefined : attribute);

const feedbackOf = (value: unknown): MessageFeedback | null => (value === "good" || value === "bad" ? value : null);
const countOf = (value: unknown) => Math.max(1, Math.floor(Number(value)) || 1);

export type MessageOptions = {
  /** Who wrote it: "assistant" (the default) or "user". */
  from?: "assistant" | "user" | string;
  /** "markdown" or "text". Assistant messages default to Markdown, user messages to text. */
  format?: "markdown" | "text" | string;
  /** Whether text is still streaming in. */
  streaming?: boolean;
  /** The actions to offer, from "copy", "retry", "edit" and "feedback", separated by spaces. */
  actions?: MessageActionName[] | string;
  /** Why the reply failed. "" shows a general message. */
  error?: string | null;
  /** A button beside the error, like `{ value: "connect", label: "Connect AI" }`. Shown only with an error. */
  errorAction?: MessageErrorAction | null;
  /** The rating given with Good response or Bad response. */
  feedback?: MessageFeedback | string | null;
  /** How many versions of this reply there are. */
  versions?: number;
  /** Which version is showing, counting from 1. */
  version?: number;
  /** When it was sent, as an ISO time. */
  time?: string | null;
  /** The model that wrote it, like "Sonnet 5.5". */
  model?: string;
  /** Words quoted from earlier in the conversation. */
  quotes?: MessageQuote[];
  /** Elements shown between the words, each where its `at` says. */
  inserts?: MessageInsert[];
  /** Files shown with the message. */
  attachments?: MessageAttachment[];
  strings?: Partial<MessageStrings>;
  icons?: Partial<MessageIcons>;
  /** Colours code blocks. Unset uses the built-in highlighter; null shows code plain. */
  highlighter?: Highlighter | null;
  /** Starts code too wide for its box wrapped, instead of scrolling. Its Wrap button changes one block. */
  wrapCode?: boolean;
  /** Copy, Retry or Edit was pressed. `details.cancel()` keeps Copy from copying. */
  onAction?: (action: MessageAction, details: ChangeDetails<MessageActionReason>) => void;
  /** The error's action was pressed: its `value`. The message doesn't change by itself. */
  onErrorAction?: (value: string, details: ChangeDetails<MessageActionReason>) => void;
  /** Good response or Bad response was pressed: the new rating, or null when it's cleared. `details.cancel()` keeps the old one. */
  onFeedback?: (feedback: MessageFeedback | null, details: ChangeDetails<MessageFeedbackReason>) => void;
  /** Previous or Next was pressed: the version asked for, counting from 1. `details.cancel()` stays on this one. */
  onVersion?: (version: number, details: ChangeDetails<MessageVersionReason>) => void;
  /** An image or a file link was pressed, before it opens. `details.cancel()` keeps it from opening. */
  onAttachmentOpen?: (value: MessageAttachmentOpen, details: ChangeDetails<MessageOpenReason>) => void;
  /** A quote with an `id` was pressed. */
  onQuoteOpen?: (value: MessageQuoteOpen, details: ChangeDetails<MessageOpenReason>) => void;
  /** Streaming ended: the message's text. */
  onComplete?: (text: string, details: ChangeDetails<MessageCompleteReason>) => void;
};

/** An error action from any value: one with a `value` and a `label`, or null. */
const errorActionOf = (value: unknown): MessageErrorAction | null => {
  const action = value as Partial<MessageErrorAction> | null | undefined;
  return action && typeof action === "object" && action.value && action.label ? { value: String(action.value), label: String(action.label) } : null;
};

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: MessageOptions) => {
  const from = options.from === "user" ? "user" : "assistant";
  const format: "markdown" | "text" = options.format === "markdown" || options.format === "text" ? options.format : from === "user" ? "text" : "markdown";
  return {
    from: from as "assistant" | "user",
    format,
    actions: actionsOf(options.actions, from),
    model: options.model ?? "",
    errorAction: errorActionOf(options.errorAction),
    quotes: (options.quotes ?? []).filter((quote) => quote?.text).map((quote) => ({ ...quote })),
    inserts: (options.inserts ?? []).filter((insert) => insert?.element).map((insert) => ({ ...insert })),
    attachments: [...(options.attachments ?? [])],
    strings: { ...defaultMessageStrings, ...options.strings } as MessageStrings,
    icons: { ...defaultMessageIcons, ...options.icons } as MessageIcons,
    highlighter: options.highlighter === undefined ? highlight : options.highlighter,
    wrapCode: Boolean(options.wrapCode),
  };
};

/**
 * Where the state starts that properties, pressing and `done()` change: whether it's streaming,
 * the error, the rating, the versions and the time. On the element these are properties of the
 * state, so their attributes, and properties set before it's on the page, arrive as
 * `defaultStreaming` and so on. A later change to the attribute sets the property.
 */
/** What the element hands over as defaults: the attributes, and properties set before it's on the page. */
type Defaults = {
  defaultText?: unknown;
  defaultStreaming?: boolean;
  defaultError?: string | null;
  defaultFeedback?: string | null;
  defaultVersions?: number;
  defaultVersion?: number | null;
  defaultTime?: Date | string | number | null;
};

const given = (given: MessageOptions) => {
  const options = given as MessageOptions & Defaults;
  const error = options.error ?? options.defaultError;
  const version = options.version ?? options.defaultVersion;
  return {
    streaming: (options.streaming ?? options.defaultStreaming) === true,
    error: error === undefined || error === null ? null : String(error),
    feedback: feedbackOf(options.feedback ?? options.defaultFeedback),
    versions: countOf(options.versions ?? options.defaultVersions),
    version: version === undefined || version === null ? null : Math.floor(Number(version)) || null,
    time: timeOf(options.time ?? options.defaultTime),
  };
};

type State = ReturnType<typeof shown> & ReturnType<typeof given> & { text: string };

/** Which version shows: the one asked for, within range, or the last. */
export const versionOf = (state: Pick<State, "version" | "versions">) => Math.min(state.versions, Math.max(1, state.version ?? state.versions));

export const message = definePrimitive({
  name: "message",
  options: {
    from: "string",
    format: "string",
    streaming: "boolean",
    actions: "string",
    error: text,
    errorAction: "value",
    feedback: text,
    versions: "number",
    version: "number",
    time: text,
    model: "string",
    quotes: "value",
    inserts: "value",
    attachments: "value",
    strings: "value",
    icons: "value",
    highlighter: "value",
    wrapCode: "boolean",
    onAction: "callback",
    onErrorAction: "callback",
    onFeedback: "callback",
    onVersion: "callback",
    onAttachmentOpen: "callback",
    onQuoteOpen: "callback",
    onComplete: "callback",
  },
  state: (options: MessageOptions): State => ({ ...shown(options), ...given(options), text: String((options as Defaults).defaultText ?? "") }),
  sync: (options) => shown(options),
  api: (context) => {
    let streaming = context.store.get().streaming;
    let error = context.store.get().error;
    // A reply that stops streaming has finished, however it was ended, even straight after it
    // joined the page; a new error is said once. An error it starts with isn't news.
    context.store.subscribe(() => {
      const state = context.store.get();
      const ended = streaming && !state.streaming;
      const failed = state.error !== null && state.error !== error;
      streaming = state.streaming;
      error = state.error;
      if (failed) announce(state.error || state.strings.error);
      // Once what's left has rendered, so listeners read the finished reply, as the transcript does.
      if (ended) queueMicrotask(() => dispatch(context, "onComplete", context.store.get().text, { reason: "imperative" }));
    });

    const press = <R extends string>(options: { source?: ChangeSource; event?: Event; reason?: R }, pressed: R) => ({
      reason: options.reason ?? (options.source || options.event ? pressed : ("imperative" as R)),
      source: options.source,
      event: options.event,
    });

    return {
      /** Prepares ui-sdk's live region, so the first copy or error is heard. */
      watch(el: HTMLElement) {
        prepareAnnouncements(el.ownerDocument);
      },
      getText: () => context.store.get().text,
      /** Replaces the message's text. */
      setText: (text: string | null | undefined) => context.store.set({ text: String(text ?? "") }),
      /** Adds streamed text to the end. The element renders it at most once a frame. */
      appendText(chunk: string) {
        if (chunk) context.store.set({ text: context.store.get().text + String(chunk) });
      },
      isStreaming: () => context.store.get().streaming,
      setStreaming: (value: boolean) => context.store.set({ streaming: value !== false && value !== null && value !== undefined }),
      /** Marks the message as finished: what's left renders, and `messagecomplete` fires. */
      done() {
        context.store.set({ streaming: false });
      },
      /** Marks the reply as failed: shows why, keeps what arrived, and ends streaming. */
      fail(why = "") {
        context.store.set({ error: String(why ?? ""), streaming: false });
      },
      getError: () => context.store.get().error,
      /** Shows why the reply failed, even "", or clears it with null. */
      setError: (value: string | null | undefined) => context.store.set({ error: value === null || value === undefined ? null : String(value) }),
      getFeedback: () => context.store.get().feedback,
      /** Shows a rating without reporting it, as setting `feedback` does. */
      setFeedback: (value: MessageFeedback | string | null | undefined) => context.store.set({ feedback: feedbackOf(value) }),
      /** Rates the reply, as Good response and Bad response do. Returns false when a listener cancelled it. */
      rate(value: MessageFeedback | null, options: { source?: ChangeSource; event?: Event; reason?: MessageFeedbackReason } = {}) {
        const feedback = feedbackOf(value);
        if (feedback === context.store.get().feedback) return true;
        if (dispatch(context, "onFeedback", feedback, press(options, "toggle-press"))) return false;
        context.store.set({ feedback });
        return true;
      },
      getVersions: () => context.store.get().versions,
      setVersions: (value: number) => context.store.set({ versions: countOf(value) }),
      getVersion: () => versionOf(context.store.get()),
      /** Shows a version without reporting it, as setting `version` does. */
      setVersion: (value: number | null | undefined) => context.store.set({ version: value === null || value === undefined ? null : Math.floor(Number(value)) || null }),
      /**
       * Asks for another version, as Previous and Next do: `messageversion` fires, and unless it's
       * cancelled that version shows. The text is yours to set. Returns false when it was cancelled
       * or there's no such version.
       */
      showVersion(version: number, options: { source?: ChangeSource; event?: Event; reason?: MessageVersionReason } = {}) {
        const state = context.store.get();
        const target = Math.floor(Number(version));
        if (!(target >= 1 && target <= state.versions) || target === versionOf(state)) return false;
        const details = press(options, target < versionOf(state) ? "previous-press" : "next-press");
        if (dispatch(context, "onVersion", target, details)) return false;
        context.store.set({ version: target });
        return true;
      },
      getTime: () => context.store.get().time,
      setTime: (value: Date | string | number | null | undefined) => context.store.set({ time: timeOf(value) }),
      /** Reports an action, as its button does. Returns false when a listener cancelled it. Copying is the element's. */
      act: (action: MessageAction, options: { source?: ChangeSource; event?: Event } = {}) =>
        !dispatch(context, "onAction", action, press(options, "press")),
      /** Presses the error's action, as its button does. Returns false when there's none or it was cancelled. */
      pressErrorAction(options: { source?: ChangeSource; event?: Event } = {}) {
        const state = context.store.get();
        if (state.error === null || !state.errorAction) return false;
        return !dispatch(context, "onErrorAction", state.errorAction.value, press(options, "press"));
      },
      /** Reports an attachment opening. Returns false when a listener cancelled it. */
      openAttachment(index: number, options: { source?: ChangeSource; event?: Event } = {}) {
        const attachment = context.store.get().attachments[index];
        if (!attachment) return false;
        const value: MessageAttachmentOpen = { attachment, index, kind: kindOf(attachment) };
        return !dispatch(context, "onAttachmentOpen", value, press(options, "press"));
      },
      /** Reports a quote being pressed. Returns false when a listener cancelled it. */
      openQuote(index: number, options: { source?: ChangeSource; event?: Event } = {}) {
        const quote = context.store.get().quotes[index];
        if (!quote) return false;
        return !dispatch(context, "onQuoteOpen", { quote, index }, press(options, "press"));
      },
      /** Says words through ui-sdk's shared live region. */
      say(words: string) {
        if (words) announce(words);
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "aria-busy": state.streaming ? "true" : undefined,
        "data-streaming": state.streaming ? "" : undefined,
        "data-error": state.error !== null ? "" : undefined,
      }),
      bind: (el, part) => part.api.watch(el),
    }),
    "error-action": slot({
      present: (state) => state.error !== null && state.errorAction !== null,
    }),
  }),
  // Copy, Retry, Edit, the version arrows, the ratings and the thumbnails are ui-sdk parts that
  // agents use by name. The message itself has nothing more to do.
  agent: { actions: [], shown: () => false },
});

/** Only these addresses may be shown as an attachment's image. */
export const safeImage = /^(?:https?:|blob:|data:image\/(?:png|jpe?g|gif|webp|avif);)/i;

/** Only these addresses may be opened from a file attachment. */
export const safeLink = /^(?:https?:|blob:)/i;

const isFile = (attachment: MessageAttachment): attachment is File => typeof File !== "undefined" && attachment instanceof File;

/** Whether an attachment opens in the image viewer or as a file. A `File` image counts as an image. */
export function kindOf(attachment: MessageAttachment): "image" | "file" {
  if (!(attachment.type ?? "").startsWith("image/")) return "file";
  if (isFile(attachment)) return typeof URL.createObjectURL === "function" ? "image" : "file";
  return safeImage.test((attachment as { url?: string }).url ?? "") ? "image" : "file";
}

export { isFile };
