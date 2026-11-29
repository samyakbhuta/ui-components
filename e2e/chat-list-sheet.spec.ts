import { ask, expect, skipThinking, test } from "./fixtures";

// A phone: small, touch first. ui-sdk shows a menu with presentation="auto" as a sheet here.
test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

test("on a phone, a chat's options open as a sheet with rows to tap, which a swipe down closes", async ({ page }) => {
  await page.goto("/experiments/chat-shell.html");
  await skipThinking(page);
  await ask(page, "Hello there");
  await page.getByRole("button", { name: "Chats" }).tap();
  const list = page.locator(".drawer-sheet ai-chat-list");
  await list.getByRole("button", { name: "Options for Hello there" }).tap();

  const sheet = list.locator("[data-part='popup']");
  await expect(sheet).toHaveAttribute("data-presentation", "sheet");
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  // It slides up; measure it once it has stopped.
  await expect
    .poll(async () => {
      const before = (await sheet.boundingBox())!.y;
      await page.waitForTimeout(100);
      return Math.abs((await sheet.boundingBox())!.y - before);
    })
    .toBeLessThan(0.5);
  // It sits along the bottom of the screen, full width, with rows at least 44px tall.
  const box = (await sheet.boundingBox())!;
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(390);
  expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(758);
  const heights = await page.getByRole("menuitem").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);

  // A swipe down closes it: a finger's moves, one a frame.
  const touch = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const y = box.y + 8;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 20; step++) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + step * 20 }] });
    await page.waitForTimeout(16);
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(sheet).toBeHidden();
  // The chat is still there, and the drawer still open.
  await expect(list.getByRole("link", { name: "Open Hello there" })).toBeVisible();
});
