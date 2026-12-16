import { createChange, definePrimitive, type ChangeSource } from "@ui-sdk/core";
import { defaultAppearance, themePreview, toAppearanceMode, type Appearance, type AppearanceMode, type AppearancePreview, type AppearanceTheme, type AppearanceValue } from "./appearance.ts";

/** Every word `<ai-appearance>` shows or announces. Override any of them through `strings`. */
export type AppearanceStrings = {
  /** The heading over both controls. */
  heading: string;
  /** The theme tiles' group name, for screen readers and agents. */
  themes: string;
  /** The Light, Dark and Device control's name, for screen readers and agents. */
  modes: string;
  light: string;
  dark: string;
  /** Follows the device's light or dark setting. */
  system: string;
  /** Theme names by value, like `{ default: "Standard" }`. A theme left out shows its own `label`. */
  themeNames: Record<string, string>;
};

export const defaultAppearanceStrings: AppearanceStrings = {
  heading: "Appearance",
  themes: "Theme",
  modes: "Light or dark",
  light: "Light",
  dark: "Dark",
  system: "Device",
  themeNames: {},
};

/** Why the choice changed: a tile or mode was picked by pointer or key, or code or an agent set it. */
export type AppearanceReason = "item-press" | "list-navigation" | "imperative" | (string & {});

export type AppearancePickerOptions = {
  /** Controls the choice. Picks only ask, through `onValueChange`, until you set the new value. */
  value?: AppearanceValue;
  /** Where the choice is kept and applied. Defaults to `defaultAppearance()`; `null` keeps it in the picker alone. */
  appearance?: Appearance | null;
  /** The looks to show, to rename or hide some. Defaults to the appearance's own. */
  themes?: readonly AppearanceTheme[];
  strings?: Partial<AppearanceStrings>;
  onValueChange?: (value: AppearanceValue, details: { reason: AppearanceReason; source: ChangeSource }) => void;
};

/** One tile as the picker shows it. */
export type ShownTheme = { value: string; label: string; preview: AppearancePreview };

const shown = (options: AppearancePickerOptions) => {
  const appearance = options.appearance === undefined ? (typeof document === "undefined" ? null : defaultAppearance()) : options.appearance;
  const strings = { ...defaultAppearanceStrings, ...options.strings } as AppearanceStrings;
  const themes = (options.themes ?? appearance?.themes ?? []).map(
    (theme): ShownTheme => ({ value: theme.value, label: strings.themeNames[theme.value] ?? theme.label, preview: themePreview(theme) }),
  );
  return { appearance, strings, themes };
};

const valueOf = (value: Partial<AppearanceValue> | undefined, fallback: AppearanceValue): AppearanceValue => ({
  theme: typeof value?.theme === "string" ? value.theme : fallback.theme,
  mode: value?.mode === undefined ? fallback.mode : toAppearanceMode(value.mode),
});

const startValue = (base: ReturnType<typeof shown>): AppearanceValue => base.appearance?.get() ?? { theme: base.themes[0]?.value ?? "", mode: "system" };

export type AppearancePickerState = ReturnType<typeof shown> & { value: AppearanceValue };

export const appearancePicker = definePrimitive({
  name: "appearance",
  options: {
    value: "value",
    appearance: "value",
    themes: "value",
    strings: "value",
    onValueChange: "callback",
  },
  controlled: ["value"],
  state: (options: AppearancePickerOptions): AppearancePickerState => {
    const base = shown(options);
    return { ...base, value: valueOf(options.value, startValue(base)) };
  },
  sync: (options) => {
    const base = shown(options);
    return options.value === undefined ? base : { ...base, value: valueOf(options.value, startValue(base)) };
  },
  api: (context) => {
    const change = createChange(context);
    const get = () => context.store.get();
    const pick = (next: Partial<AppearanceValue>, options: { event?: Event; source?: ChangeSource; reason?: AppearanceReason }) => {
      const current = get().value;
      const value = valueOf(next, current);
      if (value.theme === current.theme && value.mode === current.mode) return false;
      const reason = options.reason ?? (options.event || options.source ? "item-press" : "imperative");
      const done = change("value", value, { reason, event: options.event, source: options.source });
      // Uncontrolled, the picker's own appearance applies and saves the choice; controlled, the app does.
      if (done && context.options().value === undefined) get().appearance?.set(value, { event: options.event });
      return done;
    };
    return {
      /** The theme and mode picked now. */
      getValue: (): AppearanceValue => ({ ...get().value }),
      /** Picks a theme, a mode or both, as a press does, and fires `appearancechange`. Returns false when nothing changed or it was cancelled. */
      setValue: (value: Partial<AppearanceValue>, options: { event?: Event; source?: ChangeSource; reason?: AppearanceReason } = {}) => pick(value, options),
      setTheme: (theme: string, options: { event?: Event; source?: ChangeSource; reason?: AppearanceReason } = {}) => pick({ theme }, options),
      setMode: (mode: AppearanceMode, options: { event?: Event; source?: ChangeSource; reason?: AppearanceReason } = {}) => pick({ mode }, options),
      /** Shows the appearance's choice when it changes elsewhere: another picker, another tab or code. */
      follow() {
        const { appearance } = get();
        if (!appearance || context.options().value !== undefined) return;
        const next = appearance.get();
        const { value } = get();
        if (next.theme !== value.theme || next.mode !== value.mode) context.store.set({ value: next });
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state, part) => ({
        "aria-labelledby": `${part.id}-heading`,
        "data-theme": state.value.theme,
        "data-mode": state.value.mode,
      }),
      // While connected, the picker applies its appearance and follows it.
      bind: (_el, part) => {
        let current: Appearance | null | undefined;
        let stop: (() => void) | undefined;
        const attach = () => {
          const { appearance } = part.store.get();
          if (appearance === current) return;
          stop?.();
          stop = undefined;
          current = appearance;
          if (!appearance) return;
          const end = appearance.start();
          const off = appearance.subscribe(() => part.api.follow());
          part.api.follow();
          stop = () => {
            off();
            end();
          };
        };
        attach();
        const unsubscribe = part.store.subscribe(attach);
        return () => {
          unsubscribe();
          stop?.();
        };
      },
    }),
    heading: slot({
      attrs: (_state, part) => ({ id: `${part.id}-heading` }),
    }),
    themes: slot({}),
    theme: slot({}),
    // The tile's drawing says nothing a screen reader needs: the radio's name is the theme's name.
    preview: slot({
      attrs: () => ({ "aria-hidden": "true" }),
    }),
    sample: slot({}),
    bar: slot({}),
    name: slot({}),
    modes: slot({}),
  }),
  // Its tiles and modes are ui-sdk's Radio Group and Segmented Control, which agents pick from by name.
  agent: { actions: [] },
});
