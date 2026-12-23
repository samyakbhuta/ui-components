import "@ui-sdk/web/button";
import "@ui-sdk/web/file-input";
import "@ui-sdk/web/menu";
import "@ui-sdk/web/segmented-control";
import "@ui-sdk/web/select";
import "@ui-sdk/web/textarea";
import "@ui-sdk/web/toggle";
import "@ui-sdk/web/trigger-menu";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { textFieldAdapter } from "@ui-sdk/web/trigger-menu";
import type { TriggerDefinition } from "@ui-sdk/web/trigger-menu";
import type { ListFilter } from "@ui-sdk/web/select";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { afterTipBinds, showTip, tooltipMarkup, withTooltip } from "../tooltip.ts";
import { createDropArea, dropKind, resolveDropTarget } from "./drop.ts";
import styles from "./ai-composer.css?inline";
import {
  choiceOf,
  composer,
  hasContent,
  speechOf,
  type ComposerChoice,
  type ComposerChoiceReason,
  type ComposerCommands,
  type ComposerEditReason,
  type ComposerIcons,
  type ComposerOption,
  type ComposerPrompt,
  type ComposerQuote,
  type ComposerReferences,
  type ComposerRejectedFile,
  type ComposerState,
  type ComposerStrings,
  type ComposerSubmitReason,
  type ComposerValueReason,
  type ComposerView,
  type ComposerVoiceReason,
  type QuotePart,
  type SpeechRecognizer,
} from "./composer.ts";

export {
  composer,
  defaultIcons,
  defaultModels,
  defaultModes,
  defaultStrings,
  defaultThinkingLevels,
  quotesToMarkdown,
  webSpeechRecognizer,
} from "./composer.ts";
export type {
  ComposerChoiceReason,
  ComposerCommands,
  ComposerEditReason,
  ComposerIcons,
  ComposerOption,
  ComposerOptions,
  ComposerPrompt,
  ComposerQuote,
  ComposerReference,
  ComposerReferences,
  ComposerRejectedFile,
  ComposerStrings,
  ComposerSubmitReason,
  ComposerValueReason,
  ComposerVoiceReason,
  SpeechRecognizer,
} from "./composer.ts";
export type { DropTarget } from "./drop.ts";

/** What each event carries in `event.detail`: what it's about as `value`, and why and how. */
type Detail<Value, Reason> = { value: Value; reason: Reason; source: ChangeSource; event?: Event };

/** What `promptsubmit` carries in `event.detail`: the prompt as `value`, and why and how it was sent. */
export type PromptSubmitDetail = Detail<ComposerPrompt, ComposerSubmitReason>;

/** The events this element fires, by name. None of them bubble: listen on the composer, or with `{ capture: true }` around it. */
export type ComposerEvents = {
  /** Send, Enter or `api.submit()`. Cancelable: the prompt stays in the box. */
  promptsubmit: CustomEvent<PromptSubmitDetail>;
  /** Stop was pressed while busy. */
  promptstop: CustomEvent<Detail<null, "press" | "imperative">>;
  /** The prompt's text changed, by typing, voice or the history. */
  valuechange: CustomEvent<Detail<string, ComposerValueReason>>;
  /** A choice is about to change. Cancelable. */
  modechange: CustomEvent<Detail<string, ComposerChoiceReason>>;
  modelchange: CustomEvent<Detail<string, ComposerChoiceReason>>;
  thinkingchange: CustomEvent<Detail<string, ComposerChoiceReason>>;
  /** Files were attached or removed. */
  fileschange: CustomEvent<Detail<File[], ComposerEditReason>>;
  /** Files broke `accept`, `max-size` or `max-files`. */
  filereject: CustomEvent<Detail<ComposerRejectedFile[], ComposerEditReason>>;
  voicestart: CustomEvent<Detail<null, ComposerVoiceReason>>;
  voiceend: CustomEvent<Detail<null, ComposerVoiceReason>>;
  /** Voice input stopped because something went wrong: `value` is the speech engine's code, like "not-allowed". */
  voiceerror: CustomEvent<Detail<string, ComposerVoiceReason>>;
  /** A quote card was added or removed, or the cards were cleared. */
  quoteschange: CustomEvent<Detail<ComposerQuote[], ComposerEditReason>>;
};

/** Every event `<ai-composer>` takes listeners for: its own and the usual HTML ones. */
export interface ComposerElementEventMap extends HTMLElementEventMap, ComposerEvents {}

/**
 * `<ai-composer>`: the input box of an AI chat. A prompt and a Send button, plus whichever of
 * attachments, voice, Mode, Model, Thinking, `/` commands and `@` references you turn on.
 * It's ui-sdk's `composer` primitive (`composer.ts`) rendered as custom elements. See README.md
 * beside this file.
 */
export interface AiComposerElement extends HTMLElement {
  /** The prompt's text. Setting it fires nothing. */
  value: string;
  /** The chosen values, or undefined while that control is off. Setting one fires nothing. */
  get mode(): string | undefined;
  set mode(value: string | null | undefined);
  get model(): string | undefined;
  set model(value: string | null | undefined);
  get thinking(): string | undefined;
  set thinking(value: string | null | undefined);
  /** The quote cards, in order. Set `value` first, then `quotes`, and quotes with `at` go back between the words. */
  get quotes(): ComposerQuote[];
  set quotes(value: ComposerQuote[] | null | undefined);
  modes: ComposerOption[] | undefined;
  models: ComposerOption[] | undefined;
  thinkingLevels: ComposerOption[] | undefined;
  commands: ComposerCommands | undefined;
  references: ComposerReferences | undefined;
  strings: Partial<ComposerStrings> | undefined;
  icons: Partial<ComposerIcons> | undefined;
  /** The speech engine. Unset uses the browser's own. */
  speechRecognizer: SpeechRecognizer | undefined;
  /** The same as the attributes. Each reads back undefined when unset, like ui-sdk's options. */
  attachments: boolean;
  /** Where files can be dropped: `"box"`, `"page"`, or a CSS selector for an area around the box. */
  dropTarget: string | undefined;
  /** `true`, `"hide"`, or `false` for off. Reads back as the attribute's words. */
  get voice(): string | undefined;
  set voice(value: boolean | "hide" | string | null | undefined);
  /** `true` for 2,000 characters, a number, or `false` for off. Reads back as the attribute's words. */
  get pasteAsFile(): string | undefined;
  set pasteAsFile(value: boolean | number | string | null | undefined);
  /** Whether ArrowUp brings back earlier prompts. The prompts themselves are `api.getHistory()`. */
  history: boolean;
  busy: boolean;
  disabled: boolean;
  quoteStyle: string | undefined;
  /** Moves focus to the prompt. */
  focus(options?: FocusOptions): void;
  api: {
    /** Sends what's in the box, as Send does. Returns false when nothing was sent. */
    submit(): boolean;
    /** Empties the prompt and removes the attachments and quotes. */
    clear(): void;
    /** Types text at the caret, replacing any selection. */
    insert(text: string): void;
    /** Attaches files through the same checks as a drop. Returns false when attachments are off. */
    addFiles(files: File[] | FileList): boolean;
    /** The attached files. */
    getFiles(): File[];
    /** Quotes words from the conversation into the prompt. Returns false while disabled, or for empty text. */
    addQuote(quote: ComposerQuote | string): boolean;
    /** Sent prompts, oldest first, up to 100. */
    getHistory(): string[];
    /** Seeds or clears the history. */
    setHistory(prompts: string[]): void;
    /**
     * Opens the Model or Thinking menu, or the Options menu it's folded into where the composer is
     * narrow. Returns false while that control is off or the composer is disabled.
     */
    openChoice(part: "model" | "thinking"): boolean;
    /** Starts or stops voice input, as the microphone button does. */
    startVoice(): boolean;
    stopVoice(): void;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof ComposerElementEventMap>(
    type: K,
    listener: (this: AiComposerElement, event: ComposerElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ComposerElementEventMap>(
    type: K,
    listener: (this: AiComposerElement, event: ComposerElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof composer>;

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);
/** No mouse or trackpad, like a phone: Return adds a line and Send sends, since a touch keyboard has no Shift+Return. */
const touchOnly = () => typeof matchMedia === "function" && !matchMedia("(any-pointer: fine)").matches;

let instances = 0;

/** A short word for a file's type, shown on its card: its extension, like PDF or CSV. */
const typeLabel = (file: File) => {
  const extension = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1];
  return (extension ?? file.type.split("/")[1]?.split(/[+.;-]/)[0] ?? "").slice(0, 4).toUpperCase();
};

/** Elements asked to take focus before they've rendered. */
const focusLater = new WeakSet<Element>();

type Control = HTMLElement & { disabled?: boolean; api: { getValue(): unknown; setValue(value: string): boolean } };

/** What a composer's render remembers between runs. */
type Memory = {
  /** The instance in use: a composer taken off the page and put back gets a new one. */
  instance: Instance;
  id: string;
  buildKey: string | null;
  slotted: HTMLElement[];
  previews: Map<File, string>;
  atLimit: boolean;
  namedGroup: boolean;
  quotesKey: string | null;
  triggers: unknown[] | null;
  sync: () => void;
};

/** What the parts are built from: rebuilding keeps the text, the choices, the files and focus. */
function buildKeyOf(state: ComposerState) {
  const words = Object.entries(state.strings).filter(([, value]) => typeof value === "string");
  return JSON.stringify([
    state.attachments,
    state.accept,
    state.maxFiles,
    state.maxSize,
    state.voice,
    speechOf(state).supported,
    words,
    state.icons,
    state.lists,
    state.modelSearch,
    dropKind(state.dropTarget),
  ]);
}

/** Options under their `group` headings, in the order the groups first come, with ungrouped ones first. */
function groupsOf(options: ComposerOption[]) {
  const groups = new Map<string | undefined, ComposerOption[]>([[undefined, []]]);
  for (const option of options) {
    const group = option.group || undefined;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(option);
  }
  return [...groups].filter(([, list]) => list.length).map(([group, options]) => ({ group, options }));
}

/** The Model search: ui-sdk's own `contains` match, on each model's label or description. */
function modelFilter(options: ComposerOption[]): ListFilter<unknown> {
  const descriptions = new Map(options.map((option) => [option.value, option.description ?? ""]));
  return (item, query) => {
    const words = query.trim().toLocaleLowerCase();
    return !words || [item.label, descriptions.get(String(item.value)) ?? ""].some((text) => text.toLocaleLowerCase().includes(words));
  };
}

/** Whether an option's description shows under its name. One that only repeats its group's
 *  heading, like "Free" in the Free group, doesn't: it says nothing new. Search still matches it. */
function shownDescription(option: ComposerOption) {
  const words = option.description?.trim().toLocaleLowerCase();
  return Boolean(words) && words !== option.group?.trim().toLocaleLowerCase();
}

/** The parts, as markup. Every word in it is escaped. */
function markup(state: ComposerState, id: string) {
  const s = state.strings;
  // The menus' arrow is the trigger button's own child, which is how ui-sdk's stylesheet tells
  // that a trigger has an icon of its own and draws no second arrow.
  const chevron = state.icons.chevron.replace(/^\s*<svg\b/, '<svg data-part="chevron" aria-hidden="true"');
  const item = (option: ComposerOption, search: boolean) => `
    <ui-select-item value="${escape(option.value)}" label="${escape(option.label)}"${option.disabled ? " disabled" : ""}>
      ${
        search
          ? `<ui-select-item-text data-part="option-label">${escape(option.label)}</ui-select-item-text>`
          : `<span data-part="option-label">${escape(option.label)}</span>`
      }
      ${shownDescription(option) ? `<span data-part="option-description">${escape(option.description!)}</span>` : ""}
    </ui-select-item>`;
  const select = (part: "model" | "thinking", name: string) => {
    const options = state.lists[part];
    if (options.length === 0) return "";
    const search = part === "model" && state.modelSearch;
    const items = groupsOf(options)
      .map(({ group, options }) =>
        group === undefined
          ? options.map((option) => item(option, search)).join("")
          : `<ui-select-group>
              <ui-select-group-label>${escape(group)}</ui-select-group-label>
              ${options.map((option) => item(option, search)).join("")}
            </ui-select-group>`,
      )
      .join("");
    // With search, the field sits outside the list, so it stays put while the list scrolls.
    const content = search
      ? `<ui-select-input>
          <input aria-label="${escape(s.searchModels)}" placeholder="${escape(s.searchModels)}…" autocomplete="off" />
        </ui-select-input>
        <ui-select-empty>${escape(s.noModels)}</ui-select-empty>
        <ui-select-list>${items}</ui-select-list>`
      : items;
    return `
      <ui-select data-part="${part}" default-value="${escape(choiceOf(state, part) ?? "")}" presentation="auto"${search ? ' data-search=""' : ""}>
        <ui-select-label data-part="visually-hidden">${escape(name)}</ui-select-label>
        <ui-select-trigger>
          <button type="button" data-part="${part}-trigger" data-button="ghost">
            <span data-part="select-name" aria-hidden="true">${escape(name)}</span>
            <ui-select-value></ui-select-value>
            ${chevron}
          </button>
        </ui-select-trigger>
        <ui-select-content data-part="popup"${part === "model" ? ' align="end"' : ""}>${content}</ui-select-content>
      </ui-select>`;
  };

  const modes = state.lists.mode.length
    ? `
      <ui-segmented-control data-part="mode" aria-label="${escape(s.mode)}" default-value="${escape(choiceOf(state, "mode") ?? "")}">
        <ui-segmented-control-indicator></ui-segmented-control-indicator>
        ${state.lists.mode
          .map(
            (option) =>
              `<ui-segmented-control-item value="${escape(option.value)}"${option.disabled ? " disabled" : ""}${
                option.description ? ` title="${escape(option.description)}"` : ""
              }>${escape(option.label)}</ui-segmented-control-item>`,
          )
          .join("")}
      </ui-segmented-control>`
    : "";

  // Where the composer is narrow, Mode, Model and Thinking fold into one menu, so the bar keeps
  // to one row. The CSS shows either the menu or the controls, never both.
  const choices = (["mode", "model", "thinking"] as const).filter((part) => state.lists[part].length);
  const options =
    choices.length > 1
      ? `
      <ui-menu data-part="options" presentation="auto" data-agent-hidden>
        <ui-menu-trigger>
          <button type="button" id="${id}-options" data-part="options-trigger" data-button="ghost">
            <span data-part="options-summary" aria-hidden="true"></span>
            ${chevron}
          </button>
        </ui-menu-trigger>
        <ui-menu-content data-part="popup">
          ${choices
            .map((part) =>
              part === "model" && state.modelSearch
                ? `
            <ui-menu-group data-part="options-search-group">
              <ui-menu-group-label data-part="options-label">${escape(s.model)}</ui-menu-group-label>
              <ui-menu-item value="model" data-part="options-search">
                <span data-part="option-label"></span>
                <span data-part="options-search-hint" aria-hidden="true">${escape(s.searchModels)}…</span>
              </ui-menu-item>
            </ui-menu-group>`
                : `
            <ui-menu-radio-group data-choice="${part}" default-value="${escape(choiceOf(state, part) ?? "")}">
              <ui-menu-group-label data-part="options-label">${escape(s[part])}</ui-menu-group-label>
              ${state.lists[part]
                .map(
                  (option) => `
                <ui-menu-radio-item value="${escape(option.value)}" label="${escape(option.label)}"${option.disabled ? " disabled" : ""}>
                  <span data-part="option-label">${escape(option.label)}</span>
                </ui-menu-radio-item>`,
                )
                .join("")}
            </ui-menu-radio-group>`,
            )
            .join("")}
        </ui-menu-content>
      </ui-menu>`
      : "";

  const voice = state.voice !== "off" && (speechOf(state).supported || state.voice !== "hide");
  const card = `
    <div data-part="header"></div>
    ${
      state.attachments
        ? `<ui-file-input-list data-part="attachments" aria-label="${escape(s.attachments)}">
            <template>
              <ui-file-input-item data-part="attachment" data-kind="file">
                <span data-part="attachment-thumb" aria-hidden="true">
                  <img data-part="attachment-preview" alt="" hidden>
                  <span data-part="attachment-icon">${state.icons.file}</span>
                  <span data-part="attachment-type"></span>
                </span>
                <span data-part="attachment-text">
                  <span data-part="attachment-name" data-file="name"></span>
                  <span data-part="attachment-size"></span>
                </span>
                ${tooltipMarkup(`<ui-file-input-item-remove>
                  <button type="button" data-part="attachment-remove">${state.icons.remove}</button>
                </ui-file-input-item-remove>`)}
              </ui-file-input-item>
            </template>
          </ui-file-input-list>`
        : ""
    }
    <ul data-part="quotes" aria-label="${escape(s.quotes)}" hidden></ul>
    <ui-textarea data-part="prompt" auto-resize>
      <textarea id="${id}-prompt" rows="1"></textarea>
    </ui-textarea>
    <ui-trigger-menu data-part="menu" data-agent-hidden>
      <ui-trigger-menu-hint data-part="menu-hint"></ui-trigger-menu-hint>
      <div data-part="visually-hidden"><ui-trigger-menu-status></ui-trigger-menu-status></div>
      <ui-trigger-menu-content data-part="popup">
        <ui-trigger-menu-empty>${escape(s.noMatches)}</ui-trigger-menu-empty>
        <ui-trigger-menu-list></ui-trigger-menu-list>
      </ui-trigger-menu-content>
    </ui-trigger-menu>
    <div data-part="bar">
      <div data-part="start">
        ${
          state.attachments
            ? tooltipMarkup(
                `<ui-file-input-trigger><button type="button" data-part="attach" data-button="icon" aria-label="${escape(s.attach)}">${state.icons.attach}</button></ui-file-input-trigger>`,
              )
            : ""
        }
        ${modes}
      </div>
      <div data-part="end">
        ${select("model", s.model)}
        ${select("thinking", s.thinking)}
        ${options}
        ${
          voice
            ? tooltipMarkup(
                `<ui-toggle data-part="voice" data-agent-hidden focusable-when-disabled${speechOf(state).supported ? "" : " disabled"}><button type="button" data-button="icon" aria-label="${escape(s.voice)}"></button></ui-toggle>`,
              )
            : ""
        }
        <span data-part="counter" id="${id}-counter" hidden></span>
        ${tooltipMarkup(
          `<ui-button data-part="send" disabled focusable-when-disabled><button type="button" data-button="icon" data-part="send-button"></button></ui-button>`,
        )}
      </div>
    </div>`;

  const limits = [
    state.accept ? ` accept="${escape(state.accept)}"` : "",
    state.maxFiles ? ` max-files="${state.maxFiles}"` : "",
    state.maxSize ? ` max-size="${state.maxSize}"` : "",
  ].join("");
  // With drop-target, a second drop zone that shows over the wider area while files are dragged.
  const kind = dropKind(state.dropTarget);
  const wider =
    kind === "box"
      ? ""
      : `<ui-file-input-dropzone data-part="drop-overlay"${kind === "page" ? ' target="document"' : ""} popover="manual" aria-hidden="true">
          <span data-part="drop-icon">${state.icons.file}</span>
          <span data-part="drop-label">${escape(s.dropHere)}</span>
        </ui-file-input-dropzone>`;
  return `
    ${
      state.attachments
        ? `<ui-file-input multiple${limits}>
            <ui-file-input-dropzone data-part="card" paste-target="#${id}-prompt">${card}</ui-file-input-dropzone>
            ${wider}
          </ui-file-input>`
        : `<div data-part="card">${card}</div>`
    }
    <div data-part="footer">
      <span data-part="status"></span>
      <span data-part="hint"></span>
    </div>`;
}

/** Builds the parts, rebuilds them when what they're built from changes, and keeps the rest in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember<Memory>(el, () => ({
    instance,
    id: `ai-composer-${++instances}`,
    buildKey: null,
    slotted: [],
    previews: new Map(),
    atLimit: false,
    namedGroup: false,
    quotesKey: null,
    triggers: null,
    sync: () => {},
  }));
  memory.instance = instance;
  // Listeners on the parts call the instance in use through here, so they keep working after a move.
  const live = () => memory.instance.api;
  const id = memory.id;
  if (!el.hasAttribute("role")) el.setAttribute("role", "group");

  const find = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(selector);
  const textarea = () => find<HTMLTextAreaElement>(`#${id}-prompt`);
  const prompt = () => find<HTMLElementTagNameMap["ui-textarea"]>(":scope [data-part='prompt']");
  const fileInput = () => find<HTMLElementTagNameMap["ui-file-input"]>(":scope > ui-file-input");
  const control = (part: ComposerChoice) => find<Control>(`:scope [data-part='${part}']`);

  // Voice and Send sit inside their tooltips.
  const builtInEnd = ":scope :is([data-part='voice'], [data-part='counter'], [data-part='send'])";
  /** Moves a `slot`ted child into its place in the bar or footer. */
  const place = (child: HTMLElement) => {
    const region =
      child.slot === "header" ? find("[data-part='header']") : child.slot === "start" ? find("[data-part='start']") : child.slot === "end" ? find("[data-part='end']") : child.slot === "footer" ? find("[data-part='footer']") : null;
    if (!region) return;
    if (child.slot === "footer") find("[data-part='hint']")?.remove();
    if (child.slot === "end") {
      const builtIn = [...region.children].find((other) => other.matches(builtInEnd) || other.querySelector(builtInEnd));
      region.insertBefore(child, builtIn ?? null);
    } else region.append(child);
  };

  /**
   * Fills in each attachment as it's added: a thumbnail for an image, the type and size for any
   * other file, and its remove button's name and tooltip.
   */
  const showPreviews = () => {
    const s = memory.instance.get().strings;
    for (const item of el.querySelectorAll<HTMLElement & { file?: File }>("[data-part='attachment']")) {
      const file = item.file;
      if (!file) continue;
      const size = item.querySelector<HTMLElement>("[data-part='attachment-size']");
      if (size && !size.textContent) size.textContent = s.fileSize(file.size);
      const type = item.querySelector<HTMLElement>("[data-part='attachment-type']");
      if (type && !type.textContent) type.textContent = typeLabel(file);
      const remove = item.querySelector<HTMLButtonElement>("[data-part='attachment-remove']");
      if (remove && remove.getAttribute("aria-label") !== s.removeFile(file.name)) {
        remove.setAttribute("aria-label", s.removeFile(file.name));
        showTip(remove);
      }
      const image = item.querySelector<HTMLImageElement>("[data-part='attachment-preview']");
      if (!image || image.getAttribute("src") || !file.type.startsWith("image/")) continue;
      if (typeof URL.createObjectURL !== "function") continue;
      let url = memory.previews.get(file);
      if (!url) {
        url = URL.createObjectURL(file);
        memory.previews.set(file, url);
      }
      // An image the browser can't show, like a HEIC photo in most, keeps its file card.
      image.addEventListener(
        "error",
        () => {
          image.hidden = true;
          item.dataset.kind = "file";
        },
        { once: true },
      );
      image.src = url;
      image.hidden = false;
      item.dataset.kind = "image";
    }
  };

  /** Frees the thumbnails of files that are no longer attached. */
  const releasePreviews = () => {
    const attached = new Set(live().getFiles());
    for (const [file, url] of memory.previews) {
      if (attached.has(file)) continue;
      URL.revokeObjectURL?.(url);
      memory.previews.delete(file);
    }
  };

  /** Connects the parts just built to the composer: what people type, press, drop and say. */
  const wire = () => {
    const field = textarea()!;
    const menu = find<HTMLElementTagNameMap["ui-trigger-menu"]>(":scope [data-part='menu']")!;
    const adapter = textFieldAdapter(field);
    // Commands with `after: "submit"` send through the composer.
    adapter.submit = () => void live().submit({ reason: "command" });
    menu.editor = adapter;
    menu.addEventListener("itemselect", (event) => {
      if (event.detail.trigger === "@") live().pickReference(String(event.detail.item.value), event.detail.item.label);
    });

    field.addEventListener("input", (event) => live().type(field.value, { event, reason: "input" }));
    field.addEventListener("keydown", (event) => {
      if (!event.defaultPrevented && live().historyKey(event)) return;
      if (event.key !== "Enter" || event.isComposing || event.defaultPrevented) return;
      const modEnter = memory.instance.get().modEnter || touchOnly();
      if (modEnter ? !(event.metaKey || event.ctrlKey) : event.shiftKey) return;
      // While the suggestion list is open, the menu takes Enter first and marks it handled.
      event.preventDefault();
      live().submit({ event, reason: "enter-key" });
    });
    field.addEventListener("paste", (event) => {
      if ((event.clipboardData?.files.length ?? 0) > 0) return;
      if (live().pasteAsFile(event.clipboardData?.getData("text/plain") ?? "")) event.preventDefault();
    });

    find(":scope [data-part='send']")!.addEventListener("action", (event) => {
      const source = (event as CustomEvent<UiActionDetail>).detail.source;
      if (memory.instance.get().busy) live().stop({ source });
      else live().submit({ source });
      // Back to the prompt, so the next message can be typed straight away.
      field.focus();
    });

    for (const part of ["mode", "model", "thinking"] as const) {
      control(part)?.addEventListener("valuechange", (event) => {
        const { value, reason, source } = (event as CustomEvent<{ value: string | null; reason?: string; source?: ChangeSource }>).detail;
        if (value === null || value === undefined) return;
        const why = reason === "list-navigation" ? "list-navigation" : "item-press";
        if (!live().choose(part, value, { reason: why, source })) event.preventDefault();
      });
    }

    for (const group of el.querySelectorAll<HTMLElement>("[data-part='options'] ui-menu-radio-group")) {
      group.addEventListener("valuechange", (event) => {
        const { value, source } = (event as CustomEvent<{ value: string | null; source?: ChangeSource }>).detail;
        if (value === null || value === undefined) return;
        if (!live().choose(group.dataset.choice as ComposerChoice, value, { reason: "item-press", source })) event.preventDefault();
      });
    }

    // A searchable Model menu, whose search matches descriptions too. Folded into
    // Options, a press opens it against the Options button, since its own trigger is hidden.
    const models = control("model") as (Control & HTMLElementTagNameMap["ui-select"]) | null;
    if (models?.hasAttribute("data-search")) {
      models.filter = modelFilter(memory.instance.get().lists.model);
      const content = models.querySelector<HTMLElement>(":scope > ui-select-content")!;
      find(":scope [data-part='options-search']")?.addEventListener("select", () => openModelSearch(models));
      models.addEventListener("openchange", (event) => {
        if ((event as CustomEvent<{ value: boolean }>).detail.value) requestAnimationFrame(() => requestAnimationFrame(() => showChosen(content)));
      });
      models.addEventListener("openchangecomplete", () => {
        // A phone's sheet settles its own scrolling as it slides up, so place the list again once it's up.
        if (models.api.isOpen()) return showChosen(content);
        content.removeAttribute("anchor");
        content.removeAttribute("final-focus");
        content.setAttribute("align", "end");
      });
    }

    const files = fileInput();
    if (files) {
      files.addEventListener("valuechange", (event) => {
        const { source } = (event as CustomEvent<{ source?: ChangeSource }>).detail ?? {};
        queueMicrotask(() => {
          memory.sync();
          live().filesChanged(live().getFiles(), { source });
          releasePreviews();
        });
      });
      files.addEventListener("reject", (event) => {
        const rejected = (event as CustomEvent<{ value: ComposerRejectedFile[] }>).detail.value;
        live().filesRejected(rejected, { reason: "drop" });
      });
      // Image attachments show a thumbnail.
      const list = find("[data-part='attachments']");
      if (list) new MutationObserver(showPreviews).observe(list, { childList: true, subtree: true });
    }

    const voice = find<HTMLElementTagNameMap["ui-toggle"]>(":scope [data-part='voice']");
    voice?.addEventListener("pressedchange", (event) => {
      const { value, source } = (event as CustomEvent<{ value: boolean; source?: ChangeSource }>).detail;
      if (!value) return live().stopVoice();
      if (!live().startVoice({ source })) event.preventDefault();
    });
  };

  /**
   * Scrolls a searchable Model menu so the chosen model shows with whole rows above it, up to its
   * group's heading where that fits, rather than cut through under the search field or the heading.
   * On a phone's sheet the whole sheet scrolls, with the field pinned at its top; elsewhere only the list.
   */
  const showChosen = (content: HTMLElement) => {
    const list = content.querySelector<HTMLElement>("[data-slot='select-list']");
    const chosen = list?.querySelector<HTMLElement>("[data-slot='select-item'][data-selected]");
    if (!list || !chosen) return;
    const scroller = list.scrollHeight > list.clientHeight + 1 ? list : content;
    // Where the pinned field ends, from the scroller's top edge.
    const input = scroller === content ? content.querySelector<HTMLElement>("ui-select-input") : null;
    const field = input ? input.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top : 0;
    const group = chosen.closest<HTMLElement>("[data-slot='select-group']");
    const heading = group?.querySelector<HTMLElement>(":scope > [data-slot='select-group-label']") ?? null;
    const headingHeight = heading?.offsetHeight ?? 0;
    const at = (row: HTMLElement) => row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    // While it scrolls, the field and the group's heading stay at the top and cover a row's room.
    const room = scroller.clientHeight - field - headingHeight;
    const rows = [...(group ?? list).querySelectorAll<HTMLElement>("[data-slot='select-item']")];
    let top = chosen;
    let used = chosen.offsetHeight;
    for (let index = rows.indexOf(chosen) - 1; index >= 0 && used + rows[index]!.offsetHeight <= room; index--) {
      top = rows[index]!;
      used += top.offsetHeight;
    }
    scroller.scrollTop = rows[0] === top && heading ? at(heading) - field : at(top) - headingHeight - field;
  };

  /** Opens a searchable Model menu, folded into Options, against the Options button, since its own trigger is hidden. */
  const openModelSearch = (models: HTMLElementTagNameMap["ui-select"]) => {
    const content = models.querySelector<HTMLElement>(":scope > ui-select-content")!;
    content.setAttribute("anchor", `#${id}-options`);
    // The Options button sits at the bar's start, so the menu opens from there rather than past it.
    content.setAttribute("align", "start");
    content.setAttribute("final-focus", `#${id}-options`);
    // After the Options menu has closed and handed focus back.
    setTimeout(() => models.api.setOpen(true));
  };

  /** The view the primitive reaches the files and the caret through. */
  const view: ComposerView = {
    getFiles: () => [...(fileInput()?.api.getValue() ?? [])],
    addFiles: (list) => fileInput()?.api.addFiles(list) ?? false,
    clearFiles: () => fileInput()?.api.clear(),
    selection: () => {
      const field = textarea();
      return field ? { start: field.selectionStart ?? field.value.length, end: field.selectionEnd ?? field.value.length } : null;
    },
    select: (at) => textarea()?.setSelectionRange(at, at),
    focus: () => textarea()?.focus(),
    openChoice: (part) => {
      const box = control(part) as (Control & HTMLElementTagNameMap["ui-select"]) | null;
      const trigger = find<HTMLElement>(`:scope [data-part='${part}-trigger']`);
      const menu = find<HTMLElementTagNameMap["ui-menu"]>(":scope [data-part='options']");
      // The CSS shows either the control or the Options menu it folds into, never both.
      const folded = Boolean(menu && trigger && typeof trigger.checkVisibility === "function" && !trigger.checkVisibility());
      if (!folded) return box?.api.setOpen(true) ?? false;
      // A searchable Model opens against the Options button, as its search item does.
      if (part === "model" && box?.hasAttribute("data-search")) {
        openModelSearch(box);
        return true;
      }
      return menu!.api.setOpen(true);
    },
  };

  /** Builds the parts afresh, keeping what was typed, chosen, attached and focused. */
  const build = (state: ComposerState) => {
    const first = memory.buildKey === null;
    // Children with a `slot`, including any added just now, before the observer has seen them.
    for (const child of el.children) {
      if (child instanceof HTMLElement && child.hasAttribute("slot") && !memory.slotted.includes(child)) memory.slotted.push(child);
    }
    const focused = el.contains(document.activeElement) || focusLater.has(el);
    focusLater.delete(el);
    const files = first ? [] : view.getFiles();
    memory.slotted = memory.slotted.filter((child) => first || child.isConnected);
    memory.quotesKey = null;
    memory.triggers = null;
    el.innerHTML = markup(state, id);
    for (const child of memory.slotted) place(child);
    wire();
    if (files.length) view.addFiles(files);
    if (focused) textarea()?.focus();
  };

  /** The quote cards, each with a remove button, and what was written between them as text boxes of their own. Text only. */
  const syncQuotes = (state: ComposerState) => {
    const list = find(":scope [data-part='quotes']");
    if (!list) return;
    const s = state.strings;
    const key = JSON.stringify([
      state.parts.map((part) => (part.kind === "quote" ? part.quote : "text")),
      state.parts.map((part, index) => (part.kind === "quote" ? s.removeQuote(part.quote.text) : s.quoteNote(index))),
      s.quotes,
    ]);
    list.setAttribute("aria-label", s.quotes);
    list.hidden = state.parts.length === 0;
    if (key !== memory.quotesKey) {
      memory.quotesKey = key;
      let quoteNumber = 0;
      list.replaceChildren(
        ...state.parts.map((part, index) => {
          if (part.kind === "text") return noteItem(index, quoteNumber + 1, s);
          quoteNumber++;
          return quoteItem(part.quote, index, s);
        }),
      );
    }
    // What was written between quotes changes in place, so the box being typed in keeps focus.
    state.parts.forEach((part, index) => {
      const note = list.children[index]?.querySelector<HTMLTextAreaElement>("[data-part='note']");
      if (part.kind === "text" && note && note.value !== part.text) note.value = part.text;
    });
    for (const note of list.querySelectorAll<HTMLTextAreaElement>("[data-part='note']")) note.disabled = state.disabled;
    for (const remove of list.querySelectorAll("[data-part='quote-remove']")) {
      const button = remove.closest("ui-button")!;
      if (!state.disabled) button.removeAttribute("disabled");
      else afterTipBinds(remove, () => button.toggleAttribute("disabled", memory.instance.get().disabled));
    }
  };

  const quoteItem = (quote: ComposerQuote, index: number, s: ComposerStrings) => {
    const item = document.createElement("li");
    item.dataset.part = "quote";
    const words = document.createElement("span");
    words.dataset.part = "quote-words";
    if (quote.source) {
      const source = document.createElement("span");
      source.dataset.part = "quote-source";
      source.textContent = quote.source;
      words.append(source);
    }
    const text = document.createElement("span");
    text.dataset.part = "quote-text";
    text.textContent = quote.text;
    words.append(text);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.dataset.part = "quote-remove";
    remove.setAttribute("aria-label", s.removeQuote(quote.text));
    remove.textContent = "×";
    const removeButton = document.createElement("ui-button");
    removeButton.append(remove);
    removeButton.addEventListener("action", (event) => {
      live().removeQuote(index, { source: (event as CustomEvent<UiActionDetail>).detail.source });
      view.focus();
    });
    const tooltip = withTooltip(removeButton);
    showTip(remove);
    item.append(words, tooltip);
    return item;
  };

  /** Text written before a quote card: a text box of its own, which grows with its words. */
  const noteItem = (index: number, beforeQuote: number, s: ComposerStrings) => {
    const item = document.createElement("li");
    item.dataset.part = "quote-note";
    const note = document.createElement("textarea");
    note.dataset.part = "note";
    note.rows = 1;
    note.setAttribute("aria-label", s.quoteNote(beforeQuote));
    note.addEventListener("input", () => live().setNote(index, note.value));
    note.addEventListener("keydown", (event) => {
      // Emptied, Backspace removes it and goes on to the main text.
      if (event.key === "Backspace" && !note.value) {
        event.preventDefault();
        live().removeNote(index);
        view.focus();
        return;
      }
      if (event.key !== "Enter" || event.isComposing) return;
      const modEnter = memory.instance.get().modEnter || touchOnly();
      if (modEnter ? event.metaKey || event.ctrlKey : !event.shiftKey) {
        event.preventDefault();
        live().submit({ event, reason: "enter-key" });
      }
    });
    const field = document.createElement("ui-textarea");
    field.append(note);
    item.append(field);
    return item;
  };

  /** Shows the second drop zone over the area `drop-target` names. */
  const dropArea = createDropArea({
    composer: el,
    enabled: () => {
      const { attachments, disabled } = memory.instance.get();
      return attachments && !disabled;
    },
  });

  /** Keeps every part in line with the state. */
  const sync = () => {
    const state = instance.get();
    const key = buildKeyOf(state);
    if (key !== memory.buildKey) {
      build(state);
      memory.buildKey = key;
    }
    const field = textarea();
    if (!field) return;
    const s = state.strings;
    // A wider area than the box takes dropped files, with `drop-target`.
    dropArea.set(state.attachments ? dropKind(state.dropTarget) : "box", resolveDropTarget(el, state.dropTarget));
    live().setSpeechLang(el.closest("[lang]")?.getAttribute("lang") ?? null);

    // Name the group after the prompt, unless the page named it itself.
    if (!el.hasAttribute("aria-label") || memory.namedGroup) {
      el.setAttribute("aria-label", state.label);
      memory.namedGroup = true;
    }
    field.setAttribute("aria-label", state.label);
    field.placeholder = state.listening ? s.listeningPlaceholder : (state.placeholder ?? s.placeholder);
    if (state.maxLength) field.maxLength = state.maxLength;
    else field.removeAttribute("maxlength");
    // The attribute's rows, kept apart from `--ai-composer-rows`, which a page can set around it.
    if (state.rowsSet) el.style.setProperty("--_ai-composer-rows", String(state.rows));
    else el.style.removeProperty("--_ai-composer-rows");

    // The text: the box shows the state, and what's typed comes back through `input`.
    if (field.value !== state.value) {
      const at = field.selectionStart;
      // At once, so the next key lands in the new text; the Textarea follows, and grows to fit.
      field.value = state.value;
      prompt()?.api.setValue(state.value);
      if (document.activeElement === field && at !== null) field.setSelectionRange(Math.min(at, state.value.length), Math.min(at, state.value.length));
    }

    // The choices. A disabled control ignores changes, but code may set one while the composer is
    // disabled, like switching model during a usage limit.
    for (const part of ["mode", "model", "thinking"] as const) {
      const box = control(part);
      if (!box) continue;
      const value = choiceOf(state, part);
      if (value !== undefined && box.api.getValue() !== value) {
        const locked = Boolean(box.disabled);
        if (locked) box.disabled = false;
        box.api.setValue(value);
        if (locked) box.disabled = true;
      }
    }

    // The menu that holds them where the composer is narrow, with a summary of what's chosen.
    const options = find(":scope [data-part='options']");
    if (options) {
      const labels: string[] = [];
      const labelOf = (part: ComposerChoice) => state.lists[part].find((option) => option.value === choiceOf(state, part))?.label;
      for (const part of ["mode", "model", "thinking"] as const) {
        const group = options.querySelector<HTMLElement & { value: string | null }>(`ui-menu-radio-group[data-choice='${part}']`);
        if (group) {
          const value = choiceOf(state, part) ?? null;
          if (group.value !== value) group.value = value;
        }
        const label = state.lists[part].length ? labelOf(part) : undefined;
        if (label) labels.push(label);
      }
      // A searchable Model shows its choice on the item that opens the search.
      const search = options.querySelector<HTMLElement>("[data-part='options-search']");
      if (search) {
        const label = labelOf("model") ?? "";
        const shown = search.querySelector("[data-part='option-label']")!;
        if (shown.textContent !== label) shown.textContent = label;
        const name = `${s.model}: ${label}. ${s.searchModels}`;
        if (search.getAttribute("aria-label") !== name) search.setAttribute("aria-label", name);
      }
      const trigger = options.querySelector<HTMLButtonElement>("[data-part='options-trigger']")!;
      const summary = labels.join(" · ");
      const shown = options.querySelector("[data-part='options-summary']")!;
      if (shown.textContent !== summary) shown.textContent = summary;
      const name = labels.length ? `${s.options}: ${labels.join(", ")}` : s.options;
      if (trigger.getAttribute("aria-label") !== name) trigger.setAttribute("aria-label", name);
      trigger.disabled = state.disabled;
    }

    // `/` commands and `@` references.
    const triggers = [state.commands, state.references];
    if (!memory.triggers || triggers.some((list, index) => list !== memory.triggers![index])) {
      memory.triggers = triggers;
      const definitions: TriggerDefinition[] = [];
      if (state.commands) definitions.push({ char: "/", boundary: "start", type: "command", items: state.commands });
      if (state.references) definitions.push({ char: "@", type: "reference", items: state.references });
      find<HTMLElementTagNameMap["ui-trigger-menu"]>(":scope [data-part='menu']")!.triggers = definitions;
    }

    // Locked or not. A locked File Input disables Attach, which waits for its tooltip.
    field.disabled = state.disabled;
    for (const selector of ["[data-part='mode']", "[data-part='model']", "[data-part='thinking']"]) {
      const part = find<HTMLElement & { disabled: boolean }>(`:scope ${selector}`);
      if (part) part.disabled = state.disabled;
    }
    const files = find<HTMLElementTagNameMap["ui-file-input"]>(":scope ui-file-input");
    const attach = find(":scope [data-part='attach']");
    if (files && attach) {
      showTip(attach);
      if (!state.disabled) files.disabled = false;
      else afterTipBinds(attach, () => (files.disabled = memory.instance.get().disabled));
    }

    // Voice input: the button shows Stop while it listens.
    const voice = find<HTMLElementTagNameMap["ui-toggle"]>(":scope [data-part='voice']");
    if (voice) {
      voice.disabled = state.disabled || !speechOf(state).supported;
      if (voice.pressed !== state.listening) voice.pressed = state.listening;
      const button = voice.querySelector("button")!;
      const icon = state.listening ? state.icons.stop : state.icons.voice;
      if (button.dataset.icon !== (state.listening ? "stop" : "voice")) {
        button.innerHTML = icon;
        button.dataset.icon = state.listening ? "stop" : "voice";
      }
      showTip(button, state.listening ? s.stopVoice : speechOf(state).supported ? s.voice : s.voiceUnsupported);
    }

    syncQuotes(state);

    // The line under the box: what just happened, and the hint.
    find(":scope [data-part='status']")!.textContent = state.status;
    const hint = find(":scope [data-part='hint']");
    if (hint) hint.textContent = state.hint ?? (state.modEnter ? s.modEnterHint(isMac() ? "⌘" : "Ctrl") : s.enterHint);

    // The counter, from 80% of the limit, so it only appears when it matters.
    const counter = find<HTMLElement>(":scope [data-part='counter']")!;
    const length = state.value.length;
    counter.hidden = !(state.maxLength > 0 && length >= state.maxLength * 0.8);
    counter.textContent = state.maxLength > 0 ? s.counter(length, state.maxLength) : "";
    const atLimit = state.maxLength > 0 && length >= state.maxLength;
    counter.toggleAttribute("data-limit", atLimit);
    if (atLimit && !memory.atLimit) live().say(s.limitReached, 4000);
    memory.atLimit = atLimit;
    if (state.maxLength > 0) field.setAttribute("aria-describedby", counter.id);
    else field.removeAttribute("aria-describedby");

    // Send, or Stop while busy.
    const send = find<HTMLElementTagNameMap["ui-button"]>(":scope [data-part='send']")!;
    const button = send.querySelector("button")!;
    const empty = !hasContent(state, view.getFiles().length);
    send.disabled = state.disabled || (!state.busy && empty);
    const name = state.busy ? s.stop : s.send;
    if (button.getAttribute("aria-label") !== name) {
      button.setAttribute("aria-label", name);
      button.innerHTML = state.busy ? state.icons.stop : state.icons.send;
    }
    showTip(button, state.busy || !empty ? name : s.sendDisabled);
    button.toggleAttribute("data-busy", state.busy);
  };
  memory.sync = sync;

  const disconnect = live().connect(view);

  // Children with a `slot` added later move into place.
  const adopt = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement) || node.parentElement !== el || !node.hasAttribute("slot")) continue;
        if (!memory.slotted.includes(node)) memory.slotted.push(node);
        place(node);
      }
    }
  });
  adopt.observe(el, { childList: true });

  sync();
  const unsubscribe = instance.subscribe(sync);
  return () => {
    unsubscribe();
    adopt.disconnect();
    dropArea.destroy();
    disconnect();
  };
}

const parts = createParts(composer, {
  root: {
    tag: "ai-composer",
    display: "block",
    state: {
      value: { get: (api) => api.getValue(), set: (api, value) => api.setValue(value as string) },
      mode: { get: (api) => api.getChoice("mode"), set: (api, value) => api.setChoice("mode", value as string) },
      model: { get: (api) => api.getChoice("model"), set: (api, value) => api.setChoice("model", value as string) },
      thinking: { get: (api) => api.getChoice("thinking"), set: (api, value) => api.setChoice("thinking", value as string) },
      quotes: { get: (api) => api.getQuotes(), set: (api, value) => api.setQuotes(value as ComposerQuote[]) },
    },
    events: {
      onSubmit: "promptsubmit",
      onStop: "promptstop",
      onValueChange: "valuechange",
      onModeChange: "modechange",
      onModelChange: "modelchange",
      onThinkingChange: "thinkingchange",
      onFilesChange: "fileschange",
      onFileReject: "filereject",
      onVoiceStart: "voicestart",
      onVoiceEnd: "voiceend",
      onVoiceError: "voiceerror",
      onQuotesChange: "quoteschange",
    },
    api: ["submit", "clear", "insert", "addFiles", "getFiles", "addQuote", "getHistory", "setHistory", "openChoice", "startVoice", "stopVoice"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiComposerElement = parts.Root as unknown as { new (): AiComposerElement; prototype: AiComposerElement } | undefined;

// `focus()` moves focus to the prompt, even before the composer has rendered.
if (AiComposerElement) {
  Object.defineProperty(AiComposerElement.prototype, "focus", {
    configurable: true,
    writable: true,
    value(this: HTMLElement, options?: FocusOptions) {
      const field = this.querySelector<HTMLTextAreaElement>(":scope [data-part='prompt'] textarea");
      if (field) field.focus(options);
      else focusLater.add(this);
    },
  });
}

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-composer": AiComposerElement;
  }
}

export type { QuotePart };
