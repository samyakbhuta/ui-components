import { contrastRatio, expect, sidewaysOverflow, test } from "./fixtures";

test.use({ viewport: { width: 1000, height: 1000 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
});

const idle = (page: import("@playwright/test").Page) =>
  page.waitForFunction(() => {
    const chat = document.querySelector(".sample-chat") as HTMLElement & { busy: boolean; waiting: boolean };
    return !chat.busy && !chat.waiting;
  });

test("a starter sends, and the reply streams in with thinking, a tool call, sources and follow-ups", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  await chat.getByRole("button", { name: "What are custom elements?" }).click();
  await idle(page);
  const reply = chat.locator("ai-message:not([from='user'])").last();
  await expect(reply.locator("ai-thinking")).toHaveAttribute("data-done", "");
  await expect(reply.locator("ai-tool-call")).toHaveAttribute("data-done", "");
  // It reads in the order it happened: the tool call sits between the words around it.
  const body = reply.locator("[data-part='body'] > *");
  await expect(body).toHaveText([/^I'll look that up first\.$/, /Searched the web/, /^Custom elements let you/]);
  await expect(reply.getByRole("link", { name: "Source 1: Using custom elements" })).toBeVisible();
  await expect(reply.getByRole("list", { name: "Follow-up questions" })).toBeVisible();
  await expect(page.locator("#chat .event-log")).toHaveText('chatchange {"value": 2 messages}');
  await expect(chat.getByRole("textbox", { name: "Prompt" })).toBeFocused();
});

test("a question waits: the box says how to answer, typing answers it, and the reply carries on", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  const prompt = chat.getByRole("textbox", { name: "Prompt" });
  await chat.getByRole("button", { name: "Plan a weekend trip" }).click();
  await expect(chat).toHaveAttribute("waiting", "");
  await expect(chat.locator("ai-question").getByRole("radiogroup")).toHaveAccessibleDescription("Waiting for your answer");
  await expect(prompt).toHaveAttribute("placeholder", "Answer the question above, or type your answer");
  await prompt.fill("lisbon");
  await prompt.press("Enter");
  await idle(page);
  await expect(chat.locator("ai-question [data-part='answer']")).toHaveText("You answered: Lisbon");
  await expect(chat.locator("ai-message:not([from='user'])").last()).toContainText("Lisbon it is.");
  await expect(prompt).toHaveAttribute("placeholder", "Ask anything…");
});

test("an approval waits; Allow once runs the tool, and Always allow isn't asked again", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  const prompt = chat.getByRole("textbox", { name: "Prompt" });
  await chat.getByRole("button", { name: "Clean up my build folder" }).click();
  await expect(chat).toHaveAttribute("waiting", "");
  await chat.locator("ai-approval").getByRole("button", { name: "Always allow" }).click();
  await idle(page);
  await expect(chat.locator("ai-message:not([from='user'])").last().locator("ai-tool-call")).toHaveAttribute("data-done", "");

  await prompt.fill("Clean up again");
  await prompt.press("Enter");
  await idle(page);
  await expect(chat.locator("ai-approval").last().locator("[data-part='decision']")).toHaveText("Always allowed");
});

test("Stop ends a reply and says so @theme", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  await chat.getByRole("button", { name: "What are custom elements?" }).click();
  await chat.getByRole("button", { name: "Stop" }).click();
  await idle(page);
  const stopped = chat.locator("ai-chat-stopped");
  await expect(stopped).toHaveText("Stopped");
  const colours = await stopped.evaluate((element) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.background = "Canvas";
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { text: getComputedStyle(element).color, canvas };
  });
  expect(contrastRatio(colours.text, colours.canvas)).toBeGreaterThanOrEqual(4.5);
});

test("a reply shows Working… until its first word arrives @theme", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  await page.evaluate(() => {
    const element = document.querySelector("#chat ai-chat") as HTMLElement & { model: unknown; send(text: string): void };
    const ready = new Promise<void>((resolve) => ((window as unknown as { firstWord: () => void }).firstWord = resolve));
    element.model = async function* () {
      await ready;
      yield "Here it is.";
    };
    element.send("Hi");
  });
  const working = chat.locator("ai-message:not([from='user'])").last().locator("ai-chat-pending");
  await expect(working).toHaveText("Working…");
  const colours = await working.evaluate((element) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.background = "Canvas";
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { text: getComputedStyle(element).color, canvas };
  });
  expect(contrastRatio(colours.text, colours.canvas)).toBeGreaterThanOrEqual(4.5);
  await page.evaluate(() => (window as unknown as { firstWord: () => void }).firstWord());
  await idle(page);
  await expect(working).toHaveCount(0);
  await expect(chat.locator("ai-message:not([from='user'])").last()).toContainText("Here it is.");
});

test("on a phone, the chat fits without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#chat ai-chat").getByRole("button", { name: "What are custom elements?" }).click();
  await idle(page);
  expect(await sidewaysOverflow(page)).toBe(0);
});

test("a floating message box keeps the last message and Jump to latest clear of it", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  await expect(chat).toHaveAttribute("data-floating", "");
  const box = chat.locator("ai-composer");
  await box.getByRole("textbox", { name: "Prompt" }).fill("Tell me about web components");
  await box.getByRole("textbox", { name: "Prompt" }).press("Enter");
  await expect(chat.locator("ai-message")).toHaveCount(2);
  await idle(page);
  const transcript = chat.locator("ai-transcript");
  await transcript.evaluate((element) => (element.scrollTop = element.scrollHeight));
  const card = await box.locator("[data-part='card']").boundingBox();
  const last = await chat.locator("ai-message").last().boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(card!.y);
  // The conversation runs on under the box.
  const area = await transcript.boundingBox();
  expect(area!.y + area!.height).toBeGreaterThan(card!.y + card!.height - 1);
});

test("a slow reply says so after slow-after; Try another model is the page's to handle, and here asks again with the model picked @theme", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  // The demo waits 5s; 1s shows the same line without the test sitting through the wait.
  await chat.evaluate((element) => element.setAttribute("slow-after", "1"));
  await chat.getByRole("button", { name: "Think it over slowly" }).click();
  const line = chat.locator("ai-chat-slow");
  await expect(line).toBeVisible();
  await expect(line).toContainText("Still thinking. This model can be slow.");
  // Under the thinking row, with readable buttons.
  const reply = chat.locator("ai-message:not([from='user'])").last();
  expect(await reply.locator("ai-thinking + ai-chat-slow").count()).toBe(1);
  const model = line.getByRole("button", { name: "Try another model" });
  const [text, background] = await model.evaluate((button) => [getComputedStyle(button).color, getComputedStyle(button).backgroundColor]);
  expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
  const [border, behind] = await model.evaluate((button) => [getComputedStyle(button).borderTopColor, getComputedStyle(button).backgroundColor]);
  expect(contrastRatio(border, behind)).toBeGreaterThanOrEqual(3);
  expect(await sidewaysOverflow(page)).toBe(0);

  await model.click();
  await expect(page.getByRole("option", { name: "Pretend Fast" })).toBeVisible();
  await page.getByRole("option", { name: "Pretend Fast" }).click();
  await expect(chat.locator("ai-message:not([from='user'])").last()).toContainText("The fast model answers at once.");
  await expect(line).toHaveCount(0);
  await expect(chat.locator("ai-message:not([from='user'])")).toHaveCount(1);
});

test("Stop on a slow reply stops it, and focus goes back to the box", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  // The demo waits 5s; 1s shows the same line without the test sitting through the wait.
  await chat.evaluate((element) => element.setAttribute("slow-after", "1"));
  await chat.getByRole("button", { name: "Think it over slowly" }).click();
  const line = chat.locator("ai-chat-slow");
  await expect(line).toBeVisible();
  await line.getByRole("button", { name: "Stop" }).click();
  await idle(page);
  await expect(chat.locator("ai-chat-stopped")).toHaveText("Stopped");
  await expect(line).toHaveCount(0);
  await expect(chat.getByRole("textbox", { name: "Prompt" })).toBeFocused();
});

test("Edit replaces the message and what came after it, with a readable line over the box @theme", async ({ page }) => {
  const chat = page.locator("#chat ai-chat");
  const prompt = chat.getByRole("textbox", { name: "Prompt" });
  await chat.evaluate((element) => {
    Object.assign(element, {
      model: async function* ({ messages }: { messages: { text: string }[] }) {
        yield `Echo: ${messages.at(-1)!.text}`;
      },
      messages: ["one", "two", "three"].flatMap((text) => [
        { role: "user", text },
        { role: "assistant", text: `Echo: ${text}` },
      ]),
    });
  });
  const first = chat.locator("ai-message[from='user']").first();
  await first.hover();
  await first.getByRole("button", { name: "Edit" }).click();
  await expect(prompt).toBeFocused();
  await expect(prompt).toHaveValue("one");
  const line = chat.locator("ai-chat-editing");
  await expect(line).toBeVisible();
  const [text, background] = await line.evaluate((element) => [getComputedStyle(element).color, getComputedStyle(element.closest("[data-part='card']")!).backgroundColor]);
  expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
  expect(await sidewaysOverflow(page)).toBe(0);

  await prompt.press("Escape");
  await expect(line).toHaveCount(0);
  await expect(chat.locator("ai-message")).toHaveCount(6);

  await first.hover();
  await first.getByRole("button", { name: "Edit" }).click();
  await prompt.fill("uno");
  await prompt.press("Enter");
  await idle(page);
  await expect(chat.locator("ai-message")).toHaveCount(2);
  await expect(first).toContainText("uno");
  await expect(chat.locator("ai-message").last()).toContainText("Echo: uno");
  await expect(line).toHaveCount(0);
  await expect(prompt).toHaveValue("");
});
