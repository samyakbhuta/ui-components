// The site's theme picker: Default, Studio, Terminal or Paper, shared by every page that shows the
// chat. The choice is kept in this browser, so it carries from page to page, and `?theme=paper`
// opens any page in one. Default is no theme at all: the components' own look.
import "@ui-sdk/web/select";
import "@ui-sdk/web/tooltip";
// The themes' fonts. A browser only downloads a face once a theme uses it.
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/jetbrains-mono";
import studio from "@samyakbhuta/ui-components/themes/studio.css?inline";
import terminal from "@samyakbhuta/ui-components/themes/terminal.css?inline";
import paper from "@samyakbhuta/ui-components/themes/paper.css?inline";
import "./styles/theme-picker.css";

export const THEMES: Record<string, string> = { studio, terminal, paper };
export const THEME_STORAGE = "site:theme";
const DEFAULT = "default";

const isTheme = (name: string | null | undefined): name is string => !!name && name in THEMES;

/** The theme this page should show: the address's `?theme=`, else the saved choice, else none. */
export function chosenTheme(): string | null {
  const asked = new URLSearchParams(location.search).get("theme");
  if (asked === DEFAULT) return null;
  if (isTheme(asked)) return asked;
  try {
    const saved = localStorage.getItem(THEME_STORAGE);
    return isTheme(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** Puts a theme's stylesheet on the page, or takes it off with `null`, and marks `<html>` with its name. */
export function applyTheme(name: string | null) {
  let style = document.getElementById("site-theme");
  if (!isTheme(name)) {
    style?.remove();
    delete document.documentElement.dataset.siteTheme;
    return;
  }
  if (!style) style = document.head.appendChild(Object.assign(document.createElement("style"), { id: "site-theme" }));
  style.textContent = THEMES[name];
  document.documentElement.dataset.siteTheme = name;
}

function save(name: string | null) {
  try {
    if (name) localStorage.setItem(THEME_STORAGE, name);
    else localStorage.removeItem(THEME_STORAGE);
  } catch {
    // Storage is blocked; the choice lasts until the page closes.
  }
  // A ?theme= in the address would win next time, so it follows the choice.
  const url = new URL(location.href);
  if (url.searchParams.has("theme")) {
    url.searchParams.delete("theme");
    history.replaceState(history.state, "", url);
  }
}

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
      <ui-select-item value="${DEFAULT}">Default</ui-select-item>
      <ui-select-item value="studio">Studio</ui-select-item>
      <ui-select-item value="terminal">Terminal</ui-select-item>
      <ui-select-item value="paper">Paper</ui-select-item>
    </ui-select-content>
  </ui-select>`;
}

/** Shows the chosen theme, and wires every picker on the page to change it. */
export function setUpThemePicker(root: ParentNode = document) {
  const current = chosenTheme();
  applyTheme(current);
  for (const picker of root.querySelectorAll<HTMLElement & { value: string | null }>(".theme-picker")) {
    picker.value = current ?? DEFAULT;
    picker.addEventListener("valuechange", (event) => {
      const value = String((event as CustomEvent<{ value: string }>).detail.value);
      const name = isTheme(value) ? value : null;
      applyTheme(name);
      save(name);
      for (const other of root.querySelectorAll<HTMLElement & { value: string | null }>(".theme-picker")) {
        if (other !== picker) other.value = value;
      }
    });
  }
}
