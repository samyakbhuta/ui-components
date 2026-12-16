import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, sidewaysOverflow, test } from "./fixtures";

/**
 * A Markdown table in a reply behaves like a code block on a phone: its cells break only between
 * words, and when it's wider than the message it scrolls sideways in its own box (issue 123).
 */
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

const fruit = [
  "Here are some fruits:",
  "",
  "| Fruit | Colour | Calories | Season |",
  "| --- | --- | --- | --- |",
  "| Blueberry | Blue | 57 | Summer |",
  "| Banana | Yellow | 89 | All year |",
  "| Strawberry | Red | 32 | Spring |",
  "| Watermelon | Green and red | 30 | Summer |",
].join("\n");

/** Adds an assistant reply holding `text` to the chat shell's transcript, and returns it. */
async function reply(page: Page, text: string) {
  await page.evaluate((text) => {
    const message = document.createElement("ai-message") as HTMLElement & { text: string };
    message.setAttribute("from", "assistant");
    message.text = text;
    document.querySelector("ai-transcript")!.append(message);
  }, text);
  const message = page.locator("ai-message:not([from='user'])").last();
  await expect(message.locator("table")).toHaveCount(1);
  return message;
}

/** The cells whose text is laid out on more lines than it has words, so a word was split. */
const splitCells = (page: Page) =>
  page.locator("ai-message:not([from='user'])").last().locator("th, td").evaluateAll((cells) =>
    cells
      .filter((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        return lines.size > (cell.textContent ?? "").trim().split(/\s+/).length;
      })
      .map((cell) => cell.textContent),
  );

for (const width of [320, 393]) {
  for (const stylesheet of [false, true]) {
    test(`at ${width}px${stylesheet ? " with ui-sdk's web.css" : ""}, a reply's table keeps its words whole and only scrolls in its own box`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/experiments/chat-shell.html");
      if (stylesheet) await page.addStyleTag({ path: webCss });
      const before = await sidewaysOverflow(page);
      const message = await reply(page, fruit);

      expect(await splitCells(page)).toEqual([]);
      // At 320px the table is wider than the message, so it scrolls in its own box.
      if (width === 320) {
        const box = message.locator("[data-part='table']");
        expect(await box.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeGreaterThan(0);
      }
      // The table scrolls, not the page.
      expect(await sidewaysOverflow(page)).toBe(before);
    });
  }
}

test("on a wide screen, the same table fits without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/experiments/chat-shell.html");
  const message = await reply(page, fruit);
  const box = message.locator("[data-part='table']");
  expect(await box.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  expect(await splitCells(page)).toEqual([]);
});

test("a long prose cell wraps between words rather than making one very long line", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/experiments/chat-shell.html");
  const long = "This note is deliberately long so that it would run far past the edge of the message if nothing held it back";
  const message = await reply(page, `| Name | Note |\n| --- | --- |\n| Kiwi | ${long} |`);
  const cell = message.locator("td").nth(1);
  const lines = await cell.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  });
  expect(lines).toBeGreaterThan(1);
  expect(await splitCells(page)).toEqual([]);
});
