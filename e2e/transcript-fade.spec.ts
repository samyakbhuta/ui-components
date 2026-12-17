import { expect, test } from "./fixtures";

// Issue #140: a line scrolled half out of the top of the conversation fades instead of being cut.
test.use({ viewport: { width: 1024, height: 800 } });

test("the conversation's top edge fades only once there's something above @theme", async ({ page }) => {
  await page.route("https://data.jsdelivr.com/**", (route) => route.fulfill({ json: { version: "0.1.0-beta.9" } }));
  await page.goto("/?theme=paper");
  const transcript = page.locator("ai-chat.home-chat ai-transcript");
  await page.locator("ai-chat.home-chat").evaluate((chat: HTMLElement & { messages: unknown }) => {
    const section = (n: number) => `## Section ${n}\n\n${"A paragraph long enough to wrap onto a second line in the reply column. ".repeat(3)}`;
    chat.messages = [
      { role: "user", text: "Plan a trip." },
      { role: "assistant", text: [1, 2, 3, 4, 5].map(section).join("\n\n") },
    ];
  });
  const mask = () => transcript.evaluate((el) => getComputedStyle(el).maskImage);

  await transcript.evaluate((el) => el.scrollTo({ top: 0 }));
  await expect(transcript).toHaveAttribute("data-at-y-start", "");
  expect(await mask()).toBe("none");

  await transcript.evaluate((el) => el.scrollTo({ top: 200 }));
  await expect(transcript).not.toHaveAttribute("data-at-y-start");
  expect(await mask()).toContain("linear-gradient");

});
