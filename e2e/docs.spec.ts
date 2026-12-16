import { dragFiles, expect, test } from "./fixtures";

test.use({ viewport: { width: 1000, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
});

const example = (page: import("@playwright/test").Page, id: string) => page.locator(`#${id}`);

test("every example renders, prompts have their own ids, and the minimal one is only Send", async ({ page }) => {
  const composers = page.locator("ai-composer");
  await expect(page.locator("ai-composer [data-part='card']")).toHaveCount(await composers.count());
  const ids = await page.locator("ai-composer textarea").evaluateAll((fields) => fields.map((field) => field.id));
  expect(new Set(ids).size).toBe(ids.length);
  await expect(example(page, "minimal").locator("ai-composer").getByRole("button")).toHaveCount(1);
});

test("attachment rules turn a file away with a message and an event", async ({ page }) => {
  const section = example(page, "attachments");
  const chooser = page.waitForEvent("filechooser");
  await section.getByRole("button", { name: "Attach files" }).click();
  await (await chooser).setFiles({ name: "setup.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await expect(section.locator("[data-part='status']")).toHaveText("setup.exe wasn't attached: that type of file isn't accepted.");
  await expect(section.locator(".event-log")).toHaveText(/^filereject/);
});

test("@ search loads matches, and options can be disabled or described", async ({ page }) => {
  const section = example(page, "search");
  await section.getByRole("textbox").click();
  await page.keyboard.type("@comp");
  await expect(section.getByRole("option", { name: /ai-composer\.ts/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await section.getByRole("combobox", { name: "Model" }).click();
  await expect(page.getByRole("option", { name: /Legacy/ })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("option", { name: /Haiku/ })).toContainText("Fastest");
});

test("a long Model list searches names and descriptions, under group headings", async ({ page }) => {
  const section = example(page, "model-search");
  await section.getByRole("combobox", { name: "Model" }).click();
  const search = page.getByRole("combobox", { name: "Search models" });
  await expect(search).toBeFocused();
  await expect(page.getByRole("group", { name: "Free" })).toBeVisible();
  await page.keyboard.type("good at code");
  await expect(page.getByRole("group", { name: "Free" })).toBeHidden();
  await expect(page.getByRole("group", { name: "Paid" }).getByRole("option")).toHaveCount(8);
  await page.keyboard.press("Enter");
  await expect(section.getByRole("combobox", { name: "Model" })).toContainText("Nova Large");
  await expect(section.locator(".event-log")).toHaveText(/^modelchange .*"value":"nova-large"/);

  await section.getByRole("combobox", { name: "Model" }).click();
  await page.keyboard.type("zzz");
  await expect(page.getByText("No models found")).toBeVisible();
  // Closing empties the search.
  await page.keyboard.press("Escape");
  await section.getByRole("combobox", { name: "Model" }).click();
  await expect(page.getByRole("combobox", { name: "Search models" })).toHaveValue("");
});

test("folded into Options, the Model row opens the same search, and focus comes back to Options", async ({ page }) => {
  const section = example(page, "model-search");
  const composer = section.locator("ai-composer");
  await composer.evaluate((element) => (element.style.maxWidth = "22rem"));
  await expect(composer.getByRole("combobox", { name: "Model" })).toBeHidden();
  const options = composer.getByRole("button", { name: /^Options/ });
  await options.click();
  await page.getByRole("menuitem", { name: "Model: Nova Mini. Search models" }).click();
  await expect(page.getByRole("combobox", { name: "Search models" })).toBeFocused();
  // It opens beside the Options button, the trigger people pressed.
  const popup = (await page.getByRole("listbox").boundingBox())!;
  const button = (await options.boundingBox())!;
  expect(popup.y).toBeGreaterThan(button.y + button.height - 1);
  expect(Math.abs(popup.x - button.x)).toBeLessThan(button.width + 32);
  await page.keyboard.type("fern l");
  await page.keyboard.press("Enter");
  await expect(options).toHaveAccessibleName("Options: Fern Large, Off");
  await expect(options).toBeFocused();
});

test("the streaming example stops on Stop", async ({ page }) => {
  const section = example(page, "streaming");
  await section.getByRole("textbox").fill("Hi");
  await section.getByRole("textbox").press("Enter");
  await expect(section.locator("ai-thinking")).toBeVisible();
  await section.getByRole("button", { name: "Stop" }).click();
  await expect(section.locator(".mini-transcript")).toContainText("Stopped");
  await expect(section.locator(".event-log")).toHaveText(/^promptstop/);
});

test("slots place your own buttons in the bar and your own footer", async ({ page }) => {
  const section = example(page, "slots");
  await expect(section.locator("[data-part='start'] ui-toggle")).toHaveCount(1);
  await expect(section.locator("[data-part='footer']")).toContainText("AI can make mistakes");
  const toggle = section.getByRole("button", { name: /Web search/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});

test("custom properties and rows restyle the composer", async ({ page }) => {
  const section = example(page, "theme");
  await section.getByRole("textbox").fill("x");
  await expect(section.locator("[data-part='send-button']")).toHaveCSS("background-color", "rgb(109, 40, 217)");
  expect((await section.getByRole("textbox").boundingBox())!.height).toBeGreaterThanOrEqual(72);
});

test("a translated composer adds lines with Enter and sends with Ctrl+Enter", async ({ page }) => {
  const section = example(page, "localized");
  const field = section.getByRole("textbox", { name: "Message" });
  await expect(section.getByRole("button", { name: "Joindre des fichiers" })).toBeVisible();
  await field.click();
  await page.keyboard.type("Bonjour");
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("Bonjour\n");
  await page.keyboard.press("Control+Enter");
  await expect(field).toHaveValue("");
  await expect(section.locator(".event-log")).toHaveText(/^promptsubmit/);
});

test("right to left mirrors the bar, and two composers are separately named groups", async ({ page }) => {
  const rtl = example(page, "rtl");
  const attach = await rtl.getByRole("button", { name: "إرفاق ملفات" }).boundingBox();
  const send = await rtl.locator("[data-part='send-button']").boundingBox();
  expect(attach!.x).toBeGreaterThan(send!.x);

  const groups = await example(page, "two")
    .locator("ai-composer")
    .evaluateAll((composers) => composers.map((composer) => `${composer.getAttribute("role")}:${composer.getAttribute("aria-label")}`));
  expect(groups).toEqual(["group:Prompt", "group:Reply to review"]);
});

test("the playground changes a live composer and writes its code", async ({ page }) => {
  const playground = example(page, "playground");
  const code = playground.locator(".playground-code");
  await expect(code).toContainText('default-model="sonnet-5.5"');
  await expect(code).not.toContainText("voice");

  await playground.getByRole("switch", { name: "Voice", exact: true }).click();
  await expect(playground.locator("ai-composer [data-part='voice']")).toHaveCount(1);
  await expect(code).toContainText("  voice");

  await playground.getByRole("switch", { name: "Mode", exact: true }).click();
  await expect(playground.locator("ai-composer").getByRole("radiogroup")).toHaveCount(0);
  await expect(code).not.toContainText("defaultModes");

  await playground.getByRole("slider", { name: "Corner radius" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(code).toContainText("--ai-composer-radius: 21px");

  await playground.locator("input[type='color']").fill("#ff0000");
  await expect(code).toContainText("--ai-composer-accent: #ff0000");
  await expect(code).toContainText("--ai-composer-accent-text: #ffffff");

  await playground.getByRole("radio", { name: "Ctrl+Enter" }).click();
  await expect(code).toContainText('submit-on="mod-enter"');
});

test("the messages example streams the reply again on Retry", async ({ page }) => {
  const reply = example(page, "messages").locator(".sample-reply");
  await reply.getByRole("button", { name: "Retry" }).click();
  await expect(reply).toHaveAttribute("data-streaming");
  await expect(reply).not.toHaveAttribute("data-streaming");
  await expect(reply.locator("table")).toHaveCount(1);
});

test("the transcript example offers Jump to latest after scrolling up", async ({ page }) => {
  const section = example(page, "transcript");
  const transcript = section.locator("ai-transcript");
  await section.getByRole("button", { name: "Add a long reply" }).click();
  await expect.poll(() => transcript.evaluate((element) => element.scrollHeight > element.clientHeight + 150)).toBe(true);
  await transcript.evaluate((element) => element.scrollBy(0, -200));
  const jump = section.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toBeVisible();
  await jump.click();
  await expect
    .poll(() => transcript.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight < 30))
    .toBe(true);
  await expect(jump).toBeHidden();
});

test("the syntax example colours every language, and colouring can be turned off", async ({ page }) => {
  const section = example(page, "syntax");
  const blocks = section.locator(".syntax-sample pre code");
  await expect(blocks).toHaveCount(6);
  for (const block of await blocks.all()) await expect(block.locator("[data-token]").first()).toBeAttached();

  // A ui-sdk Toggle: its name stays "Colouring", and it says whether it's pressed.
  const colouring = section.getByRole("button", { name: "Colouring" });
  await expect(colouring).toHaveAttribute("aria-pressed", "true");
  await colouring.click();
  await expect(section.locator(".syntax-sample [data-token]")).toHaveCount(0);
  await expect(colouring).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(colouring).toHaveAttribute("aria-pressed", "true");
  await expect(section.locator(".syntax-sample [data-token]").first()).toBeAttached();
});

test("the page's own controls are ui-sdk parts, as the components' are", async ({ page }) => {
  for (const name of ["Stream it again", "Run them again", "Add a long reply"]) {
    await expect(page.getByRole("button", { name })).toHaveAttribute("data-slot", "button");
  }
  // Reset demo hides until something in its demo is answered or decided.
  const resets = page.locator(".reset-demo");
  await expect(resets).toHaveCount(4);
  for (const reset of await resets.all()) await expect(reset).toHaveAttribute("data-slot", "button");
  await expect(page.getByRole("button", { name: "Colouring" })).toHaveAttribute("data-slot", "toggle");
  const markdown = page.getByRole("checkbox", { name: "Markdown quotes" });
  await expect(markdown).toHaveAttribute("data-slot", "checkbox");
  await expect(markdown).toHaveAttribute("aria-checked", "false");
});

test("the chat list example adds a chat and logs its events", async ({ page }) => {
  const list = example(page, "chat-list").locator("ai-chat-list");
  await list.getByRole("button", { name: "New chat" }).click();
  await expect(list.locator("[data-part='chat']").first()).toHaveText("New chat 1");
  await expect(example(page, "chat-list").locator(".event-log")).toHaveText(/^chatnew/);
});

test("the saved chats example saves each chat, switches between them, and keeps the open one after a reload", async ({ page }) => {
  const section = () => example(page, "saved-chats");
  const titles = () => section().locator("ai-chat-list [data-part='chat']");
  const prompt = () => section().getByRole("textbox", { name: "Prompt" });

  await prompt().fill("First chat");
  await prompt().press("Enter");
  await expect(titles()).toHaveText(["First chat"]);
  await expect(section().locator("ai-message").nth(1)).toContainText("switch chats", { timeout: 10_000 });

  await section().getByRole("button", { name: "New chat" }).click();
  await expect(section().locator("ai-message")).toHaveCount(0);
  await prompt().fill("Second chat");
  await prompt().press("Enter");
  await expect(titles()).toHaveText(["Second chat", "First chat"]);

  // Switching mid-reply stops it and saves it as stopped.
  await section().getByRole("button", { name: "Open First chat" }).click();
  await expect(section().locator("ai-message[from='user']")).toContainText(["First chat"]);
  await section().getByRole("button", { name: "Open Second chat" }).click();
  await expect(section().locator("ai-chat-stopped")).toBeVisible();

  await page.reload();
  await expect(section().locator("ai-message[from='user']")).toContainText(["Second chat"]);
  await expect(section().getByRole("button", { name: "Open Second chat" })).toHaveAttribute("aria-current", "true");
});

test("the thinking examples show their labels and summaries", async ({ page }) => {
  const labels = example(page, "thinking").locator("[data-part='label']");
  await expect(labels.nth(1)).toHaveText("Searching files…");
  // One example finishes after three seconds.
  await expect(labels.nth(3)).toHaveText("Thought for 3s", { timeout: 6_000 });
});

test("closed reasoning and a closed plan stay findable with find in page: hidden until found, not removed", async ({ page }) => {
  const panels = [
    example(page, "thinking").locator("ai-thinking").nth(2).locator("[data-part='reasoning']"),
    example(page, "plan").locator("ai-plan").first().locator("[data-part='plan']"),
  ];
  for (const panel of panels) {
    await expect(panel).toHaveAttribute("hidden", "until-found");
    // The browser can only search a closed panel that's still laid out, with its content skipped.
    await expect(panel).not.toHaveCSS("display", "none");
    await expect(panel).toHaveCSS("content-visibility", "hidden");
    // Laid out, but taking no room: no margin, padding or border while it's closed.
    const room = await panel.evaluate((element) => {
      const style = getComputedStyle(element);
      return [element.getBoundingClientRect().height, style.marginTop, style.marginBottom, style.borderTopWidth];
    });
    expect(room).toEqual([0, "0px", "0px", "0px"]);
  }
  // Keyboard: the summary opens the reasoning, which then shows.
  const thinking = example(page, "thinking").locator("ai-thinking").nth(2);
  await thinking.getByRole("button").focus();
  await page.keyboard.press("Enter");
  await expect(thinking.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  await expect(panels[0]).toBeVisible();
  await expect(panels[0]).toHaveText("Reading the question. Checking the files it mentions.");
});

test("custom properties set once, on :root or on ai-chat, reach the components inside", async ({ page }) => {
  await page.addStyleTag({
    content: ":root { --ai-composer-accent: rgb(1, 2, 3); } #chat ai-chat { --ai-message-bubble: rgb(4, 5, 6); --ai-chat-gap: 30px; }",
  });
  const chat = example(page, "chat").locator("ai-chat");
  await chat.getByRole("textbox", { name: "Prompt" }).fill("Hello");
  const send = chat.getByRole("button", { name: "Send" });
  await expect(send).toHaveCSS("background-color", "rgb(1, 2, 3)");
  // Every composer on the page takes the :root value, not only the chat's.
  const other = example(page, "everything").locator("ai-composer");
  await other.getByRole("textbox", { name: "Prompt" }).fill("Hi");
  await expect(other.getByRole("button", { name: "Send" })).toHaveCSS("background-color", "rgb(1, 2, 3)");
  await send.click();
  await expect(chat.locator("ai-message[from='user'] [data-part='body']")).toHaveCSS("background-color", "rgb(4, 5, 6)");
  await expect(chat).toHaveCSS("row-gap", "30px");
});

test.describe("with Reduce motion turned on", () => {
  test.use({ reducedMotion: "reduce" });

  test("the shimmer becomes a gentle colour change", async ({ page }) => {
    const label = example(page, "thinking").locator("ai-thinking [data-part='label']").first();
    await expect(label).toHaveCSS("animation-name", "ai-thinking-fade");
    await expect(label).toHaveCSS("background-image", "none");
  });
});

test("each example's code has a Copy button", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/experiments/ai-composer.html");
  const section = page.locator("#approval");
  await section.getByText("Code", { exact: true }).click();
  await section.getByRole("button", { name: "Copy code" }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("<ai-approval");
});

type WithFiles = HTMLElement & { api: { getFiles(): File[] } };
const attached = (composer: import("@playwright/test").Locator) => composer.evaluate((element) => (element as WithFiles).api.getFiles().map((file) => file.name));

test("drop-target takes files on the box, an area around it, or the whole page, and an inner area wins @theme", async ({ page }) => {
  const section = example(page, "drop-target");
  const composer = section.locator("ai-composer");
  const area = section.locator(".drop-area");
  const choices = area.getByRole("radiogroup", { name: "Drop files on" });
  const overlay = composer.locator("[data-part='drop-overlay']");

  // The box, by default: a drop beside it isn't taken, and one on it is.
  await (await dragFiles(page, { "beside.txt": "hello" })).drop(choices);
  await (await dragFiles(page, { "box.txt": "hello" })).drop(composer.locator("textarea"));
  await expect.poll(() => attached(composer)).toEqual(["box.txt"]);

  // This area: dragging over it says to drop, past it doesn't, and a drop anywhere on it is taken.
  await area.getByRole("radio", { name: "This area" }).click();
  const toArea = await dragFiles(page, { "area.txt": "hello" });
  await toArea.over(choices);
  await expect(overlay).toBeVisible();
  await expect(overlay).toHaveText("Drop files to attach");
  await expect(area).toHaveAttribute("data-drop-active", "");
  await toArea.over(section.locator("h2"));
  await expect(overlay).toBeHidden();
  await toArea.drop(choices);
  await expect(overlay).toBeHidden();
  await expect(area).not.toHaveAttribute("data-drop-active", "");
  await expect.poll(() => attached(composer)).toEqual(["box.txt", "area.txt"]);
  await (await dragFiles(page, { "outside.txt": "hello" })).drop(section.locator("h2"));

  // The whole page, but the chat's own area, inside it, takes what's dropped on the chat.
  await area.getByRole("radio", { name: "The whole page" }).click();
  await (await dragFiles(page, { "page.txt": "hello" })).drop(example(page, "search").locator("h2"));
  const chat = page.locator(".sample-chat");
  const toChat = await dragFiles(page, { "chat.txt": "hello" });
  await toChat.over(chat.locator("ai-transcript"));
  await expect(chat).toHaveAttribute("data-drop-active", "");
  await expect(page.locator("html")).not.toHaveAttribute("data-drop-active", "");
  await toChat.drop(chat.locator("ai-transcript"));
  await expect.poll(() => attached(composer)).toEqual(["box.txt", "area.txt", "page.txt"]);
  await expect.poll(() => attached(chat.locator("ai-composer"))).toEqual(["chat.txt"]);
});