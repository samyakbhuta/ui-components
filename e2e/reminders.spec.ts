import { fileURLToPath } from "node:url";
import { contrastRatio, expect, test } from "./fixtures";

// ui-sdk's own stylesheet, which this site doesn't load but many apps do. The package doesn't export it.
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the panel opens from the end side and leaves the page usable", async ({ page }) => {
    const section = page.locator("#reminders");
    const button = section.getByRole("button", { name: "Reminders, 1 needs you" });
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Reminders" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("data-side", "right");
    await expect(dialog).toHaveAttribute("data-interactive", "");
    await expect(dialog).not.toHaveAttribute("aria-modal", "true");
    // The page behind still takes presses while the panel stays open.
    await page.getByRole("link", { name: "<ai-card> and <ai-card-list>" }).click();
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
  });

  test("Pause changes the item in place, moves it to Paused and keeps focus on it", async ({ page }) => {
    const section = page.locator("#reminders");
    await section.getByRole("button", { name: /^Reminders/ }).click();
    const dialog = page.getByRole("dialog", { name: "Reminders" });
    const water = dialog.getByRole("group", { name: "Water the plants" });
    await water.getByRole("button", { name: "Pause" }).click();
    await expect(section.locator(".event-log")).toHaveText(/^reminderaction .*"value":\{"item":"water","action":"pause"\}/);
    await expect(water.locator("[data-slot='card-status']")).toHaveText("Paused");
    await expect(water.getByRole("button", { name: "Resume" })).toBeFocused();
    await expect(page.locator("ai-reminders-section[value='paused']").getByRole("group", { name: "Water the plants" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("the bubble, section headings and Ask about this are readable @theme", async ({ page }) => {
    const section = page.locator("#reminders");
    await section.getByRole("button", { name: /^Reminders/ }).click();
    const dialog = page.getByRole("dialog", { name: "Reminders" });
    await expect(dialog).toBeVisible();
    const colours = await page.locator("ai-reminders").evaluate((element) => {
      const style = (selector: string) => getComputedStyle(element.querySelector(selector)!);
      return {
        count: style("[data-slot='reminders-count']").color,
        countBackground: style("[data-slot='reminders-count']").backgroundColor,
        panel: style("[data-slot='drawer-content']").backgroundColor,
        heading: style("[data-slot='reminders-section-heading'] button").color,
        ask: style("[data-slot='reminders-item-ask'] button").color,
      };
    });
    expect(contrastRatio(colours.count, colours.countBackground), "count").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.heading, colours.panel), "section heading").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.ask, colours.panel), "Ask about this").toBeGreaterThanOrEqual(4.5);
  });

  test("the notice stays above the scrolling sections, is readable, and Turn on fires with no item @theme", async ({ page }) => {
    const section = page.locator("#reminders");
    await section.getByRole("button", { name: /^Reminders/ }).click();
    const dialog = page.getByRole("dialog", { name: "Reminders" });
    const notice = dialog.locator("[data-slot='reminders-notice']");
    await expect(notice).toBeVisible();
    await expect(notice.getByRole("status")).toHaveText("Reminders won't reach this device.");
    const colours = await notice.evaluate((element) => ({
      text: getComputedStyle(element).color,
      background: getComputedStyle(element).backgroundColor,
    }));
    expect(contrastRatio(colours.text, colours.background), "notice text").toBeGreaterThanOrEqual(4.5);

    // Scrolling the sections leaves it where it was.
    const before = (await notice.boundingBox())!.y;
    await dialog.locator("[data-slot='reminders-body']").evaluate((body) => body.scrollTo(0, body.scrollHeight));
    expect((await notice.boundingBox())!.y).toBe(before);

    await notice.getByRole("button", { name: "Turn on" }).click();
    await expect(section.locator(".event-log")).toHaveText(/^reminderaction .*"value":\{"item":null,"action":"turn-on"\}/);
    await expect(notice).toBeHidden();
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the panel is a bottom sheet that fits the screen", async ({ page }) => {
    await page.locator("#reminders").getByRole("button", { name: /^Reminders/ }).click();
    const dialog = page.getByRole("dialog", { name: "Reminders" });
    await expect(dialog).toHaveAttribute("data-side", "bottom");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    // It slides up, so wait for it to rest.
    await expect.poll(async () => {
      const box = (await dialog.boundingBox())!;
      return box.width <= 390 && box.y + box.height <= 845;
    }).toBe(true);
    await expect(page.locator("[data-slot='reminders-grip']")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("with ui-sdk's stylesheet, the bottom sheet is as tall as its reminders need", async ({ page }) => {
    await page.addStyleTag({ path: webCss });
    await page.locator("#reminders").getByRole("button", { name: /^Reminders/ }).click();
    const dialog = page.getByRole("dialog", { name: "Reminders" });
    await expect(dialog).toHaveAttribute("data-side", "bottom");
    const body = dialog.locator("[data-slot='reminders-body']");
    // Safari up to 26.0 gives a list with a 0% basis no height in a sheet sized by its content.
    // Chromium doesn't, and nor does the WebKit of this Playwright, so check the basis itself.
    await expect(body).toHaveCSS("flex-basis", "auto");
    expect((await body.boundingBox())!.height).toBeGreaterThan(200);
    // A list longer than the sheet still scrolls inside it.
    expect(await body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  });
});
