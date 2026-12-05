import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import "./ai-thinking.ts";
import type { AiThinkingElement, ThinkingOpenChangeDetail, ThinkingStatusChangeDetail } from "./ai-thinking.ts";
import { thinking as thinkingPrimitive } from "./thinking.ts";

// The clock tests use fake timers; the rest run on real ones, as ui-sdk's agent and test kit expect.
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** What ui-sdk's shared live region says, where `announce` writes for screen readers, 100ms after it's asked. */
const announced = () => [...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ");
/** Lets a moment pass, on fake timers or real ones. */
const wait = (ms: number) => (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(ms) : new Promise((resolve) => setTimeout(resolve, ms)));

async function mount(html = "<ai-thinking></ai-thinking>", setup?: (thinking: AiThinkingElement) => void) {
  document.body.insertAdjacentHTML("beforeend", html);
  const thinking = document.body.lastElementChild as AiThinkingElement;
  setup?.(thinking);
  await wait(0);
  const statuses: ThinkingStatusChangeDetail[] = [];
  const opens: ThinkingOpenChangeDetail[] = [];
  thinking.addEventListener("statuschange", (event) => statuses.push(event.detail));
  thinking.addEventListener("openchange", (event) => opens.push(event.detail));
  return {
    thinking,
    statuses,
    opens,
    label: () => thinking.querySelector("[data-part='label']")!,
    time: () => thinking.querySelector("[data-part='time']")!.textContent,
    details: () => thinking.querySelector<HTMLElement & { open: boolean }>("[data-part='details']")!,
  };
}

test("it shimmers \"Thinking…\" and announces the start once", async () => {
  const { thinking, label } = await mount();

  expect(label().textContent).toBe("Thinking…");
  expect(label().hasAttribute("data-shimmer")).toBe(true);
  expect(thinking.hasAttribute("data-thinking")).toBe(true);
  // No reasoning: the summary is plain text, not a button.
  expect(within(thinking).queryByRole("button")).toBeNull();
  await wait(150);
  expect(announced()).toContain("Thinking");

  // Changing the label updates the text without announcing every step.
  thinking.label = "Searching files…";
  await wait(0);
  expect(label().textContent).toBe("Searching files…");
  expect(announced()).not.toContain("Searching files…");
});

test("api.done() stops the shimmer, leaves a summary that is announced, and reports the change", async () => {
  const { thinking, label, statuses } = await mount();
  expect(thinking.api.done()).toBe(true);
  await wait(0);

  expect(thinking.status).toBe("done");
  expect(label().textContent).toBe("Thought");
  expect(label().hasAttribute("data-shimmer")).toBe(false);
  expect(thinking.hasAttribute("data-done")).toBe(true);
  expect(thinking.hasAttribute("data-thinking")).toBe(false);
  await wait(150);
  expect(announced()).toContain("Thought");
  expect(statuses).toEqual([expect.objectContaining({ value: "done", reason: "imperative" })]);

  // Setting the status, as a page rendering it back does, fires nothing.
  thinking.status = "thinking";
  await wait(0);
  expect(label().hasAttribute("data-shimmer")).toBe(true);
  expect(statuses).toHaveLength(1);
});

test("with timer it counts the seconds and ends with \"Thought for Ns\"", async () => {
  vi.useFakeTimers();
  const { thinking, label, time } = await mount("<ai-thinking timer></ai-thinking>");

  expect(time()).toBe("0s");
  await wait(12_000);
  expect(time()).toBe("12s");
  await wait(60_000);
  expect(time()).toBe("1m 12s");

  thinking.status = "done";
  await wait(0);
  expect(label().textContent).toBe("Thought for 1m 12s");
  expect(time()).toBe("");
  await wait(5_000);
  expect(label().textContent).toBe("Thought for 1m 12s");
  expect(thinking.api.getElapsed()).toBe(72_000);

  // Thinking again, by setting the status, counts from zero.
  thinking.status = "thinking";
  await wait(0);
  expect(time()).toBe("0s");
  await wait(2_000);
  expect(time()).toBe("2s");
  // The time counting is hidden from screen readers, so it isn't read out every second.
  expect(thinking.querySelector("[data-part='time']")!.getAttribute("aria-hidden")).toBe("true");
});

test("reasoning opens from the summary, a Collapsible, and can stream in", async () => {
  const user = userEvent.setup();
  const { thinking, details, opens } = await mount("<ai-thinking>Reading the question.</ai-thinking>");
  const summary = within(thinking).getByRole("button", { name: "Thinking…" });

  expect(summary.getAttribute("aria-expanded")).toBe("false");
  expect(details().open).toBe(false);
  expect(thinking.reasoning).toBe("Reading the question.");
  expect(thinking.open).toBe(false);

  await user.click(summary);
  await wait(0);
  expect(thinking.open).toBe(true);
  expect(summary.getAttribute("aria-expanded")).toBe("true");
  expect(thinking.hasAttribute("data-open")).toBe(true);
  expect(opens).toEqual([expect.objectContaining({ value: true, reason: "trigger-press" })]);

  thinking.reasoning = "Reading the question. Checking the files.";
  await wait(0);
  expect(details().open).toBe(true);
  expect(thinking.querySelector("[data-part='reasoning']")!.textContent).toBe("Reading the question. Checking the files.");

  // Reasoning arriving later turns the plain summary into the button.
  const plain = (await mount()).thinking;
  expect(within(plain).queryByRole("button")).toBeNull();
  plain.reasoning = "Now there is some.";
  await wait(0);
  expect(within(plain).getByRole("button", { name: "Thinking…" })).toBeTruthy();
});

test("the reasoning is text, never HTML, and opening can be cancelled", async () => {
  const user = userEvent.setup();
  const { thinking } = await mount("<ai-thinking></ai-thinking>", (t) => (t.reasoning = '<img src=x onerror="alert(1)"> plain'));
  expect(thinking.querySelector("img")).toBeNull();
  expect(thinking.querySelector("[data-part='reasoning']")!.textContent).toBe('<img src=x onerror="alert(1)"> plain');

  thinking.addEventListener("openchange", (event) => event.preventDefault(), { once: true });
  await user.click(within(thinking).getByRole("button"));
  await wait(0);
  expect(thinking.open).toBe(false);
  expect(thinking.hasAttribute("data-open")).toBe(false);
  // The Collapsible itself stays closed too, not only the state.
  expect(within(thinking).getByRole("button").getAttribute("aria-expanded")).toBe("false");
  expect(thinking.querySelector<HTMLElement & { open: boolean }>("[data-part='details']")!.open).toBe(false);
});

test("every word can be replaced, and api.restart() starts over", async () => {
  vi.useFakeTimers();
  const { thinking, label, statuses } = await mount("<ai-thinking timer></ai-thinking>", (t) => {
    t.strings = {
      thinking: "Réflexion…",
      startAnnouncement: "Réflexion en cours",
      thoughtFor: (duration) => `A réfléchi ${duration}`,
    };
  });
  await wait(3_000);
  expect(label().textContent).toBe("Réflexion…");
  thinking.api.done();
  await wait(0);
  expect(label().textContent).toBe("A réfléchi 3s");

  thinking.api.restart();
  await wait(0);
  expect(thinking.status).toBe("thinking");
  expect(thinking.api.getElapsed()).toBe(0);
  expect(statuses.map((change) => change.value)).toEqual(["done", "thinking"]);
  await wait(150);
  expect(announced()).toContain("Réflexion en cours");

  // Restarted while off the page, it still counts from zero once it's back.
  await wait(4_000);
  thinking.api.done();
  thinking.remove();
  thinking.api.restart();
  await wait(5_000);
  document.body.append(thinking);
  await wait(1_000);
  expect(label().textContent).toBe("Réflexion…");
  expect(Math.round(thinking.api.getElapsed() / 1000)).toBe(1);
});

test("a saved summary shows again with duration, without announcing", async () => {
  const { thinking, label } = await mount('<ai-thinking status="done" timer duration="42">Checked the files.</ai-thinking>');
  expect(label().textContent).toBe("Thought for 42s");
  expect(label().hasAttribute("data-shimmer")).toBe(false);
  expect(thinking.reasoning).toBe("Checked the files.");
  await wait(1000);
  expect(announced()).not.toContain("Thought for 42s");

  thinking.duration = 75;
  await wait(0);
  expect(label().textContent).toBe("Thought for 1m 15s");
});

test("an agent can open the reasoning through its Collapsible; the indicator itself stays out of view", async () => {
  document.body.insertAdjacentHTML("beforeend", "<ai-thinking>Reading the question.</ai-thinking>");
  const thinking = document.querySelector("ai-thinking")!;
  await settle();
  const agent = createAgent();
  const snapshot = agent.snapshot();
  expect(snapshot.some((item) => item.component === "thinking")).toBe(false);
  expect(snapshot.find((item) => item.label === "Thinking…")?.component).toBe("collapsible");
  const result = await agent.act({ steps: [{ ref: "Thinking…", action: "open" }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(thinking.open).toBe(true);
});

test("the primitive renders on a server, and reports what changes", async () => {
  checkServer(thinkingPrimitive, { label: "Searching files…", timer: true }, "<root></root>");
  const view = mountPrimitive(thinkingPrimitive, { timer: true, reasoning: "Because." }, "<root></root>");
  try {
    expect(view.part("root")!.hasAttribute("data-thinking")).toBe(true);
    expect(view.api.done()).toBe(true);
    await view.settle();
    expect(view.changes.at(-1)).toMatchObject({ key: "status", value: "done", reason: "imperative" });
    expect(view.part("root")!.hasAttribute("data-done")).toBe(true);
    expect(view.api.setOpen(true)).toBe(true);
    expect(view.changes.at(-1)).toMatchObject({ key: "open", value: true, reason: "imperative" });
    // Showing a status quietly reports nothing.
    const before = view.changes.length;
    view.api.setStatus("thinking");
    await view.settle();
    expect(view.changes).toHaveLength(before);
  } finally {
    view.unmount();
  }
});
