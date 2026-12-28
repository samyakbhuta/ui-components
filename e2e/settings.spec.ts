import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { contrastRatio, expect, test } from "./fixtures";

// <uc-settings> on the components page, in a real browser.

const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));
const demo = (page: Page) => page.locator("section#settings");
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings" });

async function open(page: Page, theme = "default") {
  await page.goto(`/experiments/ai-composer.html?theme=${theme}#settings`);
  await demo(page).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}

test("the search finds a setting by another word for it, and it works in the results, all from the keyboard", async ({ page }) => {
  await open(page);
  const search = dialog(page).getByRole("searchbox", { name: "Search settings" });
  await expect(search).toBeFocused();
  await page.keyboard.type("mute");
  await expect(dialog(page).getByRole("switch")).toHaveCount(1);
  await expect(dialog(page).getByRole("status")).toHaveText("1 setting found");
  await page.keyboard.press("Enter");
  const sound = dialog(page).getByRole("switch", { name: "Play a sound" });
  await expect(sound).toBeFocused();
  await page.keyboard.press("Space");
  await expect(sound).toBeChecked();

  await search.fill("dark");
  await expect(dialog(page).getByRole("radio", { name: "Studio" })).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(dialog(page).getByRole("heading", { name: "General" })).toBeVisible();
  await search.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(demo(page).getByRole("button", { name: "Settings", exact: true })).toBeFocused();
});

test("the dialog keeps its size from section to section, and a menu opens over it", async ({ page }) => {
  await open(page);
  const size = async () => (await dialog(page).boundingBox())!;
  await expect.poll(async () => (await size()).width).toBe(960);
  const before = await size();
  await dialog(page).getByRole("button", { name: "Privacy" }).click();
  expect(await size()).toEqual(before);

  await dialog(page).getByRole("button", { name: "General" }).click();
  await dialog(page).getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "Hindi" }).click();
  await expect(dialog(page).getByRole("combobox", { name: "Language" })).toHaveText("Hindi");
});

for (const stylesheet of [false, true]) {
  test(`every control sits at the end of its line${stylesheet ? " with ui-sdk's stylesheet" : ""}`, async ({ page }) => {
    await open(page);
    if (stylesheet) await page.addStyleTag({ path: webCss });
    await dialog(page).getByRole("searchbox").fill("e");
    const rows = await dialog(page)
      .locator("uc-settings-item:not([hidden]):not([data-layout='bare'])")
      .evaluateAll((items) =>
        items.map((item) => {
          const box = item.getBoundingClientRect();
          const control = item.querySelector("ui-switch, ui-select button, ui-button button, a, uc-settings-value, uc-settings-content")!.getBoundingClientRect();
          return { id: item.getAttribute("value"), end: Math.abs(Math.round(box.right - control.right)), middle: Math.abs((control.top + control.bottom) / 2 - (box.top + box.bottom) / 2) };
        }),
      );
    expect(rows.length).toBeGreaterThan(8);
    for (const { id, end, middle } of rows) {
      expect(end, `${id} at the end`).toBe(0);
      expect(middle, `${id} in the middle`).toBeLessThan(2);
    }
  });
}

for (const theme of ["default", "studio", "terminal", "paper", "comic"]) {
  test(`its words and controls stand out in ${theme}`, { tag: "@theme" }, async ({ page }) => {
    await open(page, theme);
    await dialog(page).getByRole("searchbox").fill("chat");
    await dialog(page).getByRole("switch", { name: "Help improve the app" }).waitFor();
    const colours = await dialog(page).evaluate((root) => {
      const one = (selector: string) => root.querySelector(selector)!;
      const style = (selector: string) => getComputedStyle(one(selector));
      return {
        page: getComputedStyle(root).backgroundColor,
        text: [
          ["description", style("uc-settings-item[value='improve'] ui-field-description").color],
          ["status", style("uc-settings-status").color],
          ["count", style("uc-settings-nav-item:not([hidden]) uc-settings-nav-count").color],
          ["link", style("uc-settings-links a").color],
          ["delete", style("uc-settings-item[value='delete'] button").color],
        ] as [string, string][],
        controls: [
          ["switch off", style("uc-settings-item[value='improve'] ui-switch").backgroundColor],
          ["switch on", style("uc-settings-item[value='history'] ui-switch").backgroundColor],
          ["search box", style("input[type='search']").borderTopColor],
        ] as [string, string][],
        mark: style("uc-settings-item[value='improve'] mark").backgroundColor,
        marked: style("uc-settings-item[value='improve'] mark").color,
      };
    });
    for (const [name, colour] of colours.text) expect.soft(contrastRatio(colour, colours.page), name).toBeGreaterThanOrEqual(4.5);
    for (const [name, colour] of colours.controls) expect.soft(contrastRatio(colour, colours.page), name).toBeGreaterThanOrEqual(3);
    expect.soft(contrastRatio(colours.marked, colours.mark), "a marked word").toBeGreaterThanOrEqual(4.5);
  });
}

test("a saved theme is the only one picked", async ({ page }) => {
  await open(page, "terminal");
  await dialog(page).getByRole("button", { name: "Appearance" }).click();
  const borders = await dialog(page)
    .locator("ai-appearance-theme")
    .evaluateAll((tiles) => tiles.map((tile) => getComputedStyle(tile.querySelector("ai-appearance-name")!, "::after").content !== "none"));
  expect(borders).toEqual([false, false, true, false, false]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("it fills the screen and shows the sections, then one of them, with focus following", async ({ page }) => {
    await page.goto("/experiments/ai-composer.html#settings");
    await demo(page).getByRole("button", { name: "Settings", exact: true }).tap();
    await expect(dialog(page)).toBeVisible();
    // The on-screen keyboard stays down.
    await expect(dialog(page).getByRole("searchbox")).not.toBeFocused();
    await expect.poll(async () => dialog(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
    await expect(dialog(page).getByRole("switch")).toHaveCount(0);

    await dialog(page).getByRole("button", { name: "Notifications" }).tap();
    await expect(dialog(page).getByRole("heading", { name: "Notifications" })).toBeFocused();
    await expect(dialog(page).getByRole("searchbox")).toBeHidden();
    await dialog(page).getByRole("button", { name: "All settings" }).tap();
    await expect(dialog(page).getByRole("button", { name: "Notifications" })).toBeFocused();

    // The section it was on opens again, though it's still the current one.
    await dialog(page).getByRole("button", { name: "Notifications" }).tap();
    await expect(dialog(page).getByRole("switch", { name: "Reminders" })).toBeVisible();
  });

  test("a search shows what it found under the box, nothing runs off the side, and every control takes a 44px tap", async ({ page }) => {
    await page.goto("/experiments/ai-composer.html#settings");
    await demo(page).getByRole("button", { name: "Settings", exact: true }).tap();
    await dialog(page).getByRole("searchbox").fill("chat");
    await expect(dialog(page).getByRole("switch", { name: "Save chats on this device" })).toBeVisible();
    await expect(dialog(page).getByRole("navigation")).toBeHidden();
    const main = dialog(page).locator("uc-settings-main");
    expect(await main.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

    for (const control of await dialog(page).locator("uc-settings-item:not([hidden]) :is(ui-switch, button), button[data-slot='dialog-close']").all()) {
      await control.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const missed = await control.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        return [[0, -21], [0, 21]].filter(([dx, dy]) => {
          const hit = document.elementFromPoint(x + dx!, y + dy!);
          return !(hit && (element.contains(hit) || hit.closest("label, ui-field-label")));
        });
      });
      expect(missed, await control.evaluate((element) => element.outerHTML.slice(0, 80))).toEqual([]);
    }
  });
});
