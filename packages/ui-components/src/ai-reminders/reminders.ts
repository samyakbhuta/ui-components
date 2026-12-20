import { createChange, definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import type { CardAction, CardFact, CardStrings, CardTone } from "../ai-card/card.ts";

/**
 * One thing in a section, like a reminder or an automation, shown as a compact `<ai-card>`: the
 * same fields as the card, plus its `id`. Kept by `id`, so an update changes it in place.
 */
export type ReminderItem = {
  id: string;
  heading: string;
  /** The status word in the badge, like "On", "Paused" or "Didn't go out". */
  status?: string;
  /** The badge's colour: `neutral` (the default), `good`, `paused`, `warning` or `error`. */
  tone?: CardTone | string;
  /** A line under the heading, like "Every day at 6:00 PM". Text only. */
  text?: string;
  facts?: CardFact[];
  /** Up to three buttons. Any more are left out. */
  actions?: CardAction[];
  /** Technical text folded under Details. */
  details?: string;
  /** Leaves out "Ask about this" on this item, with `askable`. */
  noAsk?: boolean;
};

/** A group of items with a heading, like "Needs you" or "Coming up". Hidden while it has no items. */
export type ReminderSection = {
  id: string;
  heading: string;
  items: ReminderItem[];
  /** Starts folded. Folding is the person's after that, kept by `id`. */
  collapsed?: boolean;
};

/** What the panel shows in place of sections: when there's nothing, or before the app is set up. */
export type ReminderMessage = {
  heading?: string;
  text?: string;
  actions?: CardAction[];
};

/** Its colour: `warning` (the default) tints it and shows a bell with a line through it; `neutral` is plain. */
export type ReminderNoticeTone = "warning" | "neutral";

/**
 * A line at the top of the panel, above the sections, like "Reminders won't reach this phone"
 * with a Turn on button. Unlike a message, the sections still show under it.
 */
export type ReminderNotice = {
  /** Text only. */
  text: string;
  tone?: ReminderNoticeTone | string;
  /** One button. Pressing it fires `reminderaction` with a null item and its `value`. */
  action?: CardAction;
};

/** The link at the foot of the panel, like "Open dormouse". */
export type ReminderLink = {
  label: string;
  href: string;
  /** Opens it in a new tab. */
  newTab?: boolean;
};

/** Where the panel comes from. `auto` is the bottom on a small touch screen, where ui-sdk's auto popups show a sheet, and the end side elsewhere, picked as it opens. */
export type ReminderSide = "auto" | "end" | "bottom";

/** Every word `<ai-reminders>` shows or announces. Override any of them through `strings`. */
export type ReminderStrings = {
  /** The button's label and the panel's title. */
  label: string;
  /** How many things need the person, added to the button's name: "2 need you". */
  needsYou: (count: number) => string;
  close: string;
  /** Shown while the app fetches and the panel has nothing yet. */
  loading: string;
  /** Shown when every section is empty and there's no `empty` message. */
  empty: string;
  /** The secondary action on each item, with `askable`. */
  ask: string;
  /** Added to the footer link's name when it opens in a new tab. */
  newTab: string;
  /** The cards' own words, like "Details". */
  card: Partial<CardStrings>;
};

export const defaultReminderStrings: ReminderStrings = {
  label: "Reminders",
  needsYou: (count) => `${count} need${count === 1 ? "s" : ""} you`,
  close: "Close",
  loading: "Checking…",
  empty: "Nothing here yet.",
  ask: "Ask about this",
  newTab: "(opens in a new tab)",
  card: {},
};

/** What `reminderaction` carries as its value: the item's `id`, or null for a message's or the notice's button, and the action's `value`. */
export type ReminderActionValue = { item: string | null; action: string };

export type RemindersOptions = {
  sections?: ReminderSection[];
  /** How many things need the person. Over 0, the button shows it in a bubble and says it in its name. */
  needsYou?: number;
  /** The app is fetching. The panel says so while it has nothing to show, and marks itself busy. */
  loading?: boolean;
  /** Shown in place of the sections, like "Get reminders on your phone" and its setup button. */
  setup?: ReminderMessage | null;
  /** Shown when every section is empty. Without it, `strings.empty`. */
  empty?: ReminderMessage | null;
  /** A line at the top of the panel that stays above the sections, or whichever message shows. */
  notice?: ReminderNotice | null;
  footer?: ReminderLink | null;
  /** Adds "Ask about this" to each item, which fires `reminderask`. */
  askable?: boolean;
  side?: ReminderSide | string;
  strings?: Partial<ReminderStrings>;
  /** Whether the panel is open. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ChangeDetails<string>) => void;
  /** An item's or a message's button was pressed. */
  onAction?: (value: ReminderActionValue, details: ChangeDetails<"press" | "imperative">) => void;
  /** "Ask about this" was pressed on the item with this `id`. */
  onAsk?: (value: string, details: ChangeDetails<"press" | "imperative">) => void;
  /** A section was folded or unfolded. The value is the `id`s of the folded ones. */
  onCollapsedChange?: (value: string[], details: ChangeDetails<"press" | "imperative">) => void;
};

/** The words in use: the defaults with any from `strings` on top. */
export const reminderStrings = (options: Pick<RemindersOptions, "strings">): ReminderStrings => ({ ...defaultReminderStrings, ...options.strings });

const sides: ReminderSide[] = ["auto", "end", "bottom"];

/** The sections with their items cut to three actions, and sections without items left out. */
const shownSections = (sections: ReminderSection[] | undefined) =>
  (sections ?? [])
    .filter((section) => section.items.length > 0)
    .map((section) => ({ ...section, items: section.items.map((item) => ({ ...item, actions: (item.actions ?? []).slice(0, 3) })) }));

const noticeTones: ReminderNoticeTone[] = ["warning", "neutral"];

/** The notice with its tone checked, or null without text. */
const shownNotice = (notice: ReminderNotice | null | undefined) =>
  notice?.text
    ? { ...notice, tone: (noticeTones.includes(notice.tone as ReminderNoticeTone) ? notice.tone : "warning") as ReminderNoticeTone }
    : null;

const shown = (options: RemindersOptions) => {
  const count = Math.max(0, Math.floor(Number(options.needsYou) || 0));
  return {
    sections: shownSections(options.sections),
    needsYou: count,
    loading: options.loading ?? false,
    setup: options.setup ?? null,
    empty: options.empty ?? null,
    notice: shownNotice(options.notice),
    footer: options.footer ?? null,
    askable: options.askable ?? false,
    side: (sides.includes(options.side as ReminderSide) ? options.side : "auto") as ReminderSide,
    strings: reminderStrings(options),
  };
};

/** What the panel's body shows: the setup message, the loading line, the empty message or the sections. */
export const reminderView = (state: ReturnType<typeof shown>) =>
  state.setup ? "setup" : state.sections.length ? "sections" : state.loading ? "loading" : "empty";

export const reminders = definePrimitive({
  name: "reminders",
  options: {
    sections: "value",
    needsYou: "number",
    loading: "boolean",
    setup: "value",
    empty: "value",
    notice: "value",
    footer: "value",
    askable: "boolean",
    side: "string",
    strings: "value",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    onAction: "callback",
    onAsk: "callback",
    onCollapsedChange: "callback",
  },
  controlled: ["open"],
  state: (options: RemindersOptions) => ({
    open: options.open ?? options.defaultOpen ?? false,
    collapsed: (options.sections ?? []).filter((section) => section.collapsed).map((section) => section.id),
    ...shown(options),
  }),
  sync: (options) => ({ ...shown(options), ...(options.open === undefined ? {} : { open: options.open }) }),
  api: (context) => {
    const change = createChange(context);
    // A section that arrives later starts folded when it asks to; one seen before keeps the person's choice.
    const seen = new Set(context.store.get().sections.map((section) => section.id));
    context.onOptions((options) => {
      const fresh = (options.sections ?? []).filter((section) => !seen.has(section.id));
      for (const section of fresh) seen.add(section.id);
      const folded = fresh.filter((section) => section.collapsed).map((section) => section.id);
      if (folded.length) context.store.set({ collapsed: [...context.store.get().collapsed, ...folded] });
    });
    const how = (options: { event?: Event; source?: ChangeSource }) => ({
      reason: (options.event || options.source ? "press" : "imperative") as "press" | "imperative",
      event: options.event,
      source: options.source,
    });
    const findItem = (id: string) => context.store.get().sections.flatMap((section) => section.items).find((item) => item.id === id);

    return {
      /** Opens or closes the panel. Returns false when it was cancelled. */
      setOpen: (open: boolean, options: { event?: Event; reason?: string; source?: ChangeSource } = {}) =>
        change("open", open, { reason: options.reason ?? "imperative", event: options.event, source: options.source }),
      getOpen: () => context.store.get().open,
      /** Presses an item's action, or a message's or the notice's with a null item, as a click does. Returns false when nothing happened. */
      act(item: string | null, action: string, options: { event?: Event; source?: ChangeSource } = {}) {
        const { setup, empty, notice } = context.store.get();
        const actions = item === null ? [...(notice?.action ? [notice.action] : []), ...(setup?.actions ?? []), ...(empty?.actions ?? [])] : (findItem(item)?.actions ?? []);
        const found = actions.find((entry) => entry.value === action);
        if (!found || found.disabled) return false;
        return !dispatch(context, "onAction", { item, action }, how(options));
      },
      /** Presses "Ask about this" on an item. Returns false when nothing happened. */
      ask(item: string, options: { event?: Event; source?: ChangeSource } = {}) {
        const found = findItem(item);
        if (!context.store.get().askable || !found || found.noAsk) return false;
        return !dispatch(context, "onAsk", item, how(options));
      },
      /** Folds or unfolds a section. Returns false when it was cancelled or already so. */
      setCollapsed(section: string, collapsed: boolean, options: { event?: Event; source?: ChangeSource } = {}) {
        const current = context.store.get().collapsed;
        if (current.includes(section) === collapsed) return false;
        const next = collapsed ? [...current, section] : current.filter((id) => id !== section);
        if (dispatch(context, "onCollapsedChange", next, how(options))) return false;
        context.store.set({ collapsed: next });
        return true;
      },
      getCollapsed: () => context.store.get().collapsed,
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-needs-you": state.needsYou > 0 ? "" : undefined,
        "data-loading": state.loading ? "" : undefined,
        "data-open": state.open ? "" : undefined,
      }),
    }),
    // The bubble on the button. The button's name already says the count.
    count: slot({
      attrs: (state) => ({ "aria-hidden": "true", hidden: state.needsYou > 0 ? undefined : "" }),
    }),
    "button-label": slot({}),
    // The bar a bottom sheet shows at its top edge, to say it drags.
    grip: slot({ attrs: () => ({ "aria-hidden": "true" }) }),
    header: slot({}),
    // Its own row between the header and the scrolling body, so it never scrolls away.
    notice: slot({
      attrs: (state) => ({ hidden: state.notice ? undefined : "", "data-tone": state.notice?.tone }),
    }),
    // Announced politely when it appears or changes; the button isn't read with it.
    "notice-text": slot({ role: "status" }),
    "notice-action": slot({
      attrs: (state) => ({ hidden: state.notice?.action ? undefined : "" }),
    }),
    body: slot({
      attrs: (state) => ({ "aria-busy": state.loading ? "true" : undefined, "data-view": reminderView(state) }),
    }),
    status: slot({
      role: "status",
      attrs: (state) => ({ hidden: reminderView(state) === "loading" ? undefined : "" }),
    }),
    message: slot({
      attrs: (state) => {
        const view = reminderView(state);
        return { hidden: view === "setup" || view === "empty" ? undefined : "", "data-kind": view === "setup" ? "setup" : "empty" };
      },
    }),
    "message-heading": slot({ role: "heading", attrs: () => ({ "aria-level": "3" }) }),
    "message-text": slot({}),
    "message-actions": slot({}),
    section: slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => ({ "data-collapsed": state.collapsed.includes(part.key) ? "" : undefined, hidden: reminderView(state) === "sections" ? undefined : "" }),
    }),
    "section-heading": slot({ role: "heading", attrs: () => ({ "aria-level": "3" }) }),
    "section-label": slot({}),
    "section-count": slot({}),
    // Not a list: the agent bridge reads a list item's whole text as each control's context,
    // so every button in a card would match every other's name. Each card is a named group.
    items: slot({}),
    item: slot<{ value: string }>({
      props: { value: "key" },
    }),
    // "Ask about this", under the card, since a card holds three buttons at most.
    "item-ask": slot({}),
    footer: slot({
      attrs: (state) => ({ hidden: state.footer ? undefined : "" }),
    }),
  }),
  // Its trigger, folds, cards and buttons are ui-sdk parts an agent can press, each marked for a person when it says so.
  agent: { actions: [] },
});
