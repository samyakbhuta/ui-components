import "@ui-sdk/web/button";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { artifactList, type ArtifactListPage, type ArtifactListStrings } from "./artifact-list.ts";
import styles from "./ai-artifact-list.css?inline";

export { artifactList, defaultArtifactListStrings } from "./artifact-list.ts";
export type { ArtifactListOptions, ArtifactListPage, ArtifactListStrings } from "./artifact-list.ts";

/** What `pageselect` carries in `event.detail`: the page's `id`. */
export type ArtifactSelectDetail = { value: string; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type ArtifactListEvents = {
  pageselect: CustomEvent<ArtifactSelectDetail>;
};

/** Every event `<ai-artifact-list>` takes listeners for: its own and the usual HTML ones. */
export interface ArtifactListElementEventMap extends HTMLElementEventMap, ArtifactListEvents {}

/**
 * `<ai-artifact-list>`: the pages the AI made, for a sidebar, under the saved chats. It's the
 * `artifact-list` primitive (`artifact-list.ts`) rendered as custom elements. See README.md beside
 * this file.
 */
export interface AiArtifactListElement extends HTMLElement {
  /** The pages to list. It's hidden while there are none. */
  pages: ArtifactListPage[] | undefined;
  /** The id of the page that's open. */
  selected: string | null | undefined;
  strings: Partial<ArtifactListStrings> | undefined;
  api: {
    /** Opens a page, as a press does. Returns false when there's none, or a listener cancelled it. */
    select(id: string): boolean;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof ArtifactListElementEventMap>(
    type: K,
    listener: (this: AiArtifactListElement, event: ArtifactListElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ArtifactListElementEventMap>(
    type: K,
    listener: (this: AiArtifactListElement, event: ArtifactListElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof artifactList>;

const make = (name: string, value?: string) => {
  const element = document.createElement(name);
  if (value !== undefined) element.setAttribute("value", value);
  return element;
};

/** Keeps a row for each page by id, so new data changes a row in place and focus stays on it. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ rows: new Map<string, HTMLElement>() }));
  if (!el.querySelector(":scope > ai-artifact-list-heading")) el.replaceChildren(make("ai-artifact-list-heading"), make("ai-artifact-list-items"));

  const sync = () => {
    const { pages, selected, strings: s } = instance.get();
    el.querySelector(":scope > ai-artifact-list-heading")!.textContent = s.heading;
    const list = el.querySelector(":scope > ai-artifact-list-items")!;
    const focused = document.activeElement;
    const rows = pages.map((page) => {
      let row = memory.rows.get(page.id);
      if (!row) {
        row = make("ai-artifact-list-item", page.id);
        const open = make("ui-button");
        open.innerHTML = `<button type="button"></button>`;
        open.addEventListener("action", (event) => {
          const { source } = (event as CustomEvent<UiActionDetail>).detail;
          instance.api.select(page.id, { source });
        });
        row.append(open);
        memory.rows.set(page.id, row);
      }
      const button = row.querySelector("button")!;
      const title = page.title.trim() || s.untitled;
      if (button.textContent !== title) button.textContent = title;
      button.title = title;
      button.setAttribute("aria-label", s.open(title));
      if (page.id === selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
      return row;
    });
    for (const [id, row] of memory.rows) {
      if (rows.includes(row)) continue;
      memory.rows.delete(id);
      row.remove();
    }
    rows.forEach((row, index) => {
      if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
    });
    // Moving a row to the top drops its focus.
    if (focused instanceof HTMLElement && focused !== document.activeElement && list.contains(focused)) focused.focus({ preventScroll: true });
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(artifactList, {
  root: {
    tag: "ai-artifact-list",
    display: "block",
    events: { onSelect: "pageselect" },
    api: ["select"],
    render: (el, instance) => render(el, instance),
  },
  heading: { tag: "ai-artifact-list-heading", display: "block" },
  items: { tag: "ai-artifact-list-items", display: "block" },
  item: { tag: "ai-artifact-list-item", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiArtifactListElement = parts.Root as unknown as { new (): AiArtifactListElement; prototype: AiArtifactListElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-artifact-list": AiArtifactListElement;
  }
}
