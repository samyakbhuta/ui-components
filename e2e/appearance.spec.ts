import { contrastRatio, expect, sidewaysOverflow, test } from "./fixtures";

test.use({ viewport: { width: 1000, height: 900 } });

const openDemo = async (page: import("@playwright/test").Page) => {
  await page.goto("/experiments/ai-composer.html#appearance");
  const picker = page.locator("#appearance ai-appearance");
  await expect(picker.getByRole("radio", { name: "Classic" })).toBeChecked();
  return picker;
};

test("picking a look and a mode applies them to the page, and the site's Theme menu follows", async ({ page }) => {
  const picker = await openDemo(page);
  await expect(picker).toHaveAccessibleName("Appearance");
  await picker.getByRole("radio", { name: "Paper" }).click();
  await expect(page.locator("#appearance .event-log")).toHaveText(/^appearancechange .*"theme":"paper"/);
  await expect(page.locator("html")).toHaveAttribute("data-ai-theme", "paper");
  await expect(page.locator("html")).toHaveAttribute("data-site-theme", "paper");
  await expect(page.getByRole("combobox", { name: "Theme" }).first()).toContainText("Paper");
  const font = await page.locator("ai-composer").first().evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font).toContain("Instrument Sans");

  await picker.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  // Paper's dark colours, on its tile and on the page, also where the build rewrote light-dark().
  await expect(picker.locator('[data-slot="appearance-theme"][data-value="paper"] > label')).toHaveCSS("background-color", "rgb(26, 25, 23)");
  await expect(page.locator("ai-composer").first()).toHaveCSS("color", "rgb(233, 229, 219)");

  // Arrow keys move between the looks, as in any radio group.
  await picker.getByRole("radio", { name: "Paper" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(picker.getByRole("radio", { name: "Terminal" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-ai-theme", "terminal");
});

test("the choice survives a reload, and the head script shows it before the components load", async ({ page }) => {
  const picker = await openDemo(page);
  await picker.getByRole("radio", { name: "Studio" }).click();
  await picker.getByRole("radio", { name: "Dark" }).click();
  // The picker's appearance writes the script for <head>.
  const head = await picker.evaluate((element) => (element as HTMLElement & { appearance: { script(): string } }).appearance.script());
  expect(head).not.toContain("</");

  // A page with only the head script: no component code at all.
  await page.route("**/head-only.html", (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><script>${head}</script></head><body><p>Hello</p></body></html>` }),
  );
  await page.goto("/head-only.html");
  await expect(page.locator("html")).toHaveAttribute("data-ai-theme", "studio");
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ui-primary").trim())).not.toBe("");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");

  await page.goto("/experiments/ai-composer.html#appearance");
  await expect(page.locator("#appearance ai-appearance").getByRole("radio", { name: "Studio" })).toBeChecked();
  await expect(page.locator("#appearance ai-appearance").getByRole("radio", { name: "Dark" })).toBeChecked();
});

test("each tile's name is readable on its own colours, and the picked one is ringed @theme", async ({ page }) => {
  const picker = await openDemo(page);
  for (const theme of ["default", "studio", "terminal", "paper", "comic"]) {
    const colours = await picker.locator(`[data-slot="appearance-theme"][data-value="${theme}"] > label`).evaluate((label) => {
      const name = label.querySelector("[data-slot='appearance-name']")!;
      return { text: getComputedStyle(name).color, background: getComputedStyle(label).backgroundColor };
    });
    expect(contrastRatio(colours.text, colours.background), theme).toBeGreaterThanOrEqual(4.5);
  }
  await expect(picker.locator('[data-slot="appearance-theme"][data-value="default"] > label')).toHaveCSS("outline-style", "solid");
  await expect(picker.locator('[data-slot="appearance-theme"][data-value="paper"] > label')).toHaveCSS("outline-style", "none");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the looks sit in rows of three, every target at least 44px tall", async ({ page }) => {
    const picker = await openDemo(page);
    const tiles = picker.locator('[data-slot="appearance-theme"] > label');
    const boxes = await tiles.evaluateAll((all) => all.map((tile) => tile.getBoundingClientRect().toJSON() as DOMRect));
    expect(boxes.map((box) => Math.round(box.top)).map((top, _, tops) => [...new Set(tops)].indexOf(top))).toEqual([0, 0, 0, 1, 1]);
    for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
    for (const item of await picker.locator("ui-segmented-control-item").all()) {
      expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await sidewaysOverflow(page)).toBe(0);
  });
});
