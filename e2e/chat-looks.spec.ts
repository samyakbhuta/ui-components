import { contrastRatio, expect, test } from "./fixtures";

// #185: three looks that another rule won over, or left too tight.

type Page = import("@playwright/test").Page;

const colours = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => {
    const { color, backgroundColor } = getComputedStyle(element);
    return { color, background: backgroundColor };
  });

/** Replaces the page with one `<ai-chat>` holding these messages. */
async function openChat(page: Page, theme: string, messages: unknown[]) {
  await page.goto(`/experiments/ai-composer.html?theme=${theme}`);
  await page.waitForFunction(() => customElements.get("ai-chat"));
  await page.evaluate((messages) => {
    const chat = document.createElement("ai-chat") as HTMLElement & { messages: unknown[] };
    chat.style.height = "100vh";
    document.body.replaceChildren(chat);
    chat.messages = messages;
  }, messages);
  await expect(page.locator("ai-message").last()).toBeVisible();
}

test("Delete forever is red, unlike Cancel @theme", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  await page.waitForFunction(() => customElements.get("ai-chat-list"));
  await page.evaluate(() => {
    const list = document.createElement("ai-chat-list") as HTMLElement & { chats: unknown[] };
    document.body.replaceChildren(list);
    list.chats = [{ id: "a", title: "Trip to Kutch", updatedAt: Date.now() }];
  });
  await page.locator("ai-chat-list [data-part='chat']").hover();
  await page.locator("ai-chat-list").getByRole("button", { name: /options/i }).click();
  await page.getByRole("menuitem", { name: /Delete/ }).click();
  await expect(page.locator("[data-part='confirm-delete']")).toBeVisible();

  const confirm = await colours(page, "[data-part='confirm-delete']");
  const cancel = await colours(page, "[data-part='dialog-actions'] button:not([data-part='confirm-delete'])");
  expect(confirm.background).not.toBe(cancel.background);
  expect(confirm.color).toBe("rgb(255, 255, 255)");
  expect(contrastRatio(confirm.color, confirm.background)).toBeGreaterThanOrEqual(4.5);
});

for (const theme of ["default", "studio", "terminal", "paper", "comic"]) {
  test(`a notice's links are readable in ${theme} @theme`, async ({ page }) => {
    await openChat(page, theme, [
      {
        role: "assistant",
        text: "See [the prices](https://example.com/prices).",
        notice: {
          heading: "Out of credit",
          actions: [
            { value: "add", label: "Add credit", href: "https://example.com", primary: true },
            { value: "why", label: "Why?", href: "https://example.com/why" },
          ],
        },
      },
    ]);
    const primary = await colours(page, "ai-notice a[data-primary]");
    expect(contrastRatio(primary.color, primary.background)).toBeGreaterThanOrEqual(4.5);
    // The plain one keeps the notice's own text colour, not the theme's link colour.
    const plain = await colours(page, "ai-notice a:not([data-primary])");
    expect(plain.color).toBe((await colours(page, "ai-notice")).color);
    if (theme !== "default") {
      // Links in the words still take the theme's.
      expect((await colours(page, "ai-message [data-part='body'] a")).color).not.toBe(plain.color);
    }
  });
}

test("cards sit 12px under the text and under each other", async ({ page }) => {
  const card = (id: string) => ({ type: "card", id, heading: "Water the plants", status: "On", tone: "good" });
  await openChat(page, "studio", [
    { role: "assistant", text: "Done, I'll remind you.", cards: [card("a"), card("b")] },
    { role: "assistant", text: "One thing first.", notice: { heading: "Out of credit" } },
    { role: "assistant", text: "", cards: [card("c")] },
  ]);
  const gap = (upper: string, lower: string) =>
    page.evaluate(
      ([upper, lower]) =>
        document.querySelector(lower)!.getBoundingClientRect().top - document.querySelector(upper)!.getBoundingClientRect().bottom,
      [upper, lower] as const,
    );
  const message = (at: number) => `ai-message:nth-of-type(${at})`;
  expect(await gap(`${message(1)} [data-part='body']`, `${message(1)} ai-card`)).toBeCloseTo(12, 0);
  expect(await gap(`${message(1)} ai-card`, `${message(1)} ai-card + ai-card`)).toBeCloseTo(12, 0);
  expect(await gap(`${message(2)} [data-part='body']`, `${message(2)} ai-notice`)).toBeCloseTo(12, 0);
  // With no words over it, a card adds no room of its own.
  await expect(page.locator(`${message(3)} ai-card`)).toHaveCSS("margin-top", "0px");
});
