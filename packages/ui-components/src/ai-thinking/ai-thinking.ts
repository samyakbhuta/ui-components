import "@ui-sdk/web/collapsible";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/web";
import { adoptStyles } from "../styles.ts";
import { elapsedOf, summaryOf, thinking, type ThinkingOpenReason, type ThinkingStatus, type ThinkingStatusReason, type ThinkingStrings } from "./thinking.ts";
import styles from "./ai-thinking.css?inline";

export { defaultThinkingStrings, thinking } from "./thinking.ts";
export type { ThinkingOpenReason, ThinkingOptions, ThinkingStatus, ThinkingStatusReason, ThinkingStrings } from "./thinking.ts";

/** What `statuschange` carries in `event.detail`. */
export type ThinkingStatusChangeDetail = { value: ThinkingStatus; reason: ThinkingStatusReason; source: ChangeSource };

/** What `openchange` carries in `event.detail`. */
export type ThinkingOpenChangeDetail = { value: boolean; reason: ThinkingOpenReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type ThinkingEvents = {
  statuschange: CustomEvent<ThinkingStatusChangeDetail>;
  openchange: CustomEvent<ThinkingOpenChangeDetail>;
};

/** Every event `<ai-thinking>` takes listeners for: its own and the usual HTML ones. */
export interface ThinkingElementEventMap extends HTMLElementEventMap, ThinkingEvents {}

/**
 * `<ai-thinking>`: shows that an AI is working, with shimmering text, an optional timer and
 * optional reasoning that opens from the summary. It's ui-sdk's `thinking` primitive
 * (`thinking.ts`) rendered as custom elements, with the reasoning in ui-sdk's Collapsible.
 * See README.md beside this file.
 */
export interface AiThinkingElement extends HTMLElement {
  /** "thinking" (the default) or "done". Setting it doesn't fire `statuschange`. */
  status: ThinkingStatus;
  /** The text while thinking, like "Searching files…". Reads back undefined when unset. */
  label: string | undefined;
  timer: boolean;
  /** Seconds to show in a done summary instead of the time measured, for a saved conversation. */
  duration: number | null | undefined;
  /**
   * The model's reasoning, as text. Set it again as more streams in. Text written inside is the
   * starting reasoning. Reads back undefined when unset, like ui-sdk's options.
   */
  reasoning: string | undefined;
  strings: Partial<ThinkingStrings> | undefined;
  /** Whether the reasoning is open. Setting it doesn't fire `openchange`. */
  open: boolean;
  api: {
    /** Stops thinking: the shimmer stops and the summary stays. */
    done(): boolean;
    /** Starts thinking again, from zero. */
    restart(): boolean;
    /** Milliseconds spent thinking: so far, or in all once done. */
    getElapsed(): number;
    /** Opens or closes the reasoning, as its summary does. Returns false when it was cancelled. */
    setOpen(open: boolean): boolean;
  };
  // Its events are typed here, not in the global map: ui-sdk-style names like `openchange`
  // are shared between elements, with different details.
  addEventListener<K extends keyof ThinkingElementEventMap>(
    type: K,
    listener: (this: AiThinkingElement, event: ThinkingElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ThinkingElementEventMap>(
    type: K,
    listener: (this: AiThinkingElement, event: ThinkingElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof thinking>;

const tag = (name: string, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

/** Builds the summary and the reasoning once, then keeps them in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > [data-part='details']")) {
    // Text written inside is the starting reasoning.
    const written = (el.textContent ?? "").trim();
    // The summary: its words, and the time while it counts. It's hidden from screen readers so
    // it isn't read out every second.
    const summary = tag("span", "summary");
    const time = tag("span", "time");
    time.setAttribute("aria-hidden", "true");
    summary.append(tag("span", "label"), time);

    // With reasoning, the summary is the trigger of ui-sdk's Collapsible, and the reasoning its panel.
    const details = tag("ui-collapsible", "details");
    const trigger = document.createElement("ui-collapsible-trigger");
    const toggle = tag("button", "toggle") as HTMLButtonElement;
    toggle.type = "button";
    // The disclosure arrow is the button's own icon, so ui-sdk's stylesheet draws no second one.
    toggle.innerHTML = '<svg data-part="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
    trigger.append(toggle);
    const panel = tag("ui-collapsible-panel", "reasoning");
    // Closed, the reasoning stays findable with the browser's find in page, which opens it.
    panel.setAttribute("hidden-until-found", "");
    panel.setAttribute("hidden", "until-found");
    details.append(trigger, panel);
    details.addEventListener("openchange", (event) => {
      const { value, reason, source } = (event as CustomEvent<{ value: boolean; reason: ThinkingOpenReason; source: ChangeSource }>).detail;
      if (!instance.api.setOpen(value, { reason, source })) event.preventDefault();
    });

    el.replaceChildren(summary, details);
    if (written && !instance.get().reasoning) (el as AiThinkingElement).reasoning = written;
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;

  const sync = () => {
    const state = instance.get();
    const { status, timer, reasoning, open, strings: s } = state;
    const thinking = status === "thinking";
    const summary = part("summary");
    const label = part("label");
    label.textContent = summaryOf(state);
    label.toggleAttribute("data-shimmer", thinking);
    part("time").textContent = thinking && timer ? s.duration(Math.round(elapsedOf(state) / 1000)) : "";

    // The summary opens the reasoning when there is some, and is plain text when there isn't.
    const details = part<HTMLElement & { open: boolean }>("details");
    const toggle = part("toggle");
    details.hidden = !reasoning;
    if (reasoning) {
      if (summary.parentElement !== toggle) toggle.prepend(summary);
    } else if (summary.parentElement !== el) {
      el.prepend(summary);
    }
    const panel = part("reasoning");
    if (panel.textContent !== reasoning) panel.textContent = reasoning;
    if (details.open !== (open && Boolean(reasoning))) details.open = open && Boolean(reasoning);
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(thinking, {
  root: {
    tag: "ai-thinking",
    display: "block",
    state: {
      status: { get: (api) => api.getStatus(), set: (api, value) => api.setStatus(value) },
      open: { get: (api) => api.getOpen(), set: (api, value) => api.setOpen(value !== false) },
    },
    api: ["done", "restart", "getElapsed", "setOpen"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiThinkingElement = parts.Root as unknown as { new (): AiThinkingElement; prototype: AiThinkingElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-thinking": AiThinkingElement;
  }
}
