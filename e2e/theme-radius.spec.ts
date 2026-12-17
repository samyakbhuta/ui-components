import { expect, test } from "./fixtures";

// #139: the chat list's New chat and the Reminders button take their corners from the theme's
// --ui-radius, so they match the message box, and keep 0.5rem-based corners when it isn't set.

test.use({ viewport: { width: 1280, height: 800 } });

const radius = (page: import("@playwright/test").Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => getComputedStyle(element).borderTopLeftRadius);

const setRadius = (page: import("@playwright/test").Page, value: string) =>
  page.evaluate((value) => document.documentElement.style.setProperty("--ui-radius", value), value);

test("New chat follows --ui-radius", async ({ page }) => {
  await page.goto("/experiments/chat-shell.html");
  const newChat = "ai-chat-list [data-part='new']";
  await expect(page.locator(newChat).first()).toBeVisible();
  await setRadius(page, "");
  expect(await radius(page, newChat)).toBe("10px");
  await setRadius(page, "4px");
  expect(await radius(page, newChat)).toBe("5px");
  await setRadius(page, "0px");
  expect(await radius(page, newChat)).toBe("0px");
});

test("the Reminders button follows --ui-radius", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  const trigger = "ai-reminders button[data-slot='drawer-trigger']";
  await expect(page.locator(trigger).first()).toBeVisible();
  await setRadius(page, "");
  expect(await radius(page, trigger)).toBe("8px");
  await setRadius(page, "3px");
  expect(await radius(page, trigger)).toBe("3px");
});

test("in Terminal, New chat and Reminders take the theme's 3px corners", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html?theme=terminal");
  expect(await radius(page, "ai-reminders button[data-slot='drawer-trigger']")).toBe("3px");
  await page.goto("/experiments/chat-shell.html?theme=terminal");
  expect(await radius(page, "ai-chat-list [data-part='new']")).toBe("3.75px");
});
