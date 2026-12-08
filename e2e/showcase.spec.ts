import { expect, test } from "./fixtures";

test("the showcase links to each experiment", async ({ page }) => {
  await page.goto("/showcase.html");
  await page.getByRole("link", { name: "AI chat app shell" }).click();
  await expect(page).toHaveURL(/\/experiments\/chat-shell\.html$/);
  await expect(page.getByRole("textbox", { name: "Prompt" })).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: /docs and playground/ }).click();
  await expect(page).toHaveURL(/\/experiments\/ai-composer\.html$/);
  await expect(page.getByRole("heading", { name: "AI chat components" })).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: "Search field" }).click();
  await expect(page).toHaveURL(/\/experiments\/search-field\.html$/);
});

test("the chat demo and the components page link back to the front page", async ({ page }) => {
  // The front page asks jsDelivr for the newest version; answer for it, so the test needs no network.
  await page.route("https://data.jsdelivr.com/**", (route) => route.fulfill({ json: { version: "0.1.0-beta.9" } }));
  for (const path of ["/experiments/chat-shell.html", "/experiments/ai-composer.html"]) {
    await page.goto(path);
    await page.getByRole("link", { name: "← Home" }).first().click();
    await expect(page).toHaveURL(/\/$/);
  }
});

test("on a phone, the components page's list of examples opens, jumps and closes", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/experiments/ai-composer.html");
  const nav = page.getByRole("navigation", { name: "Examples" });
  await expect(nav.getByRole("link", { name: "<ai-plan>" })).toBeHidden();
  await nav.getByText("Jump to an example").click();
  await nav.getByRole("link", { name: "<ai-plan>" }).click();
  await expect(page).toHaveURL(/#plan$/);
  await expect(nav.getByRole("link", { name: "<ai-plan>" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "<ai-plan>", level: 2 })).toBeInViewport();
});

test("on a wide screen, the components page's sidebar marks the example in view", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/experiments/ai-composer.html#notice");
  const nav = page.getByRole("navigation", { name: "Examples" });
  await expect(nav.getByRole("link", { name: "<ai-notice>" })).toHaveAttribute("aria-current", "true");
});
