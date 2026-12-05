import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import "./ai-tool-call.ts";
import type { AiToolCallElement, ToolCallOpenChangeDetail, ToolCallStatusChangeDetail } from "./ai-tool-call.ts";
import { toolCall as toolCallPrimitive } from "./tool-call.ts";

afterEach(() => document.body.replaceChildren());

/** What ui-sdk's shared live region says, where `announce` writes for screen readers, 100ms after it's asked. */
const announced = () => [...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(html = `<ai-tool-call name="search_web"></ai-tool-call>`, setup?: (call: AiToolCallElement) => void) {
  document.body.insertAdjacentHTML("beforeend", html);
  const call = document.body.lastElementChild as AiToolCallElement;
  setup?.(call);
  await settle();
  const statuses: ToolCallStatusChangeDetail[] = [];
  const opens: ToolCallOpenChangeDetail[] = [];
  call.addEventListener("statuschange", (event) => statuses.push(event.detail));
  call.addEventListener("openchange", (event) => opens.push(event.detail));
  return {
    call,
    statuses,
    opens,
    label: () => call.querySelector("[data-part='label']")!,
    toggle: () => within(call).queryByRole("button"),
    section: (part: string) => call.querySelector<HTMLElement>(`pre[data-part='${part}']`),
  };
}

test("while running it shimmers, is busy, and announces the start once", async () => {
  const { call, label, toggle } = await mount();

  expect(call.status).toBe("running");
  expect(label().textContent).toBe("Running search_web…");
  expect(label().hasAttribute("data-shimmer")).toBe(true);
  expect(call.hasAttribute("data-running")).toBe(true);
  expect(call.getAttribute("aria-busy")).toBe("true");
  // Nothing to open yet, so the summary isn't a button.
  expect(toggle()).toBeNull();
  await wait(150);
  expect(announced()).toContain("Running search_web…");
});

test("label replaces the running text, and summary the done text", async () => {
  const { call, label } = await mount(`<ai-tool-call name="search_web" label="Searching the web…"></ai-tool-call>`);
  expect(label().textContent).toBe("Searching the web…");
  call.summary = "Searched 4 sites";
  call.api.done();
  await settle();
  expect(label().textContent).toBe("Searched 4 sites");
});

test("api.done(output) stops, announces, reports the change, and opens to show the input and the result", async () => {
  const user = userEvent.setup();
  const { call, label, toggle, section, statuses, opens } = await mount();
  call.input = { query: "web components", limit: 3 };
  expect(call.api.done([{ title: "MDN" }])).toBe(true);
  await settle();

  expect(call.status).toBe("done");
  expect(call.hasAttribute("data-done")).toBe(true);
  expect(call.hasAttribute("aria-busy")).toBe(false);
  expect(label().textContent).toBe("Ran search_web");
  expect(label().hasAttribute("data-shimmer")).toBe(false);
  expect(statuses).toEqual([expect.objectContaining({ value: "done", reason: "imperative" })]);
  await wait(150);
  expect(announced()).toContain("Ran search_web");

  // The summary is ui-sdk's Collapsible trigger, named by its words alone.
  expect(toggle()!.getAttribute("aria-expanded")).toBe("false");
  expect(within(call).getByRole("button", { name: "Ran search_web" })).toBe(toggle());
  expect(section("input")!.textContent).toBe('{\n  "query": "web components",\n  "limit": 3\n}');
  expect(section("input")!.getAttribute("aria-label")).toBe("Input");
  expect(section("output")!.textContent).toBe('[\n  {\n    "title": "MDN"\n  }\n]');
  expect(section("output")!.tabIndex).toBe(0);

  await user.click(toggle()!);
  await settle();
  expect(call.open).toBe(true);
  expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
  expect(call.hasAttribute("data-open")).toBe(true);
  expect(opens).toEqual([expect.objectContaining({ value: true, reason: "trigger-press" })]);
});

test("the result isn't shown while it's still running", async () => {
  const { call, section } = await mount();
  call.input = "SELECT 1";
  call.output = "partial";
  await settle();
  expect(section("input")!.textContent).toBe("SELECT 1");
  expect(section("output")).toBeNull();
});

test("api.fail(error) shows why, in place of the result", async () => {
  const { call, label, section, statuses } = await mount();
  call.output = "ignored";
  call.api.fail("Timed out after 30s");
  await settle();

  expect(call.status).toBe("error");
  expect(call.hasAttribute("data-error")).toBe(true);
  expect(label().textContent).toBe("search_web failed");
  expect(section("error")!.textContent).toBe("Timed out after 30s");
  expect(section("output")).toBeNull();
  expect(statuses.map((change) => change.value)).toEqual(["error"]);
  await wait(150);
  expect(announced()).toContain("search_web failed");
});

test("a call shown done from the start isn't announced, and text inside is its result", async () => {
  const { call, section, statuses } = await mount(`<ai-tool-call name="read_file" status="done">42 lines</ai-tool-call>`);
  await wait(200);
  expect(announced()).not.toContain("Ran read_file");
  expect(call.output).toBe("42 lines");
  expect(section("output")!.textContent).toBe("42 lines");

  // Setting the status, output or error, as a saved chat does, fires nothing.
  call.error = "Not found";
  call.status = "error";
  await settle();
  expect(section("error")!.textContent).toBe("Not found");
  expect(statuses).toEqual([]);
  // A call this element never saw running isn't announced when it changes, either.
  await wait(200);
  expect(announced()).not.toContain("read_file failed");
});

test("it stays open, and keeps focus, as it updates; a cancelled open stays closed", async () => {
  const user = userEvent.setup();
  const { call, toggle, section } = await mount();
  call.input = { path: "a.ts" };
  await settle();
  await user.click(toggle()!);
  await settle();
  section("input")!.focus();

  call.api.done("ok");
  await settle();
  expect(call.open).toBe(true);
  expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(section("input"));
  toggle()!.focus();
  call.summary = "Read a.ts";
  await settle();
  expect(document.activeElement).toBe(toggle());

  // Closing can be cancelled, and then the Collapsible stays open too.
  call.addEventListener("openchange", (event) => event.preventDefault(), { once: true });
  await user.click(toggle()!);
  await settle();
  expect(call.open).toBe(true);
  expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
});

test("text from the model is shown as text, never as HTML", async () => {
  const { call, section } = await mount();
  call.input = '<b onclick="alert(1)">bold</b>';
  call.api.done('<img src=x onerror="alert(1)">');
  await settle();
  expect(section("output")!.textContent).toBe('<img src=x onerror="alert(1)">');
  expect(section("input")!.textContent).toBe('<b onclick="alert(1)">bold</b>');
  expect(call.querySelector("img, b")).toBeNull();
});

test("strings translate every word", async () => {
  const { call, label, section } = await mount();
  call.strings = { done: (name) => `${name} terminé`, input: "Entrée", output: "Résultat" };
  call.input = { q: 1 };
  call.api.done("ok");
  await settle();
  expect(label().textContent).toBe("search_web terminé");
  expect(call.querySelector("[data-part='section-label']")!.textContent).toBe("Entrée");
  expect(section("output")!.getAttribute("aria-label")).toBe("Résultat");
});

test("an agent opens the details through the Collapsible; the step itself stays out of view", async () => {
  const { call } = await mount(`<ai-tool-call name="read_file" status="done" summary="Read src/main.ts">42 lines</ai-tool-call>`);
  const agent = createAgent();
  const snapshot = agent.snapshot();
  expect(snapshot.some((item) => item.component === "tool-call")).toBe(false);
  expect(snapshot.find((item) => item.label === "Read src/main.ts")?.component).toBe("collapsible");
  const result = await agent.act({ steps: [{ ref: "Read src/main.ts", action: "open" }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(call.open).toBe(true);
});

test("the primitive renders on a server, and reports what changes", async () => {
  checkServer(toolCallPrimitive, { name: "search_web", input: { q: "x" } }, "<root></root>");
  const view = mountPrimitive(toolCallPrimitive, { name: "search_web" }, "<root></root>");
  try {
    expect(view.part("root")!.getAttribute("aria-busy")).toBe("true");
    expect(view.api.done("ok")).toBe(true);
    await view.settle();
    expect(view.changes.at(-1)).toMatchObject({ key: "status", value: "done", reason: "imperative" });
    expect(view.api.getOutput()).toBe("ok");
    expect(view.part("root")!.hasAttribute("aria-busy")).toBe(false);
    // Done again keeps it done, with the new result, and reports nothing more.
    const before = view.changes.length;
    expect(view.api.done("better")).toBe(true);
    view.api.setStatus("error");
    await view.settle();
    expect(view.changes).toHaveLength(before);
    expect(view.part("root")!.hasAttribute("data-error")).toBe(true);
  } finally {
    view.unmount();
  }
});
