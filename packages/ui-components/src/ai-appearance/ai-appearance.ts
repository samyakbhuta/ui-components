import "@ui-sdk/web/radio";
import "@ui-sdk/web/segmented-control";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import type { Appearance, AppearanceMode, AppearanceTheme, AppearanceValue } from "./appearance.ts";
import { appearancePicker, type AppearanceReason, type AppearanceStrings } from "./picker.ts";
import styles from "./ai-appearance.css?inline";

export { appearanceModes, createAppearance, defaultAppearance, defaultAppearanceThemes, themeAttribute, themePreview, toAppearanceMode } from "./appearance.ts";
export type { Appearance, AppearanceMode, AppearanceOptions, AppearancePreview, AppearanceTheme, AppearanceValue } from "./appearance.ts";
export { appearancePicker, defaultAppearanceStrings } from "./picker.ts";
export type { AppearancePickerOptions, AppearanceReason, AppearanceStrings } from "./picker.ts";

/** What `appearancechange` carries in `event.detail`: the new `{ theme, mode }`, and how it was picked. */
export type AppearanceChangeDetail = { value: AppearanceValue; reason: AppearanceReason; source: ChangeSource };

/** The events this element fires, by name. */
export type AppearanceEvents = {
  appearancechange: CustomEvent<AppearanceChangeDetail>;
};

/** Every event `<ai-appearance>` takes listeners for: its own and the usual HTML ones. */
export interface AppearanceElementEventMap extends HTMLElementEventMap, AppearanceEvents {}

/**
 * `<ai-appearance>`: an appearance picker for an app's menu or settings: its looks as tiles drawn
 * in their own colours and fonts, and Light, Dark or Device. It applies the choice to the page and
 * remembers it. It's the `appearance` primitive (`picker.ts`) rendered as custom elements. See README.md.
 */
export interface AiAppearanceElement extends HTMLElement {
  /** Controls the choice. Setting it doesn't fire `appearancechange`. */
  value: AppearanceValue | undefined;
  /** Where the choice is kept and applied. `null` keeps it in the picker alone. */
  appearance: Appearance | null | undefined;
  themes: readonly AppearanceTheme[] | undefined;
  strings: Partial<AppearanceStrings> | undefined;
  api: {
    getValue(): AppearanceValue;
    /** Picks a theme, a mode or both, and fires `appearancechange`. Returns false when nothing changed or it was cancelled. */
    setValue(value: Partial<AppearanceValue>): boolean;
    setTheme(theme: string): boolean;
    setMode(mode: AppearanceMode): boolean;
  };
  addEventListener<K extends keyof AppearanceElementEventMap>(
    type: K,
    listener: (this: AiAppearanceElement, event: AppearanceElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof AppearanceElementEventMap>(
    type: K,
    listener: (this: AiAppearanceElement, event: AppearanceElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof appearancePicker>;
type Control = HTMLElement & { value: string | null };
type Detail = { value: string | null; reason: string; source: ChangeSource; event?: Event };

const make = (name: string) => document.createElement(name);
const previewKeys = ["background", "foreground", "primary", "muted", "border", "font", "readingFont", "radius"] as const;
const kebab = (key: string) => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

function render(el: HTMLElement, instance: Instance) {
  const own = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(`:scope ${selector}`)!;
  if (!el.querySelector(":scope > ai-appearance-heading")) {
    const themes = make("ai-appearance-themes");
    themes.append(make("ui-radio-group"));
    const modes = make("ai-appearance-modes");
    const control = make("ui-segmented-control");
    control.append(make("ui-segmented-control-indicator"));
    for (const mode of ["light", "dark", "system"]) {
      const item = make("ui-segmented-control-item");
      item.setAttribute("value", mode);
      control.append(item);
    }
    modes.append(control);
    el.replaceChildren(make("ai-appearance-heading"), themes, modes);

    // Each control reports its own reason and source, and the picker passes them on. A pick the
    // picker didn't take (cancelled, or controlled) is put back.
    const listen = (target: HTMLElement, apply: (value: string, detail: Detail) => boolean) =>
      target.addEventListener("valuechange", (event) => {
        const detail = (event as CustomEvent<Detail>).detail;
        if (detail.value === null || !apply(detail.value, detail)) event.preventDefault();
      });
    listen(themes.firstElementChild as HTMLElement, (value, { reason, source, event }) => instance.api.setTheme(value, { reason, source, event }));
    listen(control, (value, { reason, source, event }) => instance.api.setMode(value as AppearanceMode, { reason, source, event }));
  }

  const memory = remember(el, () => ({ themes: "" }));

  const sync = () => {
    const { themes, value, strings: s } = instance.get();
    const heading = own("ai-appearance-heading");
    heading.textContent = s.heading;
    const group = own<Control>("ai-appearance-themes > ui-radio-group");
    group.setAttribute("aria-label", s.themes);
    const control = own<Control>("ai-appearance-modes > ui-segmented-control");
    control.setAttribute("aria-label", s.modes);
    for (const item of control.querySelectorAll<HTMLElement>(":scope > ui-segmented-control-item")) {
      item.textContent = s[item.getAttribute("value") as "light" | "dark" | "system"];
    }

    const key = JSON.stringify(themes);
    if (key !== memory.themes) {
      memory.themes = key;
      group.replaceChildren(
        ...themes.map((theme) => {
          const tile = make("ai-appearance-theme");
          tile.dataset.value = theme.value;
          // A tile's colours are the theme's own data, not state, so they go on it as properties.
          for (const name of previewKeys) tile.style.setProperty(`--_ai-appearance-${kebab(name)}`, theme.preview[name] ?? "");
          const label = document.createElement("label");
          const radio = make("ui-radio");
          radio.setAttribute("value", theme.value);
          radio.append(make("ui-radio-indicator"));
          const preview = make("ai-appearance-preview");
          const sample = make("ai-appearance-sample");
          sample.textContent = "Aa";
          preview.append(sample, make("ai-appearance-bar"), make("ai-appearance-bar"), make("ai-appearance-bar"));
          const name = make("ai-appearance-name");
          name.textContent = theme.label;
          label.append(radio, preview, name);
          tile.append(label);
          return tile;
        }),
      );
    }
    if (group.value !== value.theme) group.value = value.theme;
    if (control.value !== value.mode) control.value = value.mode;
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(appearancePicker, {
  root: {
    tag: "ai-appearance",
    display: "block",
    events: { onValueChange: "appearancechange" },
    api: ["getValue", "setValue", "setTheme", "setMode"],
    render: (el, instance) => render(el, instance),
  },
  heading: { tag: "ai-appearance-heading", display: "block" },
  themes: { tag: "ai-appearance-themes", display: "block" },
  theme: { tag: "ai-appearance-theme", display: "block" },
  preview: { tag: "ai-appearance-preview", display: "block" },
  sample: { tag: "ai-appearance-sample", display: "block" },
  bar: { tag: "ai-appearance-bar", display: "block" },
  name: { tag: "ai-appearance-name", display: "block" },
  modes: { tag: "ai-appearance-modes", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiAppearanceElement = parts.Root as unknown as { new (): AiAppearanceElement; prototype: AiAppearanceElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-appearance": AiAppearanceElement;
  }
}
