import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Apps that use these components often load ui-sdk's own stylesheet, `@ui-sdk/web/browser/web.css`,
 * which this site doesn't. It draws an arrow on a select, combobox, accordion or collapsible
 * trigger that has no `svg` of its own as a direct child. These tests load it over the components
 * and check that no trigger ends up with two arrows, or with one that isn't meant to be there.
 */
// The package doesn't export it, so it's read from where npm installs it.
const webCss = fileURLToPath(new URL("../node_modules/@ui-sdk/web/browser/web.css", import.meta.url));

test.use({ viewport: { width: 1000, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  await page.addStyleTag({ path: webCss });
});

const components = "ai-composer, ai-thinking, ai-tool-call, ai-plan, ai-card, uc-form";

/**
 * Each trigger inside a component: whether it holds an icon anywhere, whether that icon is a direct
 * `svg` (which ui-sdk sees as its own), and whether ui-sdk draws an arrow.
 */
const arrows = (page: Page) =>
  page.evaluate((components) => {
    const triggers = [...document.querySelectorAll<HTMLElement>("[data-slot$='-trigger']")].filter((trigger) => trigger.closest(components));
    return triggers.map((trigger) => {
      const after = getComputedStyle(trigger, "::after");
      return {
        where: `${trigger.closest(components)!.localName} ${trigger.dataset.part ?? trigger.dataset.slot}`,
        icon: trigger.querySelector("svg") !== null,
        own: trigger.querySelector(":scope > svg") !== null,
        drawn: after.content !== "none" && after.content !== "normal" && after.maskImage !== "none",
      };
    });
  }, components);

test("no trigger gets a second arrow from ui-sdk's stylesheet", async ({ page }) => {
  const found = await arrows(page);
  const where = found.map((trigger) => trigger.where);
  for (const part of ["ai-composer model-trigger", "ai-composer thinking-trigger", "ai-thinking toggle", "ai-tool-call toggle", "ai-plan toggle"]) {
    expect(where).toContain(part);
  }
  expect(found.filter((trigger) => trigger.icon && trigger.drawn)).toEqual([]);
  for (const where of ["ai-composer model-trigger", "ai-composer thinking-trigger", "ai-card collapsible-trigger"]) {
    expect(found.find((trigger) => trigger.where === where)).toMatchObject({ own: true, drawn: false });
  }
});

test("Open plan stays a plain link with ui-sdk's stylesheet", async ({ page }) => {
  const found = await arrows(page);
  expect(found.find((trigger) => trigger.where === "ai-plan toggle")).toMatchObject({ own: false, drawn: false });
});

test("the tool call and thinking toggles keep their own arrow with ui-sdk's stylesheet", async ({ page }) => {
  const found = await arrows(page);
  for (const where of ["ai-thinking toggle", "ai-tool-call toggle"]) {
    expect(found.find((trigger) => trigger.where === where)).toMatchObject({ own: true, drawn: false });
  }
});

test("with attachments on, the composer's box fills the composer, not ui-sdk's 24rem File Input", async ({ page }) => {
  const widths = await page.locator("ai-composer[attachments]").evaluateAll((composers) =>
    composers.map((composer) => ({
      composer: composer.getBoundingClientRect().width,
      card: composer.querySelector("[data-part='card']")!.getBoundingClientRect().width,
    })),
  );
  expect(widths.length).toBeGreaterThan(0);
  for (const { composer, card } of widths) {
    expect(composer).toBeGreaterThan(24 * 16);
    expect(card).toBeCloseTo(composer, 0);
  }
});

// A 1 × 1 PNG, which the browser can decode.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("with ui-sdk's stylesheet, attached files stay a row of left-aligned cards, and a sent picture sits above its message (#111)", async ({ page }) => {
  await page.goto("/");
  await page.addStyleTag({ path: webCss });
  const chat = page.locator(".home-live ai-chat");
  const composer = chat.locator("ai-composer");
  await composer.locator("input[type='file']").setInputFiles([
    { name: "dot.png", mimeType: "image/png", buffer: png },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Milk, eggs") },
  ]);
  await composer.evaluate((element) => (element as HTMLElement & { api: { addQuote(text: string): void } }).api.addQuote("Some words from a reply"));

  const box = await composer.evaluate((element) => {
    const style = (selector: string) => getComputedStyle(element.querySelector(selector)!);
    const cards = [...element.querySelectorAll("[data-part='attachment']")].map((card) => card.getBoundingClientRect());
    return {
      card: style("[data-part='card']").textAlign,
      quote: style("[data-part='quote-text']").textAlign,
      tray: style("[data-part='attachments']").borderTopStyle,
      size: style("[data-kind='file'] [data-part='attachment-size']").textAlign,
      sameRow: cards.length === 2 && Math.abs(cards[0].top - cards[1].top) < 1,
      fileWidth: cards[0].width,
    };
  });
  expect(box).toMatchObject({ card: "start", quote: "start", tray: "none", size: "start", sameRow: true });
  expect(box.fileWidth).toBeLessThan(14 * 16);

  await chat.getByRole("textbox", { name: "Prompt" }).fill("What are these?");
  await chat.getByRole("textbox", { name: "Prompt" }).press("Enter");
  const sent = chat.locator("ai-message[from='user']").last();
  const picture = sent.getByRole("button", { name: /dot\.png/ });
  await expect(picture).toBeVisible();
  const [open, image, words] = await Promise.all([picture.boundingBox(), picture.locator("img").boundingBox(), sent.locator("[data-part='body']").boundingBox()]);
  expect(open!.height).toBeGreaterThanOrEqual(image!.height);
  expect(open!.y + open!.height).toBeLessThanOrEqual(words!.y);
  await expect(sent.locator("[data-part='actions']")).toHaveCSS("border-top-style", "none");
});

// ui-sdk's stylesheet pads, rounds and shades every `code` as inline code. In a reply's code block
// that indented the first line, shaded each line on its own and shrank the text (#135).
for (const theme of ["none", "studio", "terminal", "paper", "comic"]) {
  test(`with ui-sdk's stylesheet, a reply's code block is plain, lined up and 14px (${theme}) @theme`, async ({ page }) => {
    await page.goto(`/themes.html?theme=${theme === "none" ? "studio" : theme}`);
    // Without a preset, only the components' own CSS styles the chat.
    if (theme === "none") {
      await page.evaluate(() => document.head.querySelectorAll("style").forEach((style) => style.textContent!.includes("--ui-background") && (style.textContent = "")));
    }
    await page.addStyleTag({ path: webCss });
    const block = page.locator("ai-message [data-part='code-block'] pre").first();
    await expect(block).toBeVisible();
    const code = await block.evaluate((pre) => {
      const code = pre.querySelector("code")!;
      const style = getComputedStyle(code);
      const start = pre.getBoundingClientRect().left + parseFloat(getComputedStyle(pre).paddingLeft);
      return {
        padding: style.paddingLeft,
        background: style.backgroundColor,
        fontSize: style.fontSize,
        // The first line starts where the others do: at the block's padding, not pushed in.
        sameStart: Math.abs(code.getClientRects()[0].left - start) < 0.5,
      };
    });
    expect(code).toEqual({ padding: "0px", background: "rgba(0, 0, 0, 0)", fontSize: "14px", sameStart: true });
  });
}

for (const theme of ["default", "studio", "terminal", "paper", "comic"]) {
  test(`saved chat titles and their status aren't cut off with ui-sdk's stylesheet in ${theme}`, async ({ page }) => {
    if (theme !== "default") {
      await page.goto(`/experiments/ai-composer.html?theme=${theme}`);
      await page.addStyleTag({ path: webCss });
    }
    const rows = await page.locator("ai-chat-list.sample-chats [data-part='chat']").evaluateAll((chats) =>
      chats.map((chat) => {
        const parts = [chat, ...chat.querySelectorAll<HTMLElement>("[data-part='title'], [data-part='status']")];
        return { row: chat.textContent, cut: parts.some((part) => part.scrollHeight > part.clientHeight) };
      }),
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => row.cut)).toEqual([]);
  });
}

test("with ui-sdk's stylesheet, <ai-artifact-list>'s titles, times, options and dialog keep their place", async ({ page }) => {
  const list = page.locator("#artifact ai-artifact-list");
  const cut = await list.locator("[data-slot='artifact-list-title'], [data-slot='artifact-list-time']").evaluateAll((parts) =>
    parts.map((part) => part.scrollHeight > part.clientHeight || part.getBoundingClientRect().bottom > part.closest("button")!.getBoundingClientRect().bottom),
  );
  expect(cut).toEqual([false, false, false, false]);
  await list.getByRole("button", { name: "Open Tip calculator" }).hover();
  const options = list.getByRole("button", { name: "Options for Tip calculator" });
  const row = (await list.locator("[data-slot='artifact-list-item']").first().boundingBox())!;
  const button = (await options.boundingBox())!;
  expect(button.x + button.width).toBeLessThanOrEqual(row.x + row.width);
  expect(Math.abs(button.y + button.height / 2 - (row.y + row.height / 2))).toBeLessThan(1);
  await options.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!;
      return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
    })
    .toEqual([500, 450]);
});

// ui-sdk's stylesheet centres a dialog with auto margins, which pushed this one off to the side.
test("with ui-sdk's stylesheet, <ai-artifact>'s Share dialog is centred and its buttons keep their size", async ({ page }) => {
  const demo = page.locator("#artifact");
  await demo.locator("ai-chat").getByRole("button", { name: /^Open/ }).click();
  const share = demo.getByRole("button", { name: "Share…" });
  expect((await share.boundingBox())!.height).toBeGreaterThanOrEqual(36);
  await share.click();
  const dialog = page.getByRole("alertdialog", { name: "Share “Tip calculator”?" });
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!;
      return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
    })
    .toEqual([500, 450]);
});
