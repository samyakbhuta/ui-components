// The front page: package manager tabs that remember the choice, and Copy buttons on the code.
import "@samyakbhuta/ui-components/ai-chat";
import "@ui-sdk/web/button";
import "@ui-sdk/web/field";
import "@ui-sdk/web/password-input";
import "@ui-sdk/web/tabs";
import starterPage from "../examples/quick-start/index.html?raw";
import starterPackage from "../examples/quick-start/package.json?raw";
import starterReadme from "../examples/quick-start/README.md?raw";
import { frameworkStarters } from "./starters.ts";
import { addCopyButtons } from "./experiments/copy-code.ts";
import { setUpHomeChat } from "./home-chat.ts";
import { setUpThemePicker } from "./theme-picker.ts";

const tabs = document.querySelector<HTMLElement & { value: string | null }>(".home-install-tabs")!;
const key = "home:package-manager";
try {
  const saved = localStorage.getItem(key);
  if (saved && tabs.querySelector(`ui-tabs-tab[value="${CSS.escape(saved)}"]`)) tabs.value = saved;
} catch {
  // Storage is blocked; npm it is.
}
tabs.addEventListener("valuechange", (event) => {
  try {
    localStorage.setItem(key, String((event as CustomEvent<{ value: string }>).detail.value));
  } catch {
    // Storage is blocked; the choice lasts until the page closes.
  }
});

addCopyButtons(document.querySelector(".home")!);

/**
 * Opens a starter in StackBlitz by sending its files, the way StackBlitz's SDK does.
 * StackBlitz's import from GitHub never finishes for this repository, so this skips it, and
 * also works on preview deploys, before the starter is on main.
 */
function openInStackBlitz(title: string, open: string, files: Record<string, string>) {
  const form = Object.assign(document.createElement("form"), {
    method: "POST",
    action: `https://stackblitz.com/run?file=${encodeURIComponent(open)}`,
    target: "_blank",
    rel: "noopener",
    hidden: true,
  });
  const field = (name: string, value: string) =>
    form.append(Object.assign(document.createElement("input"), { type: "hidden", name, value }));
  field("project[title]", title);
  field("project[description]", "A working chat page with @samyakbhuta/ui-components");
  field("project[template]", "node");
  for (const [path, contents] of Object.entries(files)) field(`project[files][${path}]`, contents);
  document.body.append(form);
  form.submit();
  form.remove();
}

// The buttons need this script, so they show once it's here.
const stackblitz = document.querySelector<HTMLElement>(".home-stackblitz")!;
stackblitz.addEventListener("action", () =>
  openInStackBlitz("AI chat quick start", "index.html", {
    "index.html": starterPage,
    "package.json": starterPackage,
    "README.md": starterReadme,
  }),
);
stackblitz.hidden = false;

for (const button of document.querySelectorAll<HTMLElement>(".home-framework-stackblitz")) {
  const starter = frameworkStarters[button.dataset.starter!];
  button.addEventListener("action", () => openInStackBlitz(starter.title, starter.open, starter.files));
  button.hidden = false;
}

// The version `@beta` installs today, from jsDelivr's mirror of npm, which pages can read. The
// site deploys from main, which can be ahead of npm, so it doesn't use its own package.json.
const latest = document.querySelector<HTMLElement>(".home-version")!;
fetch("https://data.jsdelivr.com/v1/package/resolve/npm/@samyakbhuta/ui-components@beta")
  .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
  .then(({ version }: { version?: string }) => {
    if (!version || !/^[\w.+-]+$/.test(version)) return;
    latest.querySelector("a")!.textContent = version;
    latest.hidden = false;
  })
  .catch(() => {
    // Offline or blocked: the line stays hidden.
  });

setUpHomeChat(document.querySelector<HTMLElement>(".home-live")!);
setUpThemePicker();
