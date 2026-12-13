import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, test, vi } from "vitest";
import "./market-order.ts";
import { defaultOrderStrings, type MarketOrderElement, order as orderPrimitive, orderError } from "./market-order.ts";

async function mount(markup = `<market-order symbol="TCS" last-price="3895.20"></market-order>`, setup?: (ticket: MarketOrderElement) => void) {
  document.body.innerHTML = markup;
  const ticket = document.querySelector("market-order")!;
  setup?.(ticket);
  await settle();
  const events: string[] = [];
  ticket.addEventListener("valuechange", (event) => events.push(`change ${JSON.stringify(event.detail.value)} ${event.detail.reason}`));
  ticket.addEventListener("ordersubmit", (event) => events.push(`submit ${JSON.stringify(event.detail.value)} ${event.detail.reason}`));
  return { ticket, events, view: within(ticket) };
}

const announced = () => [...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ");

async function type(input: HTMLElement, text: string) {
  const user = userEvent.setup();
  await user.clear(input);
  await user.type(input, text);
  input.blur();
  await settle();
}

test("it starts as one share to buy at market, with an estimate and a button that says what it'll do", async () => {
  const { ticket, view } = await mount();
  expect(within(document.body).getByRole("group", { name: "Order TCS" })).toBe(ticket);
  expect(view.getByRole("radio", { name: "Buy" }).getAttribute("aria-checked")).toBe("true");
  expect(view.getByRole("radio", { name: "Market" }).getAttribute("aria-checked")).toBe("true");
  expect((view.getByRole("textbox", { name: "Quantity" }) as HTMLInputElement).value).toBe("1");
  expect(view.queryByRole("textbox", { name: "Limit price" })).toBeNull();
  expect(ticket.querySelector("[data-part='estimate']")!.textContent).toBe("Approx. ₹3,895.20");
  expect(view.getByRole("button", { name: "Buy 1 TCS" }).closest("ui-button")!.getAttribute("data-agent-confirm")).toBe(
    "Places an order to buy 1 TCS at the market price",
  );
  expect(ticket.getAttribute("side")).toBe("buy");
  expect(ticket.api.getValue()).toEqual({ side: "buy", type: "market", quantity: 1, price: null });
});

test("choosing Sell and Limit and typing a price changes the draft, the estimate and the button", async () => {
  const user = userEvent.setup();
  const { ticket, events, view } = await mount();
  await user.click(view.getByRole("radio", { name: "Sell" }));
  await user.click(view.getByRole("radio", { name: "Limit" }));
  await type(view.getByRole("textbox", { name: "Quantity" }), "12");
  await type(view.getByRole("textbox", { name: "Limit price" }), "3950.05");
  expect(ticket.getAttribute("side")).toBe("sell");
  expect(ticket.getAttribute("type")).toBe("limit");
  expect(ticket.querySelector("[data-part='estimate']")!.textContent).toBe("Approx. ₹47,400.60");
  expect(view.getByRole("button", { name: "Sell 12 TCS" }).closest("ui-button")!.getAttribute("data-agent-confirm")).toBe(
    "Places an order to sell 12 TCS at ₹3,950.05 or better",
  );
  expect(events[0]).toBe('change {"side":"sell","type":"market","quantity":1,"price":null} item-press');
  expect(events.at(-1)).toBe('change {"side":"sell","type":"limit","quantity":12,"price":3950.05} input-change');

  await user.click(view.getByRole("button", { name: "Sell 12 TCS" }));
  expect(events.at(-1)).toBe('submit {"symbol":"TCS","side":"sell","type":"limit","quantity":12,"price":3950.05} press');
  // Back at market, the price stays in the draft but isn't sent.
  await user.click(view.getByRole("radio", { name: "Market" }));
  expect(ticket.api.getValue().price).toBe(3950.05);
  expect(ticket.api.submit()).toBe(true);
  expect(events.at(-1)).toBe('submit {"symbol":"TCS","side":"sell","type":"market","quantity":12,"price":null} imperative');
});

test("it checks lots, ticks and the maximum, says why, and the message goes once the fields are right", async () => {
  const { ticket, events, view } = await mount(`<market-order symbol="NIFTY FUT" lot-size="75" max-quantity="300" currency=""></market-order>`);
  expect((view.getByRole("textbox", { name: "Quantity" }) as HTMLInputElement).value).toBe("75");
  ticket.api.setQuantity(100);
  expect(ticket.api.submit()).toBe(false);
  await settle();
  const error = ticket.querySelector<HTMLElement>("[data-part='error']")!;
  expect(error.textContent).toBe("Quantity must be a multiple of 75.");
  expect(error.hidden).toBe(false);
  expect(ticket.hasAttribute("invalid")).toBe(true);
  const button = view.getByRole("button", { name: "Buy 100 NIFTY FUT" });
  expect(button.getAttribute("aria-describedby")).toBe(error.id);
  await vi.waitFor(() => expect(announced()).toContain("Quantity must be a multiple of 75."));

  ticket.api.setQuantity(375);
  await settle();
  expect(error.textContent).toBe("Quantity can't be more than 300.");
  ticket.api.setValue({ quantity: 150, type: "limit", price: 24410.03 });
  await settle();
  expect(error.textContent).toBe("Price must be a multiple of 0.05.");
  ticket.api.setPrice(24410.05);
  await settle();
  expect(error.hidden).toBe(true);
  expect(ticket.hasAttribute("invalid")).toBe(false);
  expect(button.hasAttribute("aria-describedby")).toBe(false);
  expect(events.filter((event) => event.startsWith("submit"))).toEqual([]);
});

test("the rules on their own", () => {
  const rules = { lotSize: 1, tickSize: 0.05, maxQuantity: null };
  const s = defaultOrderStrings;
  expect(orderError({ side: "buy", type: "market", quantity: null, price: null }, rules, s)).toBe("Enter a quantity.");
  expect(orderError({ side: "buy", type: "limit", quantity: 1, price: null }, rules, s)).toBe("Enter a limit price.");
  // Floating point doesn't trip the tick check.
  expect(orderError({ side: "buy", type: "limit", quantity: 1, price: 0.3 }, rules, s)).toBeNull();
  expect(orderError({ side: "buy", type: "limit", quantity: 1, price: 1234.55 }, rules, s)).toBeNull();
});

test("a cancelled ordersubmit says it didn't go, and a cancelled valuechange keeps the draft", async () => {
  const { ticket } = await mount();
  ticket.addEventListener("ordersubmit", (event) => event.preventDefault());
  expect(ticket.api.submit()).toBe(false);
  ticket.addEventListener("valuechange", (event) => event.preventDefault());
  expect(ticket.api.setSide("sell")).toBe(false);
  expect(ticket.api.getValue().side).toBe("buy");
  expect(() => ticket.api.setSide("short" as "sell")).toThrow('No side "short"');
});

test("a controlled draft follows `value`, filling what's left out from the draft", async () => {
  const user = userEvent.setup();
  const { ticket, view } = await mount(undefined, (t) => (t.value = { side: "sell", quantity: 5 }));
  expect(ticket.api.getValue()).toEqual({ side: "sell", type: "market", quantity: 5, price: null });
  expect(view.getByRole("radio", { name: "Sell" }).getAttribute("aria-checked")).toBe("true");
  // Controlled, so pressing Buy asks, and the app hasn't said yes.
  await user.click(view.getByRole("radio", { name: "Buy" }));
  expect(ticket.api.getValue().side).toBe("sell");
  ticket.value = { side: "buy" };
  await settle();
  expect(ticket.api.getValue()).toEqual({ side: "buy", type: "market", quantity: 5, price: null });
  expect(view.getByRole("radio", { name: "Buy" }).getAttribute("aria-checked")).toBe("true");
});

test("defaultValue sets where it starts; disabled turns everything off", async () => {
  document.body.replaceChildren();
  const ticket = document.createElement("market-order");
  ticket.symbol = "TCS";
  ticket.disabled = true;
  ticket.defaultValue = { type: "limit", price: 3900 };
  document.body.append(ticket);
  await settle();
  const view = within(ticket);
  expect(ticket.api.getValue()).toEqual({ side: "buy", type: "limit", quantity: 1, price: 3900 });
  expect(ticket.querySelector("ui-number-input")!.hasAttribute("disabled")).toBe(true);
  expect(ticket.querySelector("ui-segmented-control")!.hasAttribute("disabled")).toBe(true);
  expect(ticket.querySelector("[data-part='submit']")!.hasAttribute("disabled")).toBe(true);
  expect(ticket.api.setSide("sell")).toBe(false);
  expect(ticket.api.submit()).toBe(false);
  expect(view.getByRole("textbox", { name: "Limit price" })).toBeTruthy();
});

test("strings replace its words", async () => {
  const { ticket, view } = await mount(undefined, (t) => {
    t.strings = { buy: "Acheter", sell: "Vendre", quantity: "Quantité", submit: ({ quantity, symbol }) => `Passer ${quantity} ${symbol}`, errors: { quantity: "Quantité ?" } };
  });
  expect(view.getByRole("radio", { name: "Acheter" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Passer 1 TCS" })).toBeTruthy();
  ticket.api.setQuantity(null);
  ticket.api.submit();
  await settle();
  expect(ticket.querySelector("[data-part='error']")!.textContent).toBe("Quantité ?");
  expect(view.getByRole("textbox", { name: "Quantité" })).toBeTruthy();
});

test("an agent fills it in through its controls, and the person is asked before it's placed", async () => {
  const { ticket, events } = await mount();
  const asked: string[] = [];
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm;
    },
  });
  const filled = await agent.act({
    steps: [
      { ref: "Side", action: "setValue", args: ["Sell"] },
      { ref: "Quantity", action: "setValue", args: [20] },
    ],
  });
  expect(filled.ok, filled.error?.message).toBe(true);
  expect(ticket.api.getValue()).toMatchObject({ side: "sell", quantity: 20 });
  expect(createAgent().snapshot().find((item) => item.component === "order")).toMatchObject({ label: "Order TCS", value: { side: "sell", quantity: 20 } });
  const placed = await agent.act({ steps: [{ ref: "Sell 20 TCS", action: "press" }] });
  expect(placed.ok).toBe(false);
  expect(asked).toEqual(["Places an order to sell 20 TCS at the market price"]);
  expect(events.some((event) => event.startsWith("submit"))).toBe(false);
});

test("the primitive renders on a server", () => {
  checkServer(orderPrimitive, { symbol: "TCS", defaultValue: { side: "sell" } }, "<root></root>");
  const view = mountPrimitive(orderPrimitive, { symbol: "TCS" }, "<root></root>");
  try {
    expect(view.part("root")!.getAttribute("aria-label")).toBe("Order TCS");
    expect(view.api.setSide("sell")).toBe(true);
    expect(view.changes.at(-1)).toMatchObject({ key: "value", value: { side: "sell" }, reason: "imperative" });
    expect(view.part("root")!.getAttribute("side")).toBe("sell");
  } finally {
    view.unmount();
  }
});
