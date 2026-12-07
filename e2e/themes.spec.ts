import { contrastRatio, expect, sidewaysOverflow, syntaxContrast, test } from "./fixtures";

// The theme preview page: each preset, in light and dark, styles the real chat and stays readable.

const themes = ["studio", "terminal", "paper"];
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
        };
      });
      expect(contrastRatio(colours.text, colours.background)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(colours.muted, colours.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colours.allowText, colours.allow)).toBeGreaterThanOrEqual(4.5);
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
