import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, sidewaysOverflow, test } from "./fixtures";

/** The Wrap button on code too wide for its box. */
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

const fence = "```";
const long = `const total = items.filter((item) => item.price > 0).map((item) => item.price * item.count).reduce((sum, price) => sum + price, 0); // ${"x".repeat(150)}`;
const text = `${fence}js\n${long}\n${fence}\n\n${fence}ts\nlet short;\n${fence}`;

type Message = HTMLElement & { text: string; wrapCode: boolean };

async function reply(page: Page, wrapCode = false) {
  await page.evaluate(
    ([text, wrapCode]) => {
      const message = document.createElement("ai-message") as Message;
      message.wrapCode = wrapCode as boolean;
      message.text = text as string;
      document.querySelector("ai-transcript")!.append(message);
    },
    [text, wrapCode] as const,
  );
  return page.locator("ai-message").last();
}

const overflow = (pre: Element) => pre.scrollWidth - pre.clientWidth;

for (const stylesheet of [false, true]) {
  for (const width of [320, 1000]) {
    test(`Wrap fits wide code in its box and back, at ${width}px${stylesheet ? " with ui-sdk's stylesheet" : ""}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/experiments/chat-shell.html");
      if (stylesheet) await page.addStyleTag({ path: webCss });
      const before = await sidewaysOverflow(page);
      const message = await reply(page);
      const wrap = message.getByRole("button", { name: "Wrap js code" });
      const code = message.locator("pre").first();
      await expect(wrap).toHaveAttribute("aria-pressed", "false");
      await expect(code).toHaveAttribute("tabindex", "0");
      // Code that fits has nothing to wrap.
      await expect(message.getByRole("button", { name: "Wrap ts code" })).toHaveCount(0);

      await wrap.click();
      await expect(wrap).toHaveAttribute("aria-pressed", "true");
      expect(await code.evaluate(overflow)).toBe(0);
      await expect(code).not.toHaveAttribute("tabindex");
      expect(await sidewaysOverflow(page)).toBe(before);
      // Still offered once focus has gone, to go back.
      await wrap.blur();
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await expect(wrap).toBeVisible();

      await wrap.press("Enter");
      await expect(wrap).toHaveAttribute("aria-pressed", "false");
      expect(await code.evaluate(overflow)).toBeGreaterThan(0);
      await expect(code).toHaveAttribute("tabindex", "0");
    });
  }
}

test("Copy gives wrapped code as it was written", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/experiments/chat-shell.html");
  const message = await reply(page);
  await message.getByRole("button", { name: "Wrap js code" }).click();
  await message.getByRole("button", { name: "Copy js code" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(long);
});

test("started wrapped, Wrap shows pressed on wide code and not at all on code that fits, as the room changes", async ({ page }) => {
  await page.goto("/experiments/chat-shell.html");
  const message = await reply(page, true);
  const wide = message.getByRole("button", { name: "Wrap js code" });
  await expect(wide).toHaveAttribute("aria-pressed", "true");
  await expect(message.getByRole("button", { name: "Wrap ts code" })).toHaveCount(0);
  await page.addStyleTag({ content: "ai-message { min-width: 4000px }" });
  await expect(wide).toHaveCount(0);
});

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  test("Wrap is 44px to tap", async ({ page }) => {
    await page.goto("/experiments/chat-shell.html");
    const box = (await (await reply(page)).getByRole("button", { name: "Wrap js code" }).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  });
});
