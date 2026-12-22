import type { Page } from "@playwright/test";
import { contrastRatio, dragFiles, expect, sidewaysOverflow, test } from "./fixtures";

// The front page asks jsDelivr for the newest version; answer for it, so tests don't need the network.
test.beforeEach(async ({ page }) => {
  await page.route("https://data.jsdelivr.com/**", (route) => route.fulfill({ json: { version: "0.1.0-beta.9" } }));
});

test("the front page says what the package is, and leads to the chat demo and the docs page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("AI chat components");
  await expect(page.getByRole("heading", { level: 1, name: "AI chat components" })).toBeVisible();
  // npm shows first, until another package manager is chosen.
  await expect(page.locator(".home-install-tabs .home-install:visible")).toHaveText(
    "npm install @samyakbhuta/ui-components@beta @ui-sdk/web@0.1.0-beta.25 @ui-sdk/core@0.1.0-beta.25",
  );

  // Wait for each page to load, as goto does: the docs page draws its heading from a big script,
  // which took over 10s on a busy CI box. Its heading also matches the front page's, so check the
  // address first.
  await page.getByRole("link", { name: "Try the chat demo" }).click();
  await page.waitForURL(/\/experiments\/chat-shell\.html$/);
  await expect(page.getByRole("textbox", { name: "Prompt" })).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: "All components" }).click();
  await page.waitForURL(/\/experiments\/ai-composer\.html$/);
  await expect(page.getByRole("heading", { level: 1, name: "AI chat components" })).toBeVisible();
});

test("each component links to its live example on the docs page", async ({ page }) => {
  await page.goto("/");
  const links = page.locator(".home-components").getByRole("link", { name: /^<(?:ai|uc|market)-[\w-]+>$/ });
  await expect(links).toHaveCount(27);
  for (const href of await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")!))) {
    const id = href.split("#")[1];
    await page.goto(href);
    await expect(page.locator(`section#${id}`)).toBeVisible();
  }
});

test("npm, GitHub and the changelog are linked, and nothing scrolls sideways on a phone @theme", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "npm" })).toHaveAttribute("href", "https://www.npmjs.com/package/@samyakbhuta/ui-components");
  await expect(page.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", "https://github.com/samyakbhuta/ui-components");
  await expect(page.getByRole("link", { name: "Changelog" })).toHaveAttribute("href", /CHANGELOG\.md$/);
  expect(await sidewaysOverflow(page)).toBe(0);

  const colours = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.background = "Canvas";
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const primary = getComputedStyle(document.querySelector(".home-primary")!);
    return {
      canvas,
      muted: getComputedStyle(document.querySelector(".home-components p")!).color,
      primary: primary.color,
      primaryBackground: primary.backgroundColor,
    };
  });
  expect(contrastRatio(colours.muted, colours.canvas)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(colours.primary, colours.primaryBackground)).toBeGreaterThanOrEqual(4.5);
});

test("the install command copies for the chosen package manager, which is remembered", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("tab", { name: "pnpm" }).click();
  // Its name changes to "Copied…" and back, so hold on to the element.
  const copy = page.locator(".home-install-tabs ui-tabs-panel:not([hidden]) .copy-button button");
  await expect(copy).toHaveAccessibleName("Copy pnpm command");
  await copy.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "pnpm add @samyakbhuta/ui-components@beta @ui-sdk/web@0.1.0-beta.25 @ui-sdk/core@0.1.0-beta.25",
  );
  await expect(copy).toHaveAccessibleName("Copied pnpm command");
  await expect(page.locator(".copy-status")).toHaveText("Copied");

  await page.reload();
  await expect(page.getByRole("tab", { name: "pnpm" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "Copy quick start" }).click();
  const quickStart = await page.evaluate(() => navigator.clipboard.readText());
  expect(quickStart).toContain('import "@samyakbhuta/ui-components";');
  expect(quickStart).toContain('<ai-chat style="height: 80vh"></ai-chat>');
});

test("each component card also links to its API reference", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "ai-approval API" })).toHaveAttribute(
    "href",
    "/guides/components/ai-approval.html",
  );
  await expect(page.getByRole("link", { name: /API$/ })).toHaveCount(27);
});

test("the VS Code setting for editor support copies", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Copy VS Code setting" }).click();
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copied).toEqual({ "html.customData": ["./node_modules/@samyakbhuta/ui-components/dist/vscode.html-custom-data.json"] });
});

/** Answers for OpenRouter, so the live chat runs without the network or a real key. */
async function fakeOpenRouter(page: Page, reply = "Hello from **a live model**.") {
  const sent: any[] = [];
  await page.route("https://openrouter.ai/api/v1/**", async (route) => {
    const request = route.request();
    const url = request.url();
    const cors = { "access-control-allow-origin": "*" };
    if (url.endsWith("/key")) {
      const ok = request.headers().authorization === "Bearer sk-or-good";
      return route.fulfill({ status: ok ? 200 : 401, headers: cors, json: ok ? { data: { label: "test" } } : { error: { message: "No auth credentials found" } } });
    }
    if (url.endsWith("/models")) {
      return route.fulfill({
        headers: cors,
        json: { data: [{ id: "acme/tiny:free", name: "Acme: Tiny (free)", context_length: 32000, supported_parameters: ["tools"] }] },
      });
    }
    sent.push({ ...JSON.parse(request.postData()!), authorization: request.headers().authorization });
    const chunk = (content: string, finish: string | null = null) =>
      `data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "acme/tiny:free", choices: [{ index: 0, delta: { content }, finish_reason: finish }] })}\n\n`;
    return route.fulfill({ headers: { ...cors, "content-type": "text/event-stream" }, body: `${chunk(reply.slice(0, 6))}${chunk(reply.slice(6), "stop")}data: [DONE]\n\n` });
  });
  return sent;
}

test("before a key, the chat at the top runs on recorded replies, with a question, an approval and a tool call", async ({ page }) => {
  await page.goto("/");
  const chat = page.locator(".home-live ai-chat");
  await expect(page.getByText("This chat runs on recorded replies.")).toBeVisible();
  await chat.getByRole("button", { name: "Change this page's colours" }).click();
  await chat.getByRole("radio", { name: "Dark" }).click();
  await chat.getByRole("button", { name: "Send answer" }).click();
  await chat.getByRole("button", { name: "Allow once" }).click();
  await expect(chat.getByText("That was a question, an approval and a tool call")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe("dark");
});

// A 1 × 1 PNG, which the browser can decode.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("before a key, attached files show in the box, can be removed, go with the message, and the recorded reply reads them @theme", async ({ page }) => {
  await page.goto("/");
  const chat = page.locator(".home-live ai-chat");
  await chat.locator("ai-composer input[type='file']").setInputFiles([
    { name: "dot.png", mimeType: "image/png", buffer: png },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Milk, eggs\nBread") },
    { name: "old.txt", mimeType: "text/plain", buffer: Buffer.from("gone") },
  ]);
  const tray = chat.locator("ai-composer [data-part='attachments']");
  await expect(tray.locator("[data-part='attachment']")).toHaveCount(3);
  await expect(tray.locator("[data-kind='image'] img")).toBeVisible();
  await expect(tray.locator("[data-kind='file']").first()).toContainText("TXT");
  await expect(tray.locator("[data-kind='file']").first()).toContainText("16 B");

  await chat.getByRole("button", { name: "Remove old.txt" }).click();
  await expect(tray.locator("[data-part='attachment']")).toHaveCount(2);

  await chat.getByRole("textbox", { name: "Prompt" }).fill("What are these?");
  await chat.getByRole("textbox", { name: "Prompt" }).press("Enter");
  const sent = chat.locator("ai-message[from='user']").last();
  await expect(sent.getByRole("button", { name: /dot\.png/ })).toBeVisible();
  await expect(sent).toContainText("notes.txt");
  const reply = chat.locator("ai-message[from='assistant']").last();
  await expect(reply).toContainText("dot.png: a 1 × 1 PNG image");
  await expect(reply).toContainText("notes.txt: 2 lines and 3 words, starting “Milk, eggs”");
  await expect(tray.locator("[data-part='attachment']")).toHaveCount(0);
});

test("a visitor's OpenRouter key makes the chat live, stays in the browser, and Forget key removes it", async ({ page, pageErrors }) => {
  const sent = await fakeOpenRouter(page);
  await page.goto("/");
  const key = page.getByLabel("OpenRouter key");

  // A key OpenRouter refuses says so, under the box.
  await key.fill("sk-or-wrong");
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.getByText("OpenRouter didn't accept this key.")).toBeVisible();
  // The browser logs the refused request itself; that's expected here.
  expect(pageErrors.splice(0)).toEqual([expect.stringContaining("401")]);

  await key.fill("sk-or-good");
  await key.press("Enter");
  await expect(page.getByText("Live with OpenRouter's free models.")).toBeVisible();
  await expect(page.getByLabel("OpenRouter key")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("home:openrouter-key"))).toBe("sk-or-good");

  const chat = page.locator(".home-live ai-chat");
  await chat.getByRole("combobox", { name: "Model" }).click();
  await page.getByRole("option", { name: /Acme: Tiny/ }).click();
  await chat.getByRole("textbox", { name: "Prompt" }).fill("Hi");
  await chat.getByRole("textbox", { name: "Prompt" }).press("Enter");
  await expect(chat.locator("ai-message strong")).toHaveText("a live model");
  expect(sent).toEqual([expect.objectContaining({ model: "acme/tiny:free", stream: true, authorization: "Bearer sk-or-good" })]);

  // It's still live after a reload, on the model chosen.
  await page.reload();
  await expect(page.getByText("Live with OpenRouter's free models.")).toBeVisible();
  await expect(chat.getByRole("combobox", { name: "Model" })).toContainText("Acme: Tiny");

  await page.getByRole("button", { name: "Forget key" }).click();
  await expect(page.getByText("This chat runs on recorded replies.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("home:openrouter-key"))).toBeNull();
});

test("a shared link shows the front page's preview image, which the site serves", async ({ page, request }) => {
  await page.goto("/");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toBe("https://uicomponents.samyak.net/share.png");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  const served = await request.get(new URL(image!).pathname);
  expect(served.headers()["content-type"]).toBe("image/png");
  expect((await served.body()).readUInt32BE(16)).toBe(1200); // the PNG's width
});

test("every page has the site's icons, manifest and theme colour, and the site serves them", async ({ page, request }) => {
  for (const path of ["/", "/guides/using-the-components.html", "/recipes/ai-chat/welcome.html"]) {
    await page.goto(path);
    await expect(page.locator('link[rel="icon"][href="/favicon.ico"]'), path).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]'), path).toHaveAttribute("sizes", "180x180");
    await expect(page.locator('link[rel="manifest"]'), path).toHaveAttribute("href", "/site.webmanifest");
    await expect(page.locator('meta[name="theme-color"]'), path).toHaveCount(2);
  }
  // Servers name an ICO either image/x-icon or image/vnd.microsoft.icon.
  const types = {
    "/favicon.ico": /^image\/(x-icon|vnd\.microsoft\.icon)/,
    "/favicon.svg": /^image\/svg\+xml/,
    "/favicon-32x32.png": /^image\/png/,
    "/apple-touch-icon.png": /^image\/png/,
    "/icon-192.png": /^image\/png/,
    "/icon-512.png": /^image\/png/,
  };
  for (const [path, type] of Object.entries(types)) {
    const served = await request.get(path);
    expect(served.ok(), path).toBe(true);
    expect(served.headers()["content-type"], path).toMatch(type);
  }
  const manifest = await (await request.get("/site.webmanifest")).json();
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(["192x192", "512x512"]);
});

test("the front page describes itself for search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://uicomponents.samyak.net/");
  expect((await page.locator('meta[name="description"]').getAttribute("content"))!.length).toBeLessThanOrEqual(155);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "AI chat components");
  await expect(page.locator('meta[name="twitter:site"]')).toHaveAttribute("content", "@samyak_bhuta");
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(data["@graph"].map((item: { "@type": string }) => item["@type"])).toEqual(["WebSite", "SoftwareSourceCode"]);
});

test("files dragged in from the desktop are attached when dropped anywhere on the front page's chat @theme", async ({ page }) => {
  // In a theme, which gives the composer's children the pointer back, as a floating chat does.
  await page.goto("/?theme=studio");
  const chat = page.locator(".home-live ai-chat");
  const overlay = chat.locator("ai-composer [data-part='drop-overlay']");
  const tiles = chat.locator("ai-composer [data-part='attachment']");

  // Over the chat it says to drop, and past it, it doesn't.
  const list = await dragFiles(page, { "list.txt": "Milk" });
  await list.over(chat.locator(".home-chat-empty"));
  await expect(overlay).toBeVisible();
  await expect(overlay).toHaveText("Drop files to attach");
  await list.over(page.locator("h1"));
  await expect(overlay).toBeHidden();
  await list.drop(chat.locator(".home-chat-empty"));
  await expect(overlay).toBeHidden();
  await expect(tiles).toHaveCount(1);
  await expect(tiles).toContainText("list.txt");

  // The box takes its own drops, and the overlay goes with them. A folder brings what's in it.
  await (await dragFiles(page, { "notes/plan.md": "# Plan", "notes/.DS_Store": "", "notes/old/todo.txt": "Eggs" })).drop(chat.locator("ai-composer textarea"));
  await expect(tiles).toHaveCount(3);
  await expect(overlay).toBeHidden();
  await expect(chat.locator("ai-composer")).not.toHaveAttribute("data-drop-active", "");
});