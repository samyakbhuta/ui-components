import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import "./ai-card-list.ts";
import { type AiCardListElement, type CardListItem } from "./ai-card-list.ts";
import { cardList } from "./card-list.ts";

afterEach(() => document.body.replaceChildren());

const reminders: CardListItem[] = [
  { value: "water", title: "Water the plants", text: "Next: today, 6:00 PM", status: "On", tone: "good" },
  { value: "pomodoro", title: "Do Pomodoro", text: "Every 25 min · next 5:44 PM", status: "On", tone: "good" },
  { value: "news", title: "Morning news", status: "Paused", tone: "paused" },
];

async function mount(setup: (list: AiCardListElement) => void) {
  document.body.insertAdjacentHTML("beforeend", `<ai-card-list heading="Your reminders"></ai-card-list>`);
  const list = document.querySelector("ai-card-list")!;
  setup(list);
  await settle();
  const opened: string[] = [];
  list.addEventListener("cardopen", (event) => opened.push(`${event.detail.value} ${event.detail.reason}`));
  return { list, opened, view: within(list) };
}

test("a group named by its heading and count, with a row for each card", async () => {
  const { list, view } = await mount((l) => (l.items = reminders));
  expect(within(document.body).getByRole("group", { name: "Your reminders · 3" })).toBe(list);
  const rows = within(view.getByRole("list")).getAllByRole("listitem");
  expect(rows).toHaveLength(3);
  const water = within(rows[0]).getByRole("button");
  expect(water.textContent).toBe("Water the plantsNext: today, 6:00 PMOn");
  // A row without a line under it hides that part.
  expect(rows[2].querySelector<HTMLElement>("[data-slot='card-list-item-text']")!.hidden).toBe(true);
  expect(rows.map((row) => row.getAttribute("data-tone"))).toEqual(["good", "good", "paused"]);
});

test("rows open by press, by keyboard and from code", async () => {
  const user = userEvent.setup();
  const { list, opened, view } = await mount((l) => (l.items = reminders));
  await user.click(view.getByRole("button", { name: /Do Pomodoro/ }));
  view.getByRole("button", { name: /Morning news/ }).focus();
  await user.keyboard("{Enter}");
  expect(list.api.open("water")).toBe(true);
  expect(list.api.open("nothing")).toBe(false);
  expect(opened).toEqual(["pomodoro press", "news press", "water imperative"]);
});

test("new items keep the rows they share, so focus stays; a warning says so in words", async () => {
  const { list, view } = await mount((l) => (l.items = reminders));
  const news = view.getByRole("button", { name: /Morning news/ });
  news.focus();
  list.items = [{ value: "late", title: "2Min reminder", status: "Stopped", tone: "warning" }, ...reminders.slice(1)];
  await settle();
  expect(view.getByRole("button", { name: /Morning news/ })).toBe(news);
  expect(document.activeElement).toBe(news);
  expect(view.getByRole("button", { name: /2Min reminder/ }).textContent).toContain("Stopped, Needs attention");
  expect(view.queryByRole("button", { name: /Water the plants/ })).toBeNull();
});

test("strings change the heading", async () => {
  const { list } = await mount((l) => {
    l.items = reminders;
    l.strings = { heading: (heading, count) => `${heading} (${count})` };
  });
  expect(list.querySelector("[data-slot='card-list-heading']")!.textContent).toBe("Your reminders (3)");
});

test("an agent opens a row by its value", async () => {
  const { opened } = await mount((l) => (l.items = reminders));
  const result = await createAgent().act({ steps: [{ ref: "Your reminders · 3", action: "open", args: ["news"] }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(opened).toEqual(["news imperative"]);
});

test("the primitive renders on a server", () => {
  checkServer(cardList, { heading: "Your reminders", items: reminders }, "<root><heading></heading><items></items></root>");
});
