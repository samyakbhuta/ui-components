import type { ChangeSource } from "@ui-sdk/core";
import { createParts, wrappedButton } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { cardList, itemToneWord, type CardListItem, type CardListStrings } from "./card-list.ts";
import styles from "./ai-card-list.css?inline";

export { cardList, defaultCardListStrings } from "./card-list.ts";
export type { CardListItem, CardListOptions, CardListStrings } from "./card-list.ts";

/** What `cardopen` carries in `event.detail`: the row's `value`, and how it was opened. */
export type CardOpenDetail = { value: string; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type CardListEvents = {
  cardopen: CustomEvent<CardOpenDetail>;
};

/** Every event `<ai-card-list>` takes listeners for: its own and the usual HTML ones. */
export interface CardListElementEventMap extends HTMLElementEventMap, CardListEvents {}

/**
 * `<ai-card-list>`: status cards in short, like "Your reminders · 3": a heading, and a row for
 * each card with its title, a line under it and a status word. Each row opens. It's the
 * `cardList` primitive (`card-list.ts`) rendered as custom elements. See README.md beside this file.
 */
export interface AiCardListElement extends HTMLElement {
  heading: string;
  items: CardListItem[];
  strings: Partial<CardListStrings> | undefined;
  api: {
    /** Opens the row with this value, as a press does. Returns false when nothing happened. */
    open(value: string): boolean;
  };
  addEventListener<K extends keyof CardListElementEventMap>(
    type: K,
    listener: (this: AiCardListElement, event: CardListElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof CardListElementEventMap>(
    type: K,
    listener: (this: AiCardListElement, event: CardListElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof cardList>;

const make = (name: string, value?: string) => {
  const element = document.createElement(name);
  if (value !== undefined) element.setAttribute("value", value);
  return element;
};

/** Builds the list once, then keeps a row for each item, by value, so focus survives new data. */
function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > ai-card-list-items")) el.replaceChildren(make("ai-card-list-heading"), make("ai-card-list-items"));
  const memory = remember(el, () => ({ rows: new Map<string, HTMLElement>() }));

  const sync = () => {
    const state = instance.get();
    const { heading, items, strings: s } = state;
    el.querySelector(":scope > ai-card-list-heading")!.textContent = s.heading(heading, items.length);
    const list = el.querySelector(":scope > ai-card-list-items")!;
    const seen = new Set<string>();
    const rows = items.map((item) => {
      seen.add(item.value);
      let row = memory.rows.get(item.value);
      if (!row) {
        row = make("ai-card-list-item", item.value);
        const open = make("ai-card-list-open", item.value);
        const button = document.createElement("button");
        const words = make("ai-card-list-item-words");
        words.append(make("ai-card-list-item-title"), make("ai-card-list-item-text", item.value));
        const status = make("ai-card-list-item-status", item.value);
        status.append(make("ai-card-list-item-status-label"), make("ai-card-list-item-tone", item.value));
        button.append(words, status);
        open.append(button);
        row.append(open);
        memory.rows.set(item.value, row);
      }
      row.querySelector("ai-card-list-item-title")!.textContent = item.title;
      row.querySelector("ai-card-list-item-text")!.textContent = item.text;
      row.querySelector("ai-card-list-item-status-label")!.textContent = item.status;
      const tone = itemToneWord(state, item.value);
      row.querySelector("ai-card-list-item-tone")!.textContent = tone ? `, ${tone}` : "";
      return row;
    });
    for (const [value, row] of memory.rows) if (!seen.has(value)) {
      memory.rows.delete(value);
      row.remove();
    }
    // Only move what's out of place, so a focused row stays put.
    rows.forEach((row, index) => {
      if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
    });
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(cardList, {
  root: {
    tag: "ai-card-list",
    display: "block",
    events: { onOpen: "cardopen" },
    api: ["open"],
    render: (el, instance) => render(el, instance),
  },
  heading: { tag: "ai-card-list-heading", display: "block" },
  items: { tag: "ai-card-list-items", display: "block" },
  item: { tag: "ai-card-list-item", display: "block" },
  open: { tag: "ai-card-list-open", display: "contents", target: wrappedButton },
  "item-words": { tag: "ai-card-list-item-words", display: "block" },
  "item-title": { tag: "ai-card-list-item-title", display: "block" },
  "item-text": { tag: "ai-card-list-item-text", display: "block" },
  "item-status": { tag: "ai-card-list-item-status", display: "block" },
  "item-status-label": { tag: "ai-card-list-item-status-label", display: "contents" },
  "item-tone": { tag: "ai-card-list-item-tone", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiCardListElement = parts.Root as unknown as { new (): AiCardListElement; prototype: AiCardListElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-card-list": AiCardListElement;
  }
}
