import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Issue #184: when the conversation shrinks and grows back between two frames, as when a page opens
 * beside the chat just as the reply ends, the browser moves it up. That isn't the person scrolling.
 */
type Transcript = HTMLElement & { api: { isFollowing(): boolean } };

const open = async (page: Page) => {
  await page.goto("/experiments/ai-composer.html");
  await page.evaluate(async () => {
    const main = document.createElement("main");
    main.id = "narrowing";
    main.style.cssText = "position: fixed; inset: 0; z-index: 10; background: Canvas; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr) 0px";
    main.innerHTML = "<ai-transcript></ai-transcript><div></div>";
    document.body.replaceChildren(main);
    const transcript = main.querySelector("ai-transcript")!;
    for (let index = 0; index < 20; index++) {
      const row = document.createElement("div");
      row.textContent = "This is a sentence of a longer answer that wraps. ".repeat(8);
      transcript.append(row);
    }
    const last = document.createElement("div");
    last.innerHTML = '<p style="height: 200px"></p>';
    transcript.append(last);
  });
  await expect.poll(() => state(page)).toEqual({ following: true, left: 0 });
};

const state = (page: Page) =>
  page.locator("#narrowing ai-transcript").evaluate((el) => ({
    following: (el as Transcript).api.isFollowing(),
    left: Math.round(el.scrollHeight - el.clientHeight - el.scrollTop),
  }));

/** Takes the last row's text out and puts as much back at once, with a layout in between. */
const swap = (page: Page, { narrow = false } = {}) =>
  page.locator("#narrowing ai-transcript").evaluate(async (el, narrow) => {
    const block = el.querySelector("p")!;
    const frame = () => new Promise(requestAnimationFrame);
    if (narrow) {
      el.parentElement!.style.gridTemplateColumns = "minmax(0, 1fr) 700px";
      await frame();
      await frame();
    }
    block.style.height = "0px";
    void el.scrollTop;
    block.style.height = "200px";
    for (let index = 0; index < 4; index++) await frame();
  }, narrow);

for (const narrow of [false, true]) {
  test(`content that shrinks and grows back at once keeps the end in view${narrow ? ", as the chat narrows" : ""}`, async ({ page }) => {
    await open(page);
    await swap(page, { narrow });
    expect(await state(page)).toEqual({ following: true, left: 0 });
    await expect(page.locator("#narrowing [data-part='jump']")).toBeHidden();
  });
}

test("scrolling up by wheel, scrollbar or key still lets go while the content changes", async ({ page }) => {
  await open(page);
  // Changes on every frame, as a streaming reply does.
  await page.locator("#narrowing ai-transcript").evaluate((el) => {
    const block = el.querySelector("p")!;
    const grow = () => {
      block.dataset.tick = String(performance.now());
      requestAnimationFrame(grow);
    };
    grow();
  });
  const letsGo = async () => {
    await expect.poll(async () => (await state(page)).following).toBe(false);
    await page.waitForTimeout(300);
    expect((await state(page)).left).toBeGreaterThan(24);
    await page.locator("#narrowing ai-transcript").evaluate((el) => (el as Transcript & { api: { scrollToLatest(): void } }).api.scrollToLatest());
    await page.waitForTimeout(300);
    expect(await state(page)).toEqual({ following: true, left: 0 });
  };
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, -200);
  await letsGo();

  await page.locator("#narrowing ai-transcript").focus();
  await page.keyboard.press("PageUp");
  await letsGo();

  // Headless Chromium draws no scrollbar to drag, so press in the conversation and scroll it.
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.locator("#narrowing ai-transcript").evaluate((el) => (el.scrollTop -= 200));
  await expect.poll(async () => (await state(page)).following).toBe(false);
  await page.mouse.up();
  await letsGo();
});

test("code that scrolls a still conversation up isn't undone", async ({ page }) => {
  await open(page);
  await page.waitForTimeout(100);
  await page.locator("#narrowing ai-transcript").evaluate((el) => (el.scrollTop = 0));
  await page.waitForTimeout(300);
  expect(await state(page)).toMatchObject({ following: false });
});
