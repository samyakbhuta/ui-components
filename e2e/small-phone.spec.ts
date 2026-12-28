import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * At 320px wide, like an iPhone SE or a small Android (issue #124): the composer's bar keeps to one
 * row with Send at its end, a long model name is cut short, and the appearance picker's looks
 * keep their names on one line.
 */
test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));
const longName = "NVIDIA: Nemotron 3.5 Lightning";

/** A composer with only a Model menu, so nothing folds into Options, and a picker, alone on the page. */
const open = async (page: Page, { stylesheet = false } = {}) => {
  await page.goto("/experiments/ai-composer.html");
  if (stylesheet) await page.addStyleTag({ path: webCss });
  await page.evaluate((longName) => {
    const main = document.createElement("main");
    main.id = "small";
    main.style.cssText = "position: fixed; inset: 0; z-index: 10; padding: 8px; background: Canvas; overflow: auto";
    main.innerHTML = "<ai-composer attachments voice></ai-composer><ai-appearance></ai-appearance>";
    document.body.append(main);
    const composer = main.querySelector("ai-composer") as HTMLElement & { models: unknown; model: string };
    composer.models = [
      { value: "nemotron", label: longName },
      { value: "opus", label: "Opus 5.5" },
    ];
    composer.model = "nemotron";
  }, longName);
  return page.locator("#small");
};

for (const stylesheet of [false, true]) {
  test(`the composer keeps Send at the end of one row and cuts the model name short${stylesheet ? ", with ui-sdk's stylesheet" : ""}`, async ({ page }) => {
    const small = await open(page, { stylesheet });
    const composer = small.locator("ai-composer");
    const model = composer.getByRole("combobox", { name: "Model" });
    await expect(model).toContainText(longName);

    const card = (await composer.locator("[data-part='card']").boundingBox())!;
    const bar = (await composer.locator("[data-part='bar']").boundingBox())!;
    const attach = (await composer.getByRole("button", { name: "Attach files" }).boundingBox())!;
    const send = (await composer.locator("[data-part='send-button']").boundingBox())!;
    const trigger = (await model.boundingBox())!;
    // One row, inside the card, with Send last and full size.
    expect(bar.height).toBeLessThan(44);
    expect(Math.abs(send.y - attach.y)).toBeLessThan(2);
    expect(Math.abs(trigger.y + trigger.height / 2 - (send.y + send.height / 2))).toBeLessThan(2);
    expect(send.width).toBeGreaterThanOrEqual(36);
    expect(send.x + send.width).toBeLessThanOrEqual(card.x + card.width);
    expect(trigger.x + trigger.width).toBeLessThanOrEqual(send.x);
    // The name is cut with an ellipsis, not wrapped.
    const value = model.locator("ui-select-value");
    const cut = await value.evaluate((element) => ({
      overflow: getComputedStyle(element).textOverflow,
      lines: Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight || "20")),
      clipped: element.scrollWidth > element.clientWidth,
    }));
    expect(cut.overflow).toBe("ellipsis");
    expect(cut.clipped).toBe(true);
    expect((await value.boundingBox())!.height).toBeLessThan(24);

    // The full name is still in the menu.
    await model.tap();
    await expect(page.getByRole("option", { name: longName })).toBeVisible();
  });
}

test("the appearance picker's looks keep their names on one line", async ({ page }) => {
  const small = await open(page);
  const picker = small.locator("ai-appearance");
  const names = picker.locator('[data-slot="appearance-name"]');
  await expect(names).toHaveCount(5);
  const heights = await names.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
  for (const height of heights) expect(height).toBeLessThan(24);
  // Three columns: Classic, Studio and Terminal share a row, Paper starts the next.
  const top = async (name: string) => (await picker.locator(`[data-slot="appearance-theme"][data-value="${name}"]`).boundingBox())!.y;
  expect(Math.abs((await top("default")) - (await top("terminal")))).toBeLessThan(1);
  expect(await top("paper")).toBeGreaterThan(await top("terminal"));
});
