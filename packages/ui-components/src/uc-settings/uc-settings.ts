import "@ui-sdk/web/button";
import "@ui-sdk/web/dialog";
import "@ui-sdk/web/field";
import "@ui-sdk/web/input";
import "@ui-sdk/web/select";
import "@ui-sdk/web/switch";
import type { ChangeSource } from "@ui-sdk/core";
import { matchRanges, matchSegments } from "@ui-sdk/core/text-match";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { showTip, withTooltip } from "../tooltip.ts";
import {
  currentSection,
  foundSettings,
  searchWords,
  settingOptions,
  settings,
  settingsView,
  type SettingChange,
  type SettingIconName,
  type SettingItem,
  type SettingLink,
  type SettingSection,
  type SettingsReason,
  type SettingsStrings,
  type SettingValue,
  type SettingValues,
} from "./settings.ts";
import styles from "./uc-settings.css?inline";

export { defaultSettingsStrings, searchSettings, settings } from "./settings.ts";
export type {
  SettingChange,
  SettingIconName,
  SettingItem,
  SettingLayout,
  SettingLink,
  SettingOption,
  SettingSection,
  SettingsOptions,
  SettingsReason,
  SettingsStrings,
  SettingType,
  SettingValue,
  SettingValues,
} from "./settings.ts";

type Detail<Value> = { value: Value; reason: SettingsReason; source: ChangeSource; event?: Event };

/** What `settingchange` carries in `event.detail`: which setting, and its new value. */
export type SettingChangeDetail = Detail<SettingChange>;
/** What `settingaction` carries in `event.detail`: the `id` of the setting whose button was pressed. */
export type SettingActionDetail = Detail<string>;
/** What `sectionchange` carries in `event.detail`: the `id` of the section opened. */
export type SettingSectionDetail = Detail<string>;
/** What `openchange` carries in `event.detail`. `reason` is the dialog's, like `trigger-press` or `escape-key`. */
export type SettingsOpenChangeDetail = { value: boolean; reason: string; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type SettingsEvents = {
  settingchange: CustomEvent<SettingChangeDetail>;
  settingaction: CustomEvent<SettingActionDetail>;
  sectionchange: CustomEvent<SettingSectionDetail>;
  openchange: CustomEvent<SettingsOpenChangeDetail>;
};

/** Every event `<uc-settings>` takes listeners for: its own and the usual HTML ones. */
export interface SettingsElementEventMap extends HTMLElementEventMap, SettingsEvents {}

/**
 * `<uc-settings>`: an app's settings in a modal dialog, with sections in a sidebar and a search
 * over every setting. It's the `settings` primitive (`settings.ts`) rendered as custom elements,
 * in ui-sdk's Dialog. See README.md beside this file.
 */
export interface UcSettingsElement extends HTMLElement {
  sections: SettingSection[];
  /** Every setting's value, by `id`. Setting a new object loads it without `settingchange`. */
  values: SettingValues;
  links: SettingLink[];
  noButton: boolean;
  shortcut: string;
  strings: Partial<SettingsStrings> | undefined;
  /** Whether the dialog is open. Setting it doesn't fire `openchange`. */
  open: boolean;
  api: {
    setOpen(open: boolean): boolean;
    getOpen(): boolean;
    /** Opens the dialog at this section. */
    show(section: string): boolean;
    showSection(section: string): boolean;
    getSection(): string | null;
    setSearch(search: string): void;
    getSearch(): string;
    setValue(setting: string, value: SettingValue): boolean;
    getValues(): SettingValues;
    act(setting: string): boolean;
  };
  addEventListener<K extends keyof SettingsElementEventMap>(
    type: K,
    listener: (this: UcSettingsElement, event: SettingsElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof SettingsElementEventMap>(
    type: K,
    listener: (this: UcSettingsElement, event: SettingsElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

const svg = (paths: string, name: string) =>
  `<svg data-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const gear =
  '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>';

const sectionIcons: Record<SettingIconName, string> = {
  general: gear,
  account: '<circle cx="12" cy="8" r="4"/><path d="M5 20.5c.6-3.8 3.3-6 7-6s6.4 2.2 7 6"/>',
  billing: '<rect x="2.75" y="5" width="18.5" height="14" rx="2"/><path d="M2.75 9.75h18.5M6.5 15h4"/>',
  usage: '<path d="M5.3 18.7a9.25 9.25 0 1 1 13.4 0"/><path d="m12 13 3.5-4.5"/>',
  appearance:
    '<path d="M12 2.75a9.25 9.25 0 1 0 0 18.5c1.2 0 1.9-.8 1.9-1.75 0-1.3-1.1-1.5-1.1-2.7 0-1 .8-1.7 1.8-1.7h2.2c2.5 0 4.45-1.9 4.45-4.4 0-4.5-4.1-7.95-9.25-7.95Z"/><path d="M7.5 12h.01M9.5 7.75h.01M14.5 7.75h.01"/>',
  notifications: '<path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>',
  privacy: '<path d="M12 2.75 4.5 5.5v6c0 4.7 3.1 8 7.5 9.75 4.4-1.75 7.5-5.05 7.5-9.75v-6Z"/><path d="m9 11.75 2.2 2.2 3.9-4.2"/>',
  model: '<rect x="5.5" y="5.5" width="13" height="13" rx="2"/><path d="M9.5 9.5h5v5h-5zM9 2.75v2.75M15 2.75v2.75M9 18.5v2.75M15 18.5v2.75M2.75 9H5.5M2.75 15H5.5M18.5 9h2.75M18.5 15h2.75"/>',
  keyboard: '<rect x="2.75" y="6" width="18.5" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
  plugins: '<path d="M9 3v5M15 3v5M6 8h12v3.5a6 6 0 0 1-12 0ZM12 17.5V21"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',
  about: '<circle cx="12" cy="12" r="9.25"/><path d="M12 11v5.5M12 7.75h.01"/>',
};

const icons = {
  gear: svg(gear, "settings"),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', "search"),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>', "close"),
  forward: svg('<path d="m9 6 6 6-6 6"/>', "forward"),
  back: svg('<path d="m15 6-6 6 6 6"/>', "back"),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', "chevron"),
  external: svg('<path d="M7 17 17 7M8.5 7H17v8.5"/>', "external"),
};

/** Addresses a link may go to. */
const safeHref = /^(?:https?:|mailto:|#|\/|\.{0,2}\/|[^:]*$)/i;

type Instance = ReturnType<typeof settings>;
type Dialog = HTMLElement & { open: boolean };
type Control = HTMLElement & { value?: unknown; checked?: unknown; disabled?: boolean };

const make = <T extends HTMLElement = HTMLElement>(name: string, attributes: Record<string, string> = {}) => {
  const element = document.createElement(name) as T;
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

const setText = (element: Element, text: string) => {
  if (element.childElementCount || element.textContent !== text) element.textContent = text;
};

/** Writes text with the search's words marked. Text only, never HTML. */
function writeMarked(element: HTMLElement, text: string, words: string[]) {
  const all = words.flatMap((word) => matchRanges(text, word, "contains")).sort((a, b) => a.start - b.start);
  // Words can overlap, like "note" and "notes", so their ranges are joined.
  const ranges: { start: number; end: number }[] = [];
  for (const { start, end } of all) {
    const last = ranges.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else ranges.push({ start, end });
  }
  if (!ranges.length) return setText(element, text);
  element.replaceChildren(
    ...matchSegments(text, ranges).map((segment) => {
      if (!segment.match) return document.createTextNode(segment.text);
      const mark = document.createElement("mark");
      mark.textContent = segment.text;
      return mark;
    }),
  );
}

/** A ui-sdk Button, which runs `press` with how it was pressed. */
function button(press: (source: ChangeSource) => void) {
  const wrapper = make<Control>("ui-button");
  const inner = document.createElement("button");
  inner.type = "button";
  wrapper.append(inner);
  wrapper.addEventListener("action", (event) => press((event as CustomEvent<UiActionDetail>).detail.source));
  return { wrapper, inner };
}

function writeLink(link: HTMLAnchorElement, { href = "", newTab = false }: { href?: string; newTab?: boolean }, text: string, newTabWords: string) {
  link.textContent = text;
  if (safeHref.test(href.trim())) link.href = href.trim();
  if (!newTab) return;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", `${text} ${newTabWords}`);
  link.insertAdjacentHTML("beforeend", icons.external);
}

let ids = 0;
const elementIds = new WeakMap<Element, number>();

/** Data as text, to tell whether it changed. An element in it counts as itself. */
const keyOf = (value: unknown) =>
  JSON.stringify(value, (_, entry) => {
    if (!(entry instanceof Element)) return entry;
    if (!elementIds.has(entry)) elementIds.set(entry, ++ids);
    return `element ${elementIds.get(entry)}`;
  });

/** Builds one setting. Its words and value are filled in by `sync`, so they change without losing focus. */
function buildItem(item: SettingItem, strings: SettingsStrings, instance: Instance, resync: () => void) {
  const type = item.content ? "content" : (item.type ?? "text");
  const layout = item.content ? (item.layout ?? "row") : "row";
  const part = make("uc-settings-item", { value: item.id, "data-type": type, "data-layout": layout });
  const field = type === "switch" || type === "select";
  const label = make(field ? "ui-field-label" : "uc-settings-item-label");
  const description = make(field ? "ui-field-description" : "uc-settings-item-description");

  if (type === "switch" || type === "select") {
    const wrapper = make("ui-field");
    wrapper.toggleAttribute("disabled", item.disabled === true);
    let control: HTMLElement;
    if (type === "switch") {
      control = make("ui-switch");
      control.append(make("ui-switch-thumb"));
    } else {
      control = make("ui-select", { placeholder: strings.choose, presentation: "auto" });
      const trigger = make("ui-select-trigger");
      trigger.innerHTML = `<button type="button"><ui-select-value></ui-select-value>${icons.chevron}</button>`;
      const content = make("ui-select-content", { hidden: "" });
      for (const option of settingOptions(item)) {
        const choice = make("ui-select-item", { value: option.value, label: option.label });
        choice.toggleAttribute("disabled", option.disabled);
        choice.textContent = option.label;
        content.append(choice);
      }
      control.append(trigger, content);
    }
    control.addEventListener(type === "switch" ? "checkedchange" : "valuechange", (event) => {
      const { value, source } = (event as CustomEvent<{ value: unknown; source?: ChangeSource }>).detail;
      instance.api.setValue(item.id, type === "switch" ? value === true : (value as string | null), { event, source: source ?? "virtual" });
      // A change the app refused puts the control back after its own handler.
      queueMicrotask(resync);
    });
    wrapper.append(label, description, control);
    part.append(wrapper);
    return part;
  }

  part.append(label, description);
  if (item.content) {
    const content = make("uc-settings-content", { value: item.id });
    content.append(item.content);
    part.append(content);
  } else if (type === "button") {
    const { wrapper, inner } = button((source) => instance.api.act(item.id, { source }));
    inner.textContent = item.action ?? item.label;
    wrapper.toggleAttribute("disabled", item.disabled === true);
    wrapper.toggleAttribute("data-destructive", item.destructive === true);
    needsPerson(wrapper, item.confirm ?? "");
    // "Change" alone doesn't say what it changes.
    label.id = `uc-settings-${++ids}`;
    description.id = `uc-settings-${++ids}`;
    part.append(wrapper);
  } else if (type === "link") {
    const link = document.createElement("a");
    writeLink(link, item, item.action ?? item.label, strings.newTab);
    part.append(link);
  } else {
    part.append(make("uc-settings-value"));
  }
  return part;
}

const controls = "button, input, a[href], select, textarea, [tabindex]:not([tabindex='-1'])";

/** Builds the dialog once, then keeps the sidebar, the settings and what the search found in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ nav: "", links: "", sections: "", items: new Map<string, { key: string; part: HTMLElement }>() }));
  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope ${name}`)!;
  const visible = (element: HTMLElement) => element.checkVisibility();

  if (!el.querySelector(":scope > ui-dialog")) {
    memory.nav = memory.links = memory.sections = "";
    memory.items.clear();
    const dialog = make<Dialog>("ui-dialog");
    const trigger = make("ui-dialog-trigger");
    trigger.innerHTML = `<button type="button">${icons.gear}<span></span></button>`;

    const content = make("ui-dialog-content", { hidden: "" });
    const layout = make("uc-settings-layout");

    // The search box comes first, so it has focus as the dialog opens. A touch focuses the dialog
    // itself, which keeps the on-screen keyboard down.
    const sidebar = make("uc-settings-sidebar");
    const search = make("ui-input-group");
    search.innerHTML = `${icons.search}<ui-input><input type="search" autocomplete="off" enterkeyhint="search"></ui-input><ui-input-clear><button type="button">${icons.close}</button></ui-input-clear>`;
    sidebar.append(search, make("uc-settings-nav"), make("uc-settings-links"));
    search.addEventListener("input", (event) => {
      if (event.target instanceof HTMLInputElement) instance.api.setSearch(event.target.value);
    });
    search.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || !(event.target instanceof HTMLInputElement) || !instance.api.getSearch().trim()) return;
      event.preventDefault();
      [...part("uc-settings-main").querySelectorAll<HTMLElement>(`uc-settings-item :is(${controls})`)].find(visible)?.focus();
    });

    const main = make("uc-settings-main");
    const back = make("uc-settings-back");
    const { wrapper, inner } = button(() => instance.api.back());
    inner.innerHTML = `${icons.back}<span></span>`;
    back.append(wrapper);
    const results = make("uc-settings-results");
    results.append(make("uc-settings-status"), make("uc-settings-hint"));
    main.append(back, results);
    layout.append(sidebar, main);

    const close = make("ui-dialog-close");
    close.innerHTML = `<button type="button">${icons.close}</button>`;
    content.append(make("ui-dialog-title"), layout, withTooltip(close));
    dialog.append(trigger, make("ui-dialog-backdrop", { hidden: "" }), content);

    dialog.addEventListener("openchange", (event) => {
      const { value, reason, event: cause } = (event as CustomEvent<{ value: boolean; reason: string; event?: Event }>).detail;
      // On a phone, Android's Back leaves the section before it leaves the settings.
      if (!value && reason === "back" && settingsView(instance.get()) === "section" && visible(part("uc-settings-back"))) {
        event.preventDefault();
        instance.api.back();
        return;
      }
      if (!instance.api.setOpen(value, { reason, event: cause, source: cause ? undefined : "virtual" })) event.preventDefault();
      queueMicrotask(sync);
    });
    el.replaceChildren(dialog);
  }

  const dialog = part<Dialog>("> ui-dialog");

  const syncNav = (sections: SettingSection[]) => {
    const key = keyOf(sections.map(({ id, icon }) => [id, icon]));
    if (key === memory.nav) return;
    memory.nav = key;
    part("uc-settings-nav").replaceChildren(
      ...sections.map((section) => {
        const item = make("uc-settings-nav-item", { value: section.id });
        const { wrapper, inner } = button((source) => instance.api.showSection(section.id, { source }));
        if (typeof section.icon === "string" && section.icon in sectionIcons) inner.insertAdjacentHTML("beforeend", svg(sectionIcons[section.icon], section.icon));
        else if (section.icon instanceof SVGElement) {
          const copy = section.icon.cloneNode(true) as SVGElement;
          copy.setAttribute("aria-hidden", "true");
          inner.append(copy);
        }
        inner.append(make("uc-settings-nav-label"), make("uc-settings-nav-count"));
        inner.insertAdjacentHTML("beforeend", icons.forward);
        item.append(wrapper);
        return item;
      }),
    );
  };

  /** Puts sections, groups and settings in order, reusing each setting while its control stays the same. */
  const syncSections = (sections: SettingSection[], strings: SettingsStrings) => {
    const key = keyOf([sections.map(({ id, items }) => [id, items.map(({ label: _, description: __, keywords: ___, ...rest }) => rest)]), strings.choose, strings.newTab]);
    if (key === memory.sections) return;
    memory.sections = key;
    const main = part("uc-settings-main");
    const focused = document.activeElement instanceof HTMLElement && main.contains(document.activeElement) ? document.activeElement : null;
    const kept = new Map<string, { key: string; part: HTMLElement }>();
    const built = sections.map((section) => {
      const panel = make("uc-settings-section", { value: section.id });
      panel.append(make("uc-settings-heading"), make("uc-settings-description"));
      let group: { name: string; ids: string[]; part: HTMLElement } | null = null;
      for (const item of section.items) {
        const { label, description: _, keywords: __, group: ___, ...shape } = item;
        // A button or link without words of its own shows its label.
        const itemKey = keyOf([shape, item.type === "button" || item.type === "link" ? (item.action ?? label) : "", strings.choose, strings.newTab]);
        const before = memory.items.get(item.id);
        const entry = before?.key === itemKey ? before : { key: itemKey, part: buildItem(item, strings, instance, () => sync()) };
        kept.set(item.id, entry);
        const name = item.group ?? "";
        if (!group || group.name !== name) {
          group = { name, ids: [], part: make("uc-settings-group") };
          if (name) {
            const heading = make("uc-settings-group-heading");
            heading.textContent = name;
            group.part.append(heading);
          }
          panel.append(group.part);
        }
        group.ids.push(item.id);
        group.part.setAttribute("value", group.ids.join("\n"));
        group.part.append(entry.part);
      }
      return panel;
    });
    memory.items = kept;
    for (const old of main.querySelectorAll(":scope > uc-settings-section")) old.remove();
    main.append(...built);
    // Moving an element drops its focus.
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
  };

  const sync = () => {
    const state = instance.get();
    const { sections, values, links, strings: s, search } = state;
    const found = foundSettings(state);
    const words = found ? searchWords(search) : [];

    const trigger = part("> ui-dialog > ui-dialog-trigger");
    setText(part("> ui-dialog > ui-dialog-trigger span"), s.title);
    trigger.hidden = state.noButton;
    if ((trigger.getAttribute("shortcut") ?? "") !== state.shortcut) {
      if (state.shortcut) trigger.setAttribute("shortcut", state.shortcut);
      else trigger.removeAttribute("shortcut");
    }
    setText(part("ui-dialog-title"), s.title);
    const close = part("ui-dialog-close > button");
    if (close.getAttribute("aria-label") !== s.close) {
      close.setAttribute("aria-label", s.close);
      showTip(close);
    }

    const input = part<HTMLInputElement>("uc-settings-sidebar input");
    if (input.value !== search) input.value = search;
    input.placeholder = s.search;
    input.setAttribute("aria-label", s.search);
    part("ui-input-clear button").setAttribute("aria-label", s.clearSearch);
    setText(part("uc-settings-back span"), s.back);

    const current = currentSection(state);
    const count = found ? [...found.values()].reduce((total, items) => total + items.size, 0) : 0;
    setText(part("uc-settings-status"), !found ? "" : count ? s.found(count) : s.empty(search.trim()));
    setText(part("uc-settings-hint"), s.emptyHint);

    syncNav(sections);
    syncSections(sections, s);

    const linksKey = JSON.stringify([links, s.newTab]);
    if (linksKey !== memory.links) {
      memory.links = linksKey;
      part("uc-settings-links").replaceChildren(
        ...links.map((entry) => {
          const link = document.createElement("a");
          writeLink(link, entry, entry.label, s.newTab);
          return link;
        }),
      );
    }

    const navItems = part("uc-settings-nav").children;
    const panels = el.querySelectorAll<HTMLElement>(":scope uc-settings-main > uc-settings-section");
    sections.forEach((section, index) => {
      const nav = navItems[index]!;
      setText(nav.querySelector("uc-settings-nav-label")!, section.label);
      setText(nav.querySelector("uc-settings-nav-count")!, String(found?.get(section.id)?.size ?? ""));
      const press = nav.querySelector("button")!;
      if (!found && section.id === current) press.setAttribute("aria-current", "true");
      else press.removeAttribute("aria-current");

      const panel = panels[index]!;
      writeMarked(panel.querySelector<HTMLElement>(":scope > uc-settings-heading")!, section.label, words);
      const about = panel.querySelector<HTMLElement>(":scope > uc-settings-description")!;
      setText(about, section.description ?? "");
      about.hidden = !section.description;

      for (const item of section.items) {
        const row = memory.items.get(item.id)?.part;
        if (!row) continue;
        writeMarked(row.querySelector<HTMLElement>("ui-field-label, uc-settings-item-label")!, item.label, words);
        const description = row.querySelector<HTMLElement>("ui-field-description, uc-settings-item-description")!;
        writeMarked(description, item.description ?? "", words);
        description.hidden = !item.description;
        row.querySelector(":scope > ui-button > button")?.setAttribute("aria-describedby", [row.firstElementChild!.id, ...(item.description ? [description.id] : [])].join(" "));
        const value = values[item.id] ?? null;
        const control = row.querySelector<Control>(":scope > ui-field > :is(ui-switch, ui-select)");
        if (control?.localName === "ui-switch") {
          if (control.checked !== (value === true)) control.checked = value === true;
        } else if (control) {
          if ((control.value ?? null) !== value) control.value = value;
        } else {
          const text = row.querySelector(":scope > uc-settings-value");
          if (text) setText(text, String(value ?? ""));
        }
      }
    });

    if (dialog.open !== state.open) dialog.open = state.open;
  };

  let shown = { view: settingsView(instance.get()), section: currentSection(instance.get()), search: instance.get().search };
  const follow = () => {
    sync();
    const state = instance.get();
    const now = { view: settingsView(state), section: currentSection(state), search: state.search };
    const before = shown;
    shown = now;
    if (!state.open || (now.view === before.view && now.section === before.section && now.search === before.search)) return;
    part("uc-settings-main").scrollTop = 0;
    // Where one thing shows at a time, what had focus is gone: focus the section's heading, or the section it came back from.
    queueMicrotask(() => {
      if (now.view === "section" && visible(part("uc-settings-back")) && !visible(part("uc-settings-nav"))) {
        el.querySelector<HTMLElement>(":scope uc-settings-section:not([hidden]) > uc-settings-heading")?.focus({ preventScroll: true });
      } else if (now.view === "list" && before.view === "section") {
        part("uc-settings-nav-item[data-current] button")?.focus();
      }
    });
  };

  sync();
  return instance.subscribe(follow);
}

const block = (tag: string) => ({ tag: `uc-settings-${tag}`, display: "block" as const });

const parts = createParts(settings, {
  root: {
    tag: "uc-settings",
    display: "contents",
    events: { onSettingChange: "settingchange", onSettingAction: "settingaction", onSectionChange: "sectionchange" },
    state: {
      open: { get: (api) => api.getOpen(), set: (api, value) => api.setOpen(value === true) },
    },
    api: ["setOpen", "getOpen", "show", "showSection", "getSection", "setSearch", "getSearch", "setValue", "getValues", "act"],
    render: (el, instance) => render(el, instance),
  },
  layout: block("layout"),
  sidebar: block("sidebar"),
  nav: block("nav"),
  "nav-item": block("nav-item"),
  "nav-label": block("nav-label"),
  "nav-count": block("nav-count"),
  links: block("links"),
  main: block("main"),
  back: block("back"),
  results: block("results"),
  status: block("status"),
  hint: block("hint"),
  section: block("section"),
  heading: block("heading"),
  description: block("description"),
  group: block("group"),
  "group-heading": block("group-heading"),
  item: block("item"),
  "item-label": block("item-label"),
  "item-description": block("item-description"),
  value: block("value"),
  content: block("content"),
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcSettingsElement = parts.Root as unknown as { new (): UcSettingsElement; prototype: UcSettingsElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-settings": UcSettingsElement;
  }
}
