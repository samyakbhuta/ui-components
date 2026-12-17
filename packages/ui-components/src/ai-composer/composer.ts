import { announce, createInputHistory, definePrimitive, dispatch, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import type { TriggerItemsLoader, TriggerMenuData } from "@ui-sdk/web/trigger-menu";
import { formatFileSize } from "@ui-sdk/web/file-input";

/** A choice in the Mode, Model or Thinking control. */
export type ComposerOption = {
  value: string;
  label: string;
  /** A second line in the Model and Thinking menus, or a tooltip on a mode. */
  description?: string;
  /** Shown but can't be chosen. */
  disabled?: boolean;
  /** The Model menu's heading to show it under, like "Free" or "Paid". */
  group?: string;
};

/** `/` commands: ui-sdk Trigger Menu data, so items can take `arguments` and `after: "submit"`. */
export type ComposerCommands = TriggerMenuData;

/** `@` references: a fixed list (groups allowed) or a search called as people type. */
export type ComposerReferences = TriggerMenuData | TriggerItemsLoader;

export type ComposerReference = { value: string; label: string };

/** Words quoted from the conversation into the prompt. */
export type ComposerQuote = {
  text: string;
  /** Who wrote the words quoted. */
  from?: "user" | "assistant";
  /** Where they came from, for your app: `<ai-chat>` uses the message's index. */
  id?: string;
  /** For words from a card, which one, like "Plan: Surprise party". Shown above the words. */
  source?: string;
  /**
   * Where the quote sits in the sent `text`: how many characters of it come before. Absent (or 0)
   * means before all of it. Set when people write between quotes.
   */
  at?: number;
};

/** What a prompt holds when it's sent: `promptsubmit`'s `value`. */
export type ComposerPrompt = {
  /** The prompt, trimmed. */
  text: string;
  /** The values of the chosen options, or undefined where that control is off. */
  mode?: string;
  model?: string;
  thinking?: string;
  files: File[];
  /** The `/` command at the start of the prompt, when it's one of `commands`. */
  command?: string;
  /** The `@` references still in the prompt. */
  references: ComposerReference[];
  /**
   * What was quoted with `quote-style="card"`, in order. The composer always sets it, [] when
   * none. With `markdown`, quotes are in `text` instead.
   */
  quotes?: ComposerQuote[];
};

/** A file that broke `accept`, `max-size` or `max-files`, and why. */
export type ComposerRejectedFile = { file: File; reasons: string[] };

/** What sent the prompt: Send, Enter, a command that sends, or code. Agents press Send too. */
export type ComposerSubmitReason = "press" | "enter-key" | "command" | "imperative";
/** What changed the text: typing, voice input, ArrowUp and ArrowDown through the history, or code. */
export type ComposerValueReason = "input" | "voice" | "history" | "imperative";
/** What changed a choice: its control, or code. */
export type ComposerChoiceReason = "item-press" | "list-navigation" | "imperative";
/** What changed the files or quotes: a press, a drop, a paste, or code. */
export type ComposerEditReason = "press" | "drop" | "paste" | "imperative";
/** What started or stopped voice input: the microphone button, sending, the speech engine, or code. */
export type ComposerVoiceReason = "toggle-press" | "submit" | "speech-end" | "imperative";

/** Every word the composer shows or announces. Override any of them through `strings`. */
export type ComposerStrings = {
  prompt: string;
  placeholder: string;
  send: string;
  sendDisabled: string;
  stop: string;
  attach: string;
  attachments: string;
  mode: string;
  model: string;
  thinking: string;
  /** The one button that holds Mode, Model and Thinking where the composer is narrow. */
  options: string;
  /** The search field at the top of the Model menu, with `model-search`. */
  searchModels: string;
  /** Shown in the Model menu when the search matches nothing. */
  noModels: string;
  voice: string;
  voiceUnsupported: string;
  listening: string;
  listeningPlaceholder: string;
  stopVoice: string;
  voiceError: (error: string) => string;
  noMatches: string;
  enterHint: string;
  modEnterHint: (modifier: string) => string;
  fileRejected: (file: File, reason: string, limits: { maxFiles?: number; maxSize?: number }) => string;
  pastedAsFile: string;
  pastedFileName: string;
  /** An attachment's size, under its name. */
  fileSize: (bytes: number) => string;
  /** An attachment's remove button. */
  removeFile: (name: string) => string;
  /** Shown over the drop area while files are dragged over it, with `drop-target`. */
  dropHere: string;
  counter: (length: number, max: number) => string;
  limitReached: string;
  /** The list of quote cards. */
  quotes: string;
  /** A quote card's remove button. */
  removeQuote: (text: string) => string;
  /** Said when a quote is added. */
  quoteAdded: string;
  /** The name of the text written before a quote card, when there's text between quotes. */
  quoteNote: (quote: number) => string;
};

export const defaultStrings: ComposerStrings = {
  prompt: "Prompt",
  placeholder: "Ask anything…",
  send: "Send message",
  sendDisabled: "Type a prompt or attach a file to send",
  stop: "Stop",
  attach: "Attach files",
  attachments: "Attachments",
  mode: "Mode",
  model: "Model",
  thinking: "Thinking",
  options: "Options",
  searchModels: "Search models",
  noModels: "No models found",
  voice: "Voice input",
  voiceUnsupported: "Voice input isn't supported in this browser",
  listening: "Listening…",
  listeningPlaceholder: "Listening… speak now",
  stopVoice: "Stop voice input",
  voiceError: (error) =>
    error === "not-allowed" || error === "service-not-allowed"
      ? "Microphone access is blocked. Allow it in your browser's site settings, then try again."
      : error === "no-speech"
        ? "Didn't hear anything. Try again, a little closer to the microphone."
        : error === "audio-capture"
          ? "No microphone was found."
          : error === "network"
            ? "Voice input needs an internet connection."
            : "Voice input stopped.",
  noMatches: "No matches",
  enterHint: "Enter to send · Shift+Enter for a new line",
  modEnterHint: (modifier) => `${modifier}+Enter to send · Enter for a new line`,
  fileRejected: (file, reason, limits) => {
    const why =
      reason === "file-type"
        ? "that type of file isn't accepted"
        : reason === "file-too-large"
          ? `it's larger than ${formatFileSize(limits.maxSize ?? 0)}`
          : reason === "too-many-files"
            ? limits.maxFiles === 1
              ? "only one file can be attached"
              : `only ${limits.maxFiles} files can be attached`
            : reason;
    return `${file.name} wasn't attached: ${why}.`;
  },
  pastedAsFile: "Long paste added as an attachment",
  fileSize: (bytes) =>
    bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`,
  removeFile: (name) => `Remove ${name}`,
  dropHere: "Drop files to attach",
  pastedFileName: "Pasted text.txt",
  counter: (length, max) => `${length.toLocaleString()} / ${max.toLocaleString()}`,
  limitReached: "Character limit reached",
  quotes: "Quoted",
  removeQuote: (text) => `Remove quote: ${text.length > 40 ? `${text.slice(0, 40)}…` : text}`,
  quoteAdded: "Quote added",
  quoteNote: (quote) => `Text before quote ${quote}`,
};

/** SVG markup for each icon. Icons are decorative: buttons are named by `strings`. */
export type ComposerIcons = { attach: string; voice: string; send: string; stop: string; chevron: string; file: string; remove: string };

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const defaultIcons: ComposerIcons = {
  attach: icon('<path d="M12 5v14M5 12h14"/>'),
  voice: icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  send: icon('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  stop: icon('<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none"/>'),
  chevron: icon('<path d="m6 9 6 6 6-6"/>'),
  file: icon('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>'),
  remove: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

export const defaultModes: ComposerOption[] = [
  { value: "auto", label: "Auto" },
  { value: "plan", label: "Plan" },
  { value: "accept-edits", label: "Accept-edits" },
];

export const defaultModels: ComposerOption[] = [
  { value: "opus-5.5", label: "Opus 5.5" },
  { value: "sonnet-5.5", label: "Sonnet 5.5" },
  { value: "haiku-5.5", label: "Haiku 5.5" },
];

export const defaultThinkingLevels: ComposerOption[] = [
  { value: "off", label: "Off" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

/** A speech-to-text engine for voice input. The default uses the browser's Web Speech API. */
export interface SpeechRecognizer {
  readonly supported: boolean;
  start(options: {
    lang: string;
    /** Call with each finished phrase. */
    onText(text: string): void;
    /** Optional: call with the words heard so far in the phrase being spoken, as they change. `""` clears them. */
    onInterim?(text: string): void;
    /** Optional: call when listening stops because something went wrong, before `onEnd`. Web Speech API codes, like `"not-allowed"` or `"no-speech"`, get their own messages. */
    onError?(error: string): void;
    /** Call once listening stops, for any reason. */
    onEnd(): void;
  }): { stop(): void };
}

type WebSpeechResult = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
type WebSpeechSession = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: WebSpeechResult) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
};

/** The browser's own speech recognition, where it has one. */
export function webSpeechRecognizer(): SpeechRecognizer {
  const speech = (typeof window === "undefined" ? {} : window) as unknown as Record<string, (new () => WebSpeechSession) | undefined>;
  const Recognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  return {
    supported: Boolean(Recognition),
    start({ lang, onText, onInterim, onError, onEnd }) {
      const session = new Recognition!();
      session.continuous = true;
      session.interimResults = Boolean(onInterim);
      session.lang = lang;
      session.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) onText(transcript.trim());
          else interim += transcript;
        }
        onInterim?.(interim.trim());
      };
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        onEnd();
      };
      session.onend = end;
      // Stopping on purpose reports "aborted"; that's not worth a message.
      session.onerror = (event) => {
        if (event?.error && event.error !== "aborted") onError?.(event.error);
      };
      session.start();
      return { stop: () => session.stop() };
    },
  };
}

/** The speech engine in use: the one given, or the browser's own. */
export const speechOf = (state: { speechRecognizer?: SpeechRecognizer; browserSpeech: SpeechRecognizer }) => state.speechRecognizer ?? state.browserSpeech;

/** A quote as `> ` lines, after its card's label, which reads well as Markdown or as plain text. */
const quoteBlock = (quote: ComposerQuote) =>
  [...(quote.source ? [`${quote.source}:`] : []), ...quote.text.split("\n")].map((line) => `> ${line}`.trimEnd()).join("\n");

/**
 * The text with its quotes in place, as Markdown `> ` blocks: for a model's prompt, an export, or
 * anywhere the quotes can't be shown as cards.
 */
export function quotesToMarkdown(text: string, quotes: ComposerQuote[] = []): string {
  const pieces: string[] = [];
  let position = 0;
  for (const quote of [...quotes].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
    const at = Math.min(Math.max(quote.at ?? 0, position), text.length);
    const before = text.slice(position, at).trim();
    if (before) pieces.push(before);
    pieces.push(quoteBlock(quote));
    position = at;
  }
  const rest = text.slice(position).trim();
  if (rest) pieces.push(rest);
  return pieces.join("\n\n");
}

/** What the box holds above the main text: quote cards, and what was written between them. */
export type QuotePart = { kind: "quote"; quote: ComposerQuote } | { kind: "text"; text: string };

/** Every reference a list names, through its groups. */
export const flatten = (data: TriggerMenuData): ComposerReference[] =>
  data.flatMap((entry): ComposerReference[] => {
    if (typeof entry === "string") return [{ value: entry, label: entry }];
    if ("items" in entry) return flatten(entry.items as TriggerMenuData);
    if ("value" in entry) return [{ value: String(entry.value), label: entry.label ?? String(entry.value) }];
    return [];
  });

/** The most prompts the history keeps. */
export const historyLimit = 100;
/** Pastes at least this long become a file when `paste-as-file` has no number. */
const defaultPasteLimit = 2000;

export type ComposerChoice = "mode" | "model" | "thinking";

export type ComposerOptions = {
  /** Turns on attachments. */
  attachments?: boolean;
  /** The files to accept, like `image/*,.pdf`. */
  accept?: string;
  maxFiles?: number;
  maxSize?: number;
  /**
   * Where files can be dropped: `"box"` (the default), `"page"` for anywhere on the page, or a CSS
   * selector for an area around the box, like `"ai-chat"`. Its nearest match around the composer
   * wins, else the first on the page.
   */
  dropTarget?: string;
  /** Turns on voice input. "hide" leaves the button out where speech isn't supported. */
  voice?: string | boolean;
  voiceLang?: string;
  /** The prompt's accessible name, which also names the group. */
  label?: string;
  placeholder?: string;
  /** The line under the box. "" hides it. */
  hint?: string;
  /** "enter" (the default) or "mod-enter". */
  submitOn?: string;
  rows?: number;
  maxLength?: number;
  /** Whether ArrowUp brings back earlier prompts. */
  history?: boolean;
  /** Saves the draft, the choices and the history in `localStorage` under this name. */
  persist?: string;
  /** "card" (the default) or "markdown". */
  quoteStyle?: string;
  /** With attachments, a paste at least this long becomes a file: true for 2,000 characters. */
  pasteAsFile?: string | number | boolean;
  busy?: boolean;
  disabled?: boolean;
  defaultMode?: string;
  defaultModel?: string;
  defaultThinking?: string;
  /**
   * A search field in the Model menu: `"auto"` (the default) shows it past 10 models, true always,
   * false never.
   */
  modelSearch?: string | boolean;
  modes?: ComposerOption[];
  models?: ComposerOption[];
  thinkingLevels?: ComposerOption[];
  commands?: ComposerCommands;
  references?: ComposerReferences;
  strings?: Partial<ComposerStrings>;
  icons?: Partial<ComposerIcons>;
  speechRecognizer?: SpeechRecognizer;
  /** The prompt is being sent. `details.cancel()` keeps it in the box. */
  onSubmit?: (prompt: ComposerPrompt, details: ChangeDetails<ComposerSubmitReason>) => void;
  /** Stop was pressed while busy. */
  onStop?: (value: null, details: ChangeDetails<"press" | "imperative">) => void;
  /** The prompt's text changed. */
  onValueChange?: (value: string, details: ChangeDetails<ComposerValueReason>) => void;
  /** A choice is about to change. `details.cancel()` keeps the old one. */
  onModeChange?: (value: string, details: ChangeDetails<ComposerChoiceReason>) => void;
  onModelChange?: (value: string, details: ChangeDetails<ComposerChoiceReason>) => void;
  onThinkingChange?: (value: string, details: ChangeDetails<ComposerChoiceReason>) => void;
  /** Files were attached or removed. */
  onFilesChange?: (value: File[], details: ChangeDetails<ComposerEditReason>) => void;
  /** Files broke `accept`, `max-size` or `max-files`. */
  onFileReject?: (value: ComposerRejectedFile[], details: ChangeDetails<ComposerEditReason>) => void;
  onVoiceStart?: (value: null, details: ChangeDetails<ComposerVoiceReason>) => void;
  onVoiceEnd?: (value: null, details: ChangeDetails<ComposerVoiceReason>) => void;
  /** Voice input stopped because something went wrong: the speech engine's code, like "not-allowed". */
  onVoiceError?: (value: string, details: ChangeDetails<ComposerVoiceReason>) => void;
  /** A quote card was added or removed, or the cards were cleared. */
  onQuotesChange?: (value: ComposerQuote[], details: ChangeDetails<ComposerEditReason>) => void;
};

/** What the element hands over as defaults: properties set before it's on the page, and state kept while it's moved. */
type Defaults = { defaultValue?: unknown; defaultQuotes?: ComposerQuote[] };

const words = (value: unknown) => (typeof value === "string" ? value : undefined);
const count = (value: unknown) => (Number(value) > 0 ? Math.floor(Number(value)) : 0);

/** `voice`: off, on, or on but left out where speech isn't supported. */
const voiceOf = (value: unknown): "off" | "on" | "hide" =>
  value === undefined || value === null || value === false || value === "false" ? "off" : value === "hide" ? "hide" : "on";

/** `paste-as-file`: 0 for off, or how long a paste becomes a file. */
const pasteLimitOf = (value: unknown) =>
  value === undefined || value === null || value === false || value === "false" ? 0 : count(value) || defaultPasteLimit;

/** How many models the Model menu holds before `model-search="auto"` gives it a search field. */
export const modelSearchThreshold = 10;

/** `model-search`: whether the Model menu has a search field. */
const modelSearchOf = (value: unknown, models: number) =>
  value === true || value === "" || value === "true" ? true : value === false || value === "false" ? false : models > modelSearchThreshold;

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: ComposerOptions) => {
  const strings = { ...defaultStrings, ...options.strings } as ComposerStrings;
  return {
    attachments: options.attachments === true,
    accept: words(options.accept),
    maxFiles: count(options.maxFiles),
    maxSize: count(options.maxSize),
    dropTarget: words(options.dropTarget) || "box",
    voice: voiceOf(options.voice),
    voiceLang: words(options.voiceLang) ?? "",
    label: words(options.label) || strings.prompt,
    placeholder: words(options.placeholder),
    hint: words(options.hint),
    modEnter: options.submitOn === "mod-enter",
    rows: Math.max(1, count(options.rows) || 1),
    rowsSet: count(options.rows) > 0,
    maxLength: count(options.maxLength),
    keepHistory: options.history === true,
    persist: words(options.persist) ?? "",
    quoteStyle: (options.quoteStyle === "markdown" ? "markdown" : "card") as "card" | "markdown",
    pasteLimit: pasteLimitOf(options.pasteAsFile),
    busy: options.busy === true,
    disabled: options.disabled === true,
    defaults: { mode: words(options.defaultMode), model: words(options.defaultModel), thinking: words(options.defaultThinking) },
    lists: { mode: options.modes ?? [], model: options.models ?? [], thinking: options.thinkingLevels ?? [] },
    modelSearch: modelSearchOf(options.modelSearch, options.models?.length ?? 0),
    commands: options.commands?.length ? options.commands : undefined,
    references: typeof options.references === "function" || options.references?.length ? options.references : undefined,
    strings,
    icons: { ...defaultIcons, ...options.icons } as ComposerIcons,
    speechRecognizer: options.speechRecognizer ?? undefined,
  };
};

type Shown = ReturnType<typeof shown>;
export type ComposerState = Shown & {
  value: string;
  /** What was chosen in each control, before the defaults and the choices on offer are applied. */
  chosen: Partial<Record<ComposerChoice, string>>;
  /** The quote cards and the text written between them, in order; the main text comes after. */
  parts: QuotePart[];
  history: string[];
  listening: boolean;
  /** The line under the box that says what just happened, like "Quote added". */
  status: string;
  /** The browser's own speech engine, looked up once for each composer, used unless `speechRecognizer` is set. */
  browserSpeech: SpeechRecognizer;
};

/** The value a control shows: what was chosen, the `default-*` attribute, or its first choice. Undefined while it's off. */
export function choiceOf(state: Pick<ComposerState, "chosen" | "defaults" | "lists">, part: ComposerChoice): string | undefined {
  const list = state.lists[part];
  if (!list.length) return undefined;
  const open = list.filter((option) => !option.disabled);
  return [state.chosen[part], state.defaults[part]].find((value) => open.some((option) => option.value === value)) ?? open[0]?.value;
}

/** All the text, written before, between and after the quotes, and each quote with where it sits in it. */
export function composedOf(parts: QuotePart[], value: string): { text: string; quotes: ComposerQuote[] } {
  let text = "";
  const quotes: ComposerQuote[] = [];
  const add = (piece: string) => {
    const trimmed = piece.trim();
    if (trimmed) text = text ? `${text}\n\n${trimmed}` : trimmed;
  };
  for (const part of parts) {
    if (part.kind === "text") add(part.text);
    else quotes.push(text.length ? { ...part.quote, at: text.length } : { ...part.quote });
  }
  add(value);
  return { text, quotes };
}

/** Whether there's anything to send: text, a file or a quote. */
export const hasContent = (state: Pick<ComposerState, "value" | "parts">, files: number) => Boolean(state.value.trim()) || files > 0 || state.parts.length > 0;

type Saved = { value?: string; mode?: string; model?: string; thinking?: string; history?: string[] };

const load = (name: string): Saved | null => {
  if (!name) return null;
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(`ai-composer:${name}`) ?? "null");
    return saved && typeof saved === "object" ? (saved as Saved) : null;
  } catch {
    return null;
  }
};

/** What only the element can do: the files in its File Input, and the caret in its text box. */
export type ComposerView = {
  getFiles(): File[];
  addFiles(files: File[]): boolean;
  clearFiles(): void;
  /** Where the caret is in the text box, or null when it has none. */
  selection(): { start: number; end: number } | null;
  /** Puts the caret at a place in the text box. */
  select(at: number): void;
  focus(): void;
  /** Opens the Model or Thinking menu, or the Options menu it's folded into. */
  openChoice(part: "model" | "thinking"): boolean;
};

type Press<R extends string> = { source?: ChangeSource; event?: Event; reason?: R };

export const composer = definePrimitive({
  name: "composer",
  options: {
    attachments: "boolean",
    accept: "string",
    maxFiles: "number",
    maxSize: "number",
    dropTarget: "string",
    voice: "string",
    voiceLang: "string",
    label: "string",
    placeholder: "string",
    hint: "string",
    submitOn: "string",
    rows: "number",
    maxLength: "number",
    history: "boolean",
    persist: "string",
    quoteStyle: "string",
    pasteAsFile: "string",
    busy: "boolean",
    disabled: "boolean",
    defaultMode: "string",
    defaultModel: "string",
    defaultThinking: "string",
    modelSearch: "string",
    modes: "value",
    models: "value",
    thinkingLevels: "value",
    commands: "value",
    references: "value",
    strings: "value",
    icons: "value",
    speechRecognizer: "value",
    onSubmit: "callback",
    onStop: "callback",
    onValueChange: "callback",
    onModeChange: "callback",
    onModelChange: "callback",
    onThinkingChange: "callback",
    onFilesChange: "callback",
    onFileReject: "callback",
    onVoiceStart: "callback",
    onVoiceEnd: "callback",
    onVoiceError: "callback",
    onQuotesChange: "callback",
  },
  state: (options: ComposerOptions): ComposerState => {
    const given = options as ComposerOptions & Defaults;
    const state = shown(options);
    // A saved draft comes back first, unless the page set the text itself.
    const saved = load(state.persist);
    const chosen: Partial<Record<ComposerChoice, string>> = {};
    for (const part of ["mode", "model", "thinking"] as const) if (saved?.[part]) chosen[part] = saved[part];
    return {
      ...state,
      value: typeof given.defaultValue === "string" ? given.defaultValue : (saved?.value ?? ""),
      chosen,
      parts: (given.defaultQuotes ?? []).map((quote): QuotePart => ({ kind: "quote", quote: { ...quote } })),
      history: Array.isArray(saved?.history) ? saved.history.filter((entry) => typeof entry === "string").slice(-historyLimit) : [],
      listening: false,
      status: "",
      browserSpeech: webSpeechRecognizer(),
    };
  },
  sync: (options) => shown(options),
  api: (context) => {
    const get = () => context.store.get();
    let view: ComposerView | null = null;
    let pendingFiles: File[] = [];
    let statusTimer: ReturnType<typeof setTimeout> | undefined;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    let listening: { stop(): void } | null = null;
    /** The language of the page around the element, which voice input listens for unless `voice-lang` says otherwise. */
    let speechLang: string | null = null;
    // `@` references people picked from the menu, which the list itself may not hold.
    const picked = new Map<string, string>();

    const reasonOf = <R extends string>(options: Press<R>, pressed: R) =>
      options.reason ?? (options.source || options.event ? pressed : ("imperative" as R));
    const details = <R extends string>(options: Press<R>, pressed: R) => ({ reason: reasonOf(options, pressed), source: options.source, event: options.event });

    /** Saves the draft, the choices and the history, a moment after the last change. */
    const save = () => {
      const { persist } = get();
      if (!persist) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const state = get();
        const saved: Saved = {
          value: state.value,
          mode: choiceOf(state, "mode"),
          model: choiceOf(state, "model"),
          thinking: choiceOf(state, "thinking"),
          history: state.keepHistory ? state.history : undefined,
        };
        try {
          localStorage.setItem(`ai-composer:${state.persist}`, JSON.stringify(saved));
        } catch {
          // Storage can be full or blocked; the composer works without it.
        }
      }, 250);
    };

    /**
     * Shows what just happened under the box, and says it through ui-sdk's shared live region.
     * `after` says it once the current task is over, after what a ui-sdk part says about the same
     * thing, since the region only reads the last of several things said at once.
     */
    const say = (message: string, clearAfter?: number, after = false) => {
      clearTimeout(statusTimer);
      context.store.set({ status: message });
      if (message && after) setTimeout(() => announce(message));
      else if (message) announce(message);
      if (clearAfter) statusTimer = setTimeout(() => context.store.set({ status: "" }), clearAfter);
    };

    const files = () => (view ? view.getFiles() : [...pendingFiles]);
    const quotesOf = () => composedOf(get().parts, get().value).quotes;

    const setText = (value: string, options: Press<ComposerValueReason> = {}, report = true) => {
      if (value === get().value) return;
      context.store.set({ value });
      save();
      if (report) dispatch(context, "onValueChange", value, details(options, "input"));
    };

    const stopListening = () => listening?.stop();

    // ui-sdk's own way through earlier prompts: ArrowUp on the first line brings back the one
    // before, ArrowDown on the last line the one after, and past the newest, what was being typed.
    const inputHistory = createInputHistory<string>({
      entries: () => get().history,
      read: () => get().value,
      write: (value, event) => setText(value, { reason: "history", event }),
    });

    // Locked, voice input stops.
    context.store.subscribe(() => {
      if (get().disabled && listening) stopListening();
    });

    const api = {
      /** Prepares ui-sdk's live region, so the first thing it says is heard. */
      watch(el: HTMLElement) {
        prepareAnnouncements(el.ownerDocument);
        return () => {
          stopListening();
          clearTimeout(statusTimer);
        };
      },
      /** Gives the primitive the element's files and caret. Files added before it's on the page are attached now. */
      connect(next: ComposerView) {
        view = next;
        if (pendingFiles.length) {
          next.addFiles(pendingFiles);
          pendingFiles = [];
        }
        return () => {
          if (view === next) {
            pendingFiles = next.getFiles();
            view = null;
          }
        };
      },
      getValue: () => get().value,
      /** Replaces the prompt's text, as setting `value` does. Fires nothing. */
      setValue: (value: string | null | undefined) => setText(String(value ?? ""), {}, false),
      /** Changes the text as people do, and fires `valuechange`. */
      type: (value: string, options: Press<ComposerValueReason> = {}) => setText(value, options),
      /** The value each control shows, or undefined while it's off. */
      getChoice: (part: ComposerChoice) => choiceOf(get(), part),
      /** Shows a choice without reporting it, as setting `mode`, `model` or `thinking` does. */
      setChoice(part: ComposerChoice, value: string | null | undefined) {
        context.store.set({ chosen: { ...get().chosen, [part]: value ?? undefined } });
        save();
      },
      /** Changes a choice as its control does. Returns false when a listener cancelled it. */
      choose(part: ComposerChoice, value: string, options: Press<ComposerChoiceReason> = {}) {
        if (value === choiceOf(get(), part)) return true;
        const callback = part === "mode" ? "onModeChange" : part === "model" ? "onModelChange" : "onThinkingChange";
        if (dispatch(context, callback, value, details(options, "item-press"))) return false;
        context.store.set({ chosen: { ...get().chosen, [part]: value } });
        save();
        return true;
      },
      /** The attached files. */
      getFiles: files,
      /** Attaches files through the same checks as a drop. Returns false when attachments are off. */
      addFiles(list: File[] | FileList) {
        if (!get().attachments) return false;
        if (view) return view.addFiles([...list]);
        pendingFiles = [...pendingFiles, ...list];
        return true;
      },
      /** Reports files attached or removed through the File Input. */
      filesChanged: (value: File[], options: Press<ComposerEditReason> = {}) => void dispatch(context, "onFilesChange", value, details(options, "press")),
      /** Says why files weren't attached, and reports them. */
      filesRejected(rejected: ComposerRejectedFile[], options: Press<ComposerEditReason> = {}) {
        const { strings, maxFiles, maxSize } = get();
        const limits = { maxFiles: maxFiles || undefined, maxSize: maxSize || undefined };
        // The File Input says how many it turned away; this says which, and why, after it.
        say(rejected.map(({ file, reasons }) => strings.fileRejected(file, reasons[0], limits)).join(" "), 6000, true);
        dispatch(context, "onFileReject", rejected, details(options, "drop"));
      },
      /** A paste long enough becomes a text file, with `paste-as-file`. Returns true when it did. */
      pasteAsFile(text: string) {
        const { pasteLimit, attachments, disabled, strings } = get();
        if (!pasteLimit || !attachments || disabled || text.length < pasteLimit) return false;
        const file = new File([text], strings.pastedFileName, { type: "text/plain", lastModified: Date.now() });
        if (!api.addFiles([file])) return false;
        say(strings.pastedAsFile, 4000);
        return true;
      },
      /** Remembers an `@` reference picked from the menu, so it's sent even when the list doesn't hold it. */
      pickReference: (value: string, label: string) => void picked.set(value, label),

      /** The quote cards, in order, each with where it sits in the text. */
      getQuotes: quotesOf,
      /**
       * Puts back quote cards, as setting `quotes` does. A quote with `at` goes back between the
       * words of the text at that point, so set the text first. Fires nothing.
       */
      setQuotes(value: ComposerQuote[] | null | undefined) {
        const quotes = (value ?? []).filter((quote) => quote?.text?.trim()).map((quote) => ({ ...quote }));
        const state = get();
        const text = [...state.parts.flatMap((part) => (part.kind === "text" ? [part.text] : [])), state.value]
          .map((piece) => piece.trim())
          .filter(Boolean)
          .join("\n\n");
        const parts: QuotePart[] = [];
        let position = 0;
        for (const quote of quotes.sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
          const at = Math.min(Math.max(quote.at ?? 0, position), text.length);
          const before = text.slice(position, at).trim();
          if (before) parts.push({ kind: "text", text: before });
          delete quote.at;
          parts.push({ kind: "quote", quote });
          position = at;
        }
        context.store.set({ parts, value: text.slice(position).trim() });
      },
      /**
       * Quotes words from the conversation into the prompt, and puts the caret after it, ready to
       * ask about them. With `quote-style="card"` it's a card above the text, sent in `quotes`; with
       * `markdown`, `> ` lines at the caret. Returns false while disabled, or for empty text.
       */
      addQuote(quote: ComposerQuote | string, options: Press<ComposerEditReason> = {}) {
        const item: ComposerQuote = typeof quote === "string" ? { text: quote } : { ...quote };
        item.text = item.text?.replace(/\s+$/, "").replace(/^\s*\n/, "") ?? "";
        const state = get();
        if (!item.text.trim() || state.disabled) return false;
        if (state.quoteStyle === "markdown") {
          const block = `${item.text.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n")}\n\n`;
          const caret = view?.selection()?.start ?? state.value.length;
          const before = state.value.slice(0, caret);
          // On a line of its own, after a blank line when there's text before.
          const lead = !before ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
          api.insert(lead + block);
        } else {
          // What's written so far stays above the new quote; a fresh line opens under it.
          const parts = [...state.parts];
          if (state.value.trim()) parts.push({ kind: "text", text: state.value.replace(/\s+$/, "") });
          delete item.at;
          parts.push({ kind: "quote", quote: item });
          context.store.set({ parts, value: "" });
          save();
          dispatch(context, "onQuotesChange", quotesOf(), details(options, "press"));
        }
        say(state.strings.quoteAdded, 3000);
        view?.focus();
        return true;
      },
      /** Removes a quote card, joining the text on either side of it. */
      removeQuote(index: number, options: Press<ComposerEditReason> = {}) {
        const parts: QuotePart[] = [...get().parts];
        if (parts[index]?.kind !== "quote") return false;
        parts.splice(index, 1);
        const before = parts.at(index - 1 < 0 ? parts.length : index - 1);
        const after = parts.at(index);
        let value = get().value;
        if (before?.kind === "text" && after?.kind === "text") {
          parts.splice(index - 1, 2, { kind: "text", text: `${before.text.trim()}\n\n${after.text.trim()}` });
        } else if (before?.kind === "text" && !after) {
          // The last card: what was above it joins the main text.
          parts.pop();
          value = value.trim() ? `${before.text.trim()}\n\n${value.trim()}` : before.text.trim();
        }
        context.store.set({ parts, value });
        dispatch(context, "onQuotesChange", quotesOf(), details(options, "press"));
        return true;
      },
      /** Changes the words written before a quote card. */
      setNote(index: number, text: string) {
        const parts = [...get().parts];
        if (parts[index]?.kind !== "text") return;
        parts[index] = { kind: "text", text };
        context.store.set({ parts });
      },
      /** Removes emptied words before a quote card. */
      removeNote(index: number) {
        const parts = [...get().parts];
        if (parts[index]?.kind !== "text") return;
        parts.splice(index, 1);
        context.store.set({ parts });
      },

      /** Types text at the caret, replacing any selection, as if pasted. */
      insert(text: string) {
        const { value } = get();
        const selection = view?.selection() ?? { start: value.length, end: value.length };
        setText(value.slice(0, selection.start) + text + value.slice(selection.end), { reason: "input" });
        view?.select(selection.start + text.length);
      },
      /** Empties the prompt and removes the attachments and quotes. */
      clear(options: Press<ComposerEditReason> = {}) {
        picked.clear();
        const hadQuotes = get().parts.length > 0;
        context.store.set({ parts: [], value: "" });
        if (view) view.clearFiles();
        else pendingFiles = [];
        inputHistory.reset();
        save();
        if (hadQuotes) dispatch(context, "onQuotesChange", [], details(options, "press"));
      },
      /**
       * Sends what's in the box, as Send does. Fires `promptsubmit`; unless a listener cancels it,
       * the box empties. Returns false when nothing was sent.
       */
      submit(options: Press<ComposerSubmitReason> = {}) {
        const state = get();
        if (state.disabled || state.busy) return false;
        const { text, quotes } = composedOf(state.parts, state.value);
        const attached = files();
        if (!text && attached.length === 0 && quotes.length === 0) return false;
        stopListening();

        const command = text.match(/^\/(\S+)/)?.[1];
        const commands = state.commands ? flatten(state.commands).map((item) => item.value) : [];
        const known = [...(state.references && typeof state.references !== "function" ? flatten(state.references) : [])];
        for (const [value, label] of picked) known.push({ value, label });
        const references = known.filter(
          (reference, index) => text.includes(`@${reference.label}`) && known.findIndex((other) => other.value === reference.value) === index,
        );
        const prompt: ComposerPrompt = {
          text,
          mode: choiceOf(state, "mode"),
          model: choiceOf(state, "model"),
          thinking: choiceOf(state, "thinking"),
          files: attached,
          command: command && commands.includes(command) ? command : undefined,
          references,
          quotes,
        };
        if (dispatch(context, "onSubmit", prompt, details(options, "press"))) return false;
        if (text && state.history.at(-1) !== text) context.store.set({ history: [...state.history, text].slice(-historyLimit) });
        api.clear();
        return true;
      },
      /** Reports Stop, as the Send button does while busy. */
      stop(options: Press<"press" | "imperative"> = {}) {
        if (!get().busy) return false;
        return !dispatch(context, "onStop", null, details(options, "press"));
      },

      /** Sent prompts, oldest first, up to 100. */
      getHistory: () => [...get().history],
      /** Seeds or clears the history. */
      setHistory(list: string[] | null | undefined) {
        context.store.set({ history: [...(list ?? [])].filter((entry) => typeof entry === "string").slice(-historyLimit) });
        inputHistory.reset();
        save();
      },
      /**
       * Hands ArrowUp and ArrowDown on the text box to ui-sdk's input history, with `history` on.
       * Returns true when it brought back a prompt. It leaves the keys alone with a modifier held,
       * while the `/` and `@` menu is open, and while the caret can still move up or down a line.
       */
      historyKey: (event: KeyboardEvent) => get().keepHistory && inputHistory.keydown(event),

      /**
       * Opens the Model or Thinking menu, as pressing it does: or, where it's folded into Options,
       * that menu. Returns false while that control is off or the composer is disabled.
       */
      openChoice(part: "model" | "thinking") {
        const state = get();
        if ((part !== "model" && part !== "thinking") || !state.lists[part].length || state.disabled) return false;
        return view?.openChoice(part) ?? false;
      },

      isListening: () => get().listening,
      /** Starts voice input, as the microphone button does. Returns false when it can't. */
      startVoice(options: Press<ComposerVoiceReason> = {}) {
        const state = get();
        const speech = speechOf(state);
        if (listening || state.voice === "off" || state.disabled || !speech.supported) return false;
        // What was in the box before the phrase being spoken, and that phrase's words so far.
        let before = state.value;
        let heard = "";
        let failed = "";
        const join = (start: string, words: string) => (!words ? start : start && !/\s$/.test(start) ? `${start} ${words}` : start + words);
        // Someone may type while listening: then the box as it is becomes the start.
        const start = () => {
          if (get().value !== join(before, heard)) {
            before = get().value;
            heard = "";
          }
          return before;
        };
        listening = speech.start({
          lang: state.voiceLang || speechLang || globalThis.navigator?.language || "en",
          onText: (spoken) => {
            before = join(start(), spoken);
            heard = "";
            setText(before, { reason: "voice" });
          },
          onInterim: (words) => {
            const from = start();
            heard = words;
            setText(join(from, words), { reason: "voice" });
          },
          onError: (error) => {
            failed = error;
          },
          onEnd: () => {
            // Words still being heard when it stopped stay, as they are.
            listening = null;
            context.store.set({ listening: false });
            say(failed ? get().strings.voiceError(failed) : "", failed ? 8000 : undefined);
            if (failed) dispatch(context, "onVoiceError", failed, { reason: "speech-end" });
            dispatch(context, "onVoiceEnd", null, { reason: "speech-end" });
          },
        });
        context.store.set({ listening: true });
        say(state.strings.listening);
        dispatch(context, "onVoiceStart", null, details(options, "toggle-press"));
        return true;
      },
      /** Stops voice input. What was heard stays in the box. */
      stopVoice: () => stopListening(),
      /** The language voice input listens for, when the element knows a nearer one than the browser's. */
      setSpeechLang(lang: string | null) {
        speechLang = lang || null;
      },
      say,
      /** Saves the draft now, as a change would. */
      save,
    };
    return api;
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        listening: state.listening ? "" : undefined,
      }),
      bind: (el, part) => part.api.watch(el),
    }),
  }),
  // The prompt, Send, Attach, Mode, Model and Thinking are ui-sdk parts that agents use by name.
  // The composer itself has nothing more to do.
  agent: { actions: [], shown: () => false },
});
