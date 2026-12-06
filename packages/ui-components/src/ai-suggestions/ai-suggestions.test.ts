import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import "../ai-composer/ai-composer.ts";
import type { AiComposerElement } from "../ai-composer/ai-composer.ts";
import "./ai-suggestions.ts";
import type { AiSuggestionsElement } from "./ai-suggestions.ts";
import { suggestions as suggestionsPrimitive } from "./suggestions.ts";

afterEach(() => document.body.replaceChildren());

async function mount(markup: string) {
  document.body.insertAdjacentHTML("beforeend", markup);
  await settle();
  const suggestions = document.querySelector("ai-suggestions") as AiSuggestionsElement;
  const composer = document.querySelector("ai-composer") as AiComposerElement | null;
  return { suggestions, composer };
}

test("each suggestion is a button in a list named \"Suggestions\", from a list written inside", async () => {
  const { suggestions } = await mount(`<ai-suggestions><ul><li>Explain this</li><li>Write a haiku</li></ul></ai-suggestions>`);
  const list = within(suggestions).getByRole("list", { name: "Suggestions" });
  expect(within(list).getAllByRole("button").map((button) => button.textContent)).toEqual(["Explain this", "Write a haiku"]);
});

test("pressing one sends it through the composer named by for", async () => {
  const user = userEvent.setup();
  const { suggestions, composer } = await mount(`<ai-composer id="box"></ai-composer><ai-suggestions for="box"></ai-suggestions>`);
  suggestions.suggestions = ["Write a haiku", { label: "Explain", value: "/explain @README.md", description: "Walks through the README" }];
  await settle();
  const sent = vi.fn();
  const selected = vi.fn();
  composer!.addEventListener("promptsubmit", (event) => sent(event.detail.value.text, event.detail.reason));
  suggestions.addEventListener("suggestionselect", (event) => selected(event.detail));

  // The press's own source comes through; jsdom reports a click as "programmatic".
  let pressedWith = "";
  suggestions.querySelectorAll("ui-button")[1].addEventListener("action", (event) => (pressedWith = (event as CustomEvent<{ source: string }>).detail.source));
  await user.click(within(suggestions).getByRole("button", { name: /Explain/ }));
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({ value: "/explain @README.md", reason: "press", source: pressedWith }));
  // The composer sends it as a press too, not as code.
  expect(sent).toHaveBeenCalledWith("/explain @README.md", "press");
  expect(within(suggestions).getByRole("button", { name: /Explain/ }).textContent).toBe("ExplainWalks through the README");
});

test("action=fill puts it in the box to edit, and focuses the box", async () => {
  const user = userEvent.setup();
  const { suggestions, composer } = await mount(`<ai-composer id="box"></ai-composer><ai-suggestions for="box" action="fill"></ai-suggestions>`);
  suggestions.suggestions = ["Translate this to French"];
  await settle();
  const sent = vi.fn();
  composer!.addEventListener("promptsubmit", sent);
  await user.click(within(suggestions).getByRole("button", { name: "Translate this to French" }));
  expect(composer!.value).toBe("Translate this to French");
  expect(sent).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(composer!.querySelector("textarea"));
});

test("nothing is sent while the composer is busy, when disabled, or when the event is cancelled", async () => {
  const { suggestions, composer } = await mount(`<ai-composer id="box"></ai-composer><ai-suggestions for="box"></ai-suggestions>`);
  suggestions.suggestions = ["Hello"];
  await settle();
  const sent = vi.fn();
  composer!.addEventListener("promptsubmit", sent);

  composer!.busy = true;
  expect(suggestions.api.select("Hello")).toBe(false);
  composer!.busy = false;

  suggestions.disabled = true;
  await settle();
  expect((within(suggestions).getByRole("button", { name: "Hello" }) as HTMLButtonElement).disabled).toBe(true);
  expect(suggestions.api.select("Hello")).toBe(false);
  suggestions.disabled = false;
  await settle();

  suggestions.addEventListener("suggestionselect", (event) => event.preventDefault(), { once: true });
  expect(suggestions.api.select("Hello")).toBe(false);
  expect(sent).not.toHaveBeenCalled();
  expect(suggestions.api.select("Hello")).toBe(true);
  expect(sent).toHaveBeenCalledOnce();
  expect(suggestions.api.getComposer()).toBe(composer);
});

test("without a composer, the event is yours to handle; an empty list hides the element", async () => {
  const { suggestions } = await mount(`<ai-suggestions label="Follow-ups" layout="list"></ai-suggestions>`);
  expect(suggestions.hasAttribute("data-empty")).toBe(true);
  expect(suggestions.getAttribute("data-layout")).toBe("list");
  expect(suggestions.api.getComposer()).toBeNull();
  suggestions.suggestions = ["Why?"];
  await settle();
  expect(suggestions.hasAttribute("data-empty")).toBe(false);
  expect(within(suggestions).getByRole("list", { name: "Follow-ups" })).toBeDefined();
  const selected = vi.fn();
  suggestions.addEventListener("suggestionselect", (event) => selected(event.detail.value, event.detail.reason));
  expect(suggestions.api.select("Why?")).toBe(true);
  expect(selected).toHaveBeenCalledWith("Why?", "imperative");
});

test("agents can press a suggestion", async () => {
  const { suggestions } = await mount(`<ai-suggestions></ai-suggestions>`);
  suggestions.suggestions = ["Write a haiku"];
  await settle();
  const selected = vi.fn();
  suggestions.addEventListener("suggestionselect", (event) => selected(event.detail.source));
  const agent = createAgent();
  // Each suggestion is a Button by its words; the list itself stays out of view.
  expect(agent.snapshot().some((item) => item.component === "suggestions")).toBe(false);
  const result = await agent.act({ steps: [{ ref: "Write a haiku", action: "press" }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(selected).toHaveBeenCalledWith("agent");
});

test("suggestions are text, never HTML, and setting them again rebuilds the buttons", async () => {
  const { suggestions } = await mount(`<ai-suggestions></ai-suggestions>`);
  suggestions.suggestions = ['<img src=x onerror="alert(1)">'];
  await settle();
  expect(suggestions.querySelector("img")).toBeNull();
  expect(within(suggestions).getByRole("button").textContent).toBe('<img src=x onerror="alert(1)">');
  suggestions.suggestions = ["One", "Two"];
  await settle();
  expect(within(suggestions).getAllByRole("button").map((button) => button.textContent)).toEqual(["One", "Two"]);
});

test("the primitive renders on a server, and reports what's chosen", async () => {
  checkServer(suggestionsPrimitive, { suggestions: ["Hi"] }, "<root></root>");
  const chosen: [string, string][] = [];
  const view = mountPrimitive(
    suggestionsPrimitive,
    { suggestions: ["Hi", { label: "More", value: "/more" }], onSelect: (value, details) => chosen.push([value, details.reason]) },
    "<root></root>",
  );
  try {
    expect(view.api.select({ label: "More", value: "/more" })).toBe(true);
    expect(chosen).toEqual([["/more", "imperative"]]);
    expect(view.part("root")!.getAttribute("data-layout")).toBe("chips");
  } finally {
    view.unmount();
  }
});

test("setting strings keeps the suggestion buttons, so focus stays", async () => {
  const { suggestions } = await mount(`<ai-suggestions></ai-suggestions>`);
  suggestions.suggestions = ["One", "Two"];
  await settle();
  const two = within(suggestions).getByRole("button", { name: "Two" });
  two.focus();
  suggestions.strings = { label: "Ideas" };
  await settle();
  expect(within(suggestions).getByRole("button", { name: "Two" })).toBe(two);
  expect(document.activeElement).toBe(two);
  expect(within(suggestions).getByRole("list", { name: "Ideas" })).toBeTruthy();
});
