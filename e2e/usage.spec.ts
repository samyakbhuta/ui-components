import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";
import { contrastRatio, examplesSettled, expect, test } from "./fixtures";

// <uc-daily-bars> and <uc-limit-bar>, on the components page and inside <uc-settings>.

const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));
const daily = (page: Page) => page.locator("section#daily-bars .sample-daily");
const limits = (page: Page) => page.locator("section#limit-bar uc-limit-bar");
const reading = (bars: Locator) => bars.locator("uc-daily-bars-reading");

async function open(page: Page, id = "daily-bars", theme = "default") {
  await page.goto(`/experiments/ai-composer.html?theme=${theme}#${id}`);
  await examplesSettled(page);
}

/** The middle of the bar for a day of the month. */
async function middle(bars: Locator, day: number) {
  const plot = (await bars.locator("uc-daily-bars-plot").boundingBox())!;
  const bar = (await bars.locator("uc-daily-bars-bar").nth(day - 1).boundingBox())!;
  return { x: bar.x + bar.width / 2, y: plot.y + plot.height / 2 };
}

for (const stylesheet of [false, true]) {
  for (const direction of ["ltr", "rtl"]) {
    test(`pointing at a bar and pressing it read that day, ${direction}${stylesheet ? " with ui-sdk's stylesheet" : ""}`, async ({ page }) => {
      await open(page);
      if (stylesheet) await page.addStyleTag({ path: webCss });
      const bars = daily(page);
      await bars.evaluate((element, dir) => element.setAttribute("dir", dir), direction);
      await bars.locator("uc-daily-bars-plot").scrollIntoViewIfNeeded();
      const plot = await bars.locator("uc-daily-bars-plot").boundingBox();
      expect(await bars.locator("ui-slider-track").boundingBox()).toMatchObject({ width: plot!.width });
      const slider = bars.getByRole("slider", { name: "Cost each day" });

      for (const [day, words] of [[1, "1 Dec|Dec 1"], [2, "2 Dec|Dec 2"], [18, "18 Dec|Dec 18"], [28, "28 Dec|Dec 28|Today"]] as const) {
        const at = await middle(bars, day);
        await page.mouse.move(at.x, at.y);
        await expect(reading(bars)).toHaveText(new RegExp(`^(?:${words}): \\$`));
        await page.mouse.down();
        await page.mouse.up();
        await expect(slider).toHaveAttribute("aria-valuetext", new RegExp(`^(?:${words}): \\$`));
      }
      // The bars stay where they are while a day is read.
      expect(await bars.locator("uc-daily-bars-plot").boundingBox()).toEqual(plot);

      await page.mouse.move(0, 0);
      await slider.evaluate((element) => (element as HTMLElement).blur());
      await expect(reading(bars)).toHaveText("");
      await expect(bars.locator("uc-daily-bars-summary")).toHaveCSS("opacity", "1");
    });
  }
}

test("the arrow keys read each day, and the list opens from the keyboard", async ({ page }) => {
  await open(page);
  const bars = daily(page);
  await bars.getByRole("slider").focus();
  await expect(bars.getByRole("slider")).toHaveAccessibleDescription("Dashed line: $0.06 a day fits $2.00");
  await page.keyboard.press("Home");
  await expect(reading(bars)).toHaveText(/: \$0\.03, 6 messages$/);
  await page.keyboard.press("ArrowRight");
  await expect(reading(bars)).toHaveText(/: \$0\.00, 2 messages$/);
  await page.keyboard.press("Tab");
  await expect(bars.getByRole("button", { name: "Show as a list" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(bars.getByRole("table", { name: "Cost each day" }).getByRole("row")).toHaveCount(29);
});

for (const stylesheet of [false, true]) {
  test(`the mark sits at its share of the bar, clear above and below it${stylesheet ? " with ui-sdk's stylesheet" : ""}`, async ({ page }) => {
    await open(page, "limit-bar");
    if (stylesheet) await page.addStyleTag({ path: webCss });
    const bar = limits(page).first();
    const track = (await bar.locator("ui-meter-track").boundingBox())!;
    const mark = (await bar.locator("uc-limit-bar-mark").boundingBox())!;
    const fill = (await bar.locator("ui-meter-indicator").boundingBox())!;
    expect((mark.x + mark.width / 2 - track.x) / track.width).toBeCloseTo(1.81 / 2, 2);
    expect(fill.width / track.width).toBeCloseTo(1.42 / 2, 2);
    expect(fill.height).toBe(track.height);
    expect(mark.y).toBeLessThan(track.y);
    expect(mark.y + mark.height).toBeGreaterThan(track.y + track.height);
    await expect(bar.locator("ui-meter-track")).toHaveCSS("overflow", "visible");
  });
}

test("heading over has an icon and words, not only a colour", async ({ page }) => {
  await open(page, "limit-bar");
  const icon = (index: number) => limits(page).nth(index).locator("uc-limit-bar-words svg");
  await expect(icon(0)).toBeHidden();
  await expect(icon(1)).toBeVisible();
  await expect(icon(2)).toBeVisible();
  await expect(limits(page).nth(2)).toContainText("$0.20 over $1.00");
});

for (const theme of ["default", "studio", "terminal", "paper", "comic"]) {
  test(`the bars, lines and words stand out in ${theme}`, { tag: "@theme" }, async ({ page }) => {
    await open(page, "limit-bar", theme);
    const colours = await page.evaluate(() => {
      // Painted on a canvas, so every colour format and tint comes back as plain RGB.
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const paint = (...layers: string[]) => {
        for (const layer of layers) {
          canvas.fillStyle = layer;
          canvas.fillRect(0, 0, 1, 1);
        }
        return `rgb(${[...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`;
      };
      const layersUnder = (element: Element) => {
        const layers: string[] = [];
        for (let at: Element | null = element; at; at = at.parentElement) layers.unshift(getComputedStyle(at).backgroundColor);
        return ["Canvas", ...layers];
      };
      const all = (selector: string) => document.querySelector(selector)!;
      const pair = (selector: string, property: "color" | "backgroundColor" | "borderTopColor", under: Element) => {
        const layers = layersUnder(under);
        return [selector, paint(...layers, getComputedStyle(all(selector))[property]), paint(...layers)] as [string, string, string];
      };
      const bars = all(".sample-daily");
      const [calm, over] = document.querySelectorAll("section#limit-bar uc-limit-bar");
      const from = (host: string, part: string) => `${host} ${part}`;
      const first = "section#limit-bar uc-limit-bar:nth-of-type(1)";
      const second = "section#limit-bar uc-limit-bar:nth-of-type(2)";
      return {
        text: [
          pair(".sample-daily uc-daily-bars-summary", "color", bars),
          pair(".sample-daily uc-daily-bars-ends", "color", bars),
          pair(".sample-daily ui-collapsible-trigger button", "color", bars),
          pair(from(first, "uc-limit-bar-detail"), "color", calm!),
          pair(from(second, "uc-limit-bar-words"), "color", over!),
        ],
        shapes: [
          pair(".sample-daily uc-daily-bars-bar", "backgroundColor", bars),
          pair(".sample-daily uc-daily-bars-bar[data-zero]", "backgroundColor", bars),
          pair(".sample-daily uc-daily-bars-reference", "borderTopColor", bars),
          pair(from(first, "ui-meter-indicator"), "backgroundColor", calm!.querySelector("ui-meter-track")!),
          pair(from(second, "ui-meter-indicator"), "backgroundColor", over!.querySelector("ui-meter-track")!),
          pair(from(second, "uc-limit-bar-words svg"), "color", over!),
          pair(from(first, "uc-limit-bar-mark"), "backgroundColor", calm!.querySelector("ui-meter-track")!),
        ],
      };
    });
    for (const [name, colour, under] of colours.text) expect.soft(contrastRatio(colour, under), name).toBeGreaterThanOrEqual(4.5);
    for (const [name, colour, under] of colours.shapes) expect.soft(contrastRatio(colour, under), name).toBeGreaterThanOrEqual(3);
  });
}

test.describe("on a 320px phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("in Settings, a tap reads a day and nothing scrolls sideways", async ({ page }) => {
    await open(page, "settings", "studio");
    await page.locator("section#settings").getByRole("button", { name: "Settings", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("button", { name: "Usage" }).tap();
    const bars = dialog.locator("uc-daily-bars");
    await bars.locator("uc-daily-bars-plot").scrollIntoViewIfNeeded();
    const at = await middle(bars, 18);
    await page.touchscreen.tap(at.x, at.y);
    await expect(reading(bars)).toHaveText(/18.*: \$0\.18, 17 messages$/);
    await bars.getByRole("button", { name: "Show as a list" }).tap();
    await expect(bars.getByRole("table")).toBeVisible();

    const wide = await dialog.evaluate((root) =>
      [root, ...root.querySelectorAll("uc-settings-main, uc-daily-bars, uc-daily-bars *, uc-limit-bar, uc-limit-bar *")]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && (box.left < -0.5 || box.right > innerWidth + 0.5);
        })
        .map((element) => element.localName),
    );
    expect(wide).toEqual([]);
    expect(await dialog.locator("uc-settings-main").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    expect((await bars.getByRole("button", { name: "Show as a list" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test("sliding along the bars reads each day, and sliding up scrolls the page", async ({ page }) => {
    await open(page);
    const bars = daily(page);
    await bars.locator("uc-daily-bars-plot").evaluate((element) => element.scrollIntoView({ block: "center" }));
    const touch = await page.context().newCDPSession(page);
    const slide = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
      for (let step = 1; step <= 8; step++) {
        const point = { x: from.x + ((to.x - from.x) * step) / 8, y: from.y + ((to.y - from.y) * step) / 8 };
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await slide(await middle(bars, 5), await middle(bars, 18));
    await expect(reading(bars)).toHaveText(/18.*: \$0\.18, 17 messages$/);
    const before = await page.evaluate(() => scrollY);
    const at = await middle(bars, 10);
    await slide(at, { x: at.x, y: at.y - 160 });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 60);
  });

  test("on the page, both fit", async ({ page }) => {
    await open(page);
    for (const element of [daily(page), limits(page).first(), limits(page).nth(1)]) {
      const box = (await element.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(await element.evaluate((root) => root.scrollWidth - root.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});
