import { within } from "@testing-library/dom";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, test } from "vitest";
import { directionOf, formatMoney, marketFormat, toNumbers } from "../market.ts";
import "./market-price.ts";
import { price as pricePrimitive } from "./price.ts";

async function mount(markup: string) {
  document.body.innerHTML = markup;
  await settle();
  return document.querySelector("market-price")!;
}

const text = (el: Element, part: string) => el.querySelector(`[data-part='${part}']`)!.textContent;

test("it shows the price, and the change and percent since the close, in rupees grouped in lakhs", async () => {
  const ticker = await mount(`<market-price symbol="RELIANCE" name="Reliance Industries" price="1234567.5" previous-close="1200000"></market-price>`);
  expect(within(document.body).getByRole("group", { name: "Reliance Industries (RELIANCE)" })).toBe(ticker);
  expect(text(ticker, "symbol")).toBe("RELIANCE");
  expect(text(ticker, "name")).toBe("Reliance Industries");
  expect(text(ticker, "price")).toBe("₹12,34,567.50");
  expect(text(ticker, "amount")).toBe("+₹34,567.50");
  expect(text(ticker, "percent")).toBe("(+2.88%)");
  expect(text(ticker, "arrow")).toBe("▲");
  expect(ticker.querySelector("[data-part='arrow']")!.getAttribute("aria-hidden")).toBe("true");
  expect(ticker.getAttribute("direction")).toBe("up");
  expect(ticker.api.getChange()).toEqual({ change: 34567.5, percent: expect.closeTo(0.0288, 4) });
});

test("a fall is red and down, and no change is flat with no arrow", async () => {
  const ticker = await mount(`<market-price symbol="HDFCBANK" price="1708.90" previous-close="1719.40"></market-price>`);
  expect(ticker.getAttribute("direction")).toBe("down");
  expect(text(ticker, "amount")).toBe("-₹10.50");
  expect(text(ticker, "percent")).toBe("(-0.61%)");
  expect(text(ticker, "arrow")).toBe("▼");
  ticker.price = 1719.4;
  await settle();
  expect(ticker.getAttribute("direction")).toBe("flat");
  expect(text(ticker, "amount")).toBe("₹0.00");
  expect(text(ticker, "arrow")).toBe("");
});

test("currency, locale and decimals change how numbers are written; an empty currency writes plain numbers", async () => {
  const ticker = await mount(`<market-price symbol="AAPL" price="1229.87" previous-close="1227.47" currency="USD" locale="en-US"></market-price>`);
  expect(text(ticker, "price")).toBe("$1,229.87");
  ticker.currency = "";
  ticker.decimals = 1;
  await settle();
  expect(text(ticker, "price")).toBe("1,229.9");
  expect(text(ticker, "amount")).toBe("+2.4");
  // An unknown currency code shows beside the number rather than throwing.
  expect(formatMoney(5, marketFormat({ currency: "NOPE" }))).toBe("NOPE 5.00");
});

test("without a price it shows a dash, and without a close it shows no change", async () => {
  const ticker = await mount(`<market-price symbol="TCS"></market-price>`);
  expect(text(ticker, "price")).toBe("—");
  expect(ticker.querySelector<HTMLElement>("[data-part='change']")!.hidden).toBe(true);
  expect(ticker.querySelector<HTMLElement>("[data-part='name']")!.hidden).toBe(true);
  expect(within(document.body).getByRole("group", { name: "TCS" })).toBe(ticker);
  ticker.price = "3,895.20";
  await settle();
  expect(text(ticker, "price")).toBe("₹3,895.20");
  expect(ticker.querySelector<HTMLElement>("[data-part='change']")!.hidden).toBe(true);
});

test("each new price ticks up or down, and the flash's name alternates so it runs again", async () => {
  const ticker = await mount(`<market-price symbol="TCS" price="100" previous-close="99"></market-price>`);
  expect(ticker.hasAttribute("tick")).toBe(false);
  ticker.price = 101;
  await settle();
  expect(ticker.getAttribute("tick")).toBe("up");
  expect(ticker.dataset.tickParity).toBe("odd");
  ticker.price = 102;
  await settle();
  expect(ticker.getAttribute("tick")).toBe("up");
  expect(ticker.dataset.tickParity).toBe("even");
  ticker.price = 98;
  await settle();
  expect(ticker.getAttribute("tick")).toBe("down");
  expect(ticker.getAttribute("direction")).toBe("down");
});

test("an agent reads the price by the instrument's name", async () => {
  await mount(`<market-price symbol="TCS" name="Tata Consultancy Services" price="3895.2" previous-close="3871.05"></market-price>`);
  const entry = createAgent()
    .snapshot()
    .find((item) => item.label === "Tata Consultancy Services (TCS)");
  expect(entry).toMatchObject({ component: "price", value: 3895.2, actions: [] });
});

test("strings replace its words", async () => {
  const ticker = await mount(`<market-price symbol="TCS"></market-price>`);
  ticker.strings = { empty: "Waiting…", label: (symbol) => `${symbol} price` };
  await settle();
  expect(text(ticker, "price")).toBe("Waiting…");
  expect(ticker.getAttribute("aria-label")).toBe("TCS price");
});

test("the primitive renders on a server, with the same attributes", () => {
  const markup = "<root></root>";
  checkServer(pricePrimitive, { symbol: "TCS", price: 101, previousClose: 100 }, markup);
  const view = mountPrimitive(pricePrimitive, { symbol: "TCS", price: 99, previousClose: 100 }, markup);
  try {
    expect(view.part("root")!.getAttribute("direction")).toBe("down");
    expect(view.part("root")!.getAttribute("aria-label")).toBe("TCS");
  } finally {
    view.unmount();
  }
});

test("the shared helpers read numbers and directions", () => {
  expect(toNumbers("1, 2.5 x 3")).toEqual([1, 2.5, 3]);
  expect(toNumbers([1, "2", null])).toEqual([1, 2]);
  expect(directionOf(0.004)).toBe("flat");
  expect(directionOf(0.006)).toBe("up");
  expect(directionOf(null)).toBe("flat");
  expect(marketFormat({ decimals: 9 }).decimals).toBe(2);
});
