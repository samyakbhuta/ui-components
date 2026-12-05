import { ask, expect, skipThinking, test, waitForReply } from "./fixtures";

const prompt = (page: import("@playwright/test").Page) => page.getByRole("textbox", { name: "Prompt" });

test.describe("on a phone", () => {
  // Small and touch first: ui-sdk shows a select with presentation="auto" as a sheet here.
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  test("Model and Thinking open as a sheet with rows to tap, and a tap chooses", async ({ page }) => {
    await page.goto("/experiments/chat-shell.html");
    const composer = page.locator("ai-composer");
    for (const [name, part, option] of [
      ["Model", "model", "Haiku 5.5"],
      ["Thinking", "thinking", "High"],
    ] as const) {
      await composer.getByRole("combobox", { name }).tap();
      const sheet = composer.locator(`ui-select[data-part='${part}'] [data-part='popup']`);
      await expect(sheet).toHaveAttribute("data-presentation", "sheet");
      await expect(sheet).toBeVisible();
      // It slides up; measure it once it has stopped.
      await expect
        .poll(async () => {
          const before = (await sheet.boundingBox())!.y;
          await page.waitForTimeout(100);
          return Math.abs((await sheet.boundingBox())!.y - before);
        })
        .toBeLessThan(0.5);
      // Along the bottom of the screen, full width, with rows at least 44px tall.
      const box = (await sheet.boundingBox())!;
      expect(Math.round(box.x)).toBe(0);
      expect(Math.round(box.width)).toBe(390);
      expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(758);
      const heights = await sheet.getByRole("option").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
      expect(heights.length).toBeGreaterThan(2);
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);

      await sheet.getByRole("option", { name: new RegExp(`^${option}`) }).tap();
      await expect(sheet).toBeHidden();
      await expect(composer.getByRole("combobox", { name })).toContainText(option);
    }
  });
});

test("with history, ArrowUp brings back a prompt from the first line, and the / menu keeps its own arrows", async ({ page }) => {
  await page.goto("/experiments/chat-shell.html");
  await skipThinking(page);
  await ask(page, "Hello there");
  await waitForReply(page);

  const box = prompt(page);
  await box.focus();
  await page.keyboard.type("draft one");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("draft two");
  // On the second line, ArrowUp moves the caret up a line; on the first, it brings back the prompt before.
  await page.keyboard.press("ArrowUp");
  await expect(box).toHaveValue("draft one\ndraft two");
  await page.keyboard.press("ArrowUp");
  await expect(box).toHaveValue("Hello there");
  // ArrowDown past the newest brings back what was being typed.
  await page.keyboard.press("ArrowDown");
  await expect(box).toHaveValue("draft one\ndraft two");

  // While the / menu is open, the arrow keys move through it, and the text stays.
  await box.fill("");
  await page.keyboard.type("/ex");
  await expect(page.getByRole("listbox").getByRole("option", { name: "explain" })).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(box).toHaveValue("/ex");
  await expect(page.getByRole("listbox")).toBeVisible();
});
