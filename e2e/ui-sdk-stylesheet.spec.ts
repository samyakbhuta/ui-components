import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Apps that use these components often load ui-sdk's own stylesheet, `@ui-sdk/web/browser/web.css`,
 * which this site doesn't. It draws an arrow on a select, combobox, accordion or collapsible
 * trigger that has no `svg` of its own as a direct child. These tests load it over the components
 * and check that no trigger ends up with two arrows, or with one that isn't meant to be there.
 */
// The package doesn't export it, so it's read from where npm installs it.
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

test.use({ viewport: { width: 1000, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  await page.addStyleTag({ path: webCss });
});

const components = "ai-composer, ai-thinking, ai-tool-call, ai-plan, ai-card, uc-form";

/**
 * Each trigger inside a component: whether it holds an icon anywhere, whether that icon is a direct
 * `svg` (which ui-sdk sees as its own), and whether ui-sdk draws an arrow.
 */
const arrows = (page: Page) =>
  page.evaluate((components) => {
    const triggers = [...document.querySelectorAll<HTMLElement>("[data-slot$='-trigger']")].filter((trigger) => trigger.closest(components));
    return triggers.map((trigger) => {
      const after = getComputedStyle(trigger, "::after");
      return {
        where: `${trigger.closest(components)!.localName} ${trigger.dataset.part ?? trigger.dataset.slot}`,
        icon: trigger.querySelector("svg") !== null,
        own: trigger.querySelector(":scope > svg") !== null,
        drawn: after.content !== "none" && after.content !== "normal" && after.maskImage !== "none",
      };
    });
  }, components);

test("no trigger gets a second arrow from ui-sdk's stylesheet", async ({ page }) => {
  const found = await arrows(page);
  const where = found.map((trigger) => trigger.where);
  for (const part of ["ai-composer model-trigger", "ai-composer thinking-trigger", "ai-thinking toggle", "ai-tool-call toggle", "ai-plan toggle"]) {
    expect(where).toContain(part);
  }
  expect(found.filter((trigger) => trigger.icon && trigger.drawn)).toEqual([]);
  for (const where of ["ai-composer model-trigger", "ai-composer thinking-trigger", "ai-card collapsible-trigger"]) {
    expect(found.find((trigger) => trigger.where === where)).toMatchObject({ own: true, drawn: false });
  }
});

test("Open plan stays a plain link with ui-sdk's stylesheet", async ({ page }) => {
  const found = await arrows(page);
  expect(found.find((trigger) => trigger.where === "ai-plan toggle")).toMatchObject({ own: false, drawn: false });
});

test("the tool call and thinking toggles keep their own arrow with ui-sdk's stylesheet", async ({ page }) => {
  const found = await arrows(page);
  for (const where of ["ai-thinking toggle", "ai-tool-call toggle"]) {
    expect(found.find((trigger) => trigger.where === where)).toMatchObject({ own: true, drawn: false });
  }
});

test("with attachments on, the composer's box fills the composer, not ui-sdk's 24rem File Input", async ({ page }) => {
  const widths = await page.locator("ai-composer[attachments]").evaluateAll((composers) =>
    composers.map((composer) => ({
      composer: composer.getBoundingClientRect().width,
      card: composer.querySelector("[data-part='card']")!.getBoundingClientRect().width,
    })),
  );
  expect(widths.length).toBeGreaterThan(0);
  for (const { composer, card } of widths) {
    expect(composer).toBeGreaterThan(24 * 16);
    expect(card).toBeCloseTo(composer, 0);
  }
});
