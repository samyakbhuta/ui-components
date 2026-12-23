import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, skipThinking, test, waitForReply } from "./fixtures";

/**
 * A phone turned sideways, like an iPhone 15 in landscape (issue #125): no keyboard hint on touch,
 * Return adds a line and Send sends, and the composer keeps to one row so the conversation keeps
 * most of the height.
 */
const prompt = (page: Page) => page.getByRole("textbox", { name: "Prompt" });
const hint = (page: Page) => page.locator("ai-composer [data-part='hint']");
// ui-sdk's stylesheet, which the package doesn't export and this site doesn't load, but many apps do.
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));
const top = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test.describe("on a phone in landscape", () => {
  test.use({ viewport: { width: 734, height: 343 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    await page.goto("/experiments/chat-shell.html");
    await skipThinking(page);
  });

  test("the hint is gone, and the prompt sits on one row with Attach, Options and Send", async ({ page }) => {
    await expect(hint(page)).toBeHidden();
    const box = await top(page, "ai-composer textarea");
    for (const part of ["attach", "options-trigger", "send-button"]) {
      const button = await top(page, `ai-composer [data-part='${part}']`);
      // On the prompt's row: their middles line up within a few pixels.
      expect(Math.abs(button.y + button.height / 2 - (box.y + box.height / 2))).toBeLessThan(8);
    }
    // Mode, Model and Thinking fold into Options, though the composer is wider than 42rem.
    await expect(page.locator("ai-composer [data-part='mode']")).toBeHidden();
    // The header and the box together take well under half the height.
    const header = await top(page, ".chat-header");
    const card = await top(page, "ai-composer [data-part='card']");
    expect(header.height + card.height).toBeLessThan(343 * 0.4);
  });

  test("Return adds a line; Send sends", async ({ page }) => {
    const box = prompt(page);
    await box.click();
    await page.keyboard.type("Hello");
    await page.keyboard.press("Enter");
    await page.keyboard.type("world");
    await expect(box).toHaveValue("Hello\nworld");
    await expect(page.locator("ai-message[from='user']")).toHaveCount(0);

    await page.locator("ai-composer [data-part='send-button']").tap();
    await expect(page.locator("ai-message[from='user']")).toHaveCount(1);
    await waitForReply(page);
    await expect(box).toHaveValue("");
  });

  test("a long prompt grows a few lines, then scrolls inside the box", async ({ page }) => {
    await prompt(page).fill(Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join("\n"));
    const box = await top(page, "ai-composer textarea");
    expect(box.height).toBeLessThanOrEqual(81);
    expect(box.height).toBeGreaterThan(40);
  });
});

// Issue #170: with attachments the box is ui-sdk's drop zone, which its stylesheet lays out as a column.
test.describe("on a phone in landscape, with attachments and ui-sdk's stylesheet", () => {
  test.use({ viewport: { width: 734, height: 343 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    await page.goto("/experiments/ai-composer.html");
    await page.addStyleTag({ path: webCss });
    // One menu, so there's no Options menu to fold it into.
    await page.evaluate(() => {
      const composer = document.createElement("ai-composer");
      for (const name of ["attachments", "voice"]) composer.setAttribute(name, "");
      Object.assign(composer, { models: [{ value: "fast", label: "Fast" }, { value: "smart", label: "Smart" }] });
      document.body.replaceChildren(composer);
    });
    await expect(prompt(page)).toBeVisible();
  });

  const expectOneRow = async (page: Page) => {
    const box = await top(page, "ai-composer textarea");
    let end = 0;
    for (const part of ["[data-part='attach']", "[data-part='model-trigger']", "[data-part='voice'] button", "[data-part='send-button']"]) {
      const button = await top(page, `ai-composer ${part}`);
      expect(Math.abs(button.y + button.height / 2 - (box.y + box.height / 2)), part).toBeLessThan(8);
      expect(button.x, part).toBeGreaterThanOrEqual(end);
      end = button.x + button.width;
    }
    expect(box.width).toBeGreaterThan(734 / 2);
  };

  test("the box stays one row", async ({ page }) => {
    await expectOneRow(page);
    expect((await top(page, "ai-composer [data-part='card']")).height).toBeLessThan(70);
  });

  test("an attached file takes a row of its own above", async ({ page }) => {
    await page.locator("ai-composer input[type='file']").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Hello") });
    const file = page.locator("ai-composer [data-part='attachment']");
    await expect(file).toBeVisible();
    await expectOneRow(page);
    const box = await top(page, "ai-composer textarea");
    const card = (await file.boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(box.y);
    expect(card.x).toBeLessThan(box.x + 8);
  });
});

test("with a mouse, the keyboard hint shows", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 760 });
  await page.goto("/experiments/chat-shell.html");
  await expect(hint(page)).toHaveText("Enter to send · Shift+Enter for a new line");
  await expect(hint(page)).toBeVisible();
});
