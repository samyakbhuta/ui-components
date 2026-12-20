import "@ui-sdk/web/button";
import "@ui-sdk/web/collapsible";
import "@ui-sdk/web/drawer";
import "../ai-card/ai-card.ts";
import { matchesSheet, type ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { showTip, withTooltip } from "../tooltip.ts";
import type { AiCardElement, CardAction, CardActionDetail } from "../ai-card/ai-card.ts";
import {
  reminders,
  type ReminderActionValue,
  type ReminderItem,
  type ReminderLink,
  type ReminderMessage,
  type ReminderNotice,
  type ReminderSection,
  type ReminderSide,
  type ReminderStrings,
} from "./reminders.ts";
import styles from "./ai-reminders.css?inline";

export { defaultReminderStrings, reminders } from "./reminders.ts";
export type {
  ReminderActionValue,
  ReminderItem,
  ReminderLink,
  ReminderMessage,
  ReminderNotice,
  ReminderNoticeTone,
  ReminderSection,
  ReminderSide,
  ReminderStrings,
  RemindersOptions,
} from "./reminders.ts";

type Press = { reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** What `reminderaction` carries in `event.detail`: which item, or null for a message's or the notice's button, and which action. */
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
  /** A line at the top of the panel, above the sections, with an optional button. */
  notice: ReminderNotice | null | undefined;
  footer: ReminderLink | null | undefined;
  askable: boolean;
  side: ReminderSide;
  strings: Partial<ReminderStrings> | undefined;
  /** Whether the panel is open. Setting it doesn't fire `openchange`. */
  open: boolean;
  api: {
    setOpen(open: boolean): boolean;
    /** Presses an item's action, or a message's or the notice's with a null item. Returns false when nothing happened. */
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
  bellOff: svg(
    '<path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M17 17H4a1 1 0 0 1-.74-1.67C4.59 13.96 6 12.5 6 8a6 6 0 0 1 .26-1.74"/><path d="M8.67 3.21A6 6 0 0 1 18 8c0 2.45.42 4 .98 5.13"/><path d="m2 2 20 20"/>',
    ' data-icon="bell-off"',
  ),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', ' data-icon="chevron"'),
};

/** Addresses the footer link may go to. */
const safeHref = /^(?:https?:|mailto:|#|\/|\.{0,2}\/|[^:]*$)/i;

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
function actionButtons(actions: CardAction[], press: (action: string, source: ChangeSource) => void) {
  let primary = false;
  return actions.map((action) => {
    const main = Boolean(action.primary) && !primary;
    primary ||= main;
    return button(action.label, (source) => press(action.value, source), { primary: main, disabled: action.disabled, confirm: action.confirm, value: action.value });
  });
}

/** Builds one item: a compact `<ai-card>`, whose presses become this element's `reminderaction`, and a place for "Ask about this". */
function buildItem(item: ReminderItem, instance: Instance) {
  const part = make("ai-reminders-item", { value: item.id });
  const card = make("ai-card", { compact: "" }) as AiCardElement;
  card.addEventListener("cardaction", (event) => {
    const { value, source } = event.detail as CardActionDetail;
    if (!instance.api.act(item.id, value, { event, source })) event.preventDefault();
  });
  part.append(card, make("ai-reminders-item-ask"));
  return part;
}

/** Keeps an item's card and its "Ask about this" in line with its data. The card keeps its own buttons where it can, so focus stays put. */
function fillItem(part: HTMLElement, item: ReminderItem, askable: boolean, strings: ReminderStrings, instance: Instance) {
  const memory = remember(part, () => ({ card: "", ask: "" }));
  const card = part.querySelector<AiCardElement>(":scope > ai-card")!;
  const key = JSON.stringify([item, strings.card]);
  if (key !== memory.card) {
    memory.card = key;
    card.heading = item.heading;
    card.status = item.status ?? "";
    card.tone = (item.tone ?? "neutral") as AiCardElement["tone"];
    card.text = item.text ?? "";
    card.facts = item.facts ?? [];
    card.actions = item.actions ?? [];
    card.details = item.details ?? "";
    card.strings = strings.card;
  }

  const ask = part.querySelector<HTMLElement>(":scope > ai-reminders-item-ask")!;
  const shown = askable && !item.noAsk;
  const askKey = JSON.stringify([shown, strings.ask, item.heading]);
  if (askKey === memory.ask) return;
  memory.ask = askKey;
  const askButton = shown ? button(strings.ask, (source) => instance.api.ask(item.id, { source }), { value: "ask" }) : null;
  // Every item has one, so its name says which.
  askButton?.querySelector("button")!.setAttribute("aria-label", `${strings.ask}: ${item.heading}`);
  ask.replaceChildren(...(askButton ? [askButton] : []));
  ask.hidden = !shown;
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
  const memory = remember(el, () => ({ message: "", notice: "", footer: "" }));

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

    const notice = make("ai-reminders-notice");
    notice.insertAdjacentHTML("beforeend", icons.bellOff);
    notice.append(make("ai-reminders-notice-text"), make("ai-reminders-notice-action"));

    const body = make("ai-reminders-body");
    const message = make("ai-reminders-message");
    message.append(make("ai-reminders-message-heading"), make("ai-reminders-message-text"), make("ai-reminders-message-actions"));
    body.append(make("ai-reminders-status"), message);

    const footer = make("ai-reminders-footer");
    footer.append(document.createElement("a"));
    content.append(make("ai-reminders-grip"), header, notice, body, footer);
    drawer.append(trigger, make("ui-drawer-backdrop", { hidden: "" }), content);

    drawer.addEventListener("openchange", (event) => {
      const { value, reason, event: cause } = (event as CustomEvent<{ value: boolean; reason: string; event?: Event }>).detail;
      if (value) placeDrawer(drawer, instance.get().side);
      if (!instance.api.setOpen(value, { reason, event: cause, source: cause ? undefined : "virtual" })) event.preventDefault();
      // A controlled panel the app didn't open, or close, goes back after the drawer's handler.
      queueMicrotask(sync);
    });
    el.replaceChildren(drawer);
  }

  const drawer = el.querySelector<Drawer>(":scope > ui-drawer")!;
  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope ${name}`)!;

  const sync = () => {
    const state = instance.get();
    const { sections, needsYou, setup, empty, notice, footer, askable, collapsed, strings: s } = state;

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

    const noticeKey = JSON.stringify(notice);
    if (noticeKey !== memory.notice) {
      memory.notice = noticeKey;
      setText(part("ai-reminders-notice-text"), notice?.text ?? "");
      // Never solid: it sits above the cards and shouldn't outweigh their main buttons.
      const action = notice?.action ? { ...notice.action, primary: false } : null;
      part("ai-reminders-notice-action").replaceChildren(...actionButtons(action ? [action] : [], (value, source) => instance.api.act(null, value, { source })));
    }

    // Sections and items are kept by id, so an update changes them in place and focus stays where it was.
    const body = part("ai-reminders-body");
    const existing = new Map([...body.querySelectorAll<HTMLElement>(":scope > ai-reminders-section")].map((section) => [section.getAttribute("value")!, section]));
    // Moving an element drops its focus, and a card's new buttons replace the pressed one, so
    // focus goes back to the same item: the same button if it's still there, else its first.
    const focused = document.activeElement instanceof HTMLElement && body.contains(document.activeElement) ? document.activeElement : null;
    const focusedItem = focused?.closest("ai-reminders-item")?.getAttribute("value") ?? null;
    // Kept across sections too, so an item that moves, like one just paused, keeps focus.
    const allItems = new Map([...body.querySelectorAll<HTMLElement>("ai-reminders-item")].map((item) => [item.getAttribute("value")!, item]));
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
      let previous: Element | null = null;
      for (const item of section.items) {
        let itemPart = allItems.get(item.id);
        allItems.delete(item.id);
        if (!itemPart) itemPart = buildItem(item, instance);
        const target: Element | null = previous ? previous.nextElementSibling : list.firstElementChild;
        if (target !== itemPart) (previous ? previous.after(itemPart) : list.prepend(itemPart));
        fillItem(itemPart, item, askable, s, instance);
        previous = itemPart;
      }
    }
    for (const gone of allItems.values()) gone.remove();
    for (const gone of existing.values()) gone.remove();
    if (focused && focusedItem !== null) {
      queueMicrotask(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const item = [...body.querySelectorAll<HTMLElement>("ai-reminders-item")].find((entry) => entry.getAttribute("value") === focusedItem);
        const target = focused.isConnected && item?.contains(focused) ? focused : item?.querySelector<HTMLElement>("button:not([disabled])");
        target?.focus({ preventScroll: true });
      });
    }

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

/** Picks the drawer's side as it opens: a bottom sheet where ui-sdk's `presentation="auto"` popups show one, else the end side beside the page. */
function placeDrawer(drawer: HTMLElement, side: ReminderSide) {
  const bottom = side === "bottom" || (side === "auto" && matchesSheet());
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
  grip: { tag: "ai-reminders-grip", display: "block" },
  header: { tag: "ai-reminders-header", display: "block" },
  notice: { tag: "ai-reminders-notice", display: "block" },
  "notice-text": { tag: "ai-reminders-notice-text", display: "block" },
  "notice-action": { tag: "ai-reminders-notice-action", display: "block" },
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
  "item-ask": { tag: "ai-reminders-item-ask", display: "block" },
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
