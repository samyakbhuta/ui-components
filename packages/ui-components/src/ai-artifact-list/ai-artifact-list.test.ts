import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import "./ai-artifact-list.ts";
import type { AiArtifactListElement } from "./ai-artifact-list.ts";
import { artifactList as artifactListPrimitive } from "./artifact-list.ts";

afterEach(() => document.body.replaceChildren());

const pages = () => [
  { id: "tip", title: "Tip calculator", updatedAt: "2026-12-20T18:00:00Z" },
  { id: "resume", title: "My resume", updatedAt: Date.parse("2026-12-22T09:30:00Z") },
];

async function mount(set = pages()) {
  document.body.innerHTML = `<ai-artifact-list></ai-artifact-list>`;
  const list = document.querySelector("ai-artifact-list") as AiArtifactListElement;
  list.pages = set;
  await settle();
  const events: { value: string; reason: string }[] = [];
  list.addEventListener("pageselect", ({ detail: { value, reason } }) => events.push({ value, reason }));
  const names = () => [...list.querySelectorAll("button")].map((button) => button.textContent);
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
  const { names } = await mount([{ id: "a", title: "A" }, ...pages(), { id: "b", title: " " }] as ReturnType<typeof pages>);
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
  checkServer(artifactListPrimitive, { pages: pages() }, `<root><heading></heading><items><item value="tip"><open value="tip"></open></item></items></root>`);
});
