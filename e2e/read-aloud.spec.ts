import { ask, expect, skipThinking, test } from "./fixtures";

test.use({ viewport: { width: 900, height: 760 } });

/**
 * A browser voice driven by the test: it records each utterance, starts it at once, and ends it
 * when the test calls `window.finishSpeaking()`. Headless Chromium has no voices of its own.
 */
function scriptedVoice() {
  type Utterance = { text: string; lang: string; onstart?: () => void; onend?: () => void; onerror?: (event: { error: string }) => void };
  const queue: Utterance[] = [];
  const said: string[] = [];
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    configurable: true,
    value: class {
      lang = "";
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  });
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: {
      paused: false,
      speak(utterance: Utterance) {
        queue.push(utterance);
        said.push(utterance.text);
        utterance.onstart?.();
      },
      cancel() {
        for (const utterance of queue.splice(0)) utterance.onerror?.({ error: "interrupted" });
      },
      resume() {},
    },
  });
  Object.assign(window, {
    said: () => said,
    finishSpeaking: () => {
      for (const utterance of queue.splice(0)) utterance.onend?.();
    },
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(scriptedVoice);
  await page.goto("/experiments/chat-shell.html");
  await skipThinking(page);
});

const said = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { said(): string[] }).said());

test("a reply's Read aloud reads it a sentence at a time, shows Stop, and stops when pressed again", async ({ page }) => {
  await ask(page, "Hello");
  const reply = page.locator("ai-message:not([from='user'])").last();
  const toolbar = reply.getByRole("toolbar", { name: "Message actions" });
  const button = toolbar.getByRole("button", { name: "Read aloud" });
  // After Copy, in the toolbar's arrow-key order.
  await toolbar.getByRole("button", { name: "Copy" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(button).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(reply).toHaveAttribute("speaking", "");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(button).toHaveAccessibleDescription("Stop reading");
  await expect(button).toBeFocused();
  const words = await said(page);
  expect(words.length).toBeGreaterThan(1);
  // What's shown, not its Markdown.
  expect(words.join(" ")).not.toMatch(/\*\*|```|^#/);

  await button.click();
  await expect(reply).not.toHaveAttribute("speaking", "");
  await expect(button).toHaveAttribute("aria-pressed", "false");

  // Read to the end, it ends by itself.
  await button.click();
  await expect(reply).toHaveAttribute("speaking", "");
  await page.evaluate(() => (window as unknown as { finishSpeaking(): void }).finishSpeaking());
  await expect(reply).not.toHaveAttribute("speaking", "");
});

test("starting another reply stops the first", async ({ page }) => {
  await ask(page, "Hello");
  await ask(page, "Tell me more");
  const [first, second] = [page.locator("ai-message:not([from='user'])").first(), page.locator("ai-message:not([from='user'])").last()];
  await first.getByRole("button", { name: "Read aloud" }).click();
  await expect(first).toHaveAttribute("speaking", "");
  await second.getByRole("button", { name: "Read aloud" }).click();
  await expect(second).toHaveAttribute("speaking", "");
  await expect(first).not.toHaveAttribute("speaking", "");
});
