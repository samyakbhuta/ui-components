import type { Page } from "@playwright/test";
import { contrastRatio, expect, test } from "./fixtures";

type Panel = HTMLElement & { page: { id: string; title: string; html?: string; trustedSrc?: string } };

const demo = (page: Page) => page.locator("#artifact");
const panel = (page: Page) => demo(page).locator("ai-artifact");
const inside = (page: Page) => demo(page).frameLocator("ai-artifact iframe");
const openFromChat = (page: Page) => demo(page).locator("ai-chat").getByRole("button", { name: /^Open/ });
const history = (page: Page) => page.evaluate(() => ({ length: window.history.length, state: window.history.state as unknown }));

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/ai-composer.html");
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the page opens beside the chat, which stays usable, and leaves the history alone", async ({ page }) => {
    const before = await history(page);
    await openFromChat(page).click();
    await expect(panel(page).getByRole("heading", { name: "Tip calculator" })).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Close" })).toBeFocused();
    await expect(panel(page).getByRole("button", { name: "Back to chat" })).toBeHidden();

    // The page's own script runs.
    await inside(page).getByLabel("People").fill("2");
    await expect(inside(page).locator("output")).toHaveText("Each pays ₹690.00");

    const chat = (await demo(page).locator("ai-chat").boundingBox())!;
    const box = (await panel(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(chat.x + chat.width - 1);
    expect(Math.round(box.y)).toBe(Math.round(chat.y));
    const prompt = demo(page).locator("ai-chat").getByRole("textbox", { name: "Prompt" });
    await prompt.fill("Make it blue");
    await expect(prompt).toHaveValue("Make it blue");

    await panel(page).getByRole("button", { name: "Close" }).click();
    await expect(panel(page)).toBeHidden();
    expect(await history(page)).toEqual(before);
  });

  test("sharing asks first, then the panel and the card say it's shared", async ({ page }) => {
    await openFromChat(page).click();
    await panel(page).getByRole("button", { name: "Share…" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Share “Tip calculator”?" });
    await expect(dialog.getByRole("listitem")).toHaveCount(3);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Get a link" }).click();
    await expect(dialog).toBeHidden();
    await expect(panel(page)).toContainText("Anyone with the link can open it. Shared. Send the link to anyone you like.");
    await expect(panel(page).getByRole("button", { name: "Copy link" })).toBeFocused();
    await expect(demo(page).locator("ai-card [data-slot='card-status']")).toHaveText("Shared");

    await panel(page).getByRole("button", { name: "Stop sharing" }).click();
    await expect(panel(page).getByRole("button", { name: "Share…" })).toBeFocused();
  });

  test("an earlier version opens in a new frame, and Use this version makes it the newest", async ({ page }) => {
    await openFromChat(page).click();
    await expect(inside(page).getByRole("heading")).toHaveText("Split the bill");
    const before = await history(page);
    await panel(page).getByRole("button", { name: "Version 2" }).click();
    await page.getByRole("menuitemradio", { name: /^Version 1/ }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(inside(page).getByRole("heading")).toHaveText("Tip calculator");
    await expect(panel(page)).toContainText("This is version 1, from before.");
    expect(await history(page)).toEqual(before);

    await panel(page).getByRole("button", { name: "Use this version" }).click();
    await expect(panel(page).getByRole("button", { name: "Version 3" })).toBeVisible();
    await expect(panel(page).locator("[data-slot='artifact-said']")).toHaveText("Brought back. It's now version 3.");
  });

  test("the list opens a page and marks it", async ({ page }) => {
    const list = demo(page).getByRole("navigation", { name: "Your pages" });
    const row = list.getByRole("button", { name: "Open Packing list for Goa" });
    await row.click();
    await expect(panel(page).getByRole("heading", { name: "Packing list for Goa" })).toBeVisible();
    await expect(row).toHaveAttribute("aria-current", "true");
    await panel(page).getByRole("button", { name: "Close" }).click();
    await expect(row).not.toHaveAttribute("aria-current");
    await expect(row).toBeFocused();
  });

  test("a page is renamed and deleted from the list with the keyboard", async ({ page }) => {
    const list = demo(page).getByRole("navigation", { name: "Your pages" });
    await list.getByRole("button", { name: "Open Tip calculator" }).click();
    await expect(panel(page).getByRole("heading", { name: "Tip calculator" })).toBeVisible();

    await list.getByRole("button", { name: "Open Tip calculator" }).focus();
    await page.keyboard.press("Tab");
    await expect(list.getByRole("button", { name: "Options for Tip calculator" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(list.getByRole("textbox", { name: "Page name" })).toBeFocused();
    await page.keyboard.type("Dinner bill");
    await page.keyboard.press("Enter");
    await expect(list.getByRole("button", { name: "Open Dinner bill" })).toBeFocused();
    await expect(panel(page).getByRole("heading", { name: "Dinner bill" })).toBeVisible();

    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Delete “Dinner bill”?" });
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(list.getByRole("button", { name: /^Open/ })).toHaveCount(1);
    await expect(list.getByRole("button", { name: "Open Packing list for Goa" })).toBeFocused();
    await expect(panel(page)).toBeHidden();
  });

  test("clicking elsewhere saves a new name and leaves focus where the person clicked", async ({ page }) => {
    const list = demo(page).getByRole("navigation", { name: "Your pages" });
    await list.getByRole("button", { name: "Open Packing list for Goa" }).hover();
    await list.getByRole("button", { name: "Options for Packing list for Goa" }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await expect(list.getByRole("textbox", { name: "Page name" })).toBeFocused();
    await page.keyboard.type("Goa");
    const prompt = demo(page).locator("ai-chat").getByRole("textbox", { name: "Prompt" });
    await prompt.click();
    await expect(list.getByRole("button", { name: "Open Goa" })).toBeVisible();
    await expect(prompt).toBeFocused();
  });

  test("the list's times and menu are readable @theme", async ({ page }) => {
    const list = demo(page).locator("ai-artifact-list");
    for (const theme of ["studio", "terminal", "paper", "comic", "default"]) {
      await page.goto(`/experiments/ai-composer.html?theme=${theme}`);
      await list.evaluate((element) => element.setAttribute("selected", "tip"));
      await expect(list.locator("[data-current]")).toHaveCount(1);
      const row = await list.locator("[data-current]").evaluate((item) => ({
        time: getComputedStyle(item.querySelector("[data-slot='artifact-list-time']")!).color,
        background: getComputedStyle(item).backgroundColor,
      }));
      expect(contrastRatio(row.time, row.background), `time on the open page in ${theme}`).toBeGreaterThanOrEqual(4.5);
    }
    await list.getByRole("button", { name: "Options for Tip calculator" }).click();
    const remove = page.getByRole("menuitem", { name: "Delete" });
    await remove.hover();
    await expect(remove).toHaveAttribute("data-highlighted", "");
    const item = await remove.evaluate((element) => ({ text: getComputedStyle(element).color, background: getComputedStyle(element).backgroundColor }));
    expect(contrastRatio(item.text, item.background), "Delete").toBeGreaterThanOrEqual(4.5);
    await remove.click();
    const confirm = page.getByRole("button", { name: "Delete forever" });
    await expect(confirm).toBeVisible();
    const button = await confirm.evaluate((element) => ({ text: getComputedStyle(element).color, background: getComputedStyle(element).backgroundColor }));
    expect(contrastRatio(button.text, button.background), "Delete forever").toBeGreaterThanOrEqual(4.5);
  });

  test("the Share dialog's points and warning are readable in every theme @theme", async ({ page }) => {
    for (const theme of ["studio", "terminal", "paper", "comic", "default"]) {
      await page.goto(`/experiments/ai-composer.html?theme=${theme}`);
      await openFromChat(page).click();
      await panel(page).getByRole("button", { name: "Share…" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      const pairs = await dialog.evaluate((element) => {
        // A mixed colour comes back as oklab or color(srgb): painting it gives plain numbers.
        const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        const plain = (colour: string) => {
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          return `rgb(${[...context.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`;
        };
        const style = (slot: string, inner = "") => getComputedStyle(element.querySelector(`[data-slot='artifact-share-${slot}']${inner}`)!);
        const surface = getComputedStyle(element).backgroundColor;
        const warning = style("warning").backgroundColor;
        return Object.entries({
          label: [style("point-label").color, surface, 4.5],
          detail: [style("point-detail").color, surface, 4.5],
          note: [style("note").color, surface, 4.5],
          warning: [style("warning").color, warning, 4.5],
          "warning icon": [style("warning", " svg").color, warning, 3],
          "point icon": [style("point-icon").color, style("point-icon").backgroundColor, 3],
        } as Record<string, [string, string, number]>).map(([name, [text, background, least]]) => ({ name, text: plain(text), background: plain(background), least }));
      });
      for (const { name, text, background, least } of pairs) expect(contrastRatio(text, background), `${name} in ${theme}`).toBeGreaterThanOrEqual(least);
    }
  });

  test("a page can't reach the app or another site, whatever comes first in its HTML", async ({ page, pageErrors }) => {
    const requests: string[] = [];
    await page.route("https://elsewhere.example/**", (route) => {
      requests.push(route.request().url());
      return route.fulfill({ body: "" });
    });
    await openFromChat(page).click();
    await expect(inside(page).getByRole("heading")).toBeVisible();
    const tried = await panel(page).evaluate(async (element) => {
      localStorage.setItem("secret", "yes");
      const said = new Promise<Record<string, string>>((resolve) => {
        addEventListener("message", (event) => event.data?.tried && resolve(event.data.tried), { once: true });
      });
      // Browsers end this comment at `<!-->`, so what follows it runs before the doctype.
      const early = `<!--><script>new Image().src = "https://elsewhere.example/early"</script>--><!doctype html>`;
      const script = `
        const tried = {};
        const attempt = (name, work) => { try { tried[name] = "reached " + work() } catch (error) { tried[name] = error.name } };
        attempt("parent", () => parent.document.title);
        attempt("storage", () => localStorage.getItem("secret"));
        attempt("cookies", () => document.cookie);
        new Image().src = "https://elsewhere.example/image";
        fetch("https://elsewhere.example/fetch").then(() => "reached", (error) => error.name).then((result) => {
          tried.fetch = result;
          tried.origin = origin;
          parent.postMessage({ tried }, "*");
        });`;
      (element as Panel).page = { id: "hostile", title: "Hostile", html: `${early}<img src="https://elsewhere.example/tag"><script>${script}</script>` };
      return said;
    });
    expect(tried).toEqual({ parent: "SecurityError", storage: "SecurityError", cookies: "SecurityError", fetch: "TypeError", origin: "null" });
    expect(requests).toEqual([]);
    // The browser logs each load the policy stops, and fetch() twice.
    await expect.poll(() => pageErrors.length).toBe(5);
    expect(pageErrors.filter((error) => !error.includes("Content Security Policy"))).toEqual([]);
    pageErrors.length = 0;
  });

  test("the app's own page keeps the sign-in, and the page it holds stays locked", async ({ page }) => {
    // The app's page, which says what it can reach, and what the AI's page inside it can.
    const held = `<script>
      let storage;
      try { storage = localStorage.getItem("secret") } catch (error) { storage = error.name }
      parent.postMessage({ storage, origin }, "*");
    </script>`;
    const own = `<!doctype html><p id="own"></p><p id="held"></p>
      <script>
        own.textContent = [origin, localStorage.getItem("secret"), document.cookie].join(" ");
        onmessage = ({ data }) => (document.querySelector("#held").textContent = [data.origin, data.storage].join(" "));
      </script>
      <iframe sandbox="allow-scripts" srcdoc="${held.replaceAll('"', "&quot;")}"></iframe>`;
    await page.route("**/own-page", (route) => route.fulfill({ contentType: "text/html", body: own }));
    await openFromChat(page).click();
    await expect(inside(page).getByRole("heading")).toBeVisible();
    await panel(page).evaluate((element) => {
      localStorage.setItem("secret", "yes");
      document.cookie = "signed-in=yes; path=/";
      (element as Panel).page = { id: "own", title: "Walk tracker", trustedSrc: "/own-page" };
    });
    await expect(inside(page).locator("#own")).toHaveText(`${new URL(page.url()).origin} yes signed-in=yes`);
    await expect(inside(page).locator("#held")).toHaveText("null SecurityError");
    await expect(panel(page).getByRole("button", { name: "Share…" })).toBeHidden();
  });

  test("its words are readable, and the page stays white @theme", async ({ page }) => {
    await openFromChat(page).click();
    await expect(inside(page).getByRole("heading")).toBeVisible();
    await panel(page).getByRole("button", { name: "Version 2" }).click();
    await page.getByRole("menuitemradio", { name: /^Version 1/ }).click();
    await expect(panel(page)).toContainText("This is version 1");
    const colours = await panel(page).evaluate((element) => {
      const style = (selector: string) => getComputedStyle(element.querySelector(selector)!);
      return {
        panel: getComputedStyle(element).backgroundColor,
        title: style("[data-slot='artifact-title']").color,
        note: style("[data-slot='artifact-note']").color,
        earlier: style("[data-slot='artifact-earlier-text']").color,
        earlierBackground: style("[data-slot='artifact-earlier']").backgroundColor,
        frame: style("iframe").backgroundColor,
        heading: getComputedStyle(element.closest("section")!.querySelector("[data-slot='artifact-list-heading']")!).color,
        page: getComputedStyle(document.body).backgroundColor,
      };
    });
    expect(contrastRatio(colours.title, colours.panel), "title").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.note, colours.panel), "status line").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.earlier, colours.earlierBackground), "earlier version").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.heading, colours.page), "list heading").toBeGreaterThanOrEqual(4.5);
    expect(colours.frame).toBe("rgb(255, 255, 255)");

    await panel(page).getByRole("button", { name: "Share…" }).click();
    const confirm = page.getByRole("button", { name: "Get a link" });
    await expect(confirm).toBeVisible();
    const button = await confirm.evaluate((element) => ({ text: getComputedStyle(element).color, background: getComputedStyle(element).backgroundColor }));
    expect(contrastRatio(button.text, button.background), "Get a link").toBeGreaterThanOrEqual(4.5);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a page's options open as a sheet, with everything big enough to tap", async ({ page }) => {
    const list = demo(page).getByRole("navigation", { name: "Your pages" });
    const options = list.getByRole("button", { name: "Options for Packing list for Goa" });
    const size = async (locator: typeof options) => {
      const { width, height } = (await locator.boundingBox())!;
      return Math.min(width, height);
    };
    expect(await size(options)).toBeGreaterThanOrEqual(44);
    expect(await size(list.getByRole("button", { name: "Open Packing list for Goa" }))).toBeGreaterThanOrEqual(44);
    await options.tap();
    const sheet = list.locator("[data-slot='menu-content'][data-presentation='sheet']");
    await expect(sheet).toBeVisible();
    expect(await size(page.getByRole("menuitem", { name: "Rename" }))).toBeGreaterThanOrEqual(44);
    await page.getByRole("menuitem", { name: "Rename" }).tap();
    const field = list.getByRole("textbox", { name: "Page name" });
    await expect(field).toBeFocused();
    await field.fill("Goa");
    await field.press("Enter");
    await expect(list.getByRole("button", { name: "Open Goa" })).toBeFocused();

    await list.getByRole("button", { name: "Options for Goa" }).tap();
    await page.getByRole("menuitem", { name: "Delete" }).tap();
    await page.getByRole("alertdialog", { name: "Delete “Goa”?" }).getByRole("button", { name: "Delete forever" }).tap();
    await expect(list.getByRole("button", { name: /^Open/ })).toHaveCount(1);
  });

  test("the panel covers everything, and the browser's Back closes it without an extra step", async ({ page }) => {
    const before = await history(page);
    await openFromChat(page).click();
    const back = panel(page).getByRole("button", { name: "Back to chat" });
    await expect(back).toBeFocused();
    await expect(panel(page).getByRole("button", { name: "Close" })).toBeHidden();
    expect(await panel(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    // Behind it, nothing can be reached.
    expect(await demo(page).locator("ai-chat").evaluate((chat) => (chat as HTMLElement).inert)).toBe(true);
    expect((await history(page)).length).toBe(before.length + 1);

    await page.evaluate(() => window.history.back());
    await expect(panel(page)).toBeHidden();
    await expect(openFromChat(page)).toBeFocused();
    expect((await history(page)).state).toEqual(before.state);
    expect(await demo(page).locator("ai-chat").evaluate((chat) => (chat as HTMLElement).inert)).toBe(false);
  });

  for (const way of ["Back to chat", "Escape"]) {
    test(`${way} closes it and takes its step off the history`, async ({ page }) => {
      const before = await history(page);
      await openFromChat(page).click();
      const back = panel(page).getByRole("button", { name: "Back to chat" });
      await expect(back).toBeFocused();
      if (way === "Escape") await page.keyboard.press("Escape");
      else await back.click();
      await expect(panel(page)).toBeHidden();
      await expect.poll(async () => (await history(page)).state).toEqual(before.state);
      // Opening it again right after works the same.
      await openFromChat(page).click();
      await expect(back).toBeFocused();
    });
  }

  test("a link inside the page doesn't leave steps behind", async ({ page }) => {
    const before = await history(page);
    await openFromChat(page).click();
    await expect(inside(page).getByRole("heading")).toBeVisible();
    await panel(page).evaluate((element) => {
      (element as Panel).page = { id: "links", title: "Links", html: `<a href="#one">One</a> <a href="#two">Two</a><h1 id="one">Links</h1><p id="two">Two` };
    });
    await inside(page).getByRole("link", { name: "One" }).click();
    await inside(page).getByRole("link", { name: "Two" }).click();
    await expect(inside(page).getByRole("heading", { name: "Links" })).toBeVisible();
    await panel(page).getByRole("button", { name: "Back to chat" }).click();
    await expect(panel(page)).toBeHidden();
    await expect.poll(async () => (await history(page)).state).toEqual(before.state);
    expect(page.url()).toContain("/experiments/ai-composer.html");
  });

  test("Escape closes the Share dialog and the version sheet before the panel", async ({ page }) => {
    await openFromChat(page).click();
    await panel(page).getByRole("button", { name: "Share…" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole("button", { name: "Version 2" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(panel(page)).toBeVisible();
  });

  test("a wider window turns it back into a column", async ({ page }) => {
    const before = await history(page);
    await openFromChat(page).click();
    await expect(panel(page)).toHaveAttribute("data-covers", "");
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(panel(page)).not.toHaveAttribute("data-covers");
    await expect(panel(page).getByRole("button", { name: "Close" })).toBeVisible();
    expect(await demo(page).locator("ai-chat").evaluate((chat) => (chat as HTMLElement).inert)).toBe(false);
    await panel(page).getByRole("button", { name: "Close" }).click();
    await expect(panel(page)).toBeHidden();
    await expect.poll(async () => (await history(page)).state).toEqual(before.state);
  });

  test("every button takes a finger, and nothing is wider than the screen", async ({ page }) => {
    await openFromChat(page).click();
    await expect(panel(page).getByRole("button", { name: "Share…" })).toBeVisible();
    const small = await panel(page).evaluate((element) =>
      [...element.querySelectorAll<HTMLElement>("button, a")]
        .filter((button) => button.checkVisibility())
        .map((button) => ({ label: button.textContent, box: button.getBoundingClientRect() }))
        .filter(({ box }) => box.width < 44 || box.height < 44 || box.right > innerWidth)
        .map(({ label }) => label),
    );
    expect(small).toEqual([]);
  });
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test("the Share dialog fits, its text stays beside the icons, and long text scrolls behind the buttons", async ({ page }) => {
    await openFromChat(page).click();
    await panel(page).getByRole("button", { name: "Share…" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    const cramped = await dialog.evaluate((element) =>
      [...element.querySelectorAll("[data-slot='artifact-share-point']")].filter((point) => {
        const right = point.querySelector("[data-slot='artifact-share-point-icon']")!.getBoundingClientRect().right;
        return [...point.querySelectorAll("[data-slot$='-label'], [data-slot$='-detail']")].some((text) => text.getBoundingClientRect().left <= right);
      }),
    );
    expect(cramped).toHaveLength(0);

    await panel(page).evaluate((element) => {
      const { page } = element as Panel;
      const points = Array.from({ length: 12 }, (_, index) => ({ icon: "link", label: `Point ${index + 1}`, detail: "Averyveryveryveryveryveryverylongwordthatcannotfit" }));
      Object.assign(element, { page: { ...page, shareInfo: { points, note: "The end." } } });
    });
    await expect(dialog.getByRole("listitem")).toHaveCount(12);
    await expect(dialog.getByText("Point 1", { exact: true })).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Get a link" })).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    // The keyboard scrolls it from the buttons.
    await dialog.getByRole("button", { name: "Cancel" }).focus();
    await page.keyboard.press("End");
    await expect(dialog.getByText("The end.")).toBeInViewport({ ratio: 1 });
    const [note, cancel] = await Promise.all([dialog.getByText("The end.").boundingBox(), dialog.getByRole("button", { name: "Cancel" }).boundingBox()]);
    expect(note!.y + note!.height).toBeLessThanOrEqual(cancel!.y);
    await expect(dialog.getByRole("button", { name: "Get a link" })).toBeInViewport({ ratio: 1 });
  });
});
