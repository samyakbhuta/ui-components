import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import "./uc-settings.ts";
import { searchSettings, settings as settingsPrimitive } from "./settings.ts";
import type { SettingSection, UcSettingsElement } from "./uc-settings.ts";

// jsdom has no layout, and the shared stub says everything shows.
beforeEach(() => {
  vi.spyOn(Element.prototype, "checkVisibility").mockImplementation(function (this: Element) {
    return this.closest("[hidden]") === null;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const sections = (): SettingSection[] => [
  {
    id: "general",
    label: "General",
    icon: "general",
    items: [
      { id: "language", label: "Language", type: "select", options: ["English", { value: "hi", label: "Hindi" }], keywords: ["locale"] },
      { id: "enter", label: "Send with Enter", type: "switch", description: "Shift+Enter adds a new line." },
    ],
  },
  {
    id: "notifications",
    label: "Notifications",
    items: [
      { id: "sound", label: "Play a sound", type: "switch", group: "This device" },
      { id: "digest", label: "Email summary", type: "switch", group: "Email", disabled: true },
    ],
  },
  {
    id: "privacy",
    label: "Privacy",
    separated: true,
    keywords: ["security"],
    items: [
      { id: "delete", label: "Delete all chats", type: "button", action: "Delete…", confirm: "Deletes every chat", destructive: true },
      { id: "policy", label: "Policy", type: "link", action: "Read it", href: "https://example.com/policy", newTab: true },
      { id: "bad", label: "Bad link", type: "link", href: "javascript:alert(1)" },
      { id: "version", label: "Version", type: "text" },
    ],
  },
];

async function mount(setup?: (element: UcSettingsElement) => void) {
  const element = document.createElement("uc-settings");
  element.sections = sections();
  element.values = { language: "English", enter: true, version: "1.2" };
  setup?.(element);
  document.body.append(element);
  await settle();
  const events: { type: string; value: unknown; reason: string; source: string }[] = [];
  for (const type of ["settingchange", "settingaction", "sectionchange", "openchange"]) {
    element.addEventListener(type, (event) => {
      const { value, reason, source } = (event as CustomEvent).detail;
      events.push({ type, value, reason, source });
    });
  }
  const shown = () => [...element.querySelectorAll<HTMLElement>("uc-settings-section:not([hidden]) uc-settings-item:not([hidden])")].map((item) => item.getAttribute("value"));
  return { element, events, shown, view: within(element), user: userEvent.setup() };
}

async function opened(setup?: (element: UcSettingsElement) => void) {
  const mounted = await mount(setup);
  await mounted.user.click(mounted.view.getByRole("button", { name: "Settings" }));
  await settle();
  return mounted;
}

test("the button opens a modal dialog named Settings, on its first section, with the search box focused", async () => {
  const { view, events, shown } = await opened();
  expect(view.getByRole("dialog", { name: "Settings" })).toBeTruthy();
  expect(document.activeElement).toBe(view.getByRole("searchbox", { name: "Search settings" }));
  expect(shown()).toEqual(["language", "enter"]);
  expect(view.getByRole("button", { name: "General" }).getAttribute("aria-current")).toBe("true");
  expect(events).toMatchObject([{ type: "openchange", value: true, reason: "trigger-press" }]);
});

test("a section shows the built-in icon it names, or a copy of the app's own", async () => {
  const own = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  own.id = "own";
  const { view } = await opened((element) => {
    const [general, notifications, privacy] = sections();
    element.sections = [{ ...general!, icon: "account" }, { ...notifications!, icon: "people" }, { ...privacy!, icon: own }];
  });
  const icon = (name: string) => view.getByRole("button", { name }).querySelector("svg")!;
  expect(icon("General").dataset.icon).toBe("account");
  expect(icon("Notifications").dataset.icon).toBe("people");
  expect(icon("Notifications").innerHTML).not.toBe(icon("General").innerHTML);
  expect(icon("Privacy").id).toBe("own");
  expect(icon("Privacy")).not.toBe(own);
});

test("a section opens from the sidebar, and is still there the next time", async () => {
  const { view, events, shown, user, element } = await opened();
  await user.click(view.getByRole("button", { name: "Privacy" }));
  expect(shown()).toEqual(["delete", "policy", "bad", "version"]);
  expect(events.at(-1)).toMatchObject({ type: "sectionchange", value: "privacy", reason: "press" });
  await user.click(view.getByRole("button", { name: "Close" }));
  await settle();
  expect(element.open).toBe(false);
  await user.click(view.getByRole("button", { name: "Settings" }));
  expect(element.api.getSection()).toBe("privacy");
});

test("a change applies at once, and an app can refuse it", async () => {
  const { view, events, user, element } = await opened();
  const enter = view.getByRole("switch", { name: "Send with Enter", description: "Shift+Enter adds a new line." });
  expect(enter.getAttribute("aria-checked")).toBe("true");
  await user.click(enter);
  await settle();
  expect(events.at(-1)).toMatchObject({ type: "settingchange", value: { setting: "enter", value: false }, reason: "input" });
  expect(element.api.getValues().enter).toBe(false);

  element.addEventListener("settingchange", (event) => event.preventDefault());
  await user.click(enter);
  await settle();
  expect(enter.getAttribute("aria-checked")).toBe("false");
  expect(element.api.getValues().enter).toBe(false);
});

test("setting another property keeps a change, and new values load without an event", async () => {
  const { events, element, view } = await opened();
  element.api.setValue("enter", false);
  element.strings = { search: "Find" };
  await settle();
  expect(element.api.getValues().enter).toBe(false);
  events.length = 0;
  element.values = { enter: true, language: "hi" };
  await settle();
  expect(view.getByRole("switch", { name: "Send with Enter" }).getAttribute("aria-checked")).toBe("true");
  expect(view.getByRole("combobox", { name: "Language" }).textContent).toContain("Hindi");
  expect(events).toEqual([]);
});

test("search finds settings in every section, marks the words, and says how many", async () => {
  const { view, shown, user, element } = await opened();
  await user.type(view.getByRole("searchbox"), "sound");
  expect(shown()).toEqual(["sound"]);
  expect(element.querySelector("uc-settings-item[value='sound'] mark")!.textContent).toBe("sound");
  expect(view.getByRole("status").textContent).toBe("1 setting found");
  const nav = [...element.querySelectorAll<HTMLElement>("uc-settings-nav-item:not([hidden])")];
  expect(nav.map((item) => item.getAttribute("value"))).toEqual(["notifications"]);
  // The empty group's heading goes too.
  expect(view.queryByRole("heading", { name: "Email" })).toBeNull();

  // It works right there, from the keyboard.
  await user.keyboard("{Enter} ");
  await settle();
  expect(element.api.getValues().sound).toBe(true);

  await user.click(view.getByRole("button", { name: /Notifications/ }));
  expect(view.getByRole<HTMLInputElement>("searchbox").value).toBe("");
  expect(shown()).toEqual(["sound", "digest"]);
  expect(element.querySelector("mark")).toBeNull();
});

test("a search that finds nothing says so, and Escape clears it before it closes the dialog", async () => {
  const { view, shown, user, element } = await opened();
  await user.type(view.getByRole("searchbox"), "zebra");
  expect(shown()).toEqual([]);
  expect(view.getByRole("status").textContent).toBe("No settings match “zebra”.");
  await user.keyboard("{Escape}");
  await settle();
  expect(element.api.getSearch()).toBe("");
  expect(element.open).toBe(true);
  await user.keyboard("{Escape}");
  await settle();
  expect(element.open).toBe(false);
});

test("search looks in names, descriptions, options, keywords and sections, for every word in any order", () => {
  const find = (query: string) => searchSettings(sections(), query).flatMap(({ items }) => items);
  expect(find("LOCALE")).toEqual(["language"]);
  expect(find("hindi")).toEqual(["language"]);
  expect(find("new line")).toEqual(["enter"]);
  expect(find("enter send")).toEqual(["enter"]);
  expect(find("security")).toEqual(["delete", "policy", "bad", "version"]);
  expect(find("privacy delete")).toEqual(["delete"]);
  expect(find("  ")).toEqual([]);
});

test("buttons and links: an action fires, and only safe addresses are links", async () => {
  const { view, events, user, element } = await opened();
  await user.click(view.getByRole("button", { name: "Privacy" }));
  await user.click(view.getByRole("button", { name: "Delete…", description: "Delete all chats" }));
  expect(events.at(-1)).toMatchObject({ type: "settingaction", value: "delete", reason: "press" });
  const link = view.getByRole<HTMLAnchorElement>("link", { name: "Read it (opens in a new tab)" });
  expect(link.rel).toBe("noopener noreferrer");
  expect(element.querySelector("uc-settings-item[value='bad'] a")!.hasAttribute("href")).toBe(false);
  expect(element.querySelector("uc-settings-value")!.textContent).toBe("1.2");
});

test("your own element goes in a named group, found by its keywords, and stays the same one", async () => {
  const own = document.createElement("textarea");
  const withOwn = () => [...sections(), { id: "you", label: "You", items: [{ id: "about", label: "About you", keywords: ["bio"], content: own }] }];
  const { view, user, shown, element } = await opened((entry) => (entry.sections = withOwn()));
  await user.type(view.getByRole("searchbox"), "bio");
  expect(shown()).toEqual(["about"]);
  expect(view.getByRole("group", { name: "About you" }).contains(own)).toBe(true);
  own.focus();
  element.sections = withOwn();
  await settle();
  expect(document.activeElement).toBe(own);
});

test("new words change in place, without losing focus", async () => {
  const { view, element } = await opened();
  const enter = view.getByRole("switch", { name: "Send with Enter" });
  enter.focus();
  const next = sections();
  next[0]!.items[1]!.description = "Changed.";
  element.sections = next;
  await settle();
  expect(view.getByRole("switch", { name: "Send with Enter", description: "Changed." })).toBe(enter);
  expect(document.activeElement).toBe(enter);
});

test("an app opens it at a section from its own menu, without the button", async () => {
  const { element, shown, view } = await mount((entry) => (entry.noButton = true));
  expect(view.queryByRole("button", { name: "Settings" })).toBeNull();
  expect(element.api.show("nowhere")).toBe(false);
  expect(element.open).toBe(false);
  expect(element.api.show("notifications")).toBe(true);
  await settle();
  expect(element.open).toBe(true);
  expect(shown()).toEqual(["sound", "digest"]);
});

test("its shortcut opens it", async () => {
  const { element, user } = await mount((entry) => (entry.shortcut = "mod+,"));
  await user.keyboard("{Control>},{/Control}");
  await settle();
  expect(element.open).toBe(true);
});

test("words are text, never HTML, and can be translated", async () => {
  const { element, view } = await mount((entry) => {
    entry.strings = { title: "સેટિંગ્સ" };
    entry.sections = [{ id: "a", label: "<b>A</b>", items: [{ id: "x", label: "<img src=x>", type: "switch" }] }];
    entry.open = true;
  });
  expect(view.getByRole("dialog", { name: "સેટિંગ્સ" })).toBeTruthy();
  expect(view.getByRole("switch", { name: "<img src=x>" })).toBeTruthy();
  expect(element.querySelector("img, b")).toBeNull();
});

test("Enter in the search box goes to the first result, and does nothing without a search", async () => {
  const { view, user } = await opened();
  const box = view.getByRole("searchbox");
  await user.keyboard("{Enter}");
  expect(document.activeElement).toBe(box);
  await user.type(box, "hindi{Enter}");
  expect(document.activeElement).toBe(view.getByRole("combobox", { name: "Language" }));
});

test("a search set from code shows in the box, and its clear button empties it", async () => {
  const { view, user, element, shown } = await opened();
  element.api.setSearch("sound");
  await settle();
  expect(view.getByRole<HTMLInputElement>("searchbox").value).toBe("sound");
  await user.click(view.getByRole("button", { name: "Clear search" }));
  await settle();
  expect(element.api.getSearch()).toBe("");
  expect(shown()).toEqual(["language", "enter"]);
});

test("Space changes every switch that isn't disabled, and leaves a disabled one", async () => {
  const { view, user, element } = await opened();
  view.getByRole("switch", { name: "Send with Enter" }).focus();
  await user.keyboard(" ");
  await user.click(view.getByRole("button", { name: "Notifications" }));
  view.getByRole("switch", { name: "Play a sound" }).focus();
  await user.keyboard(" ");
  await settle();
  expect(element.api.getValues()).toMatchObject({ enter: false, sound: true });
  await user.click(view.getByRole("switch", { name: "Email summary" }));
  expect(element.api.setValue("digest", true)).toBe(false);
  expect(element.api.getValues().digest).toBeUndefined();
});

test("closing gives focus back to the button, and opening again starts without the last search", async () => {
  const { view, user, element, shown } = await opened();
  await user.type(view.getByRole("searchbox"), "sound");
  await user.click(view.getByRole("button", { name: "Close" }));
  await settle();
  expect(document.activeElement).toBe(view.getByRole("button", { name: "Settings" }));
  await user.keyboard("{Enter}");
  await settle();
  expect(element.api.getSearch()).toBe("");
  expect(shown()).toEqual(["language", "enter"]);
});

test("an agent does all of it by name, and needs a person to delete", async () => {
  const { element, events } = await mount();
  let approve = false;
  const agent = createAgent({ allow: (step) => !step.confirm || approve });
  const listed = () => agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");
  const act = async (ref: string, action: string, ...args: unknown[]) => {
    const done = await agent.act({ steps: [{ ref, action, args }] });
    await settle();
    return done;
  };
  const works = async (ref: string, action: string, ...args: unknown[]) => {
    const done = await act(ref, action, ...args);
    expect(done.ok, `${ref} ${action}: ${done.error?.message}`).toBe(true);
  };

  for (const entry of listed()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  await works("Settings", "setOpen", true);
  expect(element.open).toBe(true);
  for (const entry of listed()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  const labels = listed().map((entry) => entry.label);
  for (const label of ["Search settings", "General", "Notifications", "Privacy", "Language", "Send with Enter"]) expect(labels).toContain(label);

  await works("Language", "setValue", "Hindi");
  await works("Send with Enter", "setChecked", false);
  expect(element.api.getValues()).toMatchObject({ language: "hi", enter: false });
  expect(events.filter(({ type }) => type === "settingchange").map(({ source }) => source)).toEqual(["agent", "agent"]);

  await works("Search settings", "setValue", "sound");
  expect(element.api.getSearch()).toBe("sound");
  await works("Search settings", "clear");
  await works("Privacy", "press");
  expect(element.api.getSection()).toBe("privacy");
  expect((await act("Delete…", "press")).ok).toBe(false);
  expect(events.some(({ type }) => type === "settingaction")).toBe(false);
  approve = true;
  await works("Delete…", "press");
  expect(events.at(-1)).toMatchObject({ type: "settingaction", value: "delete", source: "agent" });
});

test("the primitive renders on a server", () => {
  checkServer(settingsPrimitive, { sections: sections(), defaultOpen: true }, "<root></root>");
});
