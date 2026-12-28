import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { dailyBars } from "./daily-bars.ts";
import "./uc-daily-bars.ts";
import type { UcDailyBarsElement } from "./uc-daily-bars.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 4, 9) });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

const days = [
  { day: "2026-12-01", value: 0.03, note: "6 messages" },
  { day: "2026-12-02", value: 0, note: "2 messages" },
  { day: "2026-12-03", value: 0.12, note: "14 messages" },
  { day: "2026-12-04", value: 0.06, note: "9 messages" },
];

async function mount(setup: Partial<UcDailyBarsElement> = {}) {
  const element = document.createElement("uc-daily-bars");
  Object.assign(element, { label: "Cost each day", days, locale: "en-US", format: { style: "currency", currency: "USD" }, ...setup });
  document.body.append(element);
  await settle();
  const part = (name: string) => element.querySelector<HTMLElement>(`[data-slot="daily-bars-${name}"]`)!;
  const bars = () => [...element.querySelectorAll<HTMLElement>("uc-daily-bars-bar")];
  return { element, part, bars, view: within(element), user: userEvent.setup() };
}

test("a bar for each day, as tall as its share of the most, and a day with nothing keeps its place", async () => {
  const { bars, part, element } = await mount();
  expect(bars().map((bar) => bar.style.getPropertyValue("--daily-bars-share"))).toEqual(["25%", "0%", "100%", "50%"]);
  expect(bars().map((bar) => bar.hasAttribute("data-zero"))).toEqual([false, true, false, false]);
  expect(part("summary").textContent).toBe("Most in a day: $0.12");
  expect([...part("ends").children].map((end) => end.textContent)).toEqual(["Dec 1", "Today"]);
  expect(within(document.body).getByRole("group", { name: "Cost each day" })).toBe(element);
});

test("the arrow keys say each day in words, from the last", async () => {
  const { element, view, part, user, bars } = await mount();
  const slider = view.getByRole("slider", { name: "Cost each day" });
  expect(element.api.getReading()).toBe("");
  await user.tab();
  expect(document.activeElement).toBe(slider);
  await settle();
  expect(slider.getAttribute("aria-valuetext")).toBe("Today: $0.06, 9 messages");
  expect(part("reading").textContent).toBe("Today: $0.06, 9 messages");
  await user.keyboard("{ArrowLeft}{ArrowLeft}");
  await settle();
  expect(slider.getAttribute("aria-valuetext")).toBe("Dec 2: $0.00, 2 messages");
  expect(part("reading").textContent).toBe("Dec 2: $0.00, 2 messages");
  expect(bars().map((bar) => bar.hasAttribute("data-reading"))).toEqual([false, true, false, false]);
  await user.keyboard("{Home}");
  expect(element.api.getReading()).toBe("Dec 1: $0.03, 6 messages");
  await user.keyboard("{ArrowRight}");
  expect(element.api.getReading()).toBe("Dec 2: $0.00, 2 messages");
  slider.blur();
  await settle();
  expect(part("reading").textContent).toBe("");
  expect(part("summary").hasAttribute("data-idle")).toBe(false);
});

test("a reference line sits at its value, and its words describe the slider", async () => {
  const { element, part, view, bars } = await mount({ reference: 0.24, referenceLabel: "$0.24 a day fits $7.44" });
  expect(part("reference").hidden).toBe(false);
  // Above every day, so the days are drawn against it.
  expect(part("reference").style.getPropertyValue("--daily-bars-reference")).toBe("100%");
  expect(bars()[2]!.style.getPropertyValue("--daily-bars-share")).toBe("50%");
  expect(view.getByRole("slider").getAttribute("aria-describedby")).toBe(part("summary").id);
  expect(part("summary").textContent).toBe("Dashed line: $0.24 a day fits $7.44");
  element.referenceLabel = "";
  await settle();
  expect(part("summary").textContent).toBe("Dashed line: $0.24");
  element.reference = null;
  await settle();
  expect(part("reference").hidden).toBe(true);
});

test("Show as a list gives the same figures as a table, the latest first", async () => {
  const { view, user } = await mount({ strings: { valueHeading: "Cost", noteHeading: "Messages" } });
  const button = view.getByRole("button", { name: "Show as a list" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await user.click(button);
  await settle();
  expect(button.getAttribute("aria-expanded")).toBe("true");
  const table = view.getByRole("table", { name: "Cost each day" });
  expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Day", "Cost", "Messages"]);
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows.map((row) => row.getAttribute("value"))).toEqual(days.map((day) => day.day).reverse());
  expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([
    ["Today", "$0.06", "9 messages"],
    ["Dec 3", "$0.12", "14 messages"],
    ["Dec 2", "$0.00", "2 messages"],
    ["Dec 1", "$0.03", "6 messages"],
  ]);
});

test("without notes the list has no column for them", async () => {
  const { element } = await mount({ days: days.map(({ day, value }) => ({ day, value })) });
  expect(element.querySelectorAll("uc-daily-bars-heading:not([hidden])")).toHaveLength(2);
  expect(element.querySelectorAll("uc-daily-bars-row:first-child > :not([hidden])")).toHaveLength(2);
});

test("all zeros, no days, one day, and figures that aren't numbers", async () => {
  const { element, part, bars, view } = await mount({ days: days.map((day) => ({ ...day, value: 0 })) });
  expect(part("summary").textContent).toBe("Nothing on these days");
  expect(bars()).toHaveLength(4);
  element.days = [];
  await settle();
  expect(part("empty").hidden).toBe(false);
  expect(part("empty").textContent).toBe("No days yet.");
  expect(part("plot").hidden).toBe(true);
  expect(element.querySelector("ui-collapsible")!.hidden).toBe(true);
  element.days = [{ day: "2026-12-04", value: 5 }];
  await settle();
  expect(part("plot").hidden).toBe(false);
  expect(view.getByRole("slider").getAttribute("aria-valuetext")).toBe("Today: $5.00");
  expect([...part("ends").children].map((end) => end.textContent)).toEqual(["Today", ""]);
  element.days = [{ day: "Mon", value: null }, { day: "Tue", value: -3 }, { day: "Wed", value: Number.NaN }, { day: "Wed", value: 2 }];
  await settle();
  expect(bars().map((bar) => bar.style.getPropertyValue("--daily-bars-share"))).toEqual(["0%", "0%", "0%", "100%"]);
  expect(view.getByRole("slider").getAttribute("aria-valuetext")).toBe("Wed: $2.00");
});

test("new figures keep the day being read, and its bar", async () => {
  const { element, user, bars } = await mount();
  await user.tab();
  await user.keyboard("{ArrowLeft}");
  const bar = bars()[2]!;
  element.days = [...days.slice(1, 2), { ...days[2]!, value: 0.2 }, days[3]!, { day: "2026-12-05", value: 0.01 }];
  await settle();
  expect(element.api.getReading()).toBe("Dec 3: $0.20, 14 messages");
  expect(bars()[1]).toBe(bar);
});

test("figures that come after midnight move Today to the new day", async () => {
  const { element, part } = await mount();
  vi.setSystemTime(new Date(2026, 11, 5, 0, 5));
  element.days = [...days, { day: "2026-12-05", value: 0.01 }];
  await settle();
  expect(part("ends").lastElementChild!.textContent).toBe("Today");
  expect(element.querySelector("uc-daily-bars-row:nth-child(2) > uc-daily-bars-row-heading")!.textContent).toBe("Dec 4");
});

test("an agent reads every day in words, and not the slider", async () => {
  await mount();
  const snapshot = createAgent().snapshot();
  const entry = snapshot.find((item) => item.component === "daily-bars");
  expect(entry).toMatchObject({ label: "Cost each day" });
  expect(JSON.stringify(entry)).toContain("Dec 3: $0.12, 14 messages");
  expect(snapshot.some((item) => item.component === "slider")).toBe(false);
  for (const item of snapshot) if (item.component !== "closed") expect(item.label, item.component).toBeTruthy();
});

test("the primitive renders on a server", () => {
  checkServer(dailyBars, { days, reference: 0.05, locale: "en-US" }, `<root><plot><bars><bar value="2026-12-01"></bar></bars><reference></reference></plot></root>`);
});
