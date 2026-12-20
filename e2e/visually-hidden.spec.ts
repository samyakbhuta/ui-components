import { expect, test } from "./fixtures";

// Text for screen readers only is placed absolutely and clipped to nothing. Its containing block must
// be inside its component: otherwise it's placed against the page, outside any scrolling box around
// the component, and can make the page taller than the window (#155).

test.use({ viewport: { width: 1000, height: 700 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
  await page.waitForFunction(() => customElements.get("ai-chat") && customElements.get("ai-card-list"));
});

/** Replaces the page with an app that fills the window: a header and an `<ai-chat>` that scrolls inside it. */
const fillWindowWithChat = (page: import("@playwright/test").Page, rows: number) =>
  page.evaluate((rows) => {
    document.body.innerHTML = "";
    document.body.style.margin = "0";
    const app = document.createElement("div");
    app.style.cssText = "display: flex; flex-direction: column; height: 100vh;";
    const header = document.createElement("header");
    header.textContent = "App";
    const chat = document.createElement("ai-chat") as HTMLElement & { messages: unknown[] };
    chat.style.cssText = "flex: 1; min-height: 0;";
    app.append(header, chat);
    document.body.append(app);
    const tones = ["error", "warning", "good"];
    const items = Array.from({ length: rows }, (_, i) => ({
      value: `r${i}`,
      title: `Reminder ${i + 1}`,
      text: "Every day at 6:00 PM",
      status: i % 3 === 0 ? "Stopped" : "On",
      tone: tones[i % 3],
    }));
    chat.messages = [
      { id: "u1", role: "user", content: "What reminders do I have?", quotes: [{ text: "Water the plants" }] },
      {
        id: "a1",
        role: "assistant",
        content: "Here they are.",
        cards: [
          { type: "card", id: "failed", heading: "Morning news", status: "Stopped", tone: "error" },
          { type: "cards", id: "list", heading: "Your reminders", items },
        ],
      },
    ];
  }, rows);

test("a chat full of failed and warning cards keeps the page the window's height", async ({ page }) => {
  await fillWindowWithChat(page, 30);
  await expect(page.locator("[data-slot='card-list-item-tone']")).toHaveCount(30);
  // The transcript scrolls to the latest by itself; go to the top, where the stray words used to land lowest.
  await page.locator("ai-transcript").evaluate((transcript) => {
    for (const element of [transcript, ...transcript.querySelectorAll("*")]) element.scrollTop = 0;
  });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(700);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1000);
});

test("screen-reader-only text stays inside its component's box", async ({ page }) => {
  await fillWindowWithChat(page, 3);
  await expect(page.locator("[data-slot='card-list-item-tone']")).toHaveCount(3);
  const hidden = await page.evaluate(() => {
    const components = "ai-card, ai-card-list-item, ai-message, ai-composer";
    const found: { component: string; part: string; containedBy: string; inside: boolean }[] = [];
    for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
      const style = getComputedStyle(element);
      if (style.position !== "absolute" || !style.clipPath.includes("inset(50%)")) continue;
      const component = element.closest(components);
      if (!component || !element.offsetParent) continue;
      found.push({
        component: component.localName,
        part: element.dataset.slot ?? element.dataset.part ?? element.localName,
        containedBy: element.offsetParent.localName,
        inside: component.contains(element.offsetParent),
      });
    }
    return found;
  });
  // Each kind is there, so the check below covers it.
  for (const component of ["ai-card", "ai-card-list-item", "ai-message", "ai-composer"]) {
    expect(hidden.some((entry) => entry.component === component), component).toBe(true);
  }
  for (const entry of hidden) expect(entry, `${entry.component} ${entry.part}`).toMatchObject({ inside: true });
});
