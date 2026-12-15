import "@ui-sdk/web/button";
import "@ui-sdk/web/collapsible";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { card, toneWord, type CardAction, type CardFact, type CardStrings, type CardTone } from "./card.ts";
import styles from "./ai-card.css?inline";

export { card, cardTones, defaultCardStrings, maxCardActions, toCardTone } from "./card.ts";
export type { CardAction, CardFact, CardOptions, CardStrings, CardTone } from "./card.ts";

/** What `cardaction` carries in `event.detail`: the action's `value`, and how it was pressed. */
export type CardActionDetail = { value: string; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type CardEvents = {
  cardaction: CustomEvent<CardActionDetail>;
};

/** Every event `<ai-card>` takes listeners for: its own and the usual HTML ones. */
export interface CardElementEventMap extends HTMLElementEventMap, CardEvents {}

/**
 * `<ai-card>`: a status card, like a reminder the model set: a heading, a status badge with a
 * tone, a few `label: value` rows, up to three actions and folded technical details. It's the
 * `card` primitive (`card.ts`) rendered as custom elements. See README.md beside this file.
 */
export interface AiCardElement extends HTMLElement {
  heading: string;
  status: string;
  tone: CardTone;
  /** A line under the heading. Shown as text, never parsed as HTML. */
  text: string;
  facts: CardFact[];
  actions: CardAction[];
  /** Technical text folded under Details. Shown as text. */
  details: string;
  compact: boolean;
  strings: Partial<CardStrings> | undefined;
  api: {
    /** Presses the action with this value, as a click does. Returns false when nothing happened. */
    act(value: string): boolean;
  };
  addEventListener<K extends keyof CardElementEventMap>(
    type: K,
    listener: (this: AiCardElement, event: CardElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof CardElementEventMap>(
    type: K,
    listener: (this: AiCardElement, event: CardElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof card>;

const arrow =
  '<svg data-icon="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

const make = (name: string) => document.createElement(name);

/** Builds the card once, then keeps its words, rows and buttons in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  const own = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope ${name}`)!;
  if (!el.querySelector(":scope > ai-card-header")) {
    const header = make("ai-card-header");
    const status = make("ai-card-status");
    status.append(make("ai-card-status-label"), make("ai-card-tone"));
    header.append(make("ai-card-heading"), status);

    // The details are ui-sdk's Collapsible, closed until asked for.
    const details = make("ai-card-details");
    const collapsible = make("ui-collapsible");
    const trigger = make("ui-collapsible-trigger");
    const button = document.createElement("button");
    button.type = "button";
    // The arrow is the button's own icon, so ui-sdk's stylesheet draws no second one.
    button.innerHTML = `<span></span>${arrow}`;
    trigger.append(button);
    const panel = make("ui-collapsible-panel");
    panel.setAttribute("hidden", "");
    panel.append(make("ai-card-details-text"));
    collapsible.append(trigger, panel);
    details.append(collapsible);

    el.replaceChildren(header, make("ai-card-text"), make("ai-card-facts"), make("ai-card-actions"), details);
  }

  const memory = remember(el, () => ({ facts: "", actions: "" }));

  const sync = () => {
    const state = instance.get();
    const { heading, status, text, facts, actions, details, strings: s } = state;
    own("ai-card-heading").textContent = heading;
    own("ai-card-status-label").textContent = status;
    const tone = toneWord(state);
    own("ai-card-tone").textContent = tone ? `, ${tone}` : "";
    own("ai-card-text").textContent = text;
    own("ai-card-details ui-collapsible-trigger button > span").textContent = s.details;
    own("ai-card-details-text").textContent = details;

    const factsKey = JSON.stringify(facts);
    if (factsKey !== memory.facts) {
      memory.facts = factsKey;
      own("ai-card-facts").replaceChildren(
        ...facts.map((fact) => {
          const row = make("ai-card-fact");
          const label = make("ai-card-fact-label");
          label.textContent = fact.label;
          const value = make("ai-card-fact-value");
          value.textContent = fact.value;
          row.append(label, value);
          return row;
        }),
      );
    }

    const actionsKey = JSON.stringify(actions);
    if (actionsKey === memory.actions) return;
    memory.actions = actionsKey;
    let primary = false;
    own("ai-card-actions").replaceChildren(
      ...actions.map((action) => {
        const main = Boolean(action.primary) && !primary;
        primary ||= main;
        const wrapper = make("ui-button");
        wrapper.dataset.value = action.value;
        wrapper.toggleAttribute("data-primary", main);
        wrapper.toggleAttribute("disabled", Boolean(action.disabled));
        needsPerson(wrapper, action.confirm ?? "");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = action.label;
        wrapper.append(button);
        wrapper.addEventListener("action", (event) => instance.api.act(action.value, { source: (event as CustomEvent<UiActionDetail>).detail.source }));
        return wrapper;
      }),
    );
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(card, {
  root: {
    tag: "ai-card",
    display: "block",
    events: { onAction: "cardaction" },
    api: ["act"],
    render: (el, instance) => render(el, instance),
  },
  header: { tag: "ai-card-header", display: "block" },
  heading: { tag: "ai-card-heading", display: "block" },
  status: { tag: "ai-card-status", display: "block" },
  "status-label": { tag: "ai-card-status-label", display: "contents" },
  tone: { tag: "ai-card-tone", display: "block" },
  text: { tag: "ai-card-text", display: "block" },
  facts: { tag: "ai-card-facts", display: "block" },
  fact: { tag: "ai-card-fact", display: "block" },
  "fact-label": { tag: "ai-card-fact-label", display: "block" },
  "fact-value": { tag: "ai-card-fact-value", display: "block" },
  actions: { tag: "ai-card-actions", display: "block" },
  details: { tag: "ai-card-details", display: "block" },
  "details-text": { tag: "ai-card-details-text", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiCardElement = parts.Root as unknown as { new (): AiCardElement; prototype: AiCardElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-card": AiCardElement;
  }
}
