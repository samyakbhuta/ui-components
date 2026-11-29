import "@ui-sdk/web/button";
import "@ui-sdk/web/hover-card";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { safeUrl, siteOf, sources, type Source, type SourcesExpandedReason, type SourcesStrings } from "./sources.ts";
import styles from "./ai-sources.css?inline";

export { defaultSourcesStrings, safeUrl, siteOf, sources } from "./sources.ts";
export type { Source, SourcesExpandedReason, SourcesOptions, SourcesStrings } from "./sources.ts";

/** What `expandedchange` carries in `event.detail`. */
export type SourcesExpandedChangeDetail = { value: boolean; reason: SourcesExpandedReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type SourcesEvents = {
  /** The sources or the words changed, or it joined the page. It bubbles, so a surrounding `<ai-message>` links its citations again. */
  sourceschange: CustomEvent<null>;
  expandedchange: CustomEvent<SourcesExpandedChangeDetail>;
};

/** Every event `<ai-sources>` takes listeners for: its own and the usual HTML ones. */
export interface SourcesElementEventMap extends HTMLElementEventMap, SourcesEvents {}

/**
 * `<ai-sources>`: the numbered list of sources a reply drew on. Inside an `<ai-message>`, the
 * reply's `[1]` markers become links to these sources, with a preview on hover or focus.
 * It's ui-sdk's `sources` primitive (`sources.ts`) rendered as custom elements. See README.md
 * beside this file.
 */
export interface AiSourcesElement extends HTMLElement {
  /** `{ title, url, description?, site? }[]`. Reads back undefined when unset. */
  sources: Source[] | undefined;
  /** How many sources to show before "Show N more". Unset shows them all. */
  max: number | null | undefined;
  strings: Partial<SourcesStrings> | undefined;
  /** Whether the sources past `max` are showing. Setting it doesn't fire `expandedchange`. */
  expanded: boolean;
  api: {
    /** A citation marker for source `n`, counting from 1, or null when there's no source `n`. */
    citation(number: number): HTMLElement | null;
    /** The id of the shared preview card, which each citation names with `for`. */
    getCardId(): string;
    /** Shows or hides the sources past `max`, as Show more does. Returns false when it was cancelled. */
    setExpanded(expanded: boolean): boolean;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof SourcesElementEventMap>(
    type: K,
    listener: (this: AiSourcesElement, event: SourcesElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof SourcesElementEventMap>(
    type: K,
    listener: (this: AiSourcesElement, event: SourcesElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof sources>;

let count = 0;

const tag = (name: string, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

/** One source in the list: its number, its title (a link for web addresses) and its site. */
function item(source: Source, number: number, id: string) {
  const entry = tag("li", "source");
  entry.id = `${id}-${number}`;
  const marker = tag("span", "number");
  marker.setAttribute("aria-hidden", "true");
  marker.textContent = String(number);
  const url = safeUrl(source.url);
  const title = tag(url ? "a" : "span", "title");
  title.textContent = source.title;
  if (url && title instanceof HTMLAnchorElement) {
    title.href = url;
    title.target = "_blank";
    title.rel = "noopener noreferrer";
  }
  const site = tag("span", "site");
  site.textContent = siteOf(source);
  entry.append(marker, title, site);
  return entry;
}

/** Builds the list, Show more and the preview card once, then keeps them in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  // The card's id is what citations point at, so it's settled before anything is built, once.
  const memory = remember(el, () => ({ id: el.id || `ai-sources-${++count}`, list: "", citations: null as string | null }));
  const id = memory.id;
  instance.api.useId(id);
  if (!el.querySelector(":scope > [data-part='list']")) {
    const heading = tag("div", "heading");
    heading.id = `${id}-heading`;
    const list = tag("ol", "list");
    list.setAttribute("aria-labelledby", heading.id);

    const more = tag("ui-button", "more");
    const button = document.createElement("button");
    button.type = "button";
    more.append(button);
    more.addEventListener("action", (event) => {
      const expanded = !instance.get().expanded;
      if (!instance.api.setExpanded(expanded, { reason: "toggle-press", source: (event as CustomEvent<UiActionDetail>).detail.source })) return;
      // Opening moves focus to the first source that appeared; closing keeps it on the button.
      queueMicrotask(() => {
        const { max } = instance.get();
        const target = expanded ? el.querySelector<HTMLElement>(`[data-part='source']:nth-child(${(max ?? 0) + 1}) [data-part='title']`) : button;
        if (target instanceof HTMLSpanElement) target.tabIndex = -1;
        target?.focus();
      });
    });

    // One preview card, shared by every citation that points at these sources.
    const card = tag("ui-hover-card", "card");
    card.id = instance.api.getCardId();
    const content = tag("ui-hover-card-content", "preview");
    content.hidden = true;
    const site = tag("p", "preview-site");
    const title = tag("p", "preview-title");
    const description = tag("p", "preview-description");
    content.append(site, title, description);
    card.append(content);
    card.addEventListener("payloadchange", (event) => {
      const value = (event as CustomEvent<{ value?: { number: number; source: Source } }>).detail.value;
      if (!value) return;
      site.textContent = `${value.number} · ${siteOf(value.source)}`;
      title.textContent = value.source.title;
      description.textContent = value.source.description ?? "";
      description.hidden = !value.source.description;
    });

    el.replaceChildren(heading, list, more, card);
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope > [data-part='${name}']`)!;

  const sync = () => {
    const { sources: items, max, expanded, strings: s } = instance.get();
    part("heading").textContent = s.heading;

    const visible = max !== null && !expanded ? items.slice(0, max) : items;
    const key = JSON.stringify(visible);
    if (key !== memory.list) {
      memory.list = key;
      part("list").replaceChildren(...visible.map((source, index) => item(source, index + 1, id)));
    }

    const more = part("more");
    more.hidden = max === null || items.length <= max;
    const button = more.querySelector("button")!;
    button.textContent = expanded ? s.showFewer : s.showMore(max === null ? 0 : items.length - max);
    button.setAttribute("aria-expanded", String(expanded));

    // The citations depend on the sources and what they're called, so a surrounding message links
    // them again when either changes. (The words are compared by what they say: the state holds a
    // fresh copy of them on each change.)
    const citations = JSON.stringify(items.map((source, index) => [source, s.citationName(index + 1, source.title)]));
    if (citations !== memory.citations) {
      memory.citations = citations;
      el.dispatchEvent(new CustomEvent("sourceschange", { detail: null, bubbles: true, composed: true }));
    }
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(sources, {
  root: {
    tag: "ai-sources",
    display: "block",
    state: {
      expanded: { get: (api) => api.getExpanded(), set: (api, value) => api.setExpanded(value !== false) },
    },
    api: ["citation", "getCardId", "setExpanded"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiSourcesElement = parts.Root as unknown as { new (): AiSourcesElement; prototype: AiSourcesElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-sources": AiSourcesElement;
  }
}
