import "@ui-sdk/web/alert-dialog";
import "@ui-sdk/web/button";
import "@ui-sdk/web/menu";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { createConfirm } from "@ui-sdk/web/alert-dialog";
import { needsPerson } from "../agent.ts";
import { remember } from "../memory.ts";
import { afterMenuCloses, renameField } from "../rename-field.ts";
import { adoptStyles } from "../styles.ts";
import { showTip, tooltipMarkup } from "../tooltip.ts";
import {
  artifactList,
  artifactRows,
  type ArtifactListAction,
  type ArtifactListDeleteReason,
  type ArtifactListPage,
  type ArtifactListRenameReason,
  type ArtifactListRow,
  type ArtifactListStrings,
} from "./artifact-list.ts";
import styles from "./ai-artifact-list.css?inline";

export { artifactList, defaultArtifactListStrings } from "./artifact-list.ts";
export type {
  ArtifactListAction,
  ArtifactListDeleteReason,
  ArtifactListOptions,
  ArtifactListPage,
  ArtifactListRenameReason,
  ArtifactListStrings,
} from "./artifact-list.ts";

/** What `pageselect` carries in `event.detail`: the page's `id`. */
export type ArtifactSelectDetail = { value: string; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** What `pagerename` carries in `event.detail`: the page's `id` and its new `title`. */
export type ArtifactRenameDetail = { value: { id: string; title: string }; reason: ArtifactListRenameReason; source: ChangeSource; event?: Event };

/** What `pagedelete` carries in `event.detail`: the page's `id`. */
export type ArtifactDeleteDetail = { value: string; reason: ArtifactListDeleteReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type ArtifactListEvents = {
  pageselect: CustomEvent<ArtifactSelectDetail>;
  /** A new name is about to be saved. Cancelable. */
  pagerename: CustomEvent<ArtifactRenameDetail>;
  /** Delete was confirmed. Cancelable. */
  pagedelete: CustomEvent<ArtifactDeleteDetail>;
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
  /** What each page's options menu offers, from "rename" and "delete". There's no menu by default. */
  actions: ArtifactListAction[] | string | undefined;
  /** Writes when a page last changed, in place of "Today, 9:30 am" or "20 Dec". An empty string shows nothing. */
  formatTime: ((time: Date, page: ArtifactListPage) => string) | undefined;
  strings: Partial<ArtifactListStrings> | undefined;
  api: {
    /** Opens a page, as a press does. Returns false when there's none, or a listener cancelled it. */
    select(id: string): boolean;
    /** Saves a page's new name. Returns false when nothing changed or a listener cancelled it. */
    rename(id: string, title: string): boolean;
    /** Deletes a page without asking, and says so. Returns false when there's none, or a listener cancelled it. */
    remove(id: string): boolean;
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

const setText = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

const optionsIcon =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

const markup = `
  <ai-artifact-list-heading></ai-artifact-list-heading>
  <ai-artifact-list-items></ai-artifact-list-items>
  <ui-alert-dialog>
    <ui-alert-dialog-backdrop hidden></ui-alert-dialog-backdrop>
    <ui-alert-dialog-content hidden>
      <ui-alert-dialog-title></ui-alert-dialog-title>
      <ui-alert-dialog-description></ui-alert-dialog-description>
      <ai-artifact-list-delete-actions>
        <ui-alert-dialog-close><button type="button"></button></ui-alert-dialog-close>
        <ui-alert-dialog-close value="confirm"><button type="button"></button></ui-alert-dialog-close>
      </ai-artifact-list-delete-actions>
    </ui-alert-dialog-content>
  </ui-alert-dialog>`;

let times = 0;

/** Keeps a row for each page by id, so new data changes a row in place and focus stays on it. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ rows: new Map<string, HTMLElement>(), renaming: false, asking: null as ArtifactListRow | null, confirm: createConfirm() }));
  const part = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(`:scope > ${selector}`)!;
  const openButton = (id: string | undefined) => memory.rows.get(id ?? "")?.querySelector<HTMLElement>(":scope > ui-button > button");

  if (!el.querySelector(":scope > ai-artifact-list-heading")) {
    el.innerHTML = markup;
    part<HTMLElement & { controller?: unknown }>("ui-alert-dialog").controller = memory.confirm.controller;
  }

  const startRename = (id: string, menu: HTMLElement) =>
    afterMenuCloses(menu, () => {
      const page = instance.get().pages.find((other) => other.id === id);
      const button = openButton(id);
      if (!page || !button || memory.renaming) return;
      memory.renaming = true;
      renameField(button.parentElement!, page.title, instance.get().strings.renameLabel, (title, why, source) => {
        memory.renaming = false;
        if (title !== null) instance.api.rename(id, title, { why, source });
        sync();
        // Leaving the field already put focus somewhere else.
        if (why !== "blur") openButton(id)?.focus();
      });
    });

  /** Asks the person first, then deletes and moves focus to a neighbouring page. */
  const askToDelete = async (id: string, source?: ChangeSource) => {
    const page = artifactRows(instance.get()).find((other) => other.id === id);
    if (!page) return;
    memory.asking = page;
    sync();
    if (!(await memory.confirm())) return;
    const ids = instance.get().pages.map((other) => other.id);
    const index = ids.indexOf(id);
    if (!instance.api.remove(id, { why: "confirm-press", source })) return;
    openButton(ids[index + 1] ?? ids[index - 1])?.focus();
  };

  const makeRow = (id: string) => {
    const row = make("ai-artifact-list-item", id);
    const open = make("ui-button");
    open.innerHTML = `<button type="button"><ai-artifact-list-title></ai-artifact-list-title><ai-artifact-list-time id="ai-artifact-list-time-${++times}"></ai-artifact-list-time></button>`;
    open.addEventListener("action", (event) => {
      const { source } = (event as CustomEvent<UiActionDetail>).detail;
      instance.api.select(id, { source });
    });
    row.append(open);
    return row;
  };

  const makeMenu = (id: string, actions: ArtifactListAction[]) => {
    const menu = make("ui-menu");
    // A sheet on small touch screens, where a popup beside a row is hard to reach.
    menu.setAttribute("presentation", "auto");
    menu.innerHTML = `
      ${tooltipMarkup(`<ui-menu-trigger><button type="button">${optionsIcon}</button></ui-menu-trigger>`)}
      <ui-menu-content hidden>${actions.map((action) => `<ui-menu-item value="${action}"></ui-menu-item>`).join("")}</ui-menu-content>`;
    menu.addEventListener("action", (event) => {
      const { value, source } = (event as CustomEvent<{ value: ArtifactListAction; source?: ChangeSource }>).detail;
      if (value === "rename") startRename(id, menu);
      else if (value === "delete") void askToDelete(id, source);
    });
    return menu;
  };

  const syncRow = (row: HTMLElement, page: ArtifactListRow, current: boolean, actions: ArtifactListAction[], s: ArtifactListStrings) => {
    const button = row.querySelector<HTMLElement>(":scope > ui-button > button")!;
    const time = button.querySelector<HTMLElement>("ai-artifact-list-time")!;
    setText(button.querySelector("ai-artifact-list-title")!, page.title);
    setText(time, page.time);
    time.hidden = !page.time;
    button.title = page.title;
    button.setAttribute("aria-label", s.open(page.name));
    // The time is read after the name, unless the name already has it.
    if (page.time && page.name === page.title) button.setAttribute("aria-describedby", time.id);
    else button.removeAttribute("aria-describedby");
    if (current) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");

    if (row.dataset.actions !== actions.join(" ")) {
      row.dataset.actions = actions.join(" ");
      row.querySelector(":scope > ui-menu")?.remove();
      if (actions.length) row.append(makeMenu(page.id, actions));
    }
    if (!actions.length) return;
    const options = row.querySelector("ui-menu-trigger > button")!;
    if (options.getAttribute("aria-label") !== s.options(page.name)) {
      options.setAttribute("aria-label", s.options(page.name));
      showTip(options);
    }
    for (const action of actions) setText(row.querySelector(`ui-menu-item[value="${action}"]`)!, s[action]);
  };

  const sync = () => {
    const state = instance.get();
    const { selected, actions, strings: s } = state;
    setText(part("ai-artifact-list-heading"), s.heading);

    const dialog = part("ui-alert-dialog");
    const { asking } = memory;
    const confirm = dialog.querySelector<HTMLElement>("ui-alert-dialog-close[value]")!;
    setText(dialog.querySelector("ui-alert-dialog-title")!, asking ? s.deleteTitle(asking.title) : s.deletePage);
    setText(dialog.querySelector("ui-alert-dialog-description")!, [asking?.time && s.deleteChanged(asking.time), s.deleteDescription].filter(Boolean).join(" "));
    setText(dialog.querySelector("ui-alert-dialog-close:not([value]) > button")!, s.cancel);
    setText(confirm.querySelector("button")!, s.confirmDelete);
    // An agent can't delete on its own: the bridge asks the person first.
    needsPerson(confirm, s.deleteConfirm(asking?.name ?? ""));

    // Moving the row being renamed would end the rename, so new pages wait for it.
    if (memory.renaming) return;
    const list = part("ai-artifact-list-items");
    const focused = document.activeElement;
    const rows = artifactRows(state).map((page) => {
      const row = memory.rows.get(page.id) ?? makeRow(page.id);
      memory.rows.set(page.id, row);
      syncRow(row, page, page.id === selected, actions, s);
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
    events: { onSelect: "pageselect", onRename: "pagerename", onDelete: "pagedelete" },
    api: ["select", "rename", "remove"],
    render: (el, instance) => render(el, instance),
  },
  heading: { tag: "ai-artifact-list-heading", display: "block" },
  items: { tag: "ai-artifact-list-items", display: "block" },
  item: { tag: "ai-artifact-list-item", display: "block" },
  title: { tag: "ai-artifact-list-title", display: "block" },
  time: { tag: "ai-artifact-list-time", display: "block" },
  "delete-actions": { tag: "ai-artifact-list-delete-actions", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiArtifactListElement = parts.Root as unknown as { new (): AiArtifactListElement; prototype: AiArtifactListElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-artifact-list": AiArtifactListElement;
  }
}
