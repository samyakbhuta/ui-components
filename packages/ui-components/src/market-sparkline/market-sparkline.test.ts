import { within } from "@testing-library/dom";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, test } from "vitest";
import "./market-sparkline.ts";
import { sparkline as sparklinePrimitive, sparklinePoints } from "./sparkline.ts";

async function mount(markup: string) {
  document.body.innerHTML = markup;
  await settle();
  return document.querySelector("market-sparkline")!;
}

test("it's an image named by its label and a summary of the prices", async () => {
  const chart = await mount(`<market-sparkline label="RELIANCE today" values="2921.7 2930, 2915 2945.1" previous-close="2921.70"></market-sparkline>`);
  expect(within(document.body).getByRole("img", { name: "RELIANCE today: ₹2,945.10, up ₹23.40 (0.80%). Low ₹2,915.00, high ₹2,945.10." })).toBe(chart);
  expect(chart.getAttribute("trend")).toBe("up");
  expect(chart.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
  expect(chart.api.getFacts()).toMatchObject({ first: 2921.7, last: 2945.1, low: 2915, high: 2945.1, direction: "up" });
});

test("a fall is down, measured from the first price without a close", async () => {
  const chart = await mount(`<market-sparkline values="200 190 180"></market-sparkline>`);
  expect(chart.getAttribute("trend")).toBe("down");
  expect(chart.getAttribute("aria-label")).toBe("Price trend: ₹180.00, down ₹20.00 (10.00%). Low ₹180.00, high ₹200.00.");
  chart.values = [200, 210, 200];
  await settle();
  expect(chart.getAttribute("trend")).toBe("flat");
  expect(chart.getAttribute("aria-label")).toContain("₹200.00, unchanged.");
});

test("it draws the line, the area under it, and the previous close dashed", async () => {
  const chart = await mount(`<market-sparkline values="10 20 15" previous-close="5"></market-sparkline>`);
  const line = chart.querySelector("[data-part='line']")!;
  expect(line.getAttribute("points")).toBe("0,66.667 50,0 100,33.333");
  expect(chart.querySelector("[data-part='area']")!.getAttribute("d")).toBe("M0,100 L0,66.667 L50,0 L100,33.333 L100,100 Z");
  const baseline = chart.querySelector("[data-part='baseline']")!;
  expect(baseline.getAttribute("y1")).toBe("100");
  expect(baseline.hasAttribute("visibility")).toBe(false);
  chart.previousClose = null;
  await settle();
  expect(baseline.getAttribute("visibility")).toBe("hidden");
});

test("with fewer than two prices it draws nothing and says so", async () => {
  const chart = await mount(`<market-sparkline label="TCS today" values="3895"></market-sparkline>`);
  expect(chart.getAttribute("aria-label")).toBe("TCS today: No prices yet.");
  expect(chart.querySelector("[data-part='line']")!.hasAttribute("points")).toBe(false);
  expect(chart.api.getFacts()).toBeNull();
});

test("a flat line sits in the middle", () => {
  expect(sparklinePoints([5, 5, 5], null).points.map(([, y]) => y)).toEqual([50, 50, 50]);
});

test("an agent reads the latest price, named by the summary", async () => {
  await mount(`<market-sparkline label="TCS today" values="1 2 3" currency="" decimals="0"></market-sparkline>`);
  expect(createAgent().snapshot().find((item) => item.component === "sparkline")).toMatchObject({ label: "TCS today: 3, up 2 (200.00%). Low 1, high 3.", value: 3 });
});

test("strings replace the summary", async () => {
  const chart = await mount(`<market-sparkline values="1 2"></market-sparkline>`);
  chart.strings = { label: "Trend", summary: (facts) => `ends at ${facts.last}` };
  await settle();
  expect(chart.getAttribute("aria-label")).toBe("Trend: ends at 2");
});

test("the primitive renders on a server", () => {
  checkServer(sparklinePrimitive, { values: [1, 2, 3], label: "TCS" }, "<root></root>");
  const view = mountPrimitive(sparklinePrimitive, { values: "3 2 1" }, "<root></root>");
  try {
    expect(view.part("root")!.getAttribute("trend")).toBe("down");
    expect(view.part("root")!.getAttribute("role")).toBe("img");
  } finally {
    view.unmount();
  }
});
