import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";
import { ask, examplesSettled, expect, sidewaysOverflow, test } from "./fixtures";

/**
 * On a phone, every chat control takes a tap at least 44px each way (issue #126): Apple's 44pt,
 * and WCAG 2.5.8's target size. Some look smaller, like the 32px message actions, so these tests
 * don't measure the box: they ask the browser what a tap at each edge of a 44px square around the
 * control lands on, the way a finger would. With ui-sdk's stylesheet too, which draws hit areas of
 * its own on some of the same buttons.
 */
test.use({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });

const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

/** The points around a control, at the edges of a 44px square or its own box if larger, that a tap misses it at. */
const misses = (control: Locator) =>
  control.evaluate((element) => {
    element.scrollIntoView({ block: "center" });
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // A pixel inside the square, at its edges' middles and quarters. Corners are left out, since
    // a rounded button's corners aren't its own.
    const width = Math.max(box.width, 44) / 2 - 1;
    const height = Math.max(box.height, 44) / 2 - 1;
    const points = [-0.5, 0, 0.5].flatMap((along) => [
      [along * width, -height],
      [along * width, height],
      [-width, along * height],
      [width, along * height],
    ]);
    return points
      .filter(([dx, dy]) => {
        const hit = document.elementFromPoint(x + dx!, y + dy!);
        return !hit || !element.contains(hit);
      })
      .map(([dx, dy]) => `${Math.round(dx!)},${Math.round(dy!)}`);
  });

const open = async (page: Page, stylesheet: boolean) => {
  await page.goto("/experiments/chat-shell.html");
  if (stylesheet) await page.addStyleTag({ path: webCss });
};

for (const stylesheet of [false, true]) {
  const also = stylesheet ? ", with ui-sdk's stylesheet" : "";

  test(`a reply's actions, code Copy and the thinking summary take a 44px tap${also}`, async ({ page }) => {
    await open(page, stylesheet);
    await ask(page, "Show me what a reply can look like");

    const controls = [
      ...(await page.locator("ai-message [data-part='actions'] [data-button]").all()),
      ...(await page.locator("ai-message [data-part='code-copy']").all()),
      ...(await page.locator("ai-thinking [data-part='toggle']").all()),
    ];
    expect(controls.length).toBeGreaterThanOrEqual(6);
    for (const control of controls) {
      const name = (await control.getAttribute("aria-label")) ?? (await control.textContent());
      expect(await misses(control), `${name} misses taps at`).toEqual([]);
    }
  });

  test(`the composer's buttons take a 44px tap${also}`, async ({ page }) => {
    await open(page, stylesheet);
    const controls = await page.locator("ai-composer [data-part='bar'] [data-button]").filter({ visible: true }).all();
    // Attach, Options, voice and Send at least.
    expect(controls.length).toBeGreaterThanOrEqual(4);
    for (const control of controls) {
      const name = await control.getAttribute("aria-label");
      expect(await misses(control), `${name} misses taps at`).toEqual([]);
    }
  });
}

test("with every action at once, a message's row wraps on a small phone instead of widening the page", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/experiments/ai-composer.html#message-states");
  await examplesSettled(page);
  expect(await sidewaysOverflow(page)).toBe(0);
  const actions = page.locator("#message-states ai-message [data-part='actions'] [data-button]").filter({ visible: true });
  expect(await actions.count()).toBeGreaterThanOrEqual(8);
  for (const control of await actions.all()) {
    const name = await control.getAttribute("aria-label");
    expect(await misses(control), `${name} misses taps at`).toEqual([]);
  }
});

test("in a phone's Model sheet, each model takes one 44px row with its description on the name's line", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html#model-search");
  const composer = page.locator("#model-search ai-composer");
  await composer.locator("[data-part='options-trigger']").click();
  await page.getByRole("menuitem", { name: /Model/ }).click();

  const sheet = page.locator("ui-select-content[data-presentation='sheet'][data-open]");
  await expect(sheet).toBeVisible();
  // The sheet slides up; measure once it has settled, not part-way (a row read 43.99997px).
  await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const item = (name: string) => sheet.getByRole("option", { name });
  // A description that says something sits on its name's line.
  const small = item("Nova Small");
  const [label, description] = await Promise.all([
    small.locator("[data-part='option-label']").boundingBox(),
    small.locator("[data-part='option-description']").boundingBox(),
  ]);
  expect(Math.abs(label!.y + label!.height - (description!.y + description!.height))).toBeLessThan(4);
  expect(description!.x).toBeGreaterThan(label!.x + label!.width);
  for (const name of ["Nova Mini", "Nova Small", "Orbit Mini"]) {
    expect((await item(name).boundingBox())!.height).toBe(44);
  }
});
