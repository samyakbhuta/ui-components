import { ask, contrastRatio, expect, sidewaysOverflow, skipThinking, test, waitForReply } from "./fixtures";

test.use({ viewport: { width: 1000, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
});

test("the reminder card's buttons fire cardaction, and the demo sets the new status", async ({ page }) => {
  const section = page.locator("#card");
  const card = section.locator("ai-card.sample-card");
  await expect(card).toHaveAccessibleName("Water the plants");
  await expect(card.getByRole("list").getByRole("listitem")).toHaveText(["WhenEvery day at 6:00 PM", "NextToday, 6:00 PM", "UntilYou tap Done"]);

  const pause = card.getByRole("button", { name: "Pause" });
  await pause.focus();
  await page.keyboard.press("Enter");
  await expect(section.locator(".event-log")).toHaveText('cardaction {"reason":"press","source":"keyboard","value":"pause"}');
  await expect(card.locator("[data-slot='card-status']")).toHaveText("Paused");
  await card.getByRole("button", { name: "Resume" }).click();
  await expect(card.locator("[data-slot='card-status']")).toHaveText("On");
});

test("a stopped reminder says so in words, and folds its details until asked", async ({ page }) => {
  const failed = page.locator("#card ai-card.sample-failed");
  await expect(failed.locator("[data-slot='card-status']")).toHaveText("Stopped, Needs attention");
  // The tone's word is for screen readers only.
  await expect(failed.locator("[data-slot='card-tone']")).toHaveCSS("position", "absolute");
  const details = failed.getByRole("button", { name: "Details" });
  await expect(failed.getByText(/ECONNRESET/)).toBeHidden();
  await details.click();
  await expect(failed.getByText(/ECONNRESET/)).toBeVisible();
  await expect(details).toHaveAttribute("aria-expanded", "true");
});

test("a list's rows open by press", async ({ page }) => {
  const section = page.locator("#card");
  const list = section.locator("ai-card-list");
  await expect(list).toHaveAccessibleName("Your reminders · 3");
  await list.getByRole("button", { name: /Morning news/ }).click();
  await expect(section.locator(".event-log")).toHaveText(/^cardopen .*"value":"news"/);
});

test("each tone's badge, labels and buttons are readable @theme", async ({ page }) => {
  const card = page.locator("#card ai-card.sample-card");
  for (const tone of ["neutral", "good", "paused", "warning", "error"] as const) {
    await card.evaluate((element, tone) => element.setAttribute("tone", tone), tone);
    await expect(card).toHaveAttribute("data-tone", tone);
    const colours = await card.evaluate((element) => {
      const style = (selector: string) => getComputedStyle(element.querySelector(selector)!);
      return {
        background: getComputedStyle(element).backgroundColor,
        status: style("[data-slot='card-status']").color,
        statusBackground: style("[data-slot='card-status']").backgroundColor,
        label: style("[data-slot='card-fact-label']").color,
        button: style("[data-slot='card-actions'] button").color,
      };
    });
    expect(contrastRatio(colours.status, colours.statusBackground), `${tone} status`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.label, colours.background), `${tone} label`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.button, colours.background), `${tone} button`).toBeGreaterThanOrEqual(4.5);
  }
  const list = page.locator("#card ai-card-list");
  const rows = await list.evaluate((element) =>
    [...element.querySelectorAll("[data-slot='card-list-item']")].map((row) => ({
      text: getComputedStyle(row.querySelector("[data-slot='card-list-item-text']")!).color,
      status: getComputedStyle(row.querySelector("[data-slot='card-list-item-status']")!).color,
      background: getComputedStyle(element).backgroundColor,
    })),
  );
  for (const row of rows) {
    expect(contrastRatio(row.status, row.background)).toBeGreaterThanOrEqual(4.5);
  }
});

test("on a phone, nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#card ai-card.sample-failed").scrollIntoViewIfNeeded();
  expect(await sidewaysOverflow(page)).toBe(0);
});

test("in a chat, a reminder card's Pause changes it in place", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  await chat.getByRole("button", { name: "Remind me to water the plants" }).click();
  const card = chat.locator("ai-card");
  await expect(card).toHaveAccessibleName("Water the plants");
  await expect(chat.getByRole("textbox", { name: "Prompt" })).toBeEnabled();
  await card.getByRole("button", { name: "Pause" }).click();
  await expect(card.locator("[data-slot='card-status']")).toHaveText("Paused");
  await expect(card.getByRole("button", { name: "Resume" })).toBeVisible();
});

test.describe("in the chat shell", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/experiments/chat-shell.html");
    await skipThinking(page);
  });

  test("a reminder card's Pause changes it, and the chat keeps it after a reload", async ({ page }) => {
    await page.getByRole("button", { name: "Remind me to water the plants" }).click();
    await waitForReply(page);
    const card = page.locator("ai-card");
    await expect(card).toHaveAccessibleName("Water the plants");
    await card.getByRole("button", { name: "Pause" }).click();
    await expect(card.locator("[data-slot='card-status']")).toHaveText("Paused");
    await page.reload();
    await expect(page.locator("ai-card [data-slot='card-status']")).toHaveText("Paused");
    await expect(page.locator("ai-card").getByRole("button", { name: "Resume" })).toBeVisible();
  });

  test("the list of reminders opens one as a card", async ({ page }) => {
    await ask(page, "What reminders do I have?");
    const list = page.locator("ai-card-list");
    await expect(list).toHaveAccessibleName("Your reminders · 3");
    await list.getByRole("button", { name: /Morning news/ }).click();
    await waitForReply(page);
    await expect(page.locator("ai-message[from='user']").last()).toContainText("Show me Morning news");
    const card = page.locator("ai-card").last();
    await expect(card).toHaveAccessibleName("Morning news");
    await expect(card.locator("[data-slot='card-status']")).toHaveText("Paused");
  });
});
