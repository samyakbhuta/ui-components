import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * The searchable Model menu's layout (#137): it reads from the start, stays inside the message
 * box, opens with the chosen model and whole rows above it, and keeps its group's heading
 * pinned at the top while the list scrolls. With and without ui-sdk's own stylesheet.
 */
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

const open = async (page: Page, { webcss = false, model = "tide-large" } = {}) => {
  await page.goto("/experiments/ai-composer.html#model-search");
  if (webcss) await page.addStyleTag({ path: webCss });
  // A page that centres its text mustn't centre the menu's.
  await page.addStyleTag({ content: "body { text-align: center; }" });
  const composer = page.locator("#model-search ai-composer");
  await composer.evaluate((element, value) => {
    (element as HTMLElement & { model: string }).model = value;
  }, model);
  return composer;
};

/** Waits for a popup to stop moving, then for its list to settle. */
const settled = async (page: Page, popup: Locator) => {
  await expect(popup).toBeVisible();
  await expect
    .poll(async () => {
      const before = (await popup.boundingBox())!.y;
      await page.waitForTimeout(100);
      return Math.abs((await popup.boundingBox())!.y - before);
    })
    .toBeLessThan(0.5);
  await page.waitForTimeout(100);
};

/** The rows, heading and field as the scroller shows them, in viewport pixels. */
const layout = (popup: Locator) =>
  popup.evaluate((content) => {
    const box = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top, bottom };
    };
    const list = content.querySelector("[data-slot='select-list']")!;
    const scroller = list.scrollHeight > list.clientHeight + 1 ? list : content;
    const view = scroller.getBoundingClientRect();
    const field = scroller === content ? box(content.querySelector("ui-select-input")!) : null;
    const chosen = content.querySelector("[data-slot='select-item'][data-selected]")!;
    const group = chosen.closest("[data-slot='select-group']")!;
    const heading = group.querySelector("[data-slot='select-group-label']")!;
    // What's left once the field and the pinned heading have covered the top.
    const shownFrom = box(heading).bottom;
    const shownTo = Math.min(view.bottom, content.getBoundingClientRect().bottom);
    const rows = [...content.querySelectorAll("[data-slot='select-item']")].map(box);
    return {
      top: field ? field.bottom : view.top,
      heading: { text: heading.textContent!.trim(), ...box(heading) },
      chosen: box(chosen),
      cut: rows.filter((row) => row.top < shownFrom - 0.5 && row.bottom > shownFrom + 0.5).length,
      shownTo,
    };
  });

for (const webcss of [false, true]) {
  test.describe(webcss ? "with ui-sdk's web.css" : "on its own", () => {
    test.use({ viewport: { width: 1000, height: 900 } });

    test("the Model menu reads from the start and stays inside the message box", async ({ page }) => {
      const composer = await open(page, { webcss });
      await composer.getByRole("combobox", { name: "Model" }).click();
      const popup = composer.locator("ui-select[data-part='model'] [data-part='popup']");
      await settled(page, popup);
      const card = (await composer.locator("[data-part='card']").boundingBox())!;
      const box = (await popup.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(card.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
      // Lined up with the Model button's end.
      const trigger = (await composer.locator("[data-part='model-trigger']").boundingBox())!;
      expect(Math.abs(box.x + box.width - (trigger.x + trigger.width))).toBeLessThan(1);
      const aligns = await popup.locator("[data-slot='select-item']").evaluateAll((items) => [...new Set(items.map((item) => getComputedStyle(item).textAlign))]);
      expect(aligns).toEqual(["start"]);
      // The field has a solid background, not the rows showing through.
      const field = await popup.locator("ui-select-input").evaluate((element) => getComputedStyle(element).backgroundColor);
      expect(field).not.toBe("rgba(0, 0, 0, 0)");
    });

    test("the Model menu opens on the chosen model with no row cut under its pinned heading", async ({ page }) => {
      const composer = await open(page, { webcss });
      await composer.getByRole("combobox", { name: "Model" }).click();
      const popup = composer.locator("ui-select[data-part='model'] [data-part='popup']");
      await settled(page, popup);
      const shown = await layout(popup);
      expect(shown.heading.text).toBe("Paid");
      expect(Math.abs(shown.heading.top - shown.top)).toBeLessThan(1);
      expect(shown.cut).toBe(0);
      expect(shown.chosen.top).toBeGreaterThanOrEqual(shown.heading.bottom - 0.5);
      expect(shown.chosen.bottom).toBeLessThanOrEqual(shown.shownTo + 0.5);

      // Scrolled further, "Paid" stays at the top.
      await popup.locator("[data-slot='select-list']").evaluate((list) => (list.scrollTop -= 60));
      const scrolled = await layout(popup);
      expect(Math.abs(scrolled.heading.top - scrolled.top)).toBeLessThan(1);
    });
  });
}

test("folded into Options, the Model menu opens from Options inside the message box", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 900 });
  const composer = await open(page);
  await composer.getByRole("button", { name: /^Options/ }).click();
  await page.getByRole("menuitem", { name: /^Model: Tide Large/ }).click();
  const popup = composer.locator("ui-select[data-part='model'] [data-part='popup']");
  await settled(page, popup);
  const card = (await composer.locator("[data-part='card']").boundingBox())!;
  const options = (await composer.getByRole("button", { name: /^Options/ }).boundingBox())!;
  const box = (await popup.boundingBox())!;
  expect(Math.abs(box.x - options.x)).toBeLessThan(1);
  expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();

  // Back at full width, it lines up with the Model button again.
  await page.setViewportSize({ width: 1000, height: 900 });
  await composer.getByRole("combobox", { name: "Model" }).click();
  await settled(page, popup);
  const trigger = (await composer.locator("[data-part='model-trigger']").boundingBox())!;
  const wide = (await popup.boundingBox())!;
  expect(Math.abs(wide.x + wide.width - (trigger.x + trigger.width))).toBeLessThan(1);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  test("the sheet keeps its search and the group's heading at the top, and opens on the chosen model", async ({ page }) => {
    const composer = await open(page, { webcss: true });
    await composer.getByRole("button", { name: /^Options/ }).tap();
    await page.getByRole("menuitem", { name: /^Model: Tide Large/ }).tap();
    const sheet = composer.locator("ui-select[data-part='model'] [data-part='popup']");
    await expect(sheet).toHaveAttribute("data-presentation", "sheet");
    await settled(page, sheet);
    const shown = await layout(sheet);

    await expect(sheet.getByRole("combobox", { name: "Search models" })).toBeInViewport();
    expect(shown.heading.text).toBe("Paid");
    expect(Math.abs(shown.heading.top - shown.top)).toBeLessThan(1);
    expect(shown.cut).toBe(0);
    expect(shown.chosen.bottom).toBeLessThanOrEqual(shown.shownTo + 0.5);
  });

  for (const viewport of [{ width: 320, height: 568 }, { width: 393, height: 659 }]) {
    test(`nothing shows above the sheet's search while its list scrolls, at ${viewport.width}px (#174)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const composer = await open(page, { webcss: true });
      await composer.getByRole("button", { name: /^Options/ }).tap();
      // Tapping while the Options sheet still slides up can scroll the page away from it.
      await settled(page, composer.locator("[data-part='options'] [data-part='popup']"));
      await page.getByRole("menuitem", { name: /^Model: Tide Large/ }).tap();
      const sheet = composer.locator("ui-select[data-part='model'] [data-part='popup']");
      await expect(sheet).toHaveAttribute("data-presentation", "sheet");
      await settled(page, sheet);
      const gaps = await sheet.evaluate((element) => {
        const field = element.querySelector("ui-select-input")!;
        const end = element.scrollHeight - element.clientHeight;
        return [0, 0.25, 0.5, 0.75, 1].map((part) => {
          element.scrollTop = end * part;
          return { scrolled: element.scrollTop, gap: field.getBoundingClientRect().top - element.getBoundingClientRect().top - element.clientTop };
        });
      });
      expect(gaps.at(-1)!.scrolled).toBeGreaterThan(200);
      for (const { gap } of gaps) expect(Math.abs(gap)).toBeLessThan(0.5);
    });
  }
});
