import { screen, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, beforeEach, expect, test } from "vitest";
import "./ai-appearance.ts";
import { type AiAppearanceElement, type AppearanceChangeDetail, createAppearance, defaultAppearanceThemes, themePreview } from "./ai-appearance.ts";
import { appearancePicker } from "./picker.ts";

const root = document.documentElement;

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  for (const id of ["ai-appearance-theme", "ai-appearance-scheme"]) document.getElementById(id)?.remove();
  root.removeAttribute("data-ai-theme");
  root.removeAttribute("data-color-scheme");
});

async function mount(setup?: (picker: AiAppearanceElement) => void) {
  const picker = document.createElement("ai-appearance");
  // Each test gets its own appearance, so nothing carries over between them.
  picker.appearance = createAppearance({ storageKey: "test" });
  setup?.(picker);
  document.body.append(picker);
  await settle();
  const changes: string[] = [];
  picker.addEventListener("appearancechange", (event) => {
    const { value, reason } = (event as CustomEvent<AppearanceChangeDetail>).detail;
    changes.push(`${value.theme} ${value.mode} ${reason}`);
  });
  return { picker, changes, view: within(picker) };
}

test("shows the looks as radios and the modes as a segmented control, named for screen readers and agents", async () => {
  const { picker, view } = await mount();
  expect(screen.getByRole("group", { name: "Appearance" })).toBe(picker);
  const themes = view.getByRole("radiogroup", { name: "Theme" });
  expect(within(themes).getAllByRole("radio").map((radio) => radio.textContent?.trim() || radio.closest("label")?.textContent)).toHaveLength(5);
  expect(view.getByRole("radio", { name: "Paper" })).toBeTruthy();
  expect(view.getByRole("radio", { name: "Classic" }).getAttribute("aria-checked")).toBe("true");
  const modes = picker.querySelector("ui-segmented-control")!;
  expect(modes.getAttribute("aria-label")).toBe("Light or dark");
  expect([...modes.querySelectorAll("ui-segmented-control-item")].map((item) => item.textContent)).toEqual(["Light", "Dark", "Device"]);
  expect((modes as HTMLElement & { value: string }).value).toBe("system");
});

test("picking a look applies its stylesheet, marks the page and remembers it", async () => {
  const { picker, changes, view } = await mount();
  await userEvent.click(view.getByRole("radio", { name: "Paper" }));
  await settle();
  expect(changes).toEqual(["paper system item-press"]);
  expect(picker.value).toBeUndefined();
  expect(picker.api.getValue()).toEqual({ theme: "paper", mode: "system" });
  expect(root.getAttribute("data-ai-theme")).toBe("paper");
  const sheet = document.getElementById("ai-appearance-theme")!;
  expect(sheet.dataset.theme).toBe("paper");
  expect(sheet.textContent).toContain("--ui-font-reading");
  expect(localStorage.getItem("test:theme")).toBe("paper");
  expect(JSON.parse(localStorage.getItem("test:css")!).theme).toBe("paper");

  await userEvent.click(view.getByRole("radio", { name: "Classic" }));
  await settle();
  expect(document.getElementById("ai-appearance-theme")).toBeNull();
  expect(localStorage.getItem("test:css")).toBeNull();
});

test("picking a mode sets color-scheme on the page through data-color-scheme", async () => {
  const { picker, changes } = await mount();
  const dark = [...picker.querySelectorAll<HTMLElement>("ui-segmented-control-item")].find((item) => item.textContent === "Dark")!;
  await userEvent.click(dark);
  await settle();
  expect(changes).toEqual(["default dark item-press"]);
  expect(root.getAttribute("data-color-scheme")).toBe("dark");
  expect(document.getElementById("ai-appearance-scheme")!.textContent).toContain(':root[data-color-scheme="dark"]{color-scheme:dark;');
  expect(localStorage.getItem("test:mode")).toBe("dark");
});

test("a cancelled pick changes nothing", async () => {
  const { picker, view } = await mount();
  picker.addEventListener("appearancechange", (event) => event.preventDefault());
  await userEvent.click(view.getByRole("radio", { name: "Terminal" }));
  await settle();
  await Promise.resolve();
  expect(picker.api.getValue().theme).toBe("default");
  expect(root.getAttribute("data-ai-theme")).toBe("default");
  expect(localStorage.getItem("test:theme")).toBeNull();
});

test("controlled, a pick only asks; the app sets the value", async () => {
  const { picker, changes, view } = await mount((el) => {
    el.value = { theme: "studio", mode: "light" };
  });
  expect(view.getByRole("radio", { name: "Studio" }).getAttribute("aria-checked")).toBe("true");
  await userEvent.click(view.getByRole("radio", { name: "Paper" }));
  await settle();
  expect(changes).toEqual(["paper light item-press"]);
  expect(picker.api.getValue().theme).toBe("studio");
  expect(localStorage.getItem("test:theme")).toBeNull();
  picker.value = { theme: "paper", mode: "light" };
  await settle();
  expect(view.getByRole("radio", { name: "Paper" }).getAttribute("aria-checked")).toBe("true");
});

test("pickers that share an appearance stay in step, and follow changes made in code", async () => {
  const appearance = createAppearance({ storageKey: "shared" });
  document.body.innerHTML = "<ai-appearance></ai-appearance><ai-appearance></ai-appearance>";
  const [first, second] = [...document.querySelectorAll("ai-appearance")];
  first.appearance = appearance;
  second.appearance = appearance;
  await settle();
  first.api.setTheme("terminal");
  await settle();
  expect(second.api.getValue().theme).toBe("terminal");
  appearance.set({ mode: "dark" });
  await settle();
  expect(first.api.getValue()).toEqual({ theme: "terminal", mode: "dark" });
  expect(second.querySelector<HTMLElement & { value: string }>("ui-segmented-control")!.value).toBe("dark");
});

test("a saved choice is shown when the picker connects", async () => {
  localStorage.setItem("test:theme", "studio");
  localStorage.setItem("test:mode", "light");
  const { picker } = await mount();
  expect(picker.api.getValue()).toEqual({ theme: "studio", mode: "light" });
  expect(root.getAttribute("data-ai-theme")).toBe("studio");
});

test("apps add their own looks, rename and hide entries, and translate the words", async () => {
  const appearance = createAppearance({
    storageKey: "custom",
    themes: [...defaultAppearanceThemes.filter((theme) => theme.value !== "terminal"), { value: "brand", label: "Brand", href: "/brand.css", preview: { primary: "rebeccapurple" } }],
  });
  const { picker, view } = await mount((el) => {
    el.appearance = appearance;
    el.strings = { heading: "Apparence", light: "Clair", themeNames: { default: "Standard" } };
  });
  expect(within(view.getByRole("radiogroup", { name: "Theme" })).getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["default", "studio", "paper", "comic", "brand"]);
  expect(view.getByRole("radio", { name: "Standard" })).toBeTruthy();
  expect(picker.querySelector("ai-appearance-heading")!.textContent).toBe("Apparence");
  expect(picker.querySelector("ui-segmented-control-item")!.textContent).toBe("Clair");
  const brand = picker.querySelector<HTMLElement>('ai-appearance-theme[data-value="brand"]')!;
  expect(brand.style.getPropertyValue("--_ai-appearance-primary")).toBe("rebeccapurple");

  picker.api.setTheme("brand");
  await settle();
  const link = document.getElementById("ai-appearance-theme") as HTMLLinkElement;
  expect(link.tagName).toBe("LINK");
  expect(link.getAttribute("href")).toBe("/brand.css");
});

test("each tile is drawn from its theme's own tokens", () => {
  const paper = themePreview(defaultAppearanceThemes.find((theme) => theme.value === "paper")!);
  expect(paper.background).toBe("light-dark(#fcfcfa, #1a1917)");
  expect(paper.primary).toBe("light-dark(#1f5a47, #8fcbb1)");
  expect(paper.readingFont).toContain("Newsreader");
  const studio = themePreview(defaultAppearanceThemes.find((theme) => theme.value === "studio")!);
  expect(studio.readingFont).toBe(studio.font);
  expect(themePreview({ value: "default", label: "Classic" }).background).toBe("Canvas");
});

test("the head script applies a saved choice before the page draws", () => {
  const appearance = createAppearance({
    storageKey: "early",
    themes: [{ value: "default", label: "Classic" }, { value: "brand", label: "Brand", href: "/brand.css" }, ...defaultAppearanceThemes.slice(1), { value: "odd", label: "Odd", href: "/</script>.css" }],
  });
  const script = appearance.script();
  expect(script).not.toContain("</");

  localStorage.setItem("early:theme", "brand");
  localStorage.setItem("early:mode", "dark");
  delete (window as { __uiSdkStorage?: unknown }).__uiSdkStorage;
  new Function(script)();
  expect(root.getAttribute("data-ai-theme")).toBe("brand");
  expect(root.getAttribute("data-color-scheme")).toBe("dark");
  expect(document.getElementById("ai-appearance-scheme")).not.toBeNull();
  const link = document.getElementById("ai-appearance-theme") as HTMLLinkElement;
  expect(link.getAttribute("href")).toBe("/brand.css");
  expect(link.getAttribute("blocking")).toBe("render");
  link.remove();
  document.getElementById("ai-appearance-scheme")!.remove();

  // A theme given as text comes from the copy saved when it was applied.
  localStorage.setItem("early:theme", "studio");
  localStorage.setItem("early:css", JSON.stringify({ theme: "studio", css: ":root{--ui-primary:blue}" }));
  delete (window as { __uiSdkStorage?: unknown }).__uiSdkStorage;
  new Function(script)();
  expect(document.getElementById("ai-appearance-theme")!.textContent).toBe(":root{--ui-primary:blue}");
});

test("an agent picks a look and a mode by name", async () => {
  const { picker } = await mount();
  const agent = createAgent();
  const result = await agent.act({
    steps: [
      { ref: "Theme", action: "setValue", args: ["Paper"] },
      { ref: "Light or dark", action: "setValue", args: ["Dark"] },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  await settle();
  expect(picker.api.getValue()).toEqual({ theme: "paper", mode: "dark" });
});

test("the primitive renders on a server", () => {
  const markup = "<root><heading></heading><themes></themes><theme></theme><preview></preview><sample></sample><bar></bar><name></name><modes></modes></root>";
  checkServer(appearancePicker, { appearance: null, themes: defaultAppearanceThemes }, markup);
});
