import "@ui-sdk/web/button";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { normalize, suggestions, type Suggestion, type SuggestionsAction, type SuggestionsComposer, type SuggestionSelectReason, type SuggestionsLayout, type SuggestionsStrings } from "./suggestions.ts";
import styles from "./ai-suggestions.css?inline";

export { defaultSuggestionsStrings, suggestions } from "./suggestions.ts";
export type { Suggestion, SuggestionsAction, SuggestionSelectReason, SuggestionsLayout, SuggestionsOptions, SuggestionsStrings } from "./suggestions.ts";

/** What `suggestionselect` carries in `event.detail`: the suggestion's `value`, and how it was chosen. */
export type SuggestionSelectDetail = { value: string; reason: SuggestionSelectReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type SuggestionsEvents = {
  suggestionselect: CustomEvent<SuggestionSelectDetail>;
};

/** Every event `<ai-suggestions>` takes listeners for: its own and the usual HTML ones. */
export interface SuggestionsElementEventMap extends HTMLElementEventMap, SuggestionsEvents {}

/**
 * `<ai-suggestions>`: prompts people can send with one press, like starters for an empty chat
 * or follow-up questions after a reply. It's ui-sdk's `suggestions` primitive (`suggestions.ts`)
 * rendered as custom elements. See README.md beside this file.
 */
export interface AiSuggestionsElement extends HTMLElement {
  /** The suggestions: strings, or `{ label, value?, description? }`. Reads back undefined when unset. */
  suggestions: Suggestion[] | undefined;
  /** The id of the `<ai-composer>` a suggestion goes to. */
  for: string | undefined;
  /** "send" (the default) sends the suggestion; "fill" puts it in the box to edit first. */
  action: SuggestionsAction | undefined;
  /** "chips" (the default) wraps them side by side; "list" stacks them. */
  layout: SuggestionsLayout | undefined;
  label: string | undefined;
  disabled: boolean;
  strings: Partial<SuggestionsStrings> | undefined;
  api: {
    /** Sends or fills a suggestion, as pressing it does. Returns false when nothing happened. */
    select(suggestion: Suggestion): boolean;
    /** The composer named by `for`, or null. */
    getComposer(): SuggestionsComposer | null;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof SuggestionsElementEventMap>(
    type: K,
    listener: (this: AiSuggestionsElement, event: SuggestionsElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof SuggestionsElementEventMap>(
    type: K,
    listener: (this: AiSuggestionsElement, event: SuggestionsElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof suggestions>;

const tag = (name: string, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

/** Builds the list once, rebuilds the suggestions when they change, and keeps the rest in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > [data-part='list']")) {
    // A list written inside the element, one suggestion per item, is the starting list.
    const written = [...el.querySelectorAll("li")].map((item) => item.textContent!.trim()).filter(Boolean);
    el.replaceChildren(tag("ul", "list"));
    if (written.length && !instance.get().suggestions.length) (el as AiSuggestionsElement).suggestions = written;
  }

  const list = el.querySelector<HTMLElement>(":scope > [data-part='list']")!;
  const memory = remember(el, () => ({ items: "" }));

  const sync = () => {
    const { suggestions: items, disabled, label, strings: s } = instance.get();
    list.setAttribute("aria-label", label || s.label);
    const key = JSON.stringify(items);
    if (key !== memory.items) {
      memory.items = key;
      list.replaceChildren(
        ...items.map((suggestion) => {
          const { label: text, description } = normalize(suggestion);
          const item = tag("li", "item");
          const wrapper = document.createElement("ui-button");
          const button = tag("button", "suggestion") as HTMLButtonElement;
          button.type = "button";
          const words = tag("span", "label");
          words.textContent = text;
          button.append(words);
          if (description) {
            const more = tag("span", "description");
            more.textContent = description;
            button.append(more);
          }
          wrapper.append(button);
          // The press's own source, since the choice comes from the button's event, not a key or pointer of ours.
          wrapper.addEventListener("action", (event) => instance.api.select(suggestion, { source: (event as CustomEvent<UiActionDetail>).detail.source }));
          item.append(wrapper);
          return item;
        }),
      );
    }
    for (const wrapper of list.querySelectorAll("ui-button")) wrapper.toggleAttribute("disabled", disabled);
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(suggestions, {
  root: {
    tag: "ai-suggestions",
    display: "block",
    events: { onSelect: "suggestionselect" },
    api: ["select", "getComposer"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiSuggestionsElement = parts.Root as unknown as { new (): AiSuggestionsElement; prototype: AiSuggestionsElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-suggestions": AiSuggestionsElement;
  }
}
