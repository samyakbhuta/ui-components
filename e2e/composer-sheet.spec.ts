import { ask, expect, skipThinking, test, waitForReply } from "./fixtures";

const prompt = (page: import("@playwright/test").Page) => page.getByRole("textbox", { name: "Prompt" });

test.describe("on a phone", () => {
  // Small and touch first: ui-sdk shows a select with presentation="auto" as a sheet here.
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  test("Mode, Model and Thinking fold into one Options menu, so the bar keeps to one row", async ({ page }) => {
    await page.goto("/experiments/chat-shell.html");
    const composer = page.locator("ai-composer");
    // One row: Send sits beside Attach, inside the card.
    const bar = (await composer.locator("[data-part='bar']").boundingBox())!;
    const card = (await composer.locator("[data-part='card']").boundingBox())!;
    const attach = (await composer.getByRole("button", { name: "Attach files" }).boundingBox())!;
    const send = (await composer.locator("[data-part='send-button']").boundingBox())!;
    expect(bar.height).toBeLessThan(44);
    expect(Math.abs(send.y - attach.y)).toBeLessThan(2);
    expect(send.x + send.width).toBeLessThanOrEqual(card.x + card.width);
    await expect(composer.getByRole("combobox", { name: "Model" })).toBeHidden();
    await expect(composer.getByRole("radiogroup", { name: "Mode" })).toBeHidden();

    const options = composer.getByRole("button", { name: /^Options/ });
    await expect(options).toHaveAccessibleName("Options: Auto, Sonnet 5.5, Medium");
    await expect(options).toContainText("Auto · Sonnet 5.5 · Medium");
    await options.tap();
    const sheet = composer.locator("[data-part='options'] [data-part='popup']");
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
    const heights = await sheet.getByRole("menuitemradio").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(6);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);

    // A tap chooses, and the menu stays open for the next choice.
    await sheet.getByRole("menuitemradio", { name: "Haiku 5.5" }).tap();
    await expect(sheet.getByRole("menuitemradio", { name: "Haiku 5.5" })).toBeChecked();
    await sheet.getByRole("menuitemradio", { name: "Plan" }).tap();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(options).toHaveAccessibleName("Options: Plan, Haiku 5.5, Medium");
    // The controls the wider composer shows follow too.
    await expect(composer.getByRole("combobox", { name: "Model", includeHidden: true })).toContainText("Haiku 5.5");
  });

  test("a long Model list opens from Options as a sheet with its search at the top", async ({ page }) => {
    await page.goto("/experiments/ai-composer.html#model-search");
    const composer = page.locator("#model-search ai-composer");
    await composer.getByRole("button", { name: /^Options/ }).tap();
    await page.getByRole("menuitem", { name: /^Model: Nova Mini/ }).tap();
    const sheet = composer.locator("ui-select[data-part='model'] [data-part='popup']");
    await expect(sheet).toHaveAttribute("data-presentation", "sheet");
    await expect(sheet).toBeVisible();
    const search = sheet.getByRole("combobox", { name: "Search models" });
    await expect(search).toBeVisible();
    await search.fill("quill");
    await expect(sheet.getByRole("option")).toHaveCount(4);
    await sheet.getByRole("option", { name: /Quill Medium/ }).tap();
    await expect(sheet).toBeHidden();
    await expect(composer.getByRole("button", { name: /^Options/ })).toHaveAccessibleName("Options: Quill Medium, Off");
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
