import "@ui-sdk/web/button";
import "@ui-sdk/web/carousel";
import "@ui-sdk/web/dialog";
import "@ui-sdk/web/toggle";
import "@ui-sdk/web/toolbar";
import { isRTL, type ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { watchScrollableCode } from "../scrollable-code.ts";
import { adoptStyles } from "../styles.ts";
import { showTip, withTooltip } from "../tooltip.ts";
import styles from "./ai-message.css?inline";
import type { Highlighter } from "./highlight.ts";
import { type MarkdownBlock, type MarkdownOutline, renderMarkdown, renderPlainText } from "./markdown.ts";
import {
  isFile,
  kindOf,
  message,
  safeLink,
  versionOf,
  type MessageAction,
  type MessageActionName,
  type MessageActionReason,
  type MessageAttachment,
  type MessageAttachmentOpen,
  type MessageCompleteReason,
  type MessageErrorAction,
  type MessageFeedback,
  type MessageFeedbackReason,
  type MessageIcons,
  type MessageInsert,
  type MessageOpenReason,
  type MessageQuote,
  type MessageQuoteOpen,
  type MessageStrings,
  type MessageVersionReason,
} from "./message.ts";

export type { Highlighter } from "./highlight.ts";
export { actionsOf, defaultMessageIcons, defaultMessageStrings, message, timeAgo } from "./message.ts";
export type {
  MessageAction,
  MessageActionName,
  MessageActionReason,
  MessageAttachment,
  MessageAttachmentOpen,
  MessageCompleteReason,
  MessageErrorAction,
  MessageFeedback,
  MessageFeedbackReason,
  MessageIcons,
  MessageInsert,
  MessageOpenReason,
  MessageOptions,
  MessageQuote,
  MessageQuoteOpen,
  MessageStrings,
  MessageVersionReason,
} from "./message.ts";

/** What `messageaction` carries in `event.detail`: the action pressed. */
export type MessageActionDetail = { value: MessageAction; reason: MessageActionReason; source: ChangeSource; event?: Event };
/** What `erroraction` carries in `event.detail`: the error action's `value`. */
export type MessageErrorActionDetail = { value: string; reason: MessageActionReason; source: ChangeSource; event?: Event };
/** What `messagefeedback` carries in `event.detail`: the new rating, or null when it's cleared. */
export type MessageFeedbackDetail = { value: MessageFeedback | null; reason: MessageFeedbackReason; source: ChangeSource; event?: Event };
/** What `messageversion` carries in `event.detail`: the version asked for, counting from 1. */
export type MessageVersionDetail = { value: number; reason: MessageVersionReason; source: ChangeSource; event?: Event };
/** What `attachmentopen` carries in `event.detail`: the attachment, where it is in `attachments`, and how it opens. */
export type MessageAttachmentOpenDetail = { value: MessageAttachmentOpen; reason: MessageOpenReason; source: ChangeSource; event?: Event };
/** What `quoteopen` carries in `event.detail`: the quote pressed, and where it is in `quotes`. */
export type MessageQuoteOpenDetail = { value: MessageQuoteOpen; reason: MessageOpenReason; source: ChangeSource; event?: Event };
/** What `messagecomplete` carries in `event.detail`: the message's text once streaming ended. */
export type MessageCompleteDetail = { value: string; reason: MessageCompleteReason; source: ChangeSource };

/** The events this element fires, by name. None of them bubble: listen on the message, or with `{ capture: true }` around it. */
export type MessageEvents = {
  messageaction: CustomEvent<MessageActionDetail>;
  erroraction: CustomEvent<MessageErrorActionDetail>;
  messagecomplete: CustomEvent<MessageCompleteDetail>;
  messagefeedback: CustomEvent<MessageFeedbackDetail>;
  messageversion: CustomEvent<MessageVersionDetail>;
  attachmentopen: CustomEvent<MessageAttachmentOpenDetail>;
  quoteopen: CustomEvent<MessageQuoteOpenDetail>;
};

/** Every event `<ai-message>` takes listeners for: its own and the usual HTML ones. */
export interface MessageElementEventMap extends HTMLElementEventMap, MessageEvents {}

/**
 * `<ai-message>`: one message in a conversation. Renders Markdown safely, streams text in, and
 * offers Copy, Retry and Edit in a ui-sdk Toolbar. It's ui-sdk's `message` primitive
 * (`message.ts`) rendered as custom elements. See README.md beside this file.
 */
export interface AiMessageElement extends HTMLElement {
  /** "assistant" or "user". Reads back undefined when unset, which is an assistant's message. */
  from: "assistant" | "user" | undefined;
  /** "markdown" or "text". Unset, assistant messages are Markdown and user messages text. */
  format: "markdown" | "text" | undefined;
  /** The message's source text. Setting it replaces the message. */
  text: string;
  /** Whether text is still streaming in. Ending it fires `messagecomplete`. */
  streaming: boolean;
  /** The actions to offer, from "copy", "retry", "edit" and "feedback", as an array or words. Reads back undefined when unset. */
  actions: MessageActionName[] | string | undefined;
  /** Why the reply failed, or null. Set it, even to "", to show the error. */
  error: string | null;
  /** A button beside the error, like `{ value: "connect", label: "Connect AI" }`, or null. Pressing it fires `erroraction`. */
  errorAction: MessageErrorAction | null | undefined;
  /** The rating given with Good response or Bad response, or null. Setting it doesn't fire `messagefeedback`. */
  feedback: MessageFeedback | null;
  /** How many versions of this reply there are. From 2, arrows step between them. */
  versions: number;
  /** Which version is showing, counting from 1. Setting it doesn't fire `messageversion`. */
  version: number;
  /** When it was sent, or null. Takes a `Date`, an ISO time or milliseconds. */
  get time(): Date | null;
  set time(value: Date | string | number | null | undefined);
  /** The model that wrote it, like "Sonnet 5.5". Reads back undefined when unset. */
  get model(): string | undefined;
  set model(value: string | null | undefined);
  quotes: MessageQuote[] | undefined;
  /** Elements of yours shown between the words, like a tool call where the model ran it: `{ element, at }`. */
  inserts: MessageInsert[] | undefined;
  attachments: MessageAttachment[] | undefined;
  strings: Partial<MessageStrings> | undefined;
  icons: Partial<MessageIcons> | undefined;
  /** Colours code blocks: `(code, language) => Node[] | null`. Unset uses the built-in one; null shows code plain. */
  highlighter: Highlighter | null | undefined;
  /** Starts code too wide for its box wrapped, instead of scrolling. Setting it applies to every block again. */
  wrapCode: boolean | undefined;
  /** Adds streamed text to the end. Renders at most once a frame. The same as `api.appendText()`. */
  appendText(chunk: string): void;
  /** Ends streaming: renders what's left and fires `messagecomplete`. The same as `api.done()`. */
  done(): void;
  /** Ends streaming and shows why it failed, keeping what arrived. The same as `api.fail()`. */
  fail(error?: string): void;
  api: {
    appendText(chunk: string): void;
    done(): void;
    fail(error?: string): void;
    /** Rates the reply, as Good response and Bad response do. Returns false when it was cancelled. */
    rate(feedback: MessageFeedback | null): boolean;
    /** Asks for another version, as Previous and Next do. Returns false when it was cancelled. */
    showVersion(version: number): boolean;
    /** Reports an action, as its button does. Returns false when it was cancelled. Copying is the Copy button's own. */
    act(action: MessageAction): boolean;
    /** Presses the error's action, as its button does. Returns false when there's none or it was cancelled. */
    pressErrorAction(): boolean;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof MessageElementEventMap>(
    type: K,
    listener: (this: AiMessageElement, event: MessageElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof MessageElementEventMap>(
    type: K,
    listener: (this: AiMessageElement, event: MessageElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof message>;
type State = ReturnType<Instance["get"]>;

/** Copies text, falling back to a hidden textarea where the Clipboard API is missing or refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

/** Every connected message with a time, so one timer keeps them all current. */
const timed = new Set<{ tick(now: Date): void; age(now: Date): number }>();
let ticker: ReturnType<typeof setTimeout> | undefined;

function scheduleTick() {
  clearTimeout(ticker);
  ticker = undefined;
  if (!timed.size) return;
  const now = new Date();
  // Every 30 seconds while any is under an hour old, then every minute.
  const young = [...timed].some((clock) => clock.age(now) < 3_600_000);
  ticker = setTimeout(() => {
    const now = new Date();
    for (const clock of timed) clock.tick(now);
    scheduleTick();
  }, young ? 30_000 : 60_000);
}

/** Turns `[1]` in text, outside code and links, into the citation for that number, when there is one. */
function cite(root: Node, citation: (number: number) => HTMLElement | null) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      /\[\d{1,3}\]/.test(node.nodeValue ?? "") && !node.parentElement?.closest("code, pre, a, [data-part='code-block']")
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  });
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    const value = text.nodeValue!;
    const parts: Node[] = [];
    let last = 0;
    for (const match of value.matchAll(/\[(\d{1,3})\]/g)) {
      const marker = citation(Number(match[1]));
      if (!marker) continue;
      parts.push(document.createTextNode(value.slice(last, match.index)), marker);
      last = match.index! + match[0].length;
    }
    if (!parts.length) continue;
    parts.push(document.createTextNode(value.slice(last)));
    text.replaceWith(...parts);
  }
}

/** Removes the indentation shared by every line, for Markdown written inside indented HTML. */
function dedent(text: string) {
  const lines = text.replace(/^(?:[ \t]*\n)+|\s+$/g, "").split("\n");
  const indents = lines.filter((line) => line.trim()).map((line) => line.match(/^[ \t]*/)![0].length);
  const shared = indents.length ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(shared)).join("\n");
}

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

/**
 * An icon button: a native button in a ui-sdk Button, so agents can press it, with its name in a
 * tooltip, in a toolbar item.
 */
function toolbarButton(name: string, label: string, svg: string) {
  const item = document.createElement("ui-toolbar-button");
  item.dataset.action = name;
  const wrapper = document.createElement("ui-button");
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.button = "icon";
  button.setAttribute("aria-label", label);
  button.innerHTML = svg;
  wrapper.append(button);
  const tooltip = withTooltip(wrapper);
  showTip(button);
  item.append(tooltip);
  return { item, wrapper, button, tooltip };
}

type Viewer = HTMLElement & { open: boolean };
type Rendered = HTMLElement & { aiSource?: string; aiDepth?: number };
type Image = { index: number; name: string; url: string; button: HTMLButtonElement };

/** What a message's render remembers between runs. */
type Memory = {
  frame: number;
  shownText: string | null;
  bodyKey: string;
  inserts: MessageInsert[];
  attachments: { list: MessageAttachment[]; key: string } | null;
  objectUrls: string[];
  images: Image[];
  viewing: number;
  viewer: Viewer | null;
  errorKey: string | null;
  metaKey: string | null;
  actionsKey: string | null;
  flashes: WeakMap<HTMLElement, ReturnType<typeof setTimeout>>;
  clock: { tick(now: Date): void; age(now: Date): number };
  observer: MutationObserver | null;
  sourcesVersion: number;
  /** Whether code starts wrapped, and the blocks someone chose otherwise for, by their order in the message. */
  wrapCode: boolean;
  wrapped: Map<number, boolean>;
  /** The highlighter last rendered with, and how many there have been, so a new one renders again. */
  highlighter: Highlighter | null | undefined;
  highlighters: number;
};

/** The language its dates are written in: the nearest `lang`, or the browser's. */
const langOf = (el: HTMLElement) => el.closest("[lang]")?.getAttribute("lang") || navigator.language;

/** Builds the message once, then keeps each part in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember<Memory>(el, () => ({
    frame: 0,
    shownText: null,
    bodyKey: "",
    inserts: [],
    attachments: null,
    objectUrls: [],
    images: [],
    viewing: 0,
    viewer: null,
    errorKey: null,
    metaKey: null,
    actionsKey: null,
    flashes: new WeakMap(),
    clock: { tick: () => {}, age: () => Infinity },
    observer: null,
    sourcesVersion: 0,
    wrapCode: false,
    wrapped: new Map(),
    highlighter: undefined,
    highlighters: 0,
  }));
  const api = instance.api;

  if (!el.querySelector(":scope > [data-part='body']")) {
    const slotted = [...el.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute("slot"));
    // Text written inside the element is its starting source.
    if (!api.getText()) {
      const written = [...el.childNodes]
        .filter((node) => !(node instanceof HTMLElement && node.hasAttribute("slot")))
        .map((node) => node.textContent)
        .join("");
      if (written.trim()) api.setText(dedent(written));
    }
    el.replaceChildren(
      ...slotted.filter((child) => child.slot === "header"),
      tag("ul", "attachments"),
      tag("div", "body"),
      tag("div", "error"),
      ...slotted.filter((child) => child.slot === "footer"),
      tag("p", "meta"),
      tag("ui-toolbar", "actions"),
    );
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope > [data-part='${name}']`)!;

  // ---- The text ----

  type Toggle = HTMLElement & { pressed: boolean };
  /** The message's own code blocks, not one in an element of the app's between the words. */
  const codeBlocks = () => [...part("body").querySelectorAll<HTMLElement>("[data-part='code-block']")].filter((block) => block.closest("ai-message") === el && !part("body").contains(block.closest("[data-insert]")));

  /** Whether wrapped code takes more lines than it has, so it wouldn't fit unwrapped. */
  const spills = (pre: HTMLElement) => {
    const code = pre.firstElementChild as HTMLElement;
    const line = parseFloat(getComputedStyle(pre).lineHeight);
    return code.offsetHeight > (code.textContent!.split("\n").length + 0.5) * line;
  };

  /** Offers Wrap only on code too wide for its box, and leaves it while it has focus. */
  const offerWrap = (pre: HTMLElement) => {
    const toggle = pre.parentElement?.querySelector<Toggle>(":scope > [data-part='code-header'] > [data-part='code-wrap']");
    if (!toggle) return;
    const needed = pre.hasAttribute("data-wrap") ? spills(pre) : pre.scrollWidth > pre.clientWidth;
    toggle.hidden = !needed && !toggle.querySelector(":focus");
  };

  const code = watchScrollableCode(part("body"), (language) => instance.get().strings.codeName(language), offerWrap);

  /** Gives each code block its Wrap toggle, and wraps the ones that should be. */
  const wrapBlocks = () => {
    const { strings: s } = instance.get();
    codeBlocks().forEach((block, index) => {
      const wrap = memory.wrapped.get(index) ?? memory.wrapCode;
      block.querySelector("pre")!.toggleAttribute("data-wrap", wrap);
      let toggle = block.querySelector<Toggle>("[data-part='code-wrap']");
      if (toggle) {
        if (toggle.pressed !== wrap) toggle.pressed = wrap;
        return;
      }
      toggle = tag("ui-toggle", "code-wrap") as Toggle;
      toggle.hidden = true;
      toggle.toggleAttribute("default-pressed", wrap);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.button = "ghost";
      button.textContent = s.wrapCode;
      button.setAttribute("aria-label", s.wrapCodeName(block.querySelector("[data-part='code-language']")!.textContent!));
      toggle.append(button);
      toggle.addEventListener("pressedchange", (event) => {
        memory.wrapped.set(codeBlocks().indexOf(block), (event as CustomEvent<{ value: boolean }>).detail.value);
        wrapBlocks();
      });
      block.querySelector("[data-part='code-copy']")!.before(toggle);
    });
  };

  /** Re-renders only the blocks whose source changed, so earlier blocks keep focus and selection. */
  const renderBody = (force: boolean) => {
    cancelAnimationFrame(memory.frame);
    memory.frame = 0;
    const state = instance.get();
    const body = part("body");
    const source = state.text;
    // Other text has other code, so what was chosen for the old blocks doesn't carry over.
    if (memory.shownText !== null && !source.startsWith(memory.shownText)) memory.wrapped.clear();
    memory.shownText = source;
    const s = state.strings;
    // One outline for the whole message, so headings after a quote or an insert carry on from it.
    const outline: MarkdownOutline = [];
    const blocksOf = (text: string): MarkdownBlock[] =>
      state.format === "markdown"
        ? renderMarkdown(text, { copyLabel: s.copyCode, copyName: s.copyCodeName, highlight: state.highlighter, outline })
        : renderPlainText(text);

    // An insert taken out is the app's again.
    for (const { element } of memory.inserts) {
      if (state.inserts.some((insert) => insert.element === element)) continue;
      element.removeAttribute("data-insert");
      if (element.parentElement === body) element.remove();
    }
    memory.inserts = state.inserts;

    // Quotes and inserts go between the words, each where it was written.
    const placed = [
      ...state.quotes.map((quote, index) => ({ at: quote.at ?? 0, source: `quote ${index}`, depth: 0, node: () => quoteElement(quote, index, s) as HTMLElement })),
      ...state.inserts.map(({ element, at }) => ({ at: at ?? 0, element })),
    ].sort((a, b) => a.at - b.at);
    const wanted: ({ source: string; depth: number; node: () => HTMLElement } | { element: HTMLElement })[] = [];
    const addWords = (words: string) => {
      const text = state.quotes.length || (placed.length && state.format === "text") ? words.trim() : words;
      for (const { source, depth, node } of blocksOf(text)) wanted.push({ source, depth, node: () => node });
    };
    let position = 0;
    for (const item of placed) {
      const at = Math.min(Math.max(item.at, position), source.length);
      addWords(source.slice(position, at));
      wanted.push(item);
      position = at;
    }
    addWords(source.slice(position));

    const sources = el.querySelector<HTMLElement & { api?: { citation?: (number: number) => HTMLElement | null } }>(":scope > ai-sources");
    const citation = sources?.api?.citation;
    // Blocks that didn't change stay, and an insert never leaves the page, so it keeps its focus and state.
    let next = body.firstElementChild as Rendered | null;
    const following = (node: Element) => node.nextElementSibling as Rendered | null;
    for (const item of wanted) {
      if ("element" in item) {
        const { element } = item;
        element.setAttribute("data-insert", "");
        const ahead = element.parentElement === body && next && (next === element || next.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (!ahead) {
          body.insertBefore(element, next);
          continue;
        }
        while (next && next !== element) {
          const stale: Rendered = next;
          next = following(stale);
          stale.remove();
        }
        next = following(element);
      } else if (!force && next && !next.hasAttribute("data-insert") && next.aiSource === item.source && next.aiDepth === item.depth) {
        next = following(next);
      } else {
        const node = item.node() as Rendered;
        node.aiSource = item.source;
        node.aiDepth = item.depth;
        if (typeof citation === "function" && node.dataset.part !== "quote") cite(node, (number) => citation(number));
        body.insertBefore(node, next);
      }
    }
    while (next) {
      const stale: Rendered = next;
      next = following(stale);
      stale.remove();
    }
    wrapBlocks();
    code.scan();
  };

  /** One quote: a button that fires `quoteopen` when it has an `id`, else a quote block. Text only. */
  const quoteElement = (quote: MessageQuote, index: number, s: MessageStrings) => {
    const linked = quote.id !== undefined && quote.id !== "";
    const item = document.createElement(linked ? "button" : "blockquote");
    item.dataset.part = "quote";
    if (quote.from) item.dataset.from = quote.from;
    const label = tag("span", "visually-hidden");
    label.textContent = `${s.quoted} `;
    const text = tag("span", "quote-text");
    text.textContent = quote.text;
    item.append(label);
    // For words from a card, which one, like "Plan: Surprise party".
    if (quote.source) {
      const source = tag("span", "quote-source");
      source.textContent = quote.source;
      item.append(source);
    }
    item.append(text);
    if (item instanceof HTMLButtonElement) {
      item.type = "button";
      item.setAttribute("aria-label", [s.quoted, quote.source && `${quote.source}:`, quote.text].filter(Boolean).join(" "));
      item.title = s.goToQuote;
      item.addEventListener("click", (event) => api.openQuote(index, { event }));
    }
    return item;
  };

  /** What decides how the text renders, besides the text itself. */
  const bodyKeyOf = (state: State) => {
    if (state.highlighter !== memory.highlighter) {
      memory.highlighter = state.highlighter;
      memory.highlighters++;
    }
    const s = state.strings;
    return JSON.stringify([state.format, state.quotes, s.copyCode, s.copyCodeName("ts"), s.codeName("ts"), s.wrapCode, s.wrapCodeName("ts"), s.quoted, s.goToQuote, memory.sourcesVersion, memory.highlighters]);
  };

  const insertsChanged = (state: State) =>
    state.inserts.length !== memory.inserts.length ||
    state.inserts.some(({ element, at }, index) => element !== memory.inserts[index].element || at !== memory.inserts[index].at);

  // ---- The error ----

  const renderError = (state: State) => {
    const key = state.error === null ? "" : JSON.stringify([state.error, state.errorAction, state.strings.error, state.icons.error]);
    if (key === memory.errorKey) return;
    memory.errorKey = key;
    const error = part("error");
    error.hidden = state.error === null;
    if (state.error === null) return error.replaceChildren();
    const mark = tag("span", "error-icon");
    mark.innerHTML = state.icons.error;
    const text = document.createElement("span");
    text.textContent = state.error || state.strings.error;
    error.replaceChildren(mark, text);
    if (!state.errorAction) return;
    // A ui-sdk Button, so people and agents press it by its label.
    const holder = document.createElement("ai-message-error-action");
    const wrapper = document.createElement("ui-button");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = state.errorAction.label;
    wrapper.append(button);
    wrapper.addEventListener("action", (event) => api.pressErrorAction({ source: (event as CustomEvent<UiActionDetail>).detail.source }));
    holder.append(wrapper);
    error.append(holder);
  };

  // ---- The time and model ----

  const renderMeta = (now = new Date()) => {
    const state = instance.get();
    const at = state.time;
    const lang = langOf(el);
    const words = at ? [state.strings.time(at, now, lang), state.strings.fullTime(at, lang), at.toISOString()] : [];
    const key = JSON.stringify([state.model, ...words]);
    if (key === memory.metaKey) return;
    memory.metaKey = key;
    const line = part("meta");
    line.hidden = !at && !state.model;
    const pieces: Node[] = [];
    if (state.model) {
      const name = tag("span", "model");
      name.textContent = state.model;
      pieces.push(name);
    }
    if (at) {
      const time = tag("time", "time");
      time.dateTime = words[2];
      time.title = words[1];
      time.textContent = words[0];
      if (pieces.length) pieces.push(document.createTextNode(" · "));
      pieces.push(time);
    }
    line.replaceChildren(...pieces);
  };

  // ---- Attachments and the image viewer ----

  const renderAttachments = (state: State) => {
    const s = state.strings;
    const list = state.attachments;
    const key = JSON.stringify([s.attachments, state.icons.file, ...list.map((file) => [file.name, file.type, file.size, s.viewImage(file.name), s.openFile(file.name), typeof file.size === "number" ? s.fileSize(file.size) : ""])]);
    const same = memory.attachments && memory.attachments.key === key && memory.attachments.list.length === list.length && memory.attachments.list.every((file, index) => file === list[index]);
    if (same) return;
    memory.attachments = { list, key };
    const holder = part("attachments");
    // The addresses are about to be revoked, so the viewer can't keep showing one.
    if (memory.viewer?.open) memory.viewer.open = false;
    for (const url of memory.objectUrls) URL.revokeObjectURL(url);
    memory.objectUrls = [];
    memory.images = [];
    holder.setAttribute("aria-label", s.attachments);
    holder.replaceChildren();
    holder.hidden = list.length === 0;
    /** A file's card: its icon, name and size, linked when it has a safe address and isn't an image. */
    const fileCard = (item: HTMLElement, file: MessageAttachment, url: string, index: number) => {
      item.dataset.kind = "file";
      const image = (file.type ?? "").startsWith("image/");
      const linked = !image && !isFile(file) && safeLink.test(url);
      const holder = linked ? tag("a", "file-link") : item;
      const mark = tag("span", "file-icon");
      mark.innerHTML = state.icons.file;
      const name = tag("span", "file-name");
      name.textContent = file.name;
      holder.append(mark, name);
      if (typeof file.size === "number") {
        const size = tag("span", "file-size");
        size.textContent = s.fileSize(file.size);
        holder.append(size);
      }
      if (holder instanceof HTMLAnchorElement) {
        holder.href = url;
        holder.target = "_blank";
        holder.rel = "noopener noreferrer";
        holder.setAttribute("aria-label", s.openFile(file.name));
        holder.title = s.openFile(file.name);
        holder.addEventListener("click", (event) => {
          if (!api.openAttachment(index, { event })) event.preventDefault();
        });
        item.append(holder);
      }
    };
    list.forEach((file, index) => {
      const item = tag("li", "attachment");
      let url = isFile(file) ? "" : ((file as { url?: string }).url ?? "");
      if (kindOf(file) === "image") {
        if (isFile(file)) {
          url = URL.createObjectURL(file);
          memory.objectUrls.push(url);
        }
        item.dataset.kind = "image";
        const button = tag("button", "attachment-open");
        memory.images.push({ index, name: file.name, url, button });
        button.type = "button";
        button.setAttribute("aria-label", s.viewImage(file.name));
        button.title = file.name;
        const img = document.createElement("img");
        // An image the browser can't show, like a HEIC photo in most, becomes a file card, and
        // leaves the viewer.
        img.addEventListener(
          "error",
          () => {
            memory.images = memory.images.filter((shown) => shown.button !== button);
            item.replaceChildren();
            fileCard(item, file, url, index);
          },
          { once: true },
        );
        img.src = url;
        img.alt = "";
        button.append(img);
        const opener = document.createElement("ui-button");
        opener.append(button);
        opener.addEventListener("action", (event) => {
          const position = memory.images.findIndex((shown) => shown.button === button);
          if (position >= 0 && api.openAttachment(index, { source: (event as CustomEvent<UiActionDetail>).detail.source })) view(position);
        });
        item.append(opener);
      } else fileCard(item, file, url, index);
      holder.append(item);
    });
  };

  /**
   * Shows the message's images full size, over the page, starting at the one at `position`. The
   * images are the slides of a ui-sdk Carousel in a ui-sdk Dialog, built afresh each time it opens,
   * so it always shows the images the message has now.
   */
  const view = (position: number) => {
    memory.viewer?.remove();
    const viewer = buildViewer(position);
    memory.viewer = viewer;
    el.append(viewer);
    viewer.open = true;
  };

  /** Shows which image is current: its name as the dialog's title, and "2 of 3". */
  const showing = (viewer: Viewer, position: number) => {
    const count = memory.images.length;
    memory.viewing = Math.min(Math.max(position, 0), count - 1);
    viewer.querySelector("[data-part='viewer-title']")!.textContent = memory.images[memory.viewing]?.name ?? "";
    // The carousel tells screen readers which slide came in, so this is for the eyes.
    const where = viewer.querySelector<HTMLElement>("[data-part='viewer-position']")!;
    where.hidden = count < 2;
    where.textContent = count > 1 ? instance.get().strings.imagePosition(memory.viewing + 1, count) : "";
  };

  const buildViewer = (position: number): Viewer => {
    const { strings: s, icons } = instance.get();
    const images = memory.images;
    const many = images.length > 1;
    const viewer = document.createElement("ui-dialog") as unknown as Viewer;
    viewer.dataset.part = "viewer";
    viewer.innerHTML = `
      <ui-dialog-backdrop data-part="viewer-backdrop" hidden></ui-dialog-backdrop>
      <ui-dialog-content data-part="viewer-content" initial-focus="[data-part='viewer-close']" final-focus="none" hidden>
        <div data-part="viewer-header">
          <ui-dialog-title data-part="viewer-title"></ui-dialog-title>
          <span data-part="viewer-position" aria-hidden="true"></span>
          <ui-dialog-close><button type="button" data-part="viewer-close" data-button="icon"></button></ui-dialog-close>
        </div>
        <ui-carousel data-part="viewer-stage">
          <ui-carousel-previous><button type="button" data-part="viewer-previous" data-button="icon"></button></ui-carousel-previous>
          <ui-carousel-viewport data-part="viewer-viewport">
            <ui-carousel-content data-part="viewer-images"></ui-carousel-content>
          </ui-carousel-viewport>
          <ui-carousel-next><button type="button" data-part="viewer-next" data-button="icon"></button></ui-carousel-next>
        </ui-carousel>
      </ui-dialog-content>`;
    const part = <T extends HTMLElement = HTMLElement>(name: string) => viewer.querySelector<T>(`[data-part='${name}']`)!;
    const carousel = part<HTMLElement & { api: { previous(options?: object): boolean; next(options?: object): boolean } }>("viewer-stage");
    carousel.setAttribute("aria-label", s.images);
    carousel.setAttribute("default-page", String(position + 1));
    // Names and addresses go in as text and attributes, never as markup.
    part("viewer-images").append(
      ...images.map(({ name, url }, index) => {
        const slide = tag("ui-carousel-item", "viewer-item");
        slide.setAttribute("aria-label", s.imagePosition(index + 1, images.length));
        const img = tag("img", "viewer-image");
        img.src = url;
        img.alt = name;
        slide.append(img);
        return slide;
      }),
    );
    for (const [name, label, svg] of [
      ["viewer-previous", s.previousImage, icons.previous],
      ["viewer-next", s.nextImage, icons.next],
      ["viewer-close", s.closeViewer, icons.close],
    ] as const) {
      const button = part(name);
      button.innerHTML = svg;
      button.setAttribute("aria-label", label);
      button.title = label;
      // With one image there's nowhere to go.
      if (name !== "viewer-close") button.parentElement!.hidden = !many;
    }
    showing(viewer, position);
    carousel.addEventListener("pagechange", (event) => showing(viewer, (event as CustomEvent<{ value: number }>).detail.value - 1));

    // Left and Right step through the images wherever focus is in the viewer, like on Close; in
    // the images themselves, the carousel's own keys do. Right to left, they swap.
    const viewport = part("viewer-viewport");
    part("viewer-content").addEventListener("keydown", (event) => {
      const key = (event as KeyboardEvent).key;
      if ((key !== "ArrowLeft" && key !== "ArrowRight") || viewport.contains(event.target as Node)) return;
      event.preventDefault();
      const back = (key === "ArrowLeft") !== isRTL(el);
      carousel.api[back ? "previous" : "next"]({ reason: "list-navigation", event });
    });
    // A press on the dark space around an image closes the viewer, as one on the backdrop does.
    viewport.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).matches("[data-part='viewer-item'], [data-part='viewer-images'], [data-part='viewer-viewport']")) viewer.open = false;
    });
    // Back to the thumbnail of the image last shown, which may not be the one clicked.
    viewer.addEventListener("openchangecomplete", (event) => {
      if ((event as CustomEvent<{ value: boolean }>).detail.value) return;
      const button = memory.images[memory.viewing]?.button;
      if (button?.isConnected) button.focus();
      viewer.remove();
      if (memory.viewer === viewer) memory.viewer = null;
    });
    return viewer;
  };

  // ---- Actions ----

  /** Shows "Copied" on the button for a moment, and tells screen readers. */
  const flash = (button: HTMLButtonElement, words: string, copied: boolean, icon?: string) => {
    api.say(words);
    const label = button.getAttribute("aria-label");
    const content = button.innerHTML;
    if (button.dataset.part === "code-copy") button.textContent = words;
    else if (copied && icon) button.innerHTML = icon;
    button.setAttribute("aria-label", words);
    showTip(button);
    button.toggleAttribute("data-copied", copied);
    clearTimeout(memory.flashes.get(button));
    memory.flashes.set(
      button,
      setTimeout(() => {
        if (!button.isConnected) return;
        button.innerHTML = content;
        if (label) button.setAttribute("aria-label", label);
        else button.removeAttribute("aria-label");
        showTip(button);
        button.removeAttribute("data-copied");
      }, 2000),
    );
  };

  /** Reports the action, and copies the text for Copy unless a listener took it over. */
  const act = async (action: MessageAction, button: HTMLButtonElement, source?: ChangeSource) => {
    if (!api.act(action, { source }) || action !== "copy") return;
    const { strings: s, icons, text } = instance.get();
    const copied = await copyText(text);
    flash(button, copied ? s.copied : s.copyFailed, copied, icons.copied);
  };

  /** What decides which buttons the toolbar has. The count and the rating change in place. */
  const actionsKeyOf = (state: State) => {
    const s = state.strings;
    return JSON.stringify([state.actions, state.versions > 1, s.actions, s.copy, s.retry, s.edit, s.good, s.bad, s.feedback, s.previousVersion, s.nextVersion, state.icons]);
  };

  const buildActions = (state: State) => {
    const s = state.strings;
    const bar = part("actions");
    bar.setAttribute("aria-label", s.actions);
    bar.replaceChildren();
    if (state.versions > 1) {
      const pager = tag("ui-toolbar-group", "versions");
      const count = tag("span", "version");
      count.setAttribute("aria-hidden", "true");
      const step = (by: -1 | 1) => (event: Event) =>
        api.showVersion(versionOf(instance.get()) + by, { source: (event as CustomEvent<UiActionDetail>).detail.source, reason: by < 0 ? "previous-press" : "next-press" });
      const previous = toolbarButton("previous", s.previousVersion, state.icons.previous);
      previous.wrapper.addEventListener("action", step(-1));
      const next = toolbarButton("next", s.nextVersion, state.icons.next);
      next.wrapper.addEventListener("action", step(1));
      pager.append(previous.item, count, next.item);
      bar.append(pager);
    }
    for (const action of state.actions) {
      if (action === "feedback") continue;
      const { item, wrapper, button, tooltip } = toolbarButton(action, s[action], state.icons[action]);
      // Copy's tooltip stays open to say "Copied".
      if (action === "copy") tooltip.setAttribute("close-on-press", "false");
      wrapper.addEventListener("action", (event) => void act(action, button, (event as CustomEvent<UiActionDetail>).detail.source));
      bar.append(item);
    }
    if (state.actions.includes("feedback")) {
      // A Toggle Group in a Toolbar joins its arrow keys, with no tab stop of its own.
      const group = tag("ui-toggle-group", "feedback") as HTMLElement & { value: string[] };
      group.setAttribute("aria-label", s.feedback);
      for (const value of ["good", "bad"] as const) {
        const toggle = document.createElement("ui-toggle");
        toggle.setAttribute("value", value);
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.button = "icon";
        button.setAttribute("aria-label", s[value]);
        button.innerHTML = state.icons[value];
        toggle.append(button);
        group.append(withTooltip(toggle));
        showTip(button);
      }
      if (state.feedback) group.setAttribute("default-value", state.feedback);
      group.addEventListener("valuechange", (event) => {
        const { value, source } = (event as CustomEvent<{ value: string[]; source?: ChangeSource }>).detail;
        const feedback = (value[0] as MessageFeedback | undefined) ?? null;
        if (!api.rate(feedback, { source, reason: "toggle-press" })) event.preventDefault();
      });
      bar.append(group);
    }
  };

  const syncActions = (state: State) => {
    const key = actionsKeyOf(state);
    if (key !== memory.actionsKey) {
      memory.actionsKey = key;
      buildActions(state);
    }
    const bar = part("actions");
    const s = state.strings;
    const pager = bar.querySelector<HTMLElement>(":scope > [data-part='versions']");
    if (pager) {
      const version = versionOf(state);
      pager.setAttribute("aria-label", s.versionName(version, state.versions));
      pager.querySelector("[data-part='version']")!.textContent = s.version(version, state.versions);
      // At either end the arrow that can't go further stays focusable, and says it's disabled.
      pager.querySelector("[data-action='previous']")!.toggleAttribute("disabled", version <= 1);
      pager.querySelector("[data-action='next']")!.toggleAttribute("disabled", version >= state.versions);
    }
    const group = bar.querySelector<HTMLElement & { value: string[] }>(":scope > [data-part='feedback']");
    if (group) {
      const wanted = state.feedback ? [state.feedback] : [];
      if (JSON.stringify(group.value ?? []) !== JSON.stringify(wanted)) group.value = wanted;
    }
    bar.hidden = state.streaming || (state.actions.length === 0 && state.versions <= 1);
  };

  // ---- Keeping it all in line ----

  const sync = () => {
    const state = instance.get();
    const key = bodyKeyOf(state);
    if (state.wrapCode !== memory.wrapCode) {
      memory.wrapCode = state.wrapCode;
      memory.wrapped.clear();
      wrapBlocks();
    }
    if (key !== memory.bodyKey) {
      memory.bodyKey = key;
      renderBody(true);
    } else if (insertsChanged(state)) {
      renderBody(false);
    } else if (state.text !== memory.shownText) {
      // Streamed text renders at most once a frame; anything else, like a new version, at once.
      const appended = state.streaming && memory.shownText !== null && state.text.startsWith(memory.shownText);
      if (!appended) renderBody(false);
      else if (!memory.frame) memory.frame = requestAnimationFrame(() => renderBody(false));
    }
    renderAttachments(state);
    renderError(state);
    renderMeta();
    syncActions(state);
    // While it streams, what's left renders as soon as it ends.
    if (!state.streaming && memory.frame) renderBody(false);

    const tracked = timed.has(memory.clock);
    if (state.time && !tracked) {
      timed.add(memory.clock);
      scheduleTick();
    } else if (!state.time && tracked) {
      timed.delete(memory.clock);
      scheduleTick();
    }
  };

  // A message taken off the page stops keeping up, and catches up once it's back.
  memory.clock = {
    tick: (now) => (el.isConnected ? renderMeta(now) : timed.delete(memory.clock)),
    age: (now) => now.getTime() - (instance.get().time?.getTime() ?? 0),
  };

  // Header and footer children added later move into place.
  const adopt = (nodes: Iterable<Node>) => {
    for (const node of nodes) {
      if (!(node instanceof HTMLElement) || node.parentElement !== el) continue;
      const first = el.querySelector(":scope > [data-part='attachments']");
      const meta = el.querySelector(":scope > [data-part='meta']");
      if (!first || !meta) continue;
      const before = (other: Node) => Boolean(node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
      // Moving a node records another mutation, so only move what is out of place.
      if (node.slot === "header" && !before(first)) first.before(node);
      else if (node.slot === "footer" && (before(first) || !before(meta))) meta.before(node);
    }
  };
  memory.observer?.disconnect();
  memory.observer = new MutationObserver((records) => adopt(records.flatMap((record) => [...record.addedNodes])));
  memory.observer.observe(el, { childList: true });
  // Any added while an earlier run's observer was being replaced.
  adopt([...el.children]);
  code.scan();

  const onCodeCopy = async (event: MouseEvent) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-part='code-copy']");
    if (!button || !el.contains(button)) return;
    const code = button.closest("[data-part='code-block']")?.querySelector("code")?.textContent ?? "";
    const copied = await copyText(code);
    const s = instance.get().strings;
    flash(button, copied ? s.codeCopied : s.copyFailed, copied);
  };
  // `<ai-sources>` in the footer changed, so the citations link again.
  const onSources = () => {
    memory.sourcesVersion++;
    sync();
  };
  el.addEventListener("click", onCodeCopy);
  el.addEventListener("sourceschange", onSources);

  sync();
  const unsubscribe = instance.subscribe(sync);
  return () => {
    unsubscribe();
    memory.observer?.disconnect();
    memory.observer = null;
    code.disconnect();
    el.removeEventListener("click", onCodeCopy);
    el.removeEventListener("sourceschange", onSources);
    // Off the page, the time stops; it catches up when it's back.
    if (timed.delete(memory.clock)) scheduleTick();
    memory.metaKey = null;
  };
}

const parts = createParts(message, {
  root: {
    tag: "ai-message",
    display: "block",
    state: {
      text: { get: (api) => api.getText(), set: (api, value) => api.setText(value as string) },
      streaming: { get: (api) => api.isStreaming(), set: (api, value) => api.setStreaming(value as boolean) },
      error: { get: (api) => api.getError(), set: (api, value) => api.setError(value as string | null) },
      feedback: { get: (api) => api.getFeedback(), set: (api, value) => api.setFeedback(value as MessageFeedback | null) },
      versions: { get: (api) => api.getVersions(), set: (api, value) => api.setVersions(value as number) },
      version: { get: (api) => api.getVersion(), set: (api, value) => api.setVersion(value as number) },
      time: { get: (api) => api.getTime(), set: (api, value) => api.setTime(value as Date | string | number | null) },
    },
    events: {
      onAction: "messageaction",
      onErrorAction: "erroraction",
      onFeedback: "messagefeedback",
      onVersion: "messageversion",
      onAttachmentOpen: "attachmentopen",
      onQuoteOpen: "quoteopen",
      onComplete: "messagecomplete",
    },
    api: ["appendText", "done", "fail", "rate", "showVersion", "act", "pressErrorAction"],
    render: (el, instance) => render(el, instance),
  },
  "error-action": { tag: "ai-message-error-action", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiMessageElement = parts.Root as unknown as { new (): AiMessageElement; prototype: AiMessageElement } | undefined;

// Streaming is the main thing a page does with a message, so these stay on the element as well as
// on `api`: `reply.appendText(chunk)` and `reply.done()`, as the starters write them.
if (AiMessageElement) {
  for (const name of ["appendText", "done", "fail"] as const) {
    Object.defineProperty(AiMessageElement.prototype, name, {
      configurable: true,
      writable: true,
      value(this: AiMessageElement, ...args: unknown[]) {
        return (this.api[name] as (...args: unknown[]) => unknown)(...args);
      },
    });
  }
}

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-message": AiMessageElement;
  }
}
