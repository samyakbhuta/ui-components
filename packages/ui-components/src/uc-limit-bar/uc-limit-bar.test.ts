import { within } from "@testing-library/dom";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import { limitBar, limitStatus } from "./limit-bar.ts";
import "./uc-limit-bar.ts";
import type { UcLimitBarElement } from "./uc-limit-bar.ts";

afterEach(() => document.body.replaceChildren());

async function mount(setup: Partial<UcLimitBarElement> = {}) {
  const element = document.createElement("uc-limit-bar");
  Object.assign(element, { label: "December so far", value: 1.4, max: 2, locale: "en-US", format: { style: "currency", currency: "USD" }, ...setup });
  document.body.append(element);
  await settle();
  const part = (name: string) => element.querySelector<HTMLElement>(`[data-slot="limit-bar-${name}"]`)!;
  return { element, part, meter: () => within(element).getByRole("meter", { name: "December so far" }) };
}

test("a meter named by its label, with the figures and the mark in its value text", async () => {
  const { element, meter, part } = await mount({ mark: 1.8 });
  expect(meter().getAttribute("aria-valuenow")).toBe("1.4");
  expect(meter().getAttribute("aria-valuemax")).toBe("2");
  expect(meter().getAttribute("aria-valuetext")).toBe("$1.40 of $2.00. Even pace today: $1.80");
  expect(part("amount").textContent).toBe("$1.40 of $2.00");
  expect(part("mark").hidden).toBe(false);
  expect(part("mark").style.getPropertyValue("--limit-bar-mark")).toBe("90%");
  expect(part("key").hidden).toBe(true);
  element.markLabel = "An even pace";
  await settle();
  expect(part("key").hidden).toBe(false);
  expect(part("key").textContent).toBe("An even pace");
  expect(meter().getAttribute("aria-valuetext")).toBe("$1.40 of $2.00. An even pace: $1.80");
});

test("each status has its own words, as the value grows", async () => {
  const { element, part } = await mount({ mark: 1.5 });
  const now = () => [element.dataset.status, part("words").textContent!.trim(), element.api.getStatus()];
  expect(now()).toEqual(["within", "$0.60 left", "within"]);
  element.value = 1.6;
  await settle();
  expect(now()).toEqual(["heading-over", "Heading over $2.00", "heading-over"]);
  element.value = 2;
  await settle();
  expect(now()).toEqual(["over", "Reached $2.00", "over"]);
  element.value = 2.25;
  await settle();
  expect(now()).toEqual(["over", "$0.25 over $2.00", "over"]);
});

test("the status rule", () => {
  expect(limitStatus(5, 10)).toBe("within");
  expect(limitStatus(5, 10, 5)).toBe("within");
  expect(limitStatus(6, 10, 5)).toBe("heading-over");
  expect(limitStatus(10, 10, 10)).toBe("over");
});

test("your own words, detail and status win, and a status it doesn't know is worked out", async () => {
  const { element, part } = await mount({ status: "heading-over", words: "Heading for about $2.10", detail: "Keep to $0.05 a day." });
  expect(element.dataset.status).toBe("heading-over");
  expect(part("words").textContent!.trim()).toBe("Heading for about $2.10");
  expect(part("detail").textContent).toBe("Keep to $0.05 a day.");
  element.status = "fine";
  element.detail = "";
  await settle();
  expect(element.dataset.status).toBe("within");
  expect(part("detail").hidden).toBe(true);
});

test("no-header hides the figures above the bar, which keeps its name", async () => {
  const { part, meter } = await mount({ noHeader: true });
  expect(part("header").hidden).toBe(true);
  expect(meter()).toBeTruthy();
});

test("without a limit nothing shows, and it comes back with one", async () => {
  const { element } = await mount({ max: null });
  expect(element.hasAttribute("data-empty")).toBe(true);
  element.max = 0;
  await settle();
  expect(element.hasAttribute("data-empty")).toBe(true);
  element.setAttribute("max", "3");
  await settle();
  expect(element.hasAttribute("data-empty")).toBe(false);
});

test("a format of your own, and strings", async () => {
  const { part } = await mount({ format: (value) => `${value} credits`, strings: { within: ({ left, max }) => `${left} of ${max} to go` }, value: 5, max: 20 });
  expect(part("amount").textContent).toBe("5 credits of 20 credits");
  expect(part("words").textContent!.trim()).toBe("15 credits of 20 credits to go");
});

test("an agent reads the meter, and not the bar again", async () => {
  await mount();
  const snapshot = createAgent().snapshot();
  expect(snapshot.find((item) => item.component === "meter")).toMatchObject({ label: "December so far", value: 1.4, max: 2 });
  expect(snapshot.some((item) => item.component === "limit-bar")).toBe(false);
});

test("the primitive renders on a server", () => {
  checkServer(limitBar, { value: 1, max: 2, mark: 1.5, locale: "en-US" }, "<root><mark></mark></root>");
});
