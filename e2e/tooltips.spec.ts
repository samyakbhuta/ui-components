import { contrastRatio, examplesSettled, expect, test } from "./fixtures";

test.use({ viewport: { width: 1000, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  await examplesSettled(page);
});

const section = (page: import("@playwright/test").Page, id: string) => page.locator(`#${id}`);
const tooltip = (page: import("@playwright/test").Page, name: string | RegExp) => page.getByRole("tooltip", { name });

test("a message's actions show their names in tooltips, on hover and from the keyboard", async ({ page }) => {
  const actions = section(page, "messages").locator("ai-message.sample-reply").getByRole("toolbar", { name: "Message actions" });
  const copy = actions.getByRole("button", { name: "Copy" });
  await copy.hover();
  await expect(tooltip(page, "Copy")).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tooltip(page, "Copy")).toBeHidden();

  // Arrow keys move along the toolbar, and each button's tooltip shows as focus reaches it.
  await copy.focus();
  await page.keyboard.press("ArrowRight");
  await expect(actions.getByRole("button", { name: "Read aloud" })).toBeFocused();
  await expect(tooltip(page, "Read aloud")).toBeVisible();
  await expect(tooltip(page, "Copy")).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(actions.getByRole("button", { name: "Retry" })).toBeFocused();
  await expect(tooltip(page, "Retry")).toBeVisible();
  await expect(tooltip(page, "Read aloud")).toBeHidden();
  // Escape closes the tooltip and leaves focus where it was.
  await page.keyboard.press("Escape");
  await expect(tooltip(page, "Retry")).toBeHidden();
  await expect(actions.getByRole("button", { name: "Retry" })).toBeFocused();
});

test("Copy's tooltip stays open after the press, saying Copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const actions = section(page, "messages").locator("ai-message.sample-reply").getByRole("toolbar", { name: "Message actions" });
  const copy = actions.getByRole("button", { name: "Copy" });
  await copy.hover();
  await expect(tooltip(page, "Copy")).toBeVisible();
  await copy.click();
  await expect(tooltip(page, "Copied")).toBeVisible();
});

test("the chat list's options button: its tooltip names it, a press opens the menu instead", async ({ page }) => {
  const list = section(page, "chat-list").locator("ai-chat-list");
  const options = list.getByRole("button", { name: "Options for Web components" });
  await options.hover();
  await expect(tooltip(page, "Options for Web components")).toBeVisible();
  // The example's event log shows the list's own events, not its tooltips'.
  await expect(section(page, "chat-list").locator(".event-log")).not.toContainText("openchange");

  await options.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(tooltip(page, "Options for Web components")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(options).toBeFocused();
  // Focus coming back from the menu doesn't reopen the tooltip.
  await expect(tooltip(page, "Options for Web components")).toBeHidden();
  await expect(options).toHaveAttribute("aria-haspopup", "menu");
  await expect(options).not.toHaveAttribute("title");
});

test("Send's tooltip says why there's nothing to send, then names it", async ({ page }) => {
  const composer = section(page, "minimal").locator("ai-composer");
  const send = composer.getByRole("button", { name: "Send message" });
  await expect(send).toHaveAccessibleDescription("Type a prompt or attach a file to send");
  await send.hover();
  await expect(tooltip(page, "Type a prompt or attach a file to send")).toBeVisible();
  await page.mouse.move(0, 0);

  await composer.getByRole("textbox").fill("Hello");
  await expect(send).toHaveAccessibleDescription("");
  await send.hover();
  await expect(tooltip(page, "Send message")).toBeVisible();
});

test("@theme tooltips are readable, and sit beside their button without covering it", async ({ page }) => {
  const dismiss = section(page, "notice").locator("ai-notice.sample-offline").getByRole("button", { name: "Dismiss" });
  await dismiss.hover();
  const tip = tooltip(page, "Dismiss");
  await expect(tip).toBeVisible();
  const { color, background } = await tip.evaluate((element) => ({ color: getComputedStyle(element).color, background: getComputedStyle(element).backgroundColor }));
  expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(4.5);
  const [button, box] = [await dismiss.boundingBox(), await tip.boundingBox()];
  expect(box!.y + box!.height).toBeLessThanOrEqual(button!.y);
});
