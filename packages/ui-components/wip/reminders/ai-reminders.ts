import "@ui-sdk/web/button";
import "@ui-sdk/web/collapsible";
import "@ui-sdk/web/drawer";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../../src/agent.ts";
import { remember } from "../../src/memory.ts";
import { adoptStyles } from "../../src/styles.ts";
import { showTip, withTooltip } from "../../src/tooltip.ts";
import {
  reminders,
  type ReminderAction,
  type ReminderActionValue,
  type ReminderItem,
  type ReminderLink,
  type ReminderMessage,
  type ReminderSection,
  type ReminderSide,
  type ReminderStrings,
} from "./reminders.ts";
import styles from "./ai-reminders.css?inline";

export { defaultReminderStrings, reminders, reminderTone } from "./reminders.ts";
export type {
  ReminderAction,
  ReminderActionValue,
  ReminderItem,
  ReminderLink,
  ReminderMessage,
  ReminderSection,
  ReminderSide,
  ReminderStrings,
  ReminderTone,
  RemindersOptions,
} from "./reminders.ts";

type Press = { reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** What `reminderaction` carries in `event.detail`: which item, or null for a message's button, and which action. */
export type ReminderActionDetail = Press & { value: ReminderActionValue };

/** What `reminderask` carries in `event.detail`: the item's `id`. */
export type ReminderAskDetail = Press & { value: string };

/** What `collapsedchange` carries in `event.detail`: the `id`s of the folded sections. */
export type ReminderCollapsedDetail = Press & { value: string[] };

/** What `openchange` carries in `event.detail`. `reason` is the drawer's, like `trigger-press`, `escape-key` or `swipe`. */
export type ReminderOpenChangeDetail = { value: boolean; reason: string; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type RemindersEvents = {
  reminderaction: CustomEvent<ReminderActionDetail>;
  reminderask: CustomEvent<ReminderAskDetail>;
  collapsedchange: CustomEvent<ReminderCollapsedDetail>;
  openchange: CustomEvent<ReminderOpenChangeDetail>;
};

/** Every event `<ai-reminders>` takes listeners for: its own and the usual HTML ones. */
export interface RemindersElementEventMap extends HTMLElementEventMap, RemindersEvents {}

/**
 * `<ai-reminders>`: a button for an app's header, with a bubble counting what needs the person,
 * that opens a panel of the app's reminders in sections. The panel is ui-sdk's Drawer, from the
 * end side on a wide screen and the bottom on a phone. It's the `reminders` primitive
 * (`reminders.ts`) rendered as custom elements. See README.md beside this file.
 */
export interface AiRemindersElement extends HTMLElement {
  sections: ReminderSection[];
  needsYou: number;
  loading: boolean;
  setup: ReminderMessage | null | undefined;
  empty: ReminderMessage | null | undefined;
  footer: ReminderLink | null | undefined;
  askable: boolean;
  side: ReminderSide;
  strings: Partial<ReminderStrings> | undefined;
  /** Whether the panel is open. Setting it doesn't fire `openchange`. */
  open: boolean;
  api: {
    setOpen(open: boolean): boolean;
    /** Presses an item's action, or a message's with a null item. Returns false when nothing happened. */
    act(item: string | null, action: string): boolean;
    ask(item: string): boolean;
    setCollapsed(section: string, collapsed: boolean): boolean;
    getCollapsed(): string[];
  };
  // Its events are typed here, not in the global map: ui-sdk-style names like `openchange`
  // are shared between elements, with different details.
  addEventListener<K extends keyof RemindersElementEventMap>(
    type: K,
    listener: (this: AiRemindersElement, event: RemindersElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof RemindersElementEventMap>(
    type: K,
    listener: (this: AiRemindersElement, event: RemindersElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

const svg = (paths: string, attributes = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${attributes}>${paths}</svg>`;

const icons = {
  bell: svg('<path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>'),
  close: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', ' data-icon="chevron"'),
};

/** Addresses the footer link may go to. */
const safeHref = /^(?:https?:|mailto:|#|\/|\.{0,2}\/|[^:]*$)/i;

/** Narrow enough for a bottom sheet. Becomes ui-sdk's `matchesSheet()` once the package is on a ui-sdk that has it. */
const narrow = () => typeof matchMedia === "function" && matchMedia("(max-width: 40rem)").matches;

type Instance = ReturnType<typeof reminders>;
type Drawer = HTMLElement & { open: boolean };
type Collapsible = HTMLElement & { open: boolean };

const make = (name: string, attributes: Record<string, string> = {}) => {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

const setText = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

/** A ui-sdk Button with this label, which runs `press` with how it was pressed. */
function button(label: string, press: (source: ChangeSource) => void, options: { primary?: boolean; disabled?: boolean; confirm?: string; value?: string } = {}) {
  const wrapper = make("ui-button");
  if (options.value !== undefined) wrapper.dataset.value = options.value;
  wrapper.toggleAttribute("data-primary", Boolean(options.primary));
  wrapper.toggleAttribute("disabled", Boolean(options.disabled));
  needsPerson(wrapper, options.confirm ?? "");
  const inner = document.createElement("button");
  inner.type = "button";
  inner.textContent = label;
  wrapper.append(inner);
  wrapper.addEventListener("action", (event) => press((event as CustomEvent<UiActionDetail>).detail.source));
  return wrapper;
}

/** The buttons of one item or message, with only the first primary one shown solid. */
function actionButtons(actions: ReminderAction[], press: (action: string, source: ChangeSource) => void) {
  let primary = false;
  return actions.map((action) => {
    const main = Boolean(action.primary) && !primary;
    primary ||= main;
    return button(action.label, (source) => press(action.value, source), { primary: main, disabled: action.disabled, confirm: action.confirm, value: action.value });
  });
}

/** Builds one item's parts. Its words are filled in by `fillItem`. */
function buildItem(item: ReminderItem) {
  const part = make("ai-reminders-item", { value: item.id });
  part.append(make("ai-reminders-item-title"), make("ai-reminders-item-status"), make("ai-reminders-item-actions"));
  return part;
}

/** Keeps an item's words and buttons in line with its data, rebuilding the buttons only when they changed. */
function fillItem(part: HTMLElement, item: ReminderItem, askable: boolean, strings: ReminderStrings, instance: Instance) {
  const memory = remember(part, () => ({ actions: "" }));
  const title = part.querySelector(":scope > ai-reminders-item-title")!;
  const status = part.querySelector<HTMLElement>(":scope > ai-reminders-item-status")!;
  const actions = part.querySelector(":scope > ai-reminders-item-actions")!;
  setText(title, item.title);
  setText(status, item.status ?? "");
  status.hidden = !item.status;

  const lines = (item.lines ?? []).filter(Boolean);
  const texts = [...part.querySelectorAll(":scope > ai-reminders-item-text")];
  while (texts.length > lines.length) texts.pop()!.remove();
  while (texts.length < lines.length) {
    const text = make("ai-reminders-item-text");
    actions.before(text);
    texts.push(text);
  }
  lines.forEach((line, index) => setText(texts[index], line));

  const ask = askable && !item.noAsk;
  const key = JSON.stringify([item.actions, ask, strings.ask]);
  if (key === memory.actions) return;
  memory.actions = key;
  const buttons = actionButtons(item.actions ?? [], (action, source) => instance.api.act(item.id, action, { source }));
  if (ask) {
    const askButton = button(strings.ask, (source) => instance.api.ask(item.id, { source }), { value: "ask" });
    askButton.dataset.ask = "";
    buttons.push(askButton);
  }
  actions.replaceChildren(...buttons);
  (actions as HTMLElement).hidden = buttons.length === 0;
}

/** Builds one section: a heading that folds it, through ui-sdk's Collapsible, over its list of items. */
function buildSection(section: ReminderSection, instance: Instance) {
  const part = make("ai-reminders-section", { value: section.id });
  const collapsible = make("ui-collapsible") as Collapsible;
  const heading = make("ai-reminders-section-heading");
  const trigger = make("ui-collapsible-trigger");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.append(make("ai-reminders-section-label"), make("ai-reminders-section-count"));
  toggle.insertAdjacentHTML("beforeend", icons.chevron);
  trigger.append(toggle);
  heading.append(trigger);
  const panel = make("ui-collapsible-panel");
  panel.append(make("ai-reminders-items"));
  collapsible.append(heading, panel);
  collapsible.addEventListener("openchange", (event) => {
    const detail = (event as CustomEvent<{ value: boolean; source?: ChangeSource }>).detail;
    if (!instance.api.setCollapsed(section.id, !detail.value, { event, source: detail.source ?? "virtual" })) event.preventDefault();
  });
  part.append(collapsible);
  return part;
}

/** Builds the button and the drawer once, then keeps the count, the sections and the messages in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ message: "", footer: "" }));

  if (!el.querySelector(":scope > ui-drawer")) {
    const drawer = make("ui-drawer") as Drawer;
    const trigger = make("ui-drawer-trigger");
    const open = document.createElement("button");
    open.type = "button";
    open.insertAdjacentHTML("beforeend", icons.bell);
    open.append(make("ai-reminders-button-label"), make("ai-reminders-count"));
    trigger.append(open);

    const content = make("ui-drawer-content", { hidden: "" });
    const header = make("ai-reminders-header");
    const close = make("ui-drawer-close");
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.innerHTML = icons.close;
    close.append(closeButton);
    header.append(make("ui-drawer-title"), withTooltip(close));

    const body = make("ai-reminders-body");
    const message = make("ai-reminders-message");
    message.append(make("ai-reminders-message-heading"), make("ai-reminders-message-text"), make("ai-reminders-message-actions"));
    body.append(make("ai-reminders-status"), message);

    const footer = make("ai-reminders-footer");
    footer.append(document.createElement("a"));
    content.append(header, body, footer);
    drawer.append(trigger, make("ui-drawer-backdrop", { hidden: "" }), content);

    drawer.addEventListener("openchange", (event) => {
      const { value, reason } = (event as CustomEvent<{ value: boolean; reason: string; event?: Event }>).detail;
      if (value) placeDrawer(drawer, instance.get().side);
      if (!instance.api.setOpen(value, { reason, event, source: reason === "imperative" ? "virtual" : undefined })) event.preventDefault();
      // A controlled panel the app didn't open, or close, goes back after the drawer's handler.
      queueMicrotask(sync);
    });
    el.replaceChildren(drawer);
  }

  const drawer = el.querySelector<Drawer>(":scope > ui-drawer")!;
  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope ${name}`)!;

  const sync = () => {
    const state = instance.get();
    const { sections, needsYou, setup, empty, footer, askable, collapsed, strings: s } = state;

    setText(part("ai-reminders-button-label"), s.label);
    setText(part("ai-reminders-count"), needsYou > 99 ? "99+" : String(needsYou));
    part("ui-drawer-trigger > button").setAttribute("aria-label", needsYou > 0 ? `${s.label}, ${s.needsYou(needsYou)}` : s.label);
    setText(part("ui-drawer-title"), s.label);
    const closeButton = part("ui-drawer-close > button");
    if (closeButton.getAttribute("aria-label") !== s.close) {
      closeButton.setAttribute("aria-label", s.close);
      showTip(closeButton);
    }
    setText(part("ai-reminders-status"), state.loading ? s.loading : "");

    const shownMessage = setup ?? empty ?? { text: s.empty };
    const messageKey = JSON.stringify(shownMessage);
    if (messageKey !== memory.message) {
      memory.message = messageKey;
      const heading = part("ai-reminders-message-heading");
      setText(heading, shownMessage.heading ?? "");
      heading.hidden = !shownMessage.heading;
      setText(part("ai-reminders-message-text"), shownMessage.text ?? "");
      part("ai-reminders-message-actions").replaceChildren(...actionButtons(shownMessage.actions ?? [], (action, source) => instance.api.act(null, action, { source })));
    }

    // Sections and items are kept by id, so an update changes them in place and focus stays where it was.
    const body = part("ai-reminders-body");
    const existing = new Map([...body.querySelectorAll<HTMLElement>(":scope > ai-reminders-section")].map((section) => [section.getAttribute("value")!, section]));
    let after: Element = part("ai-reminders-message");
    for (const section of sections) {
      let sectionPart = existing.get(section.id);
      existing.delete(section.id);
      if (!sectionPart) sectionPart = buildSection(section, instance);
      if (after.nextElementSibling !== sectionPart) after.after(sectionPart);
      after = sectionPart;

      setText(sectionPart.querySelector("ai-reminders-section-label")!, section.heading);
      setText(sectionPart.querySelector("ai-reminders-section-count")!, String(section.items.length));
      const collapsible = sectionPart.querySelector<Collapsible>(":scope > ui-collapsible")!;
      const open = !collapsed.includes(section.id);
      if (collapsible.open !== open) collapsible.open = open;

      const list = sectionPart.querySelector("ai-reminders-items")!;
      const items = new Map([...list.querySelectorAll<HTMLElement>(":scope > ai-reminders-item")].map((item) => [item.getAttribute("value")!, item]));
      let previous: Element | null = null;
      for (const item of section.items) {
        let itemPart = items.get(item.id);
        items.delete(item.id);
        if (!itemPart) itemPart = buildItem(item);
        const target: Element | null = previous ? previous.nextElementSibling : list.firstElementChild;
        if (target !== itemPart) (previous ? previous.after(itemPart) : list.prepend(itemPart));
        fillItem(itemPart, item, askable, s, instance);
        previous = itemPart;
      }
      for (const gone of items.values()) gone.remove();
    }
    for (const gone of existing.values()) gone.remove();

    const footerKey = JSON.stringify([footer, s.newTab]);
    if (footerKey !== memory.footer) {
      memory.footer = footerKey;
      const link = part<HTMLAnchorElement>("ai-reminders-footer > a");
      const href = footer && safeHref.test(footer.href.trim()) ? footer.href.trim() : "";
      setText(link, footer?.label ?? "");
      if (href) link.href = href;
      else link.removeAttribute("href");
      if (footer?.newTab) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-label", `${footer.label} ${s.newTab}`);
      } else {
        link.removeAttribute("target");
        link.removeAttribute("rel");
        link.removeAttribute("aria-label");
      }
    }

    if (state.open && !drawer.open) placeDrawer(drawer, state.side);
    if (drawer.open !== state.open) drawer.open = state.open;
  };

  sync();
  return instance.subscribe(sync);
}

/** Picks the drawer's side as it opens: the end side beside the page, or a bottom sheet on a narrow screen. */
function placeDrawer(drawer: HTMLElement, side: ReminderSide) {
  const bottom = side === "bottom" || (side === "auto" && narrow());
  drawer.setAttribute("side", bottom ? "bottom" : "end");
  // Beside the page, the page stays usable, so people can chat with the panel open.
  if (bottom) drawer.removeAttribute("modal-above");
  else drawer.setAttribute("modal-above", "content");
}

const parts = createParts(reminders, {
  root: {
    tag: "ai-reminders",
    display: "contents",
    events: { onAction: "reminderaction", onAsk: "reminderask", onCollapsedChange: "collapsedchange" },
    state: {
      open: { get: (api) => api.getOpen(), set: (api, value) => api.setOpen(value === true) },
    },
    api: ["setOpen", "act", "ask", "setCollapsed", "getCollapsed"],
    render: (el, instance) => render(el, instance),
  },
  "button-label": { tag: "ai-reminders-button-label", display: "contents" },
  count: { tag: "ai-reminders-count", display: "block" },
  header: { tag: "ai-reminders-header", display: "block" },
  body: { tag: "ai-reminders-body", display: "block" },
  status: { tag: "ai-reminders-status", display: "block" },
  message: { tag: "ai-reminders-message", display: "block" },
  "message-heading": { tag: "ai-reminders-message-heading", display: "block" },
  "message-text": { tag: "ai-reminders-message-text", display: "block" },
  "message-actions": { tag: "ai-reminders-message-actions", display: "block" },
  section: { tag: "ai-reminders-section", display: "block" },
  "section-heading": { tag: "ai-reminders-section-heading", display: "block" },
  "section-label": { tag: "ai-reminders-section-label", display: "contents" },
  "section-count": { tag: "ai-reminders-section-count", display: "block" },
  items: { tag: "ai-reminders-items", display: "block" },
  item: { tag: "ai-reminders-item", display: "block" },
  "item-title": { tag: "ai-reminders-item-title", display: "block" },
  "item-status": { tag: "ai-reminders-item-status", display: "block" },
  "item-text": { tag: "ai-reminders-item-text", display: "block" },
  "item-actions": { tag: "ai-reminders-item-actions", display: "block" },
  footer: { tag: "ai-reminders-footer", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiRemindersElement = parts.Root as unknown as { new (): AiRemindersElement; prototype: AiRemindersElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-reminders": AiRemindersElement;
  }
}
