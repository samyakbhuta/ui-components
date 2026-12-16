import { contrastRatio, expect, skipThinking, test, waitForReply } from "./fixtures";

test.use({ viewport: { width: 1000, height: 900 } });

/** The colour behind an element: its own background, or the nearest ancestor's that isn't transparent. */
const backgroundOf = `(element) => {
  for (let node = element; node; node = node.parentElement) {
    const colour = getComputedStyle(node).backgroundColor;
    if (!/rgba\\(0, 0, 0, 0\\)|transparent/.test(colour)) return colour;
  }
  // Nothing sets one, so it's the page's canvas, which follows the colour scheme.
  const probe = document.body.appendChild(document.createElement("div"));
  probe.style.background = "Canvas";
  const canvas = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return canvas;
}`;

test.describe("on the docs page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/experiments/ai-composer.html");
  });

  test("tool calls run, finish or fail, and open to show their input and result", async ({ page }) => {
    const section = page.locator("#tools");
    const calls = section.locator("ai-tool-call");
    // The demo starts as the page loads, and may be done before a slow run looks, so start it again.
    await page.clock.install();
    await section.getByRole("button", { name: "Run them again" }).click();
    await expect(calls.first()).toHaveAttribute("aria-busy", "true");
    await page.clock.runFor(4000);
    await expect(calls.nth(2)).toHaveAttribute("data-error", "", { timeout: 10_000 });
    await expect(calls.first()).toHaveAttribute("data-done", "");

    // The summary is ui-sdk's Collapsible trigger, named by its words alone.
    const search = calls.first().getByRole("button", { name: "Found 3 pages", exact: true });
    await expect(search).toHaveAttribute("aria-expanded", "false");
    await search.focus();
    await page.keyboard.press("Enter");
    await expect(search).toHaveAttribute("aria-expanded", "true");
    await expect(section.getByLabel("Input").first()).toContainText('"query": "custom elements lifecycle"');
    await expect(section.getByLabel("Result").first()).toContainText("Using custom elements");
    await calls.nth(2).getByRole("button").click();
    await expect(section.getByLabel("Error")).toHaveText("npm test exited with code 1: 2 of 98 tests failed.");
    // Closed, the details stay findable with find in page: hidden until found, not removed.
    const closed = calls.nth(1).locator("[data-part='panel']");
    await expect(closed).toHaveAttribute("hidden", "until-found");
    await expect(closed).not.toHaveCSS("display", "none");
    // ...and taking no room while closed.
    expect(await closed.evaluate((element) => [element.getBoundingClientRect().height, getComputedStyle(element).marginTop])).toEqual([0, "0px"]);
  });

  test("tool call colours are readable @theme", async ({ page }) => {
    const section = page.locator("#tools");
    await expect(section.locator("ai-tool-call[data-error]")).toHaveCount(1, { timeout: 10_000 });
    const colours = await section.evaluate((root, source) => {
      const background = (0, eval)(source)(root.querySelector("ai-tool-call")) as string;
      const pick = (selector: string) => getComputedStyle(root.querySelector(selector)!).color;
      return {
        background,
        label: pick("ai-tool-call [data-part='label']"),
        done: pick("ai-tool-call[data-done] [data-part='icon']"),
        error: pick("ai-tool-call[data-error] [data-part='icon']"),
      };
    }, backgroundOf);
    expect(contrastRatio(colours.label, colours.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.done, colours.background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colours.error, colours.background)).toBeGreaterThanOrEqual(3);
  });

  test("a message shows attachments and an error, rates a reply, and steps between versions", async ({ page }) => {
    const section = page.locator("#message-states");
    const files = section.getByRole("list", { name: "Attachments" });
    await expect(files.getByRole("button", { name: "View sales-by-quarter.svg" })).toBeVisible();
    await expect(files.getByRole("listitem")).toHaveCount(4);
    await expect(section.locator(".failed-reply [data-part='error']")).toHaveText("The connection dropped. Try again.");

    const reply = section.locator(".rated-reply");
    await reply.getByRole("button", { name: "Good response" }).click();
    await expect(reply.getByRole("button", { name: "Good response" })).toHaveAttribute("aria-pressed", "true");
    await expect(section.locator(".event-log")).toHaveText('messagefeedback {"reason":"toggle-press","source":"mouse","value":"good"}');

    await expect(reply.getByRole("group", { name: "Version 3 of 3" })).toBeVisible();
    await reply.getByRole("button", { name: "Previous version" }).click();
    await expect(reply).toContainText("Sales grew every quarter");
    await expect(reply.getByRole("group", { name: "Version 2 of 3" })).toBeVisible();
    await reply.getByRole("button", { name: "Previous version" }).click();
    // At the first version the arrow says it's disabled, and focus stays on it, in the toolbar.
    await expect(reply.getByRole("button", { name: "Previous version" })).toHaveAttribute("aria-disabled", "true");
    await expect(reply.getByRole("button", { name: "Previous version" })).toBeFocused();
    await expect(section.locator(".event-log")).toHaveText('messageversion {"reason":"previous-press","source":"mouse","value":1}');
    // The arrow keys move along the toolbar to the next one.
    await page.keyboard.press("ArrowRight");
    await expect(reply.getByRole("button", { name: "Next version" })).toBeFocused();
  });

  test("an error offers its action beside it, which fires erroraction", async ({ page }) => {
    const section = page.locator("#message-states");
    const reply = section.locator(".connect-reply");
    const error = reply.locator("[data-part='error']");
    await expect(error).toContainText("Connect an AI service to start.");
    const connect = error.getByRole("button", { name: "Connect AI" });
    // Inside the error's box: beside the words when they fit, under them when they don't.
    const [box, button] = await Promise.all([error.boundingBox(), connect.boundingBox()]);
    expect(button!.x).toBeGreaterThanOrEqual(box!.x);
    expect(button!.x + button!.width).toBeLessThanOrEqual(box!.x + box!.width);
    expect(button!.y + button!.height).toBeLessThanOrEqual(box!.y + box!.height);
    await connect.click();
    await expect(section.locator(".event-log")).toHaveText('erroraction {"reason":"press","source":"mouse","value":"connect"}');
    await expect(reply).toContainText("Connected. Ask me anything.");
    await expect(error).toBeHidden();
  });

  test("a thumbnail opens the image full size, steps to the next one, and closes back to the thumbnail", async ({ page }) => {
    const section = page.locator("#message-states");
    const files = section.getByRole("list", { name: "Attachments" });
    await files.getByRole("button", { name: "View sales-by-quarter.svg" }).click();
    await expect(section.locator(".event-log")).toHaveText(
      'attachmentopen {"reason":"press","source":"mouse","value":{"attachment":"File(sales-by-quarter.svg)","index":0,"kind":"image"}}',
    );

    const viewer = page.getByRole("dialog");
    await expect(viewer).toHaveAccessibleName("sales-by-quarter.svg");
    await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
    await expect(viewer.locator("[data-part='viewer-position']")).toHaveText("1 of 2");
    // The images are the slides of a carousel. Full size: far bigger than the thumbnail, and inside the window.
    const images = viewer.getByRole("region", { name: "Images" });
    // Paging waits for the carousel to measure its slides, once the dialog shows.
    await expect.poll(() => images.evaluate((carousel) => (carousel as HTMLElement & { api: { getPageCount(): number | null } }).api.getPageCount())).toBe(2);
    const box = (await images.getByRole("img", { name: "sales-by-quarter.svg" }).boundingBox())!;
    expect(box.height).toBeGreaterThan(400);
    expect(box.y + box.height).toBeLessThanOrEqual(900);

    // Right steps on from anywhere in the viewer, here from Close. Only the image showing can be reached.
    await page.keyboard.press("ArrowRight");
    await expect(viewer).toHaveAccessibleName("share-by-region.svg");
    await expect(viewer.locator("[data-part='viewer-position']")).toHaveText("2 of 2");
    await expect(images.getByRole("img", { name: "share-by-region.svg" })).toBeVisible();
    // The slide out of view is inert, so Tab and screen readers skip it.
    await expect(images.locator("[data-part='viewer-item']").first()).toHaveAttribute("inert", "");
    // At the end the arrow says it's disabled, and stays where focus can reach it.
    await expect(viewer.getByRole("button", { name: "Next image" })).toHaveAttribute("aria-disabled", "true");
    await viewer.getByRole("button", { name: "Previous image" }).click();
    await expect(viewer.locator("[data-part='viewer-position']")).toHaveText("1 of 2");
    await expect(viewer).toHaveAccessibleName("sales-by-quarter.svg");
    await expect(viewer.getByRole("button", { name: "Previous image" })).toBeFocused();
    await expect(viewer.getByRole("button", { name: "Previous image" })).toHaveAttribute("aria-disabled", "true");

    // In the images themselves, the carousel's own arrow keys page.
    await images.locator("[data-part='viewer-viewport']").focus();
    await page.keyboard.press("ArrowRight");
    await expect(viewer.locator("[data-part='viewer-position']")).toHaveText("2 of 2");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(files.getByRole("button", { name: "View share-by-region.svg" })).toBeFocused();

    // A press on the dark space around the image closes it too, beside the arrows or beside the image.
    await files.getByRole("button", { name: "View sales-by-quarter.svg" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.mouse.click(20, 450);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await files.getByRole("button", { name: "View sales-by-quarter.svg" }).click();
    await expect.poll(() => images.evaluate((carousel) => (carousel as HTMLElement & { api: { getPageCount(): number | null } }).api.getPageCount())).toBe(2);
    await expect(viewer).toHaveCSS("opacity", "1");
    const stage = (await page.getByRole("dialog").locator("[data-part='viewer-viewport']").boundingBox())!;
    await page.mouse.click(stage.x + 8, stage.y + stage.height / 2);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("right to left, Left steps on to the next image", async ({ page }) => {
    const section = page.locator("#message-states");
    await section.locator(".with-files").evaluate((message) => message.setAttribute("dir", "rtl"));
    await section.getByRole("button", { name: "View sales-by-quarter.svg" }).click();
    const viewer = page.getByRole("dialog");
    await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
    const images = viewer.getByRole("region", { name: "Images" });
    await expect.poll(() => images.evaluate((carousel) => (carousel as HTMLElement & { api: { getPageCount(): number | null } }).api.getPageCount())).toBe(2);
    await page.keyboard.press("ArrowLeft");
    await expect(viewer).toHaveAccessibleName("share-by-region.svg");
    await page.keyboard.press("ArrowRight");
    await expect(viewer).toHaveAccessibleName("sales-by-quarter.svg");
  });

  test("a file with an address opens in a new tab", async ({ page }) => {
    const files = page.locator("#message-states").getByRole("list", { name: "Attachments" });
    const link = files.getByRole("link", { name: "Open notes.txt in a new tab" });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("href", /^blob:/);
    const [tab] = await Promise.all([page.context().waitForEvent("page"), link.click()]);
    await expect(tab.locator("body")).toContainText("Ask about the third quarter.");
    await tab.close();
    // Without an address, a file is only its name and size.
    await expect(files.getByRole("link")).toHaveCount(1);
  });

  test("the viewer's name, position and buttons are readable @theme", async ({ page }) => {
    await page.locator("#message-states").getByRole("button", { name: "View sales-by-quarter.svg" }).click();
    const viewer = page.getByRole("dialog");
    await expect(viewer).toBeVisible();
    const colours = await viewer.evaluate((content) => {
      const backdrop = getComputedStyle(content.closest("[data-part='viewer']")!.querySelector("[data-part='viewer-backdrop']")!).backgroundColor;
      const colour = (part: string) => getComputedStyle(content.querySelector(`[data-part='${part}']`)!).color;
      return { backdrop, title: colour("viewer-title"), position: colour("viewer-position"), close: colour("viewer-close") };
    });
    // The backdrop is see-through black: test against black, then against the page showing through at its lightest.
    const behind = (alpha: number) => `rgb(${Math.round(255 * (1 - alpha))}, ${Math.round(255 * (1 - alpha))}, ${Math.round(255 * (1 - alpha))})`;
    const [, a, b] = colours.backdrop.match(/\/\s*([\d.]+)\)$|rgba\(.*,\s*([\d.]+)\)$/) ?? [];
    const alpha = Number(a ?? b ?? 1);
    expect(alpha).toBeGreaterThanOrEqual(0.7);
    for (const text of [colours.title, colours.position, colours.close]) {
      expect(contrastRatio(text, behind(alpha))).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("on a phone, the viewer fits the screen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.locator("#message-states").getByRole("button", { name: "View sales-by-quarter.svg" }).click();
    const viewer = page.getByRole("dialog");
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole("img", { name: "sales-by-quarter.svg" })).toBeVisible();
    for (const part of ["viewer-image", "viewer-close", "viewer-previous", "viewer-next"]) {
      const box = (await viewer.locator(`[data-part='${part}']`).first().boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.y + box.height).toBeLessThanOrEqual(700);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test("the error's border and icon are readable @theme", async ({ page }) => {
    const colours = await page.locator("#message-states").evaluate((root, source) => {
      const error = root.querySelector(".failed-reply [data-part='error']")!;
      return {
        background: (0, eval)(source)(error) as string,
        border: getComputedStyle(error).borderTopColor,
        icon: getComputedStyle(error.querySelector("svg")!).color,
        text: getComputedStyle(error).color,
      };
    }, backgroundOf);
    expect(contrastRatio(colours.border, colours.background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colours.icon, colours.background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colours.text, colours.background)).toBeGreaterThanOrEqual(4.5);
  });

  test("the error's action is readable @theme", async ({ page }) => {
    const colours = await page.locator("#message-states").evaluate((root, source) => {
      const button = root.querySelector(".connect-reply [data-slot='message-error-action'] button")!;
      const around = root.querySelector(".connect-reply [data-part='error']")!;
      return {
        background: (0, eval)(source)(button) as string,
        around: (0, eval)(source)(around) as string,
        border: getComputedStyle(button).borderTopColor,
        text: getComputedStyle(button).color,
      };
    }, backgroundOf);
    expect(contrastRatio(colours.text, colours.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.border, colours.around)).toBeGreaterThanOrEqual(3);
  });
});

test.describe("in the chat shell", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/experiments/chat-shell.html");
    await skipThinking(page);
  });

  test("an @reference is read with a tool, and the reply can be rated", async ({ page }) => {
    await page.getByRole("button", { name: "/explain @src/main.ts" }).click();
    await waitForReply(page);
    const reply = page.locator("ai-message:not([from='user'])");
    await expect(reply.locator("ai-tool-call [data-part='label']")).toHaveText("Read src/main.ts");
    await reply.getByRole("button", { name: "Bad response" }).click();
    await expect(reply.getByRole("button", { name: "Bad response" })).toHaveAttribute("aria-pressed", "true");
  });

  test("attached files show on your message", async ({ page }) => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Attach files" }).click();
    await (await chooser).setFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.getByRole("textbox", { name: "Prompt" }).fill("What's in this?");
    await page.keyboard.press("Enter");
    await waitForReply(page);
    await expect(page.locator("ai-message[from='user']").getByRole("list", { name: "Attachments" })).toContainText("notes.txt");
  });

  test("an attached image opens full size from your message", async ({ page }) => {
    // A 2×2 red PNG.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8DwnwEJMBJmAQBfOgP9yX7ZrQAAAABJRU5ErkJggg==", "base64");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Attach files" }).click();
    await (await chooser).setFiles({ name: "receipt.png", mimeType: "image/png", buffer: png });
    await page.getByRole("textbox", { name: "Prompt" }).fill("Can you read this?");
    await page.keyboard.press("Enter");
    await waitForReply(page);
    await page.locator("ai-message[from='user']").getByRole("button", { name: "View receipt.png" }).click();
    const viewer = page.getByRole("dialog", { name: "receipt.png" });
    await expect(viewer).toBeVisible();
    expect(await viewer.locator("[data-part='viewer-image']").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(2);
    await viewer.getByRole("button", { name: "Close" }).click();
    await expect(viewer).toHaveCount(0);
  });

  test("a failed reply shows an error, and Retry adds a second version", async ({ page }) => {
    await page.getByRole("button", { name: "Show me a reply that fails" }).click();
    await waitForReply(page);
    const reply = page.locator("ai-message:not([from='user'])");
    await expect(reply.locator("[data-part='error']")).toHaveText("The connection dropped. Press Retry to try again.");
    await reply.getByRole("button", { name: "Retry" }).click();
    await waitForReply(page);
    await expect(reply.getByRole("group", { name: "Version 2 of 2" })).toBeVisible();
    await reply.getByRole("button", { name: "Previous version" }).click();
    await expect(reply.getByRole("group", { name: "Version 1 of 2" })).toBeVisible();
    await expect(reply.locator("[data-part='error']")).toBeHidden();
  });
});

test("the hidden attribute hides every component, and a streaming reply hides its actions", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  const displays = await page.evaluate(() =>
    ["ai-composer", "ai-message", "ai-transcript", "ai-thinking", "ai-tool-call", "ai-chat-list"].map((tag) => {
      const element = document.createElement(tag);
      element.hidden = true;
      document.body.append(element);
      const display = getComputedStyle(element).display;
      element.remove();
      return `${tag}: ${display}`;
    }),
  );
  expect(displays).toEqual(["ai-composer", "ai-message", "ai-transcript", "ai-thinking", "ai-tool-call", "ai-chat-list"].map((tag) => `${tag}: none`));

  const reply = page.locator("#messages .sample-reply");
  await page.locator("#messages .replay").click();
  await expect(reply).toHaveAttribute("data-streaming", "");
  await expect(reply.getByRole("button", { name: "Copy", exact: true })).toBeHidden();
  await expect(reply).not.toHaveAttribute("data-streaming", { timeout: 15_000 });
  await expect(reply.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
});
