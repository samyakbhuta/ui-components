import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Issue #171: on a small phone, a new chat opens on its greeting, and a card too tall to show whole
 * opens on what it asks, not on its last choices.
 */
test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

type Chat = HTMLElement & { model: unknown; suggestions: string[]; send(text: string): boolean };

/** A chat alone on the page, with a greeting and starters taller than the room for them. */
const open = async (page: Page, { floating = false, card = "question" } = {}) => {
  await page.goto("/experiments/ai-composer.html");
  await page.addStyleTag({ path: webCss });
  await page.evaluate(
    ({ floating, card }) => {
      const main = document.createElement("main");
      main.id = "small";
      main.style.cssText = "position: fixed; inset: 0; z-index: 10; background: Canvas; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr)";
      main.innerHTML = `<p class="bar" style="margin: 0; padding: 12px; min-height: 240px">Install this app</p>
        <ai-chat ${floating ? "floating" : ""}><div slot="empty"><p>Your reminders are off on this phone, so nothing will reach you until you turn them on.</p><h2>What can I help with?</h2></div></ai-chat>`;
      // Alone, so nothing else makes the page wider than the phone.
      document.body.replaceChildren(main);
      const chat = main.querySelector("ai-chat") as Chat;
      const long = "It takes a minute, and you can change it later. ".repeat(3);
      chat.model = async function* (): AsyncGenerator<unknown, void, unknown> {
        yield "Sure. ".repeat(30);
        if (card === "approval") yield { type: "approval", name: "run_command", label: "Clear the build folder?", input: "rm -rf build\n".repeat(20), description: long };
        else if (card === "short") yield { type: "question", question: "Tea or coffee?", options: ["Tea", "Coffee"] };
        else
          yield {
            type: "question",
            question: `Set up reminders? ${long}`,
            options: ["Every morning", "Every evening", "Only on weekdays"].map((label) => ({ value: label, label, description: long })),
          };
        yield "All set. ".repeat(60);
      };
      // Set after the chat is on the page, as an app does, so it grows once it's showing.
      requestAnimationFrame(() => (chat.suggestions = ["Remind me to pay the rent", "Watch a page for changes", "Plan my week", "Write a morning digest"]));
    },
    { floating, card },
  );
  await expect(page.locator("#small ai-suggestions").getByRole("button")).toHaveCount(4);
  return page.locator("#small ai-chat");
};

const send = (page: Page) => page.locator("#small ai-chat").evaluate((chat) => (chat as Chat).send("Hello"));

/** Whether an element's top is inside the conversation, below its faded edge. */
const startShows = (page: Page, selector: string) =>
  page.locator("#small ai-transcript").evaluate((transcript, selector) => {
    const fade = transcript.hasAttribute("data-at-y-start") ? 0 : 24;
    const view = transcript.getBoundingClientRect();
    const top = transcript.querySelector(selector)!.getBoundingClientRect().top;
    return top >= view.top + fade - 1 && top < view.bottom - 40;
  }, selector);

const scrolled = (page: Page) => page.locator("#small ai-transcript").evaluate((transcript) => ({ top: transcript.scrollTop, room: transcript.scrollHeight - transcript.clientHeight }));

const toEnd = async (page: Page) => {
  const { top, room } = await scrolled(page);
  return room - top;
};

for (const floating of [false, true]) {
  const box = floating ? ", with a floating box" : "";

  test(`an empty chat opens at its greeting, and stays there as the room changes${box}`, async ({ page }) => {
    const chat = await open(page, { floating });
    await expect.poll(async () => (await scrolled(page)).room).toBeGreaterThan(24);
    expect((await scrolled(page)).top).toBe(0);
    await expect(chat.locator("ai-transcript [data-part='jump']")).toBeHidden();
    await page.locator("#small .bar").evaluate((bar) => (bar.style.minHeight = "280px"));
    await page.waitForTimeout(100);
    expect((await scrolled(page)).top).toBe(0);
  });

  test(`a tall question opens on what it asks, and answering it follows the reply${box}`, async ({ page }) => {
    const chat = await open(page, { floating });
    await send(page);
    await expect(chat.locator("ai-question")).toBeVisible();
    await expect.poll(() => startShows(page, "ai-question")).toBe(true);
    expect(await toEnd(page)).toBeGreaterThan(24);
    // The card says it waits, so nothing floats over its choices.
    await expect(chat.locator("ai-transcript [data-part='jump']")).toBeHidden();

    // Less room, like an install bar arriving, keeps the question there.
    await page.locator("#small .bar").evaluate((bar) => (bar.style.minHeight = "280px"));
    await page.waitForTimeout(100);
    expect(await startShows(page, "ai-question")).toBe(true);

    await chat.locator("ai-question").locator("[data-part='choice']", { hasText: "Every evening" }).tap();
    await chat.locator("ai-question").getByRole("button", { name: "Send" }).tap();
    await expect(chat.locator("ai-message").last()).toContainText("All set.");
    await expect.poll(() => toEnd(page)).toBeLessThan(24);
  });
}

test("a tall approval opens on what it asks for", async ({ page }) => {
  const chat = await open(page, { card: "approval" });
  await send(page);
  await expect(chat.locator("ai-approval")).toBeVisible();
  await expect.poll(() => startShows(page, "ai-approval")).toBe(true);
});

test("a question that fits still shows whole, down to the end", async ({ page }) => {
  const chat = await open(page, { card: "short" });
  await page.locator("#small .bar").evaluate((bar) => (bar.style.minHeight = "0"));
  await send(page);
  await expect(chat.locator("ai-question")).toBeVisible();
  await expect.poll(() => toEnd(page)).toBeLessThan(24);
  expect((await scrolled(page)).room).toBeGreaterThan(24);
  expect(await startShows(page, "ai-question")).toBe(true);
});

test("once touched, the conversation stays where the person scrolled it, and the waiting button goes back to the question", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const chat = await open(page);
  await send(page);
  await expect.poll(() => startShows(page, "ai-question")).toBe(true);
  await chat.locator("ai-question").locator("[data-part='choice']", { hasText: "Every morning" }).tap();
  const transcript = chat.locator("ai-transcript");
  await transcript.evaluate((element) => (element.scrollTop = element.scrollHeight));
  await page.waitForTimeout(100);
  await page.locator("#small .bar").evaluate((bar) => (bar.style.minHeight = "280px"));
  await page.waitForTimeout(100);
  expect(await toEnd(page)).toBeLessThan(24);

  await transcript.evaluate((element) => (element.scrollTop = 0));
  const jump = transcript.locator("[data-part='jump']");
  await expect(jump).toHaveText("Waiting for your answer");
  await jump.tap();
  expect(await startShows(page, "ai-question")).toBe(true);
  await expect(jump).toBeHidden();
});
