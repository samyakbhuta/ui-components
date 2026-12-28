import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { AxeResults } from "axe-core";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** What axe finds in `<ai-chat>` with a heading and a long line of code in the reply (issue 183). */
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));
const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const fence = "```";
const long = `const aVeryLongLine = "${"x".repeat(150)}";`;
const text = `### A heading\n\nText\n\n${fence}js\n${long}\n${fence}\n\n##### Another\n\n${fence}ts\nlet short;\n${fence}`;

type Chat = HTMLElement & { messages: { role: string; text: string }[]; composer: { models: { value: string; label: string }[] } };

async function open(page: Page, theme: string, mode: string) {
  await page.goto(`/themes.html?theme=${theme === "none" ? "studio" : theme}&mode=${mode}`);
  await expect(page.getByRole("button", { name: "Allow once" })).toBeVisible();
  // Without a preset, only the components' own CSS and ui-sdk's style the chat.
  if (theme === "none") {
    await page.evaluate(() => document.head.querySelectorAll("style").forEach((style) => style.textContent!.includes("--ui-background") && (style.textContent = "")));
  }
  await page.addStyleTag({ path: webCss });
  await page.evaluate((text) => {
    const chat = document.querySelector<Chat>("ai-chat")!;
    chat.composer.models = [{ value: "small", label: "Small" }, { value: "large", label: "Large" }];
    chat.messages = [{ role: "user", text: "Hi" }, { role: "assistant", text }];
  }, text);
  await expect(page.locator("ai-message pre")).toHaveCount(2);
  await expect(page.locator("ai-composer [data-part='select-name']").filter({ hasText: "Model" })).toBeVisible();
}

for (const theme of ["none", "studio", "terminal", "paper", "comic"]) {
  for (const mode of ["light", "dark"]) {
    test(`axe finds nothing wrong with code, headings or contrast in a chat (${theme}, ${mode})`, async ({ page }) => {
      await open(page, theme, mode);
      await expect(page.locator("ai-message pre").first()).toHaveAttribute("tabindex", "0");
      await page.addScriptTag({ path: axe });
      const results = await page.evaluate(async () => {
        // New messages fade in, and axe reads the colours as they are.
        await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})));
        const { axe } = window as unknown as { axe: { run(context: string, options: object): Promise<AxeResults> } };
        const found = await axe.run("ai-chat", { runOnly: { type: "rule", values: ["scrollable-region-focusable", "heading-order", "color-contrast"] } });
        return {
          passes: found.passes.map((rule) => rule.id).sort(),
          violations: found.violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html.slice(0, 120)} ${node.failureSummary}`)),
        };
      });
      expect(results).toEqual({ passes: ["color-contrast", "heading-order", "scrollable-region-focusable"], violations: [] });
    });
  }
}

test("Tab reaches code only while it's wider than its box, and the arrow keys scroll it", async ({ page }) => {
  await open(page, "studio", "light");
  const code = page.getByRole("group", { name: "js code", exact: true });
  await expect(code).toHaveCount(1);
  await expect(page.locator("ai-message pre").nth(1)).not.toHaveAttribute("tabindex");

  await page.getByRole("button", { name: "Copy js code" }).focus();
  await page.keyboard.press("Tab");
  await expect(code).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => code.evaluate((pre) => pre.scrollLeft)).toBeGreaterThan(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Copy ts code" })).toBeFocused();

  // Given room, it isn't a stop any more; without it, the short one becomes one.
  await page.addStyleTag({ content: "ai-message { min-width: 3000px }" });
  await expect(page.locator("ai-message pre[tabindex]")).toHaveCount(0);
  await page.addStyleTag({ content: "ai-message { min-width: 0 !important } ai-message pre { width: 60px }" });
  await expect(page.locator("ai-message pre[tabindex]")).toHaveCount(2);
});

test("long code in an opened plan scrolls from the keyboard too", async ({ page }) => {
  await page.goto("/themes.html");
  await page.evaluate((text) => {
    const plan = document.createElement("ai-plan") as HTMLElement & { plan: string };
    plan.plan = text;
    document.body.prepend(plan);
  }, text);
  await page.getByRole("button", { name: "Open plan" }).click();
  const code = page.getByRole("group", { name: "js code", exact: true });
  await code.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => code.evaluate((pre) => pre.scrollLeft)).toBeGreaterThan(0);
});

test("a tool call between the words keeps its own name and Tab stop for its code", async ({ page }) => {
  await page.goto("/themes.html");
  await page.evaluate(() => {
    const tool = Object.assign(document.createElement("ai-tool-call"), { name: "read_file", input: { path: "a.ts" }, output: "short", open: true });
    const message = Object.assign(document.createElement("ai-message"), { text: "Before.\n\nAfter.", inserts: [{ element: tool, at: 8 }] });
    document.body.prepend(message);
  });
  const code = page.locator("ai-message ai-tool-call pre").first();
  await expect(code).toBeVisible();
  // Sizes are reported after a frame, which is when the message would have changed it.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(code).toHaveAttribute("tabindex", "0");
  await expect(code).toHaveAttribute("aria-label", /.+/);
});
