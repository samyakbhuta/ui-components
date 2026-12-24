import { screen, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import "./ai-artifact-list.ts";
import type { AiArtifactListElement, ArtifactListPage } from "./ai-artifact-list.ts";
import { artifactList as artifactListPrimitive } from "./artifact-list.ts";

afterEach(() => document.body.replaceChildren());

const pages = () => [
  { id: "tip", title: "Tip calculator", updatedAt: "2026-12-20T18:00:00Z" },
  { id: "resume", title: "My resume", updatedAt: Date.parse("2026-12-22T09:30:00Z") },
];

async function mount(set: ArtifactListPage[] = pages(), attributes = "") {
  document.body.innerHTML = `<ai-artifact-list ${attributes}></ai-artifact-list>`;
  const list = document.querySelector("ai-artifact-list") as AiArtifactListElement;
  list.pages = set;
  await settle();
  const events: { value: string; reason: string }[] = [];
  list.addEventListener("pageselect", ({ detail: { value, reason } }) => events.push({ value, reason }));
  const names = () => [...list.querySelectorAll("ai-artifact-list-title")].map((title) => title.textContent);
  return { list, events, names, view: within(document.body) };
}

test("it's a navigation named Your pages, newest first, and hidden while empty", async () => {
  const { list, names, view } = await mount();
  view.getByRole("navigation", { name: "Your pages" });
  expect(view.getAllByRole("listitem")).toHaveLength(2);
  expect(names()).toEqual(["My resume", "Tip calculator"]);
  list.pages = [];
  await settle();
  expect(list.hidden).toBe(true);
});

test("without a time on every page, they stay in the order given", async () => {
  const { names } = await mount([{ id: "a", title: "A" }, ...pages(), { id: "b", title: " " }]);
  expect(names()).toEqual(["A", "Tip calculator", "My resume", "Page"]);
});

test("a press opens a page, and the open one is marked", async () => {
  const { list, events, view } = await mount();
  const button = view.getByRole("button", { name: "Open Tip calculator" });
  await userEvent.setup().click(button);
  expect(events).toEqual([{ value: "tip", reason: "press" }]);
  list.selected = "tip";
  await settle();
  expect(button.getAttribute("aria-current")).toBe("true");
  expect(view.getByRole("button", { name: "Open My resume" }).hasAttribute("aria-current")).toBe(false);
});

test("a page that moves to the top keeps its row and its focus", async () => {
  const { list, names, view } = await mount();
  const button = view.getByRole("button", { name: "Open Tip calculator" });
  button.focus();
  list.pages = pages().map((page) => (page.id === "tip" ? { ...page, title: "Split the bill", updatedAt: "2026-12-23T00:00:00Z" } : page));
  await settle();
  expect(names()).toEqual(["Split the bill", "My resume"]);
  expect(view.getByRole("button", { name: "Open Split the bill" })).toBe(button);
  expect(document.activeElement).toBe(button);
});

test("titles are text, never HTML", async () => {
  const { list, names } = await mount([{ id: "x", title: "<img src=x onerror=alert(1)>", updatedAt: 0 }]);
  expect(names()).toEqual(["<img src=x onerror=alert(1)>"]);
  expect(list.querySelector("img")).toBeNull();
});

test("api.select opens a page as a press does, and an agent can press one", async () => {
  const { list, events } = await mount();
  expect(list.api.select("nothing")).toBe(false);
  expect(list.api.select("resume")).toBe(true);
  const pressed = await createAgent({ allow: () => true }).act({ steps: [{ ref: "Open Tip calculator", action: "press" }] });
  expect(pressed.ok, pressed.error?.message).toBe(true);
  expect(events.map(({ value }) => value)).toEqual(["resume", "tip"]);
});

test("the primitive renders on a server", () => {
  checkServer(artifactListPrimitive, { pages: pages() }, `<root><heading></heading><items><item value="tip"><title></title><time></time></item></items></root>`);
});

const at = (daysAgo: number, hours: number, minutes = 0) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hours, minutes);
};
const clock = (time: Date) => new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(time);
const times = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>("ai-artifact-list-time")].map((time) => (time.hidden ? null : time.textContent));

test("each page says when it last changed, read after its name", async () => {
  const today = at(0, 9, 30);
  const yesterday = at(1, 16, 10);
  const { list, view } = await mount([
    { id: "a", title: "Today", updatedAt: today },
    { id: "b", title: "Yesterday", updatedAt: yesterday.toISOString() },
    { id: "c", title: "Long ago", updatedAt: new Date(2020, 11, 20, 12) },
    { id: "d", title: "No time" },
  ]);
  const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(2020, 11, 20));
  expect(times(list)).toEqual([`Today, ${clock(today)}`, `Yesterday, ${clock(yesterday)}`, date, null]);
  view.getByRole("button", { name: "Open Long ago", description: date });
  expect(view.getByRole("button", { name: "Open No time" }).hasAttribute("aria-describedby")).toBe(false);

  list.formatTime = (time, page) => (page.id === "a" ? "" : `${time.getFullYear()}!`);
  await settle();
  expect(times(list)).toEqual([null, `${yesterday.getFullYear()}!`, "2020!", null]);
});

test("pages with the same title are told apart by their time, even from the same day", async () => {
  const { list, view } = await mount(
    [
      { id: "old", title: "Asha's resume", updatedAt: new Date(2020, 11, 20, 9, 15) },
      { id: "new", title: "Asha's resume ", updatedAt: new Date(2020, 11, 20, 18, 40) },
      { id: "other", title: "Tip calculator", updatedAt: new Date(2020, 11, 20, 12) },
    ],
    'actions="delete"',
  );
  const [first, , last] = times(list);
  expect(first).toContain("40");
  expect(last).toContain("15");
  view.getByRole("button", { name: `Open Asha's resume, ${last}` });
  view.getByRole("button", { name: `Options for Asha's resume, ${last}` });
  view.getByRole("button", { name: "Open Tip calculator" });

  await userEvent.setup().click(view.getByRole("button", { name: `Options for Asha's resume, ${last}` }));
  await userEvent.setup().click(view.getByRole("menuitem", { name: "Delete" }));
  const dialog = await vi.waitFor(() => view.getByRole("alertdialog", { name: "Delete “Asha's resume”?" }));
  expect(dialog.textContent).toContain(`Last changed: ${last}.`);
});

test("there's no menu unless actions asks for one, and it can change", async () => {
  const { list, view } = await mount();
  expect(list.querySelector("ui-menu")).toBeNull();
  list.actions = ["delete", "rename"];
  await settle();
  await userEvent.setup().click(view.getByRole("button", { name: "Options for My resume" }));
  expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Rename", "Delete"]);
  expect(list.querySelector("ui-menu")!.getAttribute("presentation")).toBe("auto");
  list.actions = "";
  await settle();
  expect(list.querySelector("ui-menu")).toBeNull();
});

const choose = async (page: string, action: string) => {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `Options for ${page}` }));
  await user.click(screen.getByRole("menuitem", { name: action }));
  return user;
};
const nameField = async () => {
  const input = await vi.waitFor(() => screen.getByRole<HTMLInputElement>("textbox", { name: "Page name" }));
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  return input;
};

test("Rename edits the title in place: Enter saves, Escape cancels, and a refused name isn't kept", async () => {
  const { list, names } = await mount(pages(), 'actions="rename delete"');
  const renamed = vi.fn();
  list.addEventListener("pagerename", (event) => renamed(event.detail));

  let user = await choose("Tip calculator", "Rename");
  let input = await nameField();
  expect(input.value).toBe("Tip calculator");
  await user.clear(input);
  await user.type(input, "Split the bill{Enter}");
  expect(renamed).toHaveBeenCalledWith({ value: { id: "tip", title: "Split the bill" }, reason: "enter-key", source: "keyboard" });
  expect(names()).toEqual(["My resume", "Split the bill"]);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open Split the bill" }));

  user = await choose("Split the bill", "Rename");
  await user.type(await nameField(), " again{Escape}");
  expect(names()).toEqual(["My resume", "Split the bill"]);
  expect(renamed).toHaveBeenCalledOnce();

  list.addEventListener("pagerename", (event) => event.preventDefault());
  user = await choose("Split the bill", "Rename");
  input = await nameField();
  await user.clear(input);
  await user.type(input, "Nope{Enter}");
  expect(names()).toEqual(["My resume", "Split the bill"]);
});

test("new pages wait while one is being renamed, and Enter while composing doesn't save", async () => {
  const { list, names } = await mount(pages(), 'actions="rename"');
  const user = await choose("Tip calculator", "Rename");
  const input = await nameField();
  list.pages = pages().map((page) => (page.id === "tip" ? { ...page, updatedAt: "2026-12-23T00:00:00Z" } : page));
  await settle();
  expect(document.activeElement).toBe(input);
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
  expect(input.isConnected).toBe(true);
  await user.type(input, "s{Enter}");
  expect(names()).toEqual(["Tip calculators", "My resume"]);
});

test("Delete asks first, then takes the page away, moves focus on and says so", async () => {
  const { list, names, view } = await mount(pages(), 'actions="rename delete"');
  const deleted = vi.fn();
  list.addEventListener("pagedelete", (event) => deleted(event.detail.value, event.detail.reason));

  let user = await choose("My resume", "Delete");
  let dialog = await vi.waitFor(() => view.getByRole("alertdialog", { name: "Delete “My resume”?" }));
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await settle();
  expect(names()).toEqual(["My resume", "Tip calculator"]);
  expect(deleted).not.toHaveBeenCalled();

  user = await choose("My resume", "Delete");
  dialog = await vi.waitFor(() => view.getByRole("alertdialog"));
  await user.click(within(dialog).getByRole("button", { name: "Delete forever" }));
  await vi.waitFor(() => expect(deleted).toHaveBeenCalledWith("resume", "confirm-press"));
  expect(names()).toEqual(["Tip calculator"]);
  await vi.waitFor(() => expect(document.activeElement).toBe(view.getByRole("button", { name: "Open Tip calculator" })));
  await vi.waitFor(() => expect([...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ")).toContain("Deleted “My resume”"));
});

test("api.rename and api.remove fire the events, last through other changes, and new pages start over", async () => {
  const { list, names } = await mount();
  const seen: unknown[] = [];
  list.addEventListener("pagerename", ({ detail }) => seen.push([detail.value, detail.reason]));
  list.addEventListener("pagedelete", ({ detail }) => seen.push([detail.value, detail.reason]));
  expect(list.api.rename("resume", " CV ")).toBe(true);
  expect(list.api.rename("resume", "CV")).toBe(false);
  expect(list.api.rename("resume", " ")).toBe(false);
  expect(list.api.rename("nothing", "X")).toBe(false);
  expect(list.api.remove("tip")).toBe(true);
  expect(list.api.remove("tip")).toBe(false);
  list.selected = "resume";
  await settle();
  expect(names()).toEqual(["CV"]);
  expect(seen).toEqual([[{ id: "resume", title: "CV" }, "imperative"], ["tip", "imperative"]]);

  list.addEventListener("pagedelete", (event) => event.preventDefault());
  expect(list.api.remove("resume")).toBe(false);
  list.pages = pages();
  await settle();
  expect(names()).toEqual(["My resume", "Tip calculator"]);
});

test("an agent can rename a page, but the person is asked before it deletes one", async () => {
  const { names } = await mount(pages(), 'actions="rename delete"');
  const asked: string[] = [];
  let approve = false;
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm || approve;
    },
  });
  const opened = await agent.act({ steps: [{ ref: "Options for My resume", action: "press", args: ["Rename"] }] });
  expect(opened.ok, opened.error?.message).toBe(true);
  await nameField();
  const named = await agent.act({ steps: [{ ref: "Page name", action: "setValue", args: ["CV"] }] });
  expect(named.ok, named.error?.message).toBe(true);
  await vi.waitFor(() => expect(names()).toEqual(["CV", "Tip calculator"]));

  const remove = () =>
    agent.act({
      steps: [
        { ref: "Options for CV", action: "press", args: ["Delete"] },
        { ref: "Delete “CV”?", action: "press", args: ["Delete forever"] },
      ],
    });
  expect((await remove()).ok).toBe(false);
  await settle();
  expect(names()).toEqual(["CV", "Tip calculator"]);
  expect(asked).toEqual(["Deletes the page “CV”"]);
  approve = true;
  const removed = await remove();
  expect(removed.ok, removed.error?.message).toBe(true);
  await vi.waitFor(() => expect(names()).toEqual(["Tip calculator"]));
});

test("the primitive says a page was deleted, and hides once there are none", async () => {
  const view = mountPrimitive(artifactListPrimitive, { pages: [{ id: "a", title: "A" }] }, "<root><heading></heading><items></items></root>");
  try {
    expect(view.api.remove("a")).toBe(true);
    await view.settle();
    expect(view.part("root")!.hidden).toBe(true);
    expect(view.announced).toContain("Deleted “A”");
  } finally {
    view.unmount();
  }
});
