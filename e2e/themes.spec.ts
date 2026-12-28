import { contrastRatio, expect, sidewaysOverflow, syntaxContrast, test } from "./fixtures";

// The theme preview page: each preset, in light and dark, styles the real chat and stays readable.

const themes = ["studio", "terminal", "paper", "comic"];
const modes = ["light", "dark"];

for (const theme of themes) {
  for (const mode of modes) {
    test(`${theme} in ${mode} mode is readable`, async ({ page }) => {
      await page.goto(`/themes.html?theme=${theme}&mode=${mode}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("button", { name: "Allow once" })).toBeVisible();

      const colours = await page.evaluate(() => {
        const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
        return {
          background: style("body").backgroundColor,
          text: style("ai-message[from='assistant'] [data-part='body']").color,
          muted: style(".tp-note").color,
          allow: style("ai-approval [data-part='allow'] button").backgroundColor,
          allowText: style("ai-approval [data-part='allow'] button").color,
          action: style("ai-message[from='assistant'] [data-part='actions'] [data-button]").color,
          actionsOpacity: style("ai-message[from='assistant'] [data-part='actions']").opacity,
        };
      });
      expect(contrastRatio(colours.text, colours.background)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(colours.muted, colours.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colours.allowText, colours.allow)).toBeGreaterThanOrEqual(4.5);
      // Copy, Retry and the ratings are readable at rest too, since a touch screen can't hover.
      expect(colours.actionsOpacity).toBe("1");
      expect(contrastRatio(colours.action, colours.background)).toBeGreaterThanOrEqual(4.5);
      expect((await syntaxContrast(page.locator("ai-chat"))).worst.ratio).toBeGreaterThanOrEqual(4.5);
    });
  }
}

test("the controls switch the preset and mode, and the address keeps them", async ({ page }) => {
  await page.goto("/themes.html");
  await page.getByRole("radio", { name: /Paper/ }).click();
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "paper");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await expect(page).toHaveURL(/theme=paper&mode=dark/);
});

test("allowing the edit runs it, and a new message streams a reply", async ({ page }) => {
  await page.goto("/themes.html");
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.locator("ai-message").last()).toContainText("Done.", { timeout: 10_000 });
  await page.waitForFunction(() => !(document.querySelector("ai-chat") as HTMLElement & { busy: boolean }).busy);
  await page.getByRole("textbox", { name: "Prompt" }).fill("And with container queries?");
  await page.getByRole("textbox", { name: "Prompt" }).press("Enter");
  await expect(page.locator("ai-message").last()).toContainText("every current browser", { timeout: 20_000 });
});

test("fits a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/themes.html");
  await expect(page.getByRole("button", { name: "Allow once" })).toBeVisible();
  expect(await sidewaysOverflow(page)).toBe(0);
});

// The site's theme picker, on the pages that show the chat.
const pages = [
  ["chat shell", "/experiments/chat-shell.html"],
  ["front page", "/"],
  ["components page", "/experiments/ai-composer.html"],
] as const;

for (const [name, path] of pages) {
  test(`the ${name} switches theme, and the choice carries to the next page`, async ({ page }) => {
    // The front page asks jsDelivr for the newest version.
    await page.route("https://data.jsdelivr.com/**", (route) => route.fulfill({ json: { version: "0.1.0-beta.9" } }));
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-site-theme");
    await page.getByRole("combobox", { name: "Theme" }).first().click();
    await page.getByRole("option", { name: "Terminal" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-site-theme", "terminal");
    const font = await page.locator("ai-composer").first().evaluate((element) => getComputedStyle(element).fontFamily);
    expect(font).toContain("JetBrains Mono");

    await page.goto(pages.find(([other]) => other !== name)![1]);
    await expect(page.locator("html")).toHaveAttribute("data-site-theme", "terminal");
    await page.getByRole("combobox", { name: "Theme" }).first().click();
    await page.getByRole("option", { name: "Classic" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-site-theme");
  });
}

test("?theme= opens a page in that theme", async ({ page }) => {
  await page.goto("/experiments/chat-shell.html?theme=paper");
  await expect(page.locator("html")).toHaveAttribute("data-site-theme", "paper");
  await expect(page.getByRole("combobox", { name: "Theme" })).toContainText("Paper");
});

test("the page opens in the device's colour scheme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/themes.html");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "system");
  await expect(page.getByRole("radio", { name: "Device" })).toBeChecked();
  expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toContain("dark");
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(contrastRatio(background, "rgb(0, 0, 0)")).toBeLessThan(3);
});
