import { createChange, definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import { matchRanges } from "@ui-sdk/core/text-match";

export type SettingValue = string | boolean | null;
export type SettingValues = Record<string, SettingValue>;

export type SettingOption = string | { value: string; label: string; disabled?: boolean };

/** What a setting shows beside its name: a switch, a menu of options, a button, a link, or its value as text. */
export type SettingType = "switch" | "select" | "button" | "link" | "text";

/** Where a setting's own `content` goes: beside its name, under it, or alone with the name left to the content. */
export type SettingLayout = "row" | "stack" | "bare";

export type SettingItem = {
  /** Keep it unique across every section: it's the setting's key in `values`. */
  id: string;
  label: string;
  type?: SettingType;
  description?: string;
  /** Other words people may search for, like "dark mode" on Theme. Never shown. */
  keywords?: string[];
  /** Settings next to each other with the same group sit under it as a heading. */
  group?: string;
  disabled?: boolean;
  /** The choices of a `select`. */
  options?: SettingOption[];
  /** The words on a `button` or `link`; the label without it. */
  action?: string;
  /** Colours a `button` as something that deletes. */
  destructive?: boolean;
  /** What the button does, for a person to agree to before an agent presses it. */
  confirm?: string;
  /** Where a `link` goes. */
  href?: string;
  /** Opens a `link` in a new tab. */
  newTab?: boolean;
  /** Your own element in place of a control, like an `<ai-appearance>`. */
  content?: HTMLElement;
  layout?: SettingLayout;
};

export type SettingIconName =
  | "general"
  | "account"
  | "people"
  | "billing"
  | "usage"
  | "appearance"
  | "notifications"
  | "privacy"
  | "model"
  | "keyboard"
  | "plugins"
  | "code"
  | "about";

export type SettingSection = {
  id: string;
  label: string;
  /** One of the built-in icons, or your own `<svg>`, which is copied. */
  icon?: SettingIconName | SVGElement;
  /** A line under the section's heading. */
  description?: string;
  /** Other words that find the whole section. Never shown. */
  keywords?: string[];
  /** Draws a line above it in the sidebar, to start a new group. */
  separated?: boolean;
  items: SettingItem[];
};

/** A link at the foot of the sidebar, like "API keys". */
export type SettingLink = { label: string; href: string; newTab?: boolean };

export type SettingsStrings = {
  /** The button's label and the dialog's title. */
  title: string;
  close: string;
  search: string;
  clearSearch: string;
  /** The sidebar's name. */
  sections: string;
  /** Goes back to the list of sections, on a phone. */
  back: string;
  found: (count: number) => string;
  empty: (query: string) => string;
  emptyHint: string;
  /** A `select` with nothing chosen. */
  choose: string;
  /** Added to a link's name when it opens in a new tab. */
  newTab: string;
};

export const defaultSettingsStrings: SettingsStrings = {
  title: "Settings",
  close: "Close",
  search: "Search settings",
  clearSearch: "Clear search",
  sections: "Sections",
  back: "All settings",
  found: (count) => `${count} setting${count === 1 ? "" : "s"} found`,
  empty: (query) => `No settings match “${query}”.`,
  emptyHint: "Try another word, or clear the search to see every section.",
  choose: "Choose…",
  newTab: "(opens in a new tab)",
};

export type SettingChange = { setting: string; value: SettingValue };
export type SettingsReason = "input" | "press" | "imperative";
type How = { event?: Event; source?: ChangeSource };

export type SettingsOptions = {
  sections?: SettingSection[];
  /** Every setting's value, by `id`. Setting a new object loads it without an event. */
  values?: SettingValues;
  links?: SettingLink[];
  /** Leaves out the button, for an app that opens the dialog from its own menu. */
  noButton?: boolean;
  /** Keys that open it from anywhere on the page, like `mod+,`. */
  shortcut?: string;
  strings?: Partial<SettingsStrings>;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ChangeDetails<string>) => void;
  /** A setting was changed. Cancelling it keeps the old value. */
  onSettingChange?: (change: SettingChange, details: ChangeDetails<SettingsReason>) => void;
  /** A setting's button was pressed. The value is the setting's `id`. */
  onSettingAction?: (setting: string, details: ChangeDetails<SettingsReason>) => void;
  /** Another section was opened. The value is its `id`. */
  onSectionChange?: (section: string, details: ChangeDetails<SettingsReason>) => void;
};

export const settingOptions = (item: SettingItem) =>
  (item.options ?? []).map((option) => (typeof option === "string" ? { value: option, label: option, disabled: false } : { disabled: false, ...option }));

/** The words of a search. Each has to be found, in any order. */
export const searchWords = (query: string) => query.trim().split(/\s+/).filter(Boolean);

const has = (texts: (string | undefined)[], word: string) => texts.some((text) => text && matchRanges(text, word, "contains").length > 0);

/** The settings a search finds, by section, in the order they're shown. A search that names a section finds everything in it. */
export function searchSettings(sections: SettingSection[], query: string): { section: string; items: string[] }[] {
  const words = searchWords(query);
  if (!words.length) return [];
  return sections.flatMap((section) => {
    const about = [section.label, ...(section.keywords ?? [])];
    const items = section.items.filter((item) => {
      const texts = [...about, item.label, item.description, item.group, ...(item.keywords ?? []), ...settingOptions(item).map((option) => option.label)];
      return words.every((word) => has(texts, word));
    });
    return items.length ? [{ section: section.id, items: items.map((item) => item.id) }] : [];
  });
}

const shown = (options: SettingsOptions) => ({
  sections: Array.isArray(options.sections) ? options.sections : [],
  links: Array.isArray(options.links) ? options.links : [],
  noButton: options.noButton === true,
  shortcut: options.shortcut ?? "",
  strings: { ...defaultSettingsStrings, ...options.strings } as SettingsStrings,
});

export type SettingsState = ReturnType<typeof shown> & {
  open: boolean;
  values: SettingValues;
  /** The section last opened, or null for the first. */
  section: string | null;
  /** On a phone, whether a section covers the list of them. */
  detail: boolean;
  search: string;
};

export const currentSection = (state: Pick<SettingsState, "sections" | "section">) =>
  (state.sections.find((section) => section.id === state.section) ?? state.sections[0])?.id ?? null;

const found = new WeakMap<SettingSection[], { search: string; result: Map<string, Set<string>> }>();

/** What the search finds, or null while there's none. Every part asks, so the last answer is kept. */
export function foundSettings(state: Pick<SettingsState, "sections" | "search">) {
  if (!state.search.trim()) return null;
  let last = found.get(state.sections);
  if (!last || last.search !== state.search) {
    last = { search: state.search, result: new Map(searchSettings(state.sections, state.search).map(({ section, items }) => [section, new Set(items)])) };
    found.set(state.sections, last);
  }
  return last.result;
}

const itemShown = (state: SettingsState, id: string) => {
  const result = foundSettings(state);
  return !result || [...result.values()].some((items) => items.has(id));
};

export const settingsView = (state: SettingsState) => (foundSettings(state) ? "results" : state.detail ? "section" : "list");

const resultControls = ["button", "input", "a[href]", "select", "textarea", "[tabindex]:not([tabindex='-1'])"].map((control) => `[data-slot="settings-item"] ${control}`).join(", ");

export const settings = definePrimitive({
  name: "settings",
  options: {
    sections: "value",
    values: "value",
    links: "value",
    noButton: "boolean",
    shortcut: "string",
    strings: "value",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    onSettingChange: "callback",
    onSettingAction: "callback",
    onSectionChange: "callback",
  },
  controlled: ["open"],
  state: (options: SettingsOptions): SettingsState => ({
    ...shown(options),
    open: options.open ?? options.defaultOpen ?? false,
    values: options.values ?? {},
    section: null,
    detail: false,
    search: "",
  }),
  sync: (options) => ({ ...shown(options), ...(options.open === undefined ? {} : { open: options.open }) }),
  api: (context) => {
    const change = createChange(context);
    const get = () => context.store.get();
    const how = (options: How, reason: SettingsReason) => ({
      reason: options.event || options.source ? reason : ("imperative" as const),
      event: options.event,
      source: options.source,
    });
    const findItem = (id: string) => get().sections.flatMap((section) => section.items).find((item) => item.id === id);
    // Only a new object loads: setting another property mustn't undo what the person changed since.
    let given = context.options().values;
    context.onOptions((options) => {
      if (options.values === given) return;
      given = options.values;
      context.store.set({ values: given ?? {} });
    });

    const setOpen = (open: boolean, options: How & { reason?: string } = {}) => {
      if (open === get().open) return false;
      const done = change("open", open, { reason: options.reason ?? "imperative", event: options.event, source: options.source });
      // It opens on the section last seen, without the last search.
      if (done && open) context.store.set({ search: "", detail: false });
      return done;
    };

    const showSection = (id: string, options: How = {}) => {
      const state = get();
      if (!state.sections.some((section) => section.id === id)) return false;
      if (currentSection(state) !== id && dispatch(context, "onSectionChange", id, how(options, "press"))) return false;
      context.store.set({ section: id, detail: true, search: "" });
      if (state.open) queueMicrotask(focusSection);
      return true;
    };

    const visible = (element: HTMLElement | null | undefined) => element?.checkVisibility() === true;
    /** Whether a section covers the list of them, as on a phone. */
    const covered = () => settingsView(get()) === "section" && visible(context.element("back")) && !visible(context.element("nav"));
    // Where one thing shows at a time, what had focus is gone, so focus goes to what replaced it.
    const focusSection = () => {
      if (covered()) context.element("heading", currentSection(get()) ?? "")?.focus({ preventScroll: true });
    };

    return {
      /** Opens or closes the dialog. Returns false when it was cancelled or already so. */
      setOpen,
      getOpen: () => get().open,
      /** Opens the dialog at this section. Returns false when there's no such section, or it was cancelled. */
      show(section: string, options: How = {}) {
        if (!get().sections.some((entry) => entry.id === section)) return false;
        if (!get().open && !setOpen(true, options)) return false;
        return showSection(section, options);
      },
      /** Goes to a section, as pressing it in the sidebar does. */
      showSection,
      getSection: () => currentSection(get()),
      getSections: () => get().sections.map(({ id, label }) => ({ value: id, label })),
      /** Goes back to the list of sections, where the dialog shows one thing at a time. */
      back() {
        if (!get().detail) return;
        context.store.set({ detail: false });
        queueMicrotask(() => context.element("nav-item", currentSection(get()) ?? "")?.querySelector("button")?.focus());
      },
      covered,
      /** Focuses the first control a search found. Returns false when there's none. */
      focusResult() {
        if (!foundSettings(get())) return false;
        const first = [...(context.element("main")?.querySelectorAll<HTMLElement>(resultControls) ?? [])].find(visible);
        first?.focus();
        return first !== undefined;
      },
      setSearch: (search: string) => context.store.set({ search: String(search ?? "") }),
      getSearch: () => get().search,
      /** Changes a setting and fires `settingchange`, as its control does. Returns false when it was cancelled or there's no such setting. */
      setValue(setting: string, value: SettingValue, options: How = {}) {
        const item = findItem(setting);
        if (!item || item.disabled) return false;
        if ((get().values[setting] ?? null) === value) return false;
        if (dispatch(context, "onSettingChange", { setting, value }, how(options, "input"))) return false;
        context.store.set({ values: { ...get().values, [setting]: value } });
        return true;
      },
      getValues: () => ({ ...get().values }),
      /** Presses a setting's button. Returns false when nothing happened. */
      act(setting: string, options: How = {}) {
        const item = findItem(setting);
        if (!item || item.type !== "button" || item.disabled) return false;
        return !dispatch(context, "onSettingAction", setting, how(options, "press"));
      },
    };
  },
  slots: (slot) => ({
    root: slot({ attrs: (state) => ({ "data-open": state.open ? "" : undefined }) }),
    // `data-view` is what a phone shows: the list of sections, one of them, or what a search found.
    layout: slot({ attrs: (state) => ({ "data-view": settingsView(state) }) }),
    sidebar: slot({
      on: {
        keydown: (event, { api }) => {
          if (event.key !== "Enter" || event.isComposing || !(event.target instanceof HTMLInputElement)) return;
          event.preventDefault();
          api.focusResult();
        },
      },
    }),
    nav: slot({ role: "navigation", attrs: (state) => ({ "aria-label": state.strings.sections }) }),
    "nav-item": slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => {
        const result = foundSettings(state);
        return {
          hidden: result && !result.has(part.key) ? "" : undefined,
          "data-current": !result && currentSection(state) === part.key ? "" : undefined,
          "data-separated": state.sections.find((section) => section.id === part.key)?.separated ? "" : undefined,
        };
      },
    }),
    "nav-label": slot({}),
    // How many settings the search found there. The status line says the total.
    "nav-count": slot({ attrs: (state) => ({ "aria-hidden": "true", hidden: foundSettings(state) ? undefined : "" }) }),
    links: slot({ attrs: (state) => ({ hidden: state.links.length ? undefined : "" }) }),
    main: slot({}),
    back: slot({}),
    results: slot({ attrs: (state) => ({ "data-empty": foundSettings(state)?.size === 0 ? "" : undefined }) }),
    // Always there, so screen readers hear it change.
    status: slot({ role: "status" }),
    hint: slot({ attrs: (state) => ({ hidden: foundSettings(state)?.size === 0 ? undefined : "" }) }),
    section: slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => {
        const result = foundSettings(state);
        return { hidden: (result ? result.has(part.key) : currentSection(state) === part.key) ? undefined : "" };
      },
    }),
    heading: slot<{ value: string }>({ props: { value: "key" }, role: "heading", attrs: () => ({ "aria-level": "3", tabindex: "-1" }) }),
    description: slot({}),
    group: slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => ({ hidden: part.key.split("\n").some((id) => itemShown(state, id)) ? undefined : "" }),
    }),
    "group-heading": slot({ role: "heading", attrs: () => ({ "aria-level": "4" }) }),
    item: slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => ({ hidden: itemShown(state, part.key) ? undefined : "" }),
    }),
    "item-label": slot({}),
    "item-description": slot({}),
    value: slot({}),
    content: slot<{ value: string }>({
      props: { value: "key" },
      role: "group",
      attrs: (state, part) => ({ "aria-label": state.sections.flatMap((section) => section.items).find((item) => item.id === part.key)?.label }),
    }),
  }),
  // Everything here is a ui-sdk part an agent finds by name: the dialog, the search, each section's button and each control.
  agent: { actions: [], shown: () => false },
});
