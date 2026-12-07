// The site's theme picker: Default, Studio, Terminal or Paper, shared by every page that shows the
// chat. The choice is kept in this browser, so it carries from page to page, and `?theme=paper`
// opens any page in one. Default is no theme at all: the components' own look.
import "@ui-sdk/web/select";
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

/** The picker's markup: a ui-sdk Select named "Theme". */
export function themePickerMarkup(className = "") {
  return `<ui-select class="theme-picker ${className}" default-value="${DEFAULT}" align-item-with-trigger="false">
    <ui-select-label class="theme-picker-label">Theme</ui-select-label>
    <ui-select-trigger><button type="button" class="theme-picker-trigger"><ui-select-value></ui-select-value></button></ui-select-trigger>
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
