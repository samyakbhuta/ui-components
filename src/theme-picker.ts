// The site's theme picker: Classic, Studio, Terminal, Paper or Comic, shared by every page that shows the
// chat. The choice is kept in this browser, so it carries from page to page, and `?theme=paper`
// opens any page in one. Classic (`default`) is no theme at all: the components' own look.
import "@ui-sdk/web/select";
import "@ui-sdk/web/tooltip";
// The themes' fonts. A browser only downloads a face once a theme uses it.
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/shantell-sans";
import { createAppearance, defaultAppearanceThemes } from "@samyakbhuta/ui-components/ai-appearance";
import "./styles/theme-picker.css";

const DEFAULT = "default";

/**
 * The site's appearance, from the package's own `createAppearance`: the choice is kept in
 * localStorage as `site:theme` and `site:mode`, and every picker on a page shares it, the Select
 * in each header and the `<ai-appearance>` demo alike.
 */
export const siteAppearance = createAppearance({ themes: defaultAppearanceThemes, storageKey: "site" });

const isTheme = (name: string | null | undefined): name is string => !!name && siteAppearance.themes.some((theme) => theme.value === name);

// A palette, for where the picker shows as an icon alone.
const PALETTE = `<svg class="theme-picker-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2Z"/><circle cx="7.5" cy="11.5" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/></svg>`;

/**
 * The picker's markup: a ui-sdk Select named "Theme". With `compact`, the trigger also carries a
 * palette icon and a tooltip naming it, so a page can show the icon alone where room is short
 * (add `theme-picker-compact` styles for that width); `compact` is the tooltip content's class.
 */
export function themePickerMarkup(className = "", { compact }: { compact?: string } = {}) {
  const trigger = `<ui-select-trigger><button type="button" class="theme-picker-trigger">${compact ? PALETTE : ""}<ui-select-value></ui-select-value></button></ui-select-trigger>`;
  return `<ui-select class="theme-picker ${compact ? "theme-picker-compact" : ""} ${className}" default-value="${DEFAULT}" align-item-with-trigger="false">
    <ui-select-label class="theme-picker-label">Theme</ui-select-label>
    ${compact ? `<ui-tooltip type="label"><ui-tooltip-trigger>${trigger}</ui-tooltip-trigger><ui-tooltip-content class="${compact}" data-agent-hidden>Theme</ui-tooltip-content></ui-tooltip>` : trigger}
    <ui-select-content class="theme-picker-list" hidden>
      <ui-select-item value="${DEFAULT}">Classic</ui-select-item>
      <ui-select-item value="studio">Studio</ui-select-item>
      <ui-select-item value="terminal">Terminal</ui-select-item>
      <ui-select-item value="paper">Paper</ui-select-item>
      <ui-select-item value="comic">Comic</ui-select-item>
    </ui-select-content>
  </ui-select>`;
}

/** Shows the chosen theme, and wires every picker on the page to change it. `?theme=` picks one as the page opens. */
export function setUpThemePicker(root: ParentNode = document) {
  const url = new URL(location.href);
  const asked = url.searchParams.get("theme");
  if (isTheme(asked)) siteAppearance.set({ theme: asked });
  if (url.searchParams.has("theme")) {
    url.searchParams.delete("theme");
    history.replaceState(history.state, "", url);
  }
  siteAppearance.start();
  const pickers = () => root.querySelectorAll<HTMLElement & { value: string | null }>(".theme-picker");
  const show = () => {
    const { theme } = siteAppearance.get();
    // Pages read the tokens with their old colours as fallbacks, and style by this mark.
    if (theme === DEFAULT) delete document.documentElement.dataset.siteTheme;
    else document.documentElement.dataset.siteTheme = theme;
    for (const picker of pickers()) if (picker.value !== theme) picker.value = theme;
  };
  show();
  siteAppearance.subscribe(show);
  for (const picker of pickers()) {
    picker.addEventListener("valuechange", (event) => {
      const value = String((event as CustomEvent<{ value: string }>).detail.value);
      if (isTheme(value)) siteAppearance.set({ theme: value });
    });
  }
}
