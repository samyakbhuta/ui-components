import { createRequire } from "node:module";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, skipThinking, test, waitForReply } from "./fixtures";

// Chromium has WebMCP only behind a flag, so the W3C polyfill gives the built page the
// document.modelContext a WebMCP browser would. It loads before the page's own scripts, as the
// browser's API would be there before them.
const polyfill = path.join(path.dirname(createRequire(import.meta.url).resolve("@w3c/webmcp-polyfill")), "polyfill.js");

test.beforeEach(async ({ page }) => {
  await page.addInitScript({ path: polyfill });
  await page.goto("/experiments/chat-shell.html");
  await skipThinking(page);
});

type ActResult = { ok: boolean; error?: { message: string } };

/** Calls one of the page's WebMCP tools as a browser agent does, and parses the JSON it returns. */
function call<T>(page: Page, name: string, input?: object) {
  return page.evaluate(
    async ({ name, input }) => {
      type Tool = { name: string };
      const context = (document as unknown as { modelContext: { getTools(): Promise<Tool[]>; executeTool(tool: Tool, input?: object): Promise<string> } })
        .modelContext;
      const tool = (await context.getTools()).find((each) => each.name === name);
      if (!tool) throw new Error(`No ${name} tool`);
      return JSON.parse(await context.executeTool(tool, input));
    },
    { name, input },
  ) as Promise<T>;
}

const send = (text: string) => ({
  steps: [
    { ref: "Prompt", action: "setValue", args: [text] },
    { ref: "Send message", action: "press" },
  ],
});

test("the chat page offers its controls to a browser agent through WebMCP", async ({ page }) => {
  const names = await page.evaluate(async () =>
    (await (document as unknown as { modelContext: { getTools(): Promise<{ name: string }[]> } }).modelContext.getTools()).map((tool) => tool.name).sort(),
  );
  expect(names).toEqual(["act", "query", "snapshot"]);
  const labels = (await call<{ label?: string }[]>(page, "snapshot")).map((entry) => entry.label);
  expect(labels).toEqual(expect.arrayContaining(["Prompt", "Send message", "Write a haiku about web components"]));
});

test("a browser agent sends a prompt and the reply streams in", async ({ page }) => {
  const sent = await call<ActResult>(page, "act", send("Hello from an agent"));
  expect(sent.ok, sent.error?.message).toBe(true);
  await expect(page.locator("ai-message[from='user']")).toContainText("Hello from an agent");
  await waitForReply(page);
  await expect(page.locator("ai-message:not([from='user'])")).toHaveCount(1);
});

test("when a browser agent presses Allow once, the person is asked, and it runs only if they allow it", async ({ page }) => {
  expect((await call<ActResult>(page, "act", send("Clean up my project's build folder"))).ok).toBe(true);
  await waitForReply(page);
  await expect(page.locator("ai-approval")).toBeVisible();
  const ask = page.getByRole("alertdialog", { name: "Let the browser's agent do this?" });
  const allowOnce = { steps: [{ ref: "Allow once", action: "press" }] };

  const refused = call<ActResult>(page, "act", allowOnce);
  await expect(ask).toBeVisible();
  await expect(ask).toContainText("Allows run_command to run, this once");
  await ask.getByRole("button", { name: "Don't allow" }).click();
  expect((await refused).ok).toBe(false);
  await expect(ask).toBeHidden();
  await expect(page.locator("ai-tool-call")).toHaveCount(0);

  const allowed = call<ActResult>(page, "act", allowOnce);
  await ask.getByRole("button", { name: "Allow", exact: true }).click();
  const result = await allowed;
  expect(result.ok, result.error?.message).toBe(true);
  await waitForReply(page);
  await expect(page.locator("ai-tool-call")).toContainText("Ran rm -rf dist");
});
