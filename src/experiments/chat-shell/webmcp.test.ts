import { waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { installWebMCP } from "@w3c/webmcp-polyfill";
import { afterAll, afterEach, beforeEach, expect, test } from "vitest";
import type { AiMessageElement } from "@samyakbhuta/ui-components/ai-message";
import { mountChatShell } from "./chat-shell.ts";
import { offerToBrowserAgents } from "./webmcp.ts";

// A browser agent sees the page only through document.modelContext. The W3C polyfill provides it,
// as a browser with WebMCP would; it needs a secure context, which jsdom doesn't report.
Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
installWebMCP();

type Tool = { name: string };
type ModelContext = { getTools(): Promise<Tool[]>; executeTool(tool: Tool, input?: object): Promise<string> };
type ActResult = { ok: boolean; error?: { message: string } };

const context = (document as unknown as { modelContext: ModelContext }).modelContext;
// One bridge for the file: it remembers components earlier tests removed.
const { unregister, dialog } = offerToBrowserAgents();
let root: HTMLElement;
let unmount: () => void;

beforeEach(async () => {
  // The setup empties the body after each test, the dialog included.
  document.body.append(dialog);
  root = document.createElement("div");
  document.body.append(root);
  unmount = mountChatShell(root, { speed: 0 });
  root.querySelector("ai-composer")!.thinking = "off";
  await settle();
});

afterEach(() => {
  unmount();
  localStorage.clear();
});

afterAll(() => unregister());

/** Calls one of the page's WebMCP tools the way a browser agent does, and parses its JSON. */
async function call<T>(name: string, input?: object): Promise<T> {
  const tool = (await context.getTools()).find((each) => each.name === name);
  if (!tool) throw new Error(`No ${name} tool`);
  return JSON.parse(await context.executeTool(tool, input)) as T;
}

const replies = () => [...root.querySelectorAll<AiMessageElement>("ai-transcript ai-message:not([from='user'])")];
const idle = () => waitFor(() => expect(root.querySelector("ai-composer")!.busy).toBe(false));

test("the page offers snapshot, query and act, and the snapshot names the chat's controls", async () => {
  expect((await context.getTools()).map((tool) => tool.name).sort()).toEqual(["act", "query", "snapshot"]);
  const entries = (await call<{ label?: string; offPage?: boolean; component: string; ref: string }[]>("snapshot")).filter(
    (entry) => !entry.offPage && entry.component !== "more",
  );
  for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  expect(entries.map((entry) => entry.label)).toEqual(expect.arrayContaining(["Prompt", "Send message", "Write a haiku about web components"]));
});

test("an agent types a prompt and sends it, and the reply streams in", async () => {
  const sent = await call<ActResult>("act", {
    steps: [
      { ref: "Prompt", action: "setValue", args: ["Hello from an agent"] },
      { ref: "Send message", action: "press" },
    ],
  });
  expect(sent.ok, sent.error?.message).toBe(true);
  await idle();
  expect([...root.querySelectorAll<AiMessageElement>("ai-message[from='user']")].map((message) => message.text)).toEqual(["Hello from an agent"]);
  expect(replies()[0].text).toBeTruthy();
});

test("when an agent presses Allow once, the person is asked first, and the step runs only if they allow it", async () => {
  const user = userEvent.setup();
  const started = await call<ActResult>("act", {
    steps: [
      { ref: "Prompt", action: "setValue", args: ["Clean up my project's build folder"] },
      { ref: "Send message", action: "press" },
    ],
  });
  expect(started.ok, started.error?.message).toBe(true);
  await idle();
  expect(replies().at(-1)!.querySelector("ai-approval")).toBeTruthy();
  const content = dialog.querySelector<HTMLElement>("ui-alert-dialog-content")!;
  const allowOnce = { steps: [{ ref: "Allow once", action: "press" }] };

  // The person says no: the step fails and nothing runs.
  const refused = call<ActResult>("act", allowOnce);
  await waitFor(() => expect(dialog.open).toBe(true));
  expect(content.textContent).toContain("Allows run_command");
  // The question is the person's: an agent can't see it, let alone answer it.
  const labels = (await call<{ label?: string }[]>("snapshot")).map((entry) => entry.label);
  expect(labels).not.toContain("Allow");
  await user.click(within(content).getByRole("button", { name: "Don't allow" }));
  expect((await refused).ok).toBe(false);
  expect(replies().at(-1)!.querySelector("ai-tool-call")).toBeNull();

  // Asked again, the person allows it, and the cleanup runs.
  const allowed = call<ActResult>("act", allowOnce);
  await waitFor(() => expect(dialog.open).toBe(true));
  await user.click(within(content).getByRole("button", { name: "Allow" }));
  const result = await allowed;
  expect(result.ok, result.error?.message).toBe(true);
  await idle();
  expect(replies().at(-1)!.querySelector("ai-tool-call")!.summary).toBe("Ran rm -rf dist");
});

test("the cleanup removes the tools and the dialog", async () => {
  unregister();
  await settle();
  expect(await context.getTools()).toEqual([]);
  expect(dialog.isConnected).toBe(false);
});
