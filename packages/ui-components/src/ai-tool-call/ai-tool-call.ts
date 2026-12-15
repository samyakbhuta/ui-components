import "@ui-sdk/web/collapsible";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/web";
import { adoptStyles } from "../styles.ts";
import { sectionsOf, summaryOf, toolCall, type ToolCallOpenReason, type ToolCallStatus, type ToolCallStatusReason, type ToolCallStrings } from "./tool-call.ts";
import styles from "./ai-tool-call.css?inline";

export { defaultToolCallStrings, toolCall } from "./tool-call.ts";
export type { ToolCallOpenReason, ToolCallOptions, ToolCallStatus, ToolCallStatusReason, ToolCallStrings } from "./tool-call.ts";

/** What `statuschange` carries in `event.detail`. */
export type ToolCallStatusChangeDetail = { value: ToolCallStatus; reason: ToolCallStatusReason; source: ChangeSource };

/** What `openchange` carries in `event.detail`. */
export type ToolCallOpenChangeDetail = { value: boolean; reason: ToolCallOpenReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type ToolCallEvents = {
  statuschange: CustomEvent<ToolCallStatusChangeDetail>;
  openchange: CustomEvent<ToolCallOpenChangeDetail>;
};

/** Every event `<ai-tool-call>` takes listeners for: its own and the usual HTML ones. */
export interface ToolCallElementEventMap extends HTMLElementEventMap, ToolCallEvents {}

/**
 * `<ai-tool-call>`: one step an AI agent takes, like searching the web or running code. Shows
 * whether it's running, done or failed, and opens to show what went in and what came back.
 * It's ui-sdk's `tool-call` primitive (`tool-call.ts`) rendered as custom elements, with the
 * details in ui-sdk's Collapsible. See README.md beside this file.
 */
export interface AiToolCallElement extends HTMLElement {
  /** The tool's name, like `search_web`. Reads back undefined when unset. */
  name: string | undefined;
  /** The summary while it runs, like "Searching the web…". */
  label: string | undefined;
  /** The summary once it's done, like "Searched 4 sites". */
  summary: string | undefined;
  /** "running" (the default), "done" or "error". Setting it doesn't fire `statuschange`. */
  status: ToolCallStatus;
  /** What the tool was called with. Objects show as JSON. */
  input: unknown;
  /** What the tool returned, shown once it's done. Text written inside the element is the starting output. */
  output: unknown;
  /** Why it failed, shown when `status` is "error". */
  error: string;
  strings: Partial<ToolCallStrings> | undefined;
  /** Whether the input and result are showing. Setting it doesn't fire `openchange`. */
  open: boolean;
  api: {
    /** Marks the call as done, with what it returned. */
    done(output?: unknown): boolean;
    /** Marks the call as failed, with why. */
    fail(error?: string): boolean;
    /** Opens or closes the details, as the summary does. Returns false when it was cancelled. */
    setOpen(open: boolean): boolean;
  };
  // Its events are typed here, not in the global map: ui-sdk-style names like `openchange`
  // are shared between elements, with different details.
  addEventListener<K extends keyof ToolCallElementEventMap>(
    type: K,
    listener: (this: AiToolCallElement, event: ToolCallElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ToolCallElementEventMap>(
    type: K,
    listener: (this: AiToolCallElement, event: ToolCallElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const icons: Record<ToolCallStatus, string> = {
  running: "",
  done: icon('<path d="m5 12 5 5L20 7"/>'),
  error: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

type Instance = ReturnType<typeof toolCall>;

const tag = (name: string, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

/** Builds the summary and the details once, then keeps them in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > [data-part='details']")) {
    // Text written inside is the starting result.
    const written = (el.textContent ?? "").trim();
    const summary = tag("span", "summary");
    summary.append(tag("span", "icon"), tag("span", "label"));

    // With something to show, the summary is the trigger of ui-sdk's Collapsible, and the input
    // and result its panel.
    const details = tag("ui-collapsible", "details");
    const trigger = document.createElement("ui-collapsible-trigger");
    const toggle = tag("button", "toggle") as HTMLButtonElement;
    toggle.type = "button";
    // The disclosure arrow is the button's own icon, so ui-sdk's stylesheet draws no second one.
    toggle.innerHTML = '<svg data-part="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
    trigger.append(toggle);
    const panel = tag("ui-collapsible-panel", "panel");
    // Closed, the input and result stay findable with the browser's find in page, which opens them.
    panel.setAttribute("hidden-until-found", "");
    panel.setAttribute("hidden", "until-found");
    details.append(trigger, panel);
    details.addEventListener("openchange", (event) => {
      const { value, reason, source } = (event as CustomEvent<{ value: boolean; reason: ToolCallOpenReason; source: ChangeSource }>).detail;
      if (!instance.api.setOpen(value, { reason, source })) event.preventDefault();
    });

    el.replaceChildren(summary, details);
    if (written && instance.api.getOutput() === undefined) instance.api.setOutput(written);
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;

  const sync = () => {
    const state = instance.get();
    const { status, open } = state;
    const summary = part("summary");
    part("icon").innerHTML = icons[status];
    const label = part("label");
    label.textContent = summaryOf(state);
    label.toggleAttribute("data-shimmer", status === "running");

    // The summary opens the details when there's something to show, and is plain text when there isn't.
    const sections = sectionsOf(state);
    const details = part<HTMLElement & { open: boolean }>("details");
    const toggle = part("toggle");
    details.hidden = sections.length === 0;
    if (sections.length) {
      if (summary.parentElement !== toggle) toggle.prepend(summary);
    } else if (summary.parentElement !== el) {
      el.prepend(summary);
    }

    // Boxes come and go one by one, and the ones staying are never moved, so focus inside one
    // stays put as the call updates. Their text changes in place.
    const panel = part("panel");
    const wanted = new Set(sections.map((section) => section.part));
    for (const pre of panel.querySelectorAll<HTMLElement>(":scope > pre")) {
      if (wanted.has(pre.dataset.part as "input")) continue;
      pre.previousElementSibling?.remove();
      pre.remove();
    }
    sections.forEach((section, index) => {
      let pre = panel.querySelector<HTMLElement>(`:scope > pre[data-part='${section.part}']`);
      if (!pre) {
        const heading = tag("div", "section-label");
        pre = tag("pre", section.part);
        // A long result scrolls, so it has to be reachable from the keyboard.
        pre.tabIndex = 0;
        const later = sections.slice(index + 1).map((next) => panel.querySelector(`:scope > pre[data-part='${next.part}']`)).find(Boolean);
        panel.insertBefore(heading, later?.previousElementSibling ?? null);
        panel.insertBefore(pre, later?.previousElementSibling ?? null);
      }
      const heading = pre.previousElementSibling as HTMLElement;
      if (heading.textContent !== section.title) heading.textContent = section.title;
      pre.setAttribute("aria-label", section.title);
      // Always text, never HTML, so a tool's result can't run script on the page.
      if (pre.textContent !== section.text) pre.textContent = section.text;
    });
    const shouldOpen = open && sections.length > 0;
    if (details.open !== shouldOpen) details.open = shouldOpen;
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(toolCall, {
  root: {
    tag: "ai-tool-call",
    display: "block",
    state: {
      status: { get: (api) => api.getStatus(), set: (api, value) => api.setStatus(value) },
      output: { get: (api) => api.getOutput(), set: (api, value) => api.setOutput(value) },
      error: { get: (api) => api.getError(), set: (api, value) => api.setError(value) },
      open: { get: (api) => api.getOpen(), set: (api, value) => api.setOpen(value !== false) },
    },
    api: ["done", "fail", "setOpen"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiToolCallElement = parts.Root as unknown as { new (): AiToolCallElement; prototype: AiToolCallElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-tool-call": AiToolCallElement;
  }
}
