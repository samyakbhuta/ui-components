import { createColorScheme, createLocalStorage, createPreference, preferencesScript, type ChangeReason } from "@ui-sdk/core";
import studio from "../../themes/studio.css?inline";
import terminal from "../../themes/terminal.css?inline";
import paper from "../../themes/paper.css?inline";
import comic from "../../themes/comic.css?inline";

/** Light, Dark, or `system` to follow the device ("Device" on screen). */
export type AppearanceMode = "light" | "dark" | "system";

/** What a person picked: a theme's `value` and a mode. */
export type AppearanceValue = { theme: string; mode: AppearanceMode };

/**
 * The colours, fonts and corner a tile is drawn in. Colours can use `light-dark()`, so a tile
 * follows Light and Dark like the theme does. Left out, they're read from the theme's `css`.
 */
export type AppearancePreview = {
  background: string;
  foreground: string;
  primary: string;
  muted: string;
  border: string;
  font: string;
  /** The face replies are set in, for the tile's "Aa". Defaults to `font`. */
  readingFont?: string;
  radius: string;
};

/**
 * One look people can pick. A theme with neither `href` nor `css` puts no stylesheet on the page,
 * like Classic, which leaves the app's own look.
 */
export type AppearanceTheme = {
  value: string;
  label: string;
  /** The stylesheet's address. The head script loads it before the first paint. */
  href?: string;
  /** The stylesheet itself, as text, for a theme without an address. */
  css?: string;
  preview?: Partial<AppearancePreview>;
};

const neutral: AppearancePreview = {
  background: "Canvas",
  foreground: "CanvasText",
  primary: "CanvasText",
  muted: "color-mix(in srgb, CanvasText 12%, Canvas)",
  border: "color-mix(in srgb, CanvasText 20%, Canvas)",
  font: "system-ui, sans-serif",
  radius: "0.5rem",
};

/** The looks the package ships: Classic (no theme), Studio, Terminal, Paper and Comic. */
export const defaultAppearanceThemes: readonly AppearanceTheme[] = [
  { value: "default", label: "Classic" },
  { value: "studio", label: "Studio", css: studio },
  { value: "terminal", label: "Terminal", css: terminal },
  { value: "paper", label: "Paper", css: paper },
  { value: "comic", label: "Comic", css: comic },
];

const token = (css: string, name: string) => css.match(new RegExp(`${name}\\s*:\\s*([^;]+);`))?.[1].trim();

/** A tile's look, from what the theme gives, else from the tokens in its `css`, else a plain one. */
export function themePreview(theme: AppearanceTheme): AppearancePreview {
  const css = theme.css ?? "";
  const font = token(css, "--ui-font-sans");
  const read: Partial<AppearancePreview> = {
    background: token(css, "--ui-background"),
    foreground: token(css, "--ui-foreground"),
    primary: token(css, "--ui-primary"),
    muted: token(css, "--ui-muted"),
    border: token(css, "--ui-border"),
    font,
    readingFont: token(css, "--ui-font-reading") ?? font,
    radius: token(css, "--ui-radius"),
  };
  const preview = { ...neutral };
  for (const source of [read, theme.preview ?? {}]) {
    for (const [key, value] of Object.entries(source)) if (value) preview[key as keyof AppearancePreview] = value;
  }
  preview.readingFont ??= preview.font;
  return preview;
}

export const appearanceModes: readonly AppearanceMode[] = ["light", "dark", "system"];
export const toAppearanceMode = (value: unknown): AppearanceMode => (appearanceModes.includes(value as AppearanceMode) ? (value as AppearanceMode) : "system");

/** The attribute on `<html>` that names the theme on screen. */
export const themeAttribute = "data-ai-theme";
const themeId = "ai-appearance-theme";
const schemeId = "ai-appearance-scheme";
// The mode as CSS: the themes' light-dark() colours follow color-scheme on :root. Bundlers that
// rewrite light-dark() for older browsers (lightningcss, as in Vite) read --lightningcss-light and
// --lightningcss-dark instead, which only their own color-scheme rules set, so these set them too.
const light = "--lightningcss-light:initial;--lightningcss-dark: ";
const dark = "--lightningcss-light: ;--lightningcss-dark:initial";
const schemeCss = [
  `:root[data-color-scheme="system"]{color-scheme:light dark;${light}}`,
  `@media (prefers-color-scheme:dark){:root[data-color-scheme="system"]{${dark}}}`,
  `:root[data-color-scheme="light"]{color-scheme:light;${light}}`,
  `:root[data-color-scheme="dark"]{color-scheme:dark;${dark}}`,
].join("");

export type AppearanceOptions = {
  /** The looks to offer, in order. Defaults to `defaultAppearanceThemes`. */
  themes?: readonly AppearanceTheme[];
  /** The look before anything is saved. Defaults to the first theme. */
  defaultTheme?: string;
  /** The mode before anything is saved. Defaults to `system`. */
  defaultMode?: AppearanceMode;
  /** The localStorage key the choice is saved under, as `<key>:theme` and `<key>:mode`. An empty string saves nothing. */
  storageKey?: string;
};

/**
 * The appearance an app keeps: the theme (a ui-sdk preference) and Light, Dark or Device (ui-sdk's
 * color scheme), saved in this browser. `start()` applies it to the page; every `<ai-appearance>`
 * that shares it stays in step. Create one per app, in its own module.
 */
export function createAppearance(options: AppearanceOptions = {}) {
  const seen = new Set<string>();
  const themes = (options.themes ?? defaultAppearanceThemes).filter((theme) => theme && theme.value && !seen.has(theme.value) && seen.add(theme.value));
  if (!themes.length) throw new Error("createAppearance needs at least one theme.");
  const values = themes.map((theme) => theme.value);
  const key = options.storageKey ?? "ai-appearance";
  const theme = createPreference<string>({
    values,
    defaultValue: options.defaultTheme && values.includes(options.defaultTheme) ? options.defaultTheme : values[0],
    attribute: themeAttribute,
    global: true,
    storage: key ? createLocalStorage(`${key}:theme`) : undefined,
  });
  const colorScheme = createColorScheme({
    defaultValue: toAppearanceMode(options.defaultMode),
    global: true,
    storage: key ? createLocalStorage(`${key}:mode`) : undefined,
  });
  // A theme given as text has no address for the head script, so a copy is kept for it.
  const cache = key ? createLocalStorage(`${key}:css`) : undefined;

  const get = (): AppearanceValue => ({ theme: theme.get().value, mode: colorScheme.get().value });

  const applyTheme = (name: string) => {
    const chosen = themes.find((item) => item.value === name);
    const current = document.getElementById(themeId);
    if (!chosen?.href && !chosen?.css) {
      current?.remove();
      cache?.remove();
      return;
    }
    if (chosen.css) cache?.set(JSON.stringify({ theme: chosen.value, css: chosen.css }));
    else cache?.remove();
    if (current?.dataset.theme === chosen.value) return;
    let next: HTMLLinkElement | HTMLStyleElement;
    if (chosen.href) {
      next = Object.assign(document.createElement("link"), { rel: "stylesheet", href: chosen.href });
      // The old look stays until the new one has loaded, so nothing flashes in between.
      if (current) {
        current.removeAttribute("id");
        const done = () => current.remove();
        next.addEventListener("load", done, { once: true });
        next.addEventListener("error", done, { once: true });
      }
    } else {
      next = document.createElement("style");
      next.textContent = chosen.css!;
      current?.remove();
    }
    next.id = themeId;
    next.dataset.theme = chosen.value;
    document.head.append(next);
  };

  const apply = () => {
    const root = document.documentElement;
    if (!document.getElementById(schemeId)) document.head.append(Object.assign(document.createElement("style"), { id: schemeId, textContent: schemeCss }));
    const { theme: name, mode } = get();
    root.setAttribute(themeAttribute, name);
    root.setAttribute(colorScheme.attribute, mode);
    applyTheme(name);
  };

  let users = 0;
  let stop: (() => void) | undefined;

  return {
    themes: themes as readonly AppearanceTheme[],
    /** The theme, as a ui-sdk preference on `data-ai-theme`. */
    theme,
    /** Light, Dark or Device, as ui-sdk's color scheme on `data-color-scheme`. */
    colorScheme,
    get,
    /** Changes the theme, the mode or both, saves them, and applies them while started. Returns whether anything changed. */
    set(next: Partial<AppearanceValue>, change?: { reason?: ChangeReason; event?: Event }) {
      let changed = false;
      if (next.theme !== undefined && next.theme !== theme.get().value) changed = theme.set(next.theme, change) || changed;
      if (next.mode !== undefined && next.mode !== colorScheme.get().value) changed = colorScheme.set(toAppearanceMode(next.mode), change) || changed;
      return changed;
    },
    /** Hears every change, from this page, another tab or the device's scheme. Returns the function that stops it. */
    subscribe(listener: (value: AppearanceValue) => void) {
      const hear = () => listener(get());
      const stops = [theme.subscribe(hear), colorScheme.subscribe(hear)];
      return () => stops.forEach((end) => end());
    },
    /**
     * Applies the choice to the page and keeps it applied: the theme's stylesheet in `<head>`,
     * `data-ai-theme` and `data-color-scheme` on `<html>`, and `color-scheme` on `:root` from them.
     * Every `<ai-appearance>` starts it while connected. Returns the function that stops it.
     */
    start() {
      users += 1;
      if (users === 1) {
        apply();
        const stops = [theme.subscribe(apply), colorScheme.subscribe(apply)];
        stop = () => stops.forEach((end) => end());
      }
      let done = false;
      return () => {
        if (done) return;
        done = true;
        users -= 1;
        if (users === 0) stop?.();
      };
    },
    /**
     * The inline script for `<head>` that applies the saved choice before the first paint, so the
     * page never flashes the wrong look. Put it in a `<script>` after the page's own stylesheets.
     */
    script() {
      const hrefs = Object.fromEntries(themes.filter((item) => item.href).map((item) => [item.value, item.href]));
      const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
      const own = `(function(d,h,c,u,k){try{var r=d.documentElement,t=r.getAttribute(${json(themeAttribute)}),s=d.createElement("style");s.id=${json(schemeId)};s.textContent=c;d.head.appendChild(s);var e;if(h[t]){e=d.createElement("link");e.rel="stylesheet";e.href=h[t];e.setAttribute("blocking","render")}else if(k){var v=JSON.parse(localStorage.getItem(k)||"null");if(v&&v.theme===t){e=d.createElement("style");e.textContent=v.css}}if(e){e.id=u;e.setAttribute("data-theme",t);d.head.appendChild(e)}}catch(x){}})(document,${json(hrefs)},${json(schemeCss)},${json(themeId)},${json(key ? `${key}:css` : "")})`;
      return `${preferencesScript([theme, colorScheme])};${own}`;
    },
  };
}

export type Appearance = ReturnType<typeof createAppearance>;

let shared: Appearance | undefined;

/** The appearance every `<ai-appearance>` uses unless it's given another: the package's five looks, saved under `ai-appearance`. */
export function defaultAppearance(): Appearance {
  return (shared ??= createAppearance());
}
