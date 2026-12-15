import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import "./ai-card.ts";
import { type AiCardElement, type CardAction, type CardFact, defaultCardStrings } from "./ai-card.ts";
import { card as cardPrimitive } from "./card.ts";

afterEach(() => document.body.replaceChildren());

const facts: CardFact[] = [
  { label: "When", value: "Every day at 6:00 PM" },
  { label: "Next", value: "Today, 6:00 PM" },
  { label: "Until", value: "You tap Done" },
];

const actions: CardAction[] = [
  { value: "pause", label: "Pause" },
  { value: "stop", label: "Stop", confirm: "Stops this reminder" },
  { value: "change", label: "Change" },
];

async function mount(markup: string, setup?: (card: AiCardElement) => void) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const card = document.querySelector("ai-card") as AiCardElement;
  setup?.(card);
  await settle();
  const pressed: string[] = [];
  card.addEventListener("cardaction", (event) => pressed.push(`${event.detail.value} ${event.detail.reason}`));
  return { card, pressed, view: within(card) };
}

test("it's a group named by its heading, with the status, its facts as a list, and its text as text", async () => {
  const { card, view } = await mount(`<ai-card heading="Water the plants" status="On" tone="good"></ai-card>`, (c) => {
    c.text = "<img src=x onerror=alert(1)> Daily";
    c.facts = facts;
  });
  expect(within(document.body).getByRole("group", { name: "Water the plants" })).toBe(card);
  expect(card.getAttribute("data-tone")).toBe("good");
  expect(card.querySelector("[data-slot='card-status']")!.textContent).toBe("On");
  expect(card.querySelector("[data-slot='card-text']")!.textContent).toBe("<img src=x onerror=alert(1)> Daily");
  expect(card.querySelector("img")).toBeNull();
  const items = within(view.getByRole("list")).getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual(["WhenEvery day at 6:00 PM", "NextToday, 6:00 PM", "UntilYou tap Done"]);
  // Nothing more to show: no buttons, no details.
  expect(view.queryByRole("button")).toBeNull();
  expect(card.querySelector<HTMLElement>("[data-slot='card-details']")!.hidden).toBe(true);
});

test("a tone that needs attention is said in words after the status, unless the status says it", async () => {
  const { card } = await mount(`<ai-card heading="2Min reminder" status="Stopped" tone="warning"></ai-card>`);
  const status = card.querySelector("[data-slot='card-status']")!;
  expect(status.textContent).toBe("Stopped, Needs attention");
  expect(card.querySelector<HTMLElement>("[data-slot='card-tone']")!.hidden).toBe(false);
  card.tone = "good";
  await settle();
  expect(card.querySelector<HTMLElement>("[data-slot='card-tone']")!.hidden).toBe(true);
  card.strings = { tone: (tone) => (tone === "good" ? "Stopped" : "") };
  await settle();
  // The status already says it.
  expect(card.querySelector<HTMLElement>("[data-slot='card-tone']")!.hidden).toBe(true);
  card.tone = "nonsense" as never;
  await settle();
  expect(card.getAttribute("data-tone")).toBe("neutral");
});

test("up to three actions are ui-sdk Buttons; the first primary is marked; a press fires cardaction", async () => {
  const user = userEvent.setup();
  const { card, pressed, view } = await mount(`<ai-card heading="Water the plants"></ai-card>`, (c) => {
    c.actions = [{ ...actions[0], primary: true }, { ...actions[1], primary: true }, actions[2], { value: "more", label: "More" }];
  });
  expect(view.getAllByRole("button").map((button) => button.textContent)).toEqual(["Pause", "Stop", "Change"]);
  const wrappers = [...card.querySelectorAll("ui-button")];
  expect(wrappers.map((wrapper) => wrapper.hasAttribute("data-primary"))).toEqual([true, false, false]);
  await user.click(view.getByRole("button", { name: "Pause" }));
  expect(card.api.act("change")).toBe(true);
  expect(card.api.act("more")).toBe(false);
  expect(pressed).toEqual(["pause press", "change imperative"]);
});

test("a disabled action does nothing, and a changed card keeps its buttons, so focus stays", async () => {
  const { card, pressed, view } = await mount(`<ai-card heading="Water the plants" status="On"></ai-card>`, (c) => {
    c.actions = [actions[0], { ...actions[2], disabled: true }];
  });
  expect(card.api.act("change")).toBe(false);
  expect(pressed).toEqual([]);
  const pause = view.getByRole("button", { name: "Pause" });
  pause.focus();
  card.status = "Paused";
  card.tone = "paused";
  await settle();
  expect(view.getByRole("button", { name: "Pause" })).toBe(pause);
  expect(document.activeElement).toBe(pause);
});

test("details stay folded under a Details button until opened", async () => {
  const user = userEvent.setup();
  const { card, view } = await mount(`<ai-card heading="2Min reminder"></ai-card>`, (c) => {
    c.details = "ECONNRESET at notify(), line 15 · run 7191846a";
  });
  const toggle = view.getByRole("button", { name: "Details" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  const text = card.querySelector<HTMLElement>("[data-slot='card-details-text']")!;
  expect(text.textContent).toBe("ECONNRESET at notify(), line 15 · run 7191846a");
  expect(text.closest("ui-collapsible-panel")!.hidden).toBe(true);
  await user.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(text.closest("ui-collapsible-panel")!.hidden).toBe(false);
  // Its own arrow, so ui-sdk's stylesheet draws none.
  expect(toggle.querySelector(":scope > svg")).not.toBeNull();

  card.strings = { details: "Technical details" };
  await settle();
  view.getByRole("button", { name: "Technical details" });
  expect(defaultCardStrings.details).toBe("Details");
});

test("agents press its buttons, and ask the person first for one with `confirm`", async () => {
  const { pressed } = await mount(`<ai-card heading="Water the plants"></ai-card>`, (c) => (c.actions = actions));
  const asked: string[] = [];
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm;
    },
  });
  expect((await agent.act({ steps: [{ ref: "Stop", action: "press" }] })).ok).toBe(false);
  expect((await agent.act({ steps: [{ ref: "Pause", action: "press" }] })).ok).toBe(true);
  expect(asked).toEqual(["Stops this reminder"]);
  expect(pressed).toEqual(["pause press"]);
});

test("compact marks the card for its tighter look", async () => {
  const { card } = await mount(`<ai-card heading="Water the plants" compact></ai-card>`);
  expect(card.hasAttribute("data-compact")).toBe(true);
  card.compact = false;
  await settle();
  expect(card.hasAttribute("data-compact")).toBe(false);
});

test("the primitive renders on a server, and its parts come and go with what it has", () => {
  const markup = "<root><header><heading></heading><status><status-label></status-label><tone></tone></status></header><text></text><facts></facts><actions></actions><details></details></root>";
  checkServer(cardPrimitive, { heading: "Water the plants", status: "On", tone: "good" }, markup);
  const view = mountPrimitive(cardPrimitive, { heading: "Water the plants" }, markup);
  try {
    const root = view.part("root")!;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-labelledby")).toBe(view.part("heading")!.id);
    for (const name of ["status", "text", "facts", "actions", "details"] as const) expect(view.part(name)!.isConnected, name).toBe(false);
  } finally {
    view.unmount();
  }
});
