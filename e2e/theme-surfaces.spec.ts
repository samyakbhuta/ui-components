import { expect, test } from "./fixtures";

// Menus, dialogs and fields sit on the theme's surface, not the browser's plain white or black.

type Page = import("@playwright/test").Page;

/** Replaces the page with these elements, and gives each its data. */
async function show(page: Page, theme: string, html: string, data: Record<string, Record<string, unknown>> = {}) {
  await page.goto(`/experiments/ai-composer.html?theme=${theme}`);
  await page.waitForFunction(() => customElements.get("ai-artifact-list") && customElements.get("ai-chat-list"));
  await page.evaluate(
    ([html, data]) => {
      document.body.innerHTML = html;
      for (const [selector, props] of Object.entries(data)) Object.assign(document.querySelector(selector)!, props);
    },
    [html, data] as const,
  );
}

/** What a part should be painted: a token's value, or the browser's colour where there's no theme. */
const token = (page: Page, value: string) =>
  page.evaluate((value) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.background = value;
    const { backgroundColor } = getComputedStyle(probe);
    probe.remove();
    return backgroundColor;
  }, value);

const surface = "var(--ui-surface, var(--ui-background, Canvas))";
// A text field with no theme is the browser's Field, which in dark isn't its Canvas.
const field = "var(--ui-surface, var(--ui-background, Field))";
const day = Date.UTC(2026, 11, 20);

for (const theme of ["default", "studio", "terminal", "paper", "comic"]) {
  test(`questions, approvals, plans and notices sit on ${theme}'s surface @theme`, async ({ page }) => {
    await show(
      page,
      theme,
      `<ai-question question="Which city?" other></ai-question>
       <ai-approval name="run" label="Run a command" reason></ai-approval>
       <ai-plan heading="A plan"></ai-plan>
       <ai-notice heading="Out of credit"></ai-notice>`,
      {
        "ai-question": { options: ["Paris", "Rome"] },
        "ai-plan": { plan: "Run this:\n\n```sh\nnpm test\n```" },
        "ai-notice": { actions: [{ value: "why", label: "Why?" }] },
      },
    );
    await page.locator("ai-plan [data-part='toggle']").click();
    await page.locator("ai-plan").getByRole("button", { name: /Revise/ }).click();
    await page.locator("ai-question ui-radio").last().click();

    const colour = await token(page, surface);
    for (const part of [
      "ai-question ui-radio:not([data-checked])",
      "ai-question [data-part='other-input'] input",
      "ai-approval [data-part='reason'] input",
      "ai-plan [data-part='feedback'] input",
      "ai-notice [data-part='action'] button",
    ]) {
      await expect(page.locator(part).first(), part).toHaveCSS("background-color", colour);
    }
    await expect(page.locator("ai-plan pre")).toHaveCSS("background-color", await token(page, "var(--ui-background, Canvas)"));
  });

  for (const [list, data, menu, dialog] of [
    ["ai-chat-list", { chats: [{ id: "a", title: "Trip to Kutch", updatedAt: day }] }, "[data-part='popup']", "[data-part='dialog']"],
    [
      "ai-artifact-list",
      { pages: [{ id: "a", title: "Trip to Kutch", updatedAt: day }] },
      "[data-slot='menu-content']",
      "[data-slot='alert-dialog-content']",
    ],
  ] as const) {
    test(`<${list}>'s menu, rename field and dialog sit on ${theme}'s surface @theme`, async ({ page }) => {
      await show(page, theme, `<${list} actions="rename delete"></${list}>`, { [list]: data });
      const colour = await token(page, surface);
      const options = page.locator(list).getByRole("button", { name: /options/i });
      await page.locator(list).getByText("Trip to Kutch").first().hover();
      await options.click();
      await expect(page.locator(`${list} ${menu}`)).toHaveCSS("background-color", colour);
      await page.getByRole("menuitem", { name: /Rename/ }).click();
      await expect(page.locator(`${list} input`)).toHaveCSS("background-color", await token(page, field));
      await page.locator(`${list} input`).press("Escape");
      await page.locator(list).getByText("Trip to Kutch").first().hover();
      await options.click();
      await page.getByRole("menuitem", { name: /Delete/ }).click();
      await expect(page.locator(`${list} ${dialog}`)).toHaveCSS("background-color", colour);
    });
  }

  test(`the Model menu and its search field sit on ${theme}'s surface @theme`, async ({ page }) => {
    await show(page, theme, "<ai-composer></ai-composer>", {
      "ai-composer": { models: Array.from({ length: 12 }, (_, at) => ({ value: `m${at}`, label: `Model ${at}` })) },
    });
    await page.locator("ai-composer [data-part='model-trigger']").click();
    const colour = await token(page, surface);
    const popup = page.locator("ai-composer [data-part='popup']:visible");
    await expect(popup).toHaveCSS("background-color", colour);
    await expect(popup.locator("[data-slot='select-input']")).toHaveCSS("background-color", colour);
  });
}
