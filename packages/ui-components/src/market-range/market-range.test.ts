import { within } from "@testing-library/dom";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, test } from "vitest";
import "./market-range.ts";
import { range as rangePrimitive } from "./range.ts";

async function mount(markup: string) {
  document.body.innerHTML = markup;
  await settle();
  return document.querySelector("market-range")!;
}

test("it's a meter named by its label, with the price and the whole range in its value text", async () => {
  const range = await mount(`<market-range low="2915" high="2951" value="2942"></market-range>`);
  const meter = within(document.body).getByRole("meter", { name: "Day's range" });
  expect(meter.getAttribute("aria-valuenow")).toBe("2942");
  expect(meter.getAttribute("aria-valuemin")).toBe("2915");
  expect(meter.getAttribute("aria-valuemax")).toBe("2951");
  expect(meter.getAttribute("aria-valuetext")).toBe("₹2,942.00, between ₹2,915.00 and ₹2,951.00");
  expect(meter.style.getPropertyValue("--meter-value")).toBe("75%");
  expect(range.api.getPosition()).toBe(0.75);
  const ends = range.querySelector("[data-part='ends']")!;
  expect(ends.getAttribute("aria-hidden")).toBe("true");
  expect(ends.textContent).toBe("₹2,915.00₹2,951.00");
});

test("a label, new values and swapped ends", async () => {
  const range = await mount(`<market-range label="52-week range" low="3217.90" high="2220.30" value="2945.10"></market-range>`);
  const meter = within(document.body).getByRole("meter", { name: "52-week range" });
  expect(meter.getAttribute("aria-valuemin")).toBe("2220.3");
  expect(meter.getAttribute("aria-valuemax")).toBe("3217.9");
  range.value = 5000;
  await settle();
  // Held at the end, though the meter keeps the value it was given.
  expect(range.api.getPosition()).toBe(1);
});

test("a day that hasn't moved sits in the middle", async () => {
  const range = await mount(`<market-range low="100" high="100" value="100"></market-range>`);
  expect(range.api.getPosition()).toBe(0.5);
  expect(within(document.body).getByRole("meter").style.getPropertyValue("--meter-value")).toBe("50%");
});

test("without all three numbers nothing shows", async () => {
  const range = await mount(`<market-range low="100" high="120"></market-range>`);
  expect(range.hasAttribute("empty")).toBe(true);
  expect(range.querySelector<HTMLElement>("[data-part='meter']")!.hidden).toBe(true);
  range.value = 110;
  await settle();
  expect(range.hasAttribute("empty")).toBe(false);
  expect(within(document.body).getByRole("meter").getAttribute("aria-valuenow")).toBe("110");
});

test("an agent reads the meter, and not the range again", async () => {
  await mount(`<market-range low="10" high="20" value="15" currency=""></market-range>`);
  const snapshot = createAgent().snapshot();
  expect(snapshot.find((item) => item.component === "meter")).toMatchObject({ label: "Day's range", value: 15, min: 10, max: 20 });
  expect(snapshot.some((item) => item.component === "range")).toBe(false);
});

test("strings replace its words", async () => {
  const range = await mount(`<market-range low="10" high="20" value="15"></market-range>`);
  range.strings = { label: "Today", valueLabel: (value) => `at ${value}` };
  await settle();
  expect(within(document.body).getByRole("meter", { name: "Today" }).getAttribute("aria-valuetext")).toBe("at 15");
});

test("the primitive renders on a server", () => {
  checkServer(rangePrimitive, { low: 1, high: 2, value: 1.5 }, "<root></root>");
  const view = mountPrimitive(rangePrimitive, { low: 1, high: 2 }, "<root></root>");
  try {
    expect(view.part("root")!.hasAttribute("empty")).toBe(true);
  } finally {
    view.unmount();
  }
});
