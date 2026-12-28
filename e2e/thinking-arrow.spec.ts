import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * The arrow after "Thought for 4s" lines up with the text (#138), in every theme preset, with and
 * without ui-sdk's own stylesheet. web.css makes the button 32px tall, which is what pushed the
 * arrow below the text. Light and dark only change colours, so each preset is checked once.
 */
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

test.use({ viewport: { width: 1000, height: 900 } });

/** The vertical middle of the arrow and of the summary's text, in CSS pixels. */
const middles = (page: Page) =>
  page.locator("ai-thinking [data-part='toggle']").first().evaluate((toggle) => {
    const arrow = toggle.querySelector("[data-part='arrow']")!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(toggle.querySelector("[data-part='label']")!);
    const text = range.getBoundingClientRect();
    return { arrow: arrow.top + arrow.height / 2, text: text.top + text.height / 2 };
  });

for (const theme of ["studio", "terminal", "paper", "comic"]) {
  for (const withWebCss of [false, true]) {
    test(`the Thought for arrow is centred on its text in ${theme}${withWebCss ? " with ui-sdk's stylesheet" : ""}`, async ({ page }) => {
      await page.goto(`/themes.html?theme=${theme}`);
      await expect(page.locator("ai-thinking [data-part='toggle']").first()).toBeVisible();
      if (withWebCss) await page.addStyleTag({ path: webCss });
      const { arrow, text } = await middles(page);
      expect(Math.abs(arrow - text)).toBeLessThanOrEqual(1);
    });
  }
}
