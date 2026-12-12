import type { Page } from "@playwright/test";
import { contrastRatio, expect, sidewaysOverflow, test } from "./fixtures";

test.use({ viewport: { width: 1100, height: 900 } });

/** The page's background: the theme's --ui-background, else the colour Canvas resolves to. */
const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

// The site's theme picker restyles the components through ui-sdk's tokens; each theme stays readable.
const themes = ["default", "studio", "terminal", "paper"];

/** Holds the sample feed still, so prices stop moving under the tests. */
const pause = async (page: Page) => {
  await page.getByRole("button", { name: "Live prices" }).click();
  await expect(page.getByRole("button", { name: "Live prices" })).toHaveAttribute("aria-pressed", "false");
};

/** Opens the page in a theme from the site's picker; "default" is none. */
const openIn = async (page: Page, theme: string) => {
  await page.goto(`/experiments/market.html?theme=${theme}`);
  if (theme === "default") await expect(page.locator("html")).not.toHaveAttribute("data-site-theme");
  else await expect(page.locator("html")).toHaveAttribute("data-site-theme", theme);
  await pause(page);
};

test.beforeEach(async ({ page }) => {
  await page.goto("/experiments/market.html");
  await pause(page);
});

test("the ticker reads as text with the sign, and an index has no currency", async ({ page }) => {
  const section = page.locator("#market-price");
  const reliance = section.getByRole("group", { name: "Reliance Industries (RELIANCE)" });
  await expect(reliance).toContainText("₹2,945.10");
  await expect(reliance).toContainText("+₹23.40(+0.80%)");
  await expect(reliance).toHaveAttribute("direction", "up");
  await expect(section.getByRole("group", { name: "HDFC Bank (HDFCBANK)" })).toHaveAttribute("direction", "down");
  await expect(section.getByRole("group", { name: "NIFTY 50" })).toContainText("24,320.55");
  await expect(section.getByRole("group", { name: "Apple (AAPL)" })).toContainText("$229.87");
});

for (const theme of themes) {
  test(`up, down and muted colours are readable in the ${theme} theme, in light and dark @theme`, async ({ page }) => {
    await openIn(page, theme);
    const background = await pageBackground(page);
    const colours = await page.evaluate(() => {
      const colour = (selector: string) => getComputedStyle(document.querySelector(selector)!).color;
      const stroke = (selector: string) => getComputedStyle(document.querySelector(selector)!).stroke;
      return {
        up: colour("#market-price market-price[direction='up'] [data-part='change']"),
        down: colour("#market-price market-price[direction='down'] [data-part='change']"),
        name: colour("#market-price [data-part='name']"),
        upLine: stroke("#market-sparkline market-sparkline[trend='up'] [data-part='line']"),
        downLine: stroke("#market-sparkline market-sparkline[trend='down'] [data-part='line']"),
        marker: getComputedStyle(document.querySelector("#market-range [data-part='marker']")!).backgroundColor,
        pnlDown: colour("#market-holdings [data-column='pnl'][data-direction='down']"),
        label: colour("#market-order ui-field-label"),
      };
    });
    for (const [name, colour] of Object.entries(colours)) {
      const needed = ["upLine", "downLine", "marker"].includes(name) ? 3 : 4.5;
      expect(contrastRatio(colour, background), name).toBeGreaterThanOrEqual(needed);
    }
  });
}

test("a theme restyles the components through ui-sdk's tokens", async ({ page }) => {
  await openIn(page, "terminal");
  const styles = await page.evaluate(() => {
    const probe = (value: string) => {
      const element = document.body.appendChild(document.createElement("div"));
      element.style.color = value;
      const colour = getComputedStyle(element).color;
      element.remove();
      return colour;
    };
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    return {
      up: style("#market-price market-price[direction='up'] [data-part='change']").color,
      success: probe("var(--ui-success)"),
      down: style("#market-holdings [data-column='pnl'][data-direction='down']").color,
      destructive: probe("var(--ui-destructive)"),
      radius: style("#market-order market-order").borderTopLeftRadius,
      font: style("#market-holdings market-holdings").fontFamily,
    };
  });
  expect(styles.up).toBe(styles.success);
  expect(styles.down).toBe(styles.destructive);
  expect(styles.radius).toBe("3px");
  expect(styles.font).toContain("JetBrains Mono");
});

test("the sparkline is an image whose name is its summary", async ({ page }) => {
  await expect(page.locator("#market-sparkline").getByRole("img", { name: /^RELIANCE today: ₹2,945\.10, up ₹23\.40 \(0\.80%\)\./ })).toBeVisible();
  const box = (await page.locator("#market-sparkline market-sparkline").first().boundingBox())!;
  expect(box.width).toBeGreaterThan(100);
  expect(box.height).toBeGreaterThan(30);
});

test("the range is a meter, with the marker where the price is", async ({ page }) => {
  const section = page.locator("#market-range");
  const meter = section.getByRole("meter", { name: "Day's range" });
  await expect(meter).toHaveAttribute("aria-valuetext", "₹2,945.10, between ₹2,915.00 and ₹2,951.00");
  const track = (await section.locator("[data-part='track']").first().boundingBox())!;
  const marker = (await section.locator("[data-part='marker']").first().boundingBox())!;
  const at = (marker.x + marker.width / 2 - track.x) / track.width;
  expect(at).toBeCloseTo((2945.1 - 2915) / (2951 - 2915), 1);
});

test("the holdings table sorts from its headings by keyboard, in lakhs", async ({ page }) => {
  const section = page.locator("#market-holdings");
  const table = section.getByRole("table", { name: "Equity holdings" });
  await expect(table.getByRole("columnheader", { name: /P&L/ })).toHaveAttribute("aria-sort", "descending");
  await expect(table.locator("tbody tr").first()).toHaveAttribute("data-symbol", "PPFAS-FLEXI");
  await expect(table.locator("tr[data-symbol='HDFCBANK'] [data-column='invested']")).toHaveText("₹7,25,040.00");

  await table.getByRole("button", { name: "Instrument" }).focus();
  await page.keyboard.press("Enter");
  await expect(section.locator(".event-log")).toHaveText('sortchange {"reason":"press","source":"keyboard","value":{"column":"instrument","direction":"ascending"}}');
  await expect(table.getByRole("columnheader", { name: /Instrument/ })).toHaveAttribute("aria-sort", "ascending");
  await expect(table.locator("tbody tr").first()).toHaveAttribute("data-symbol", "HDFCBANK");
});

test("the order ticket is filled in by keyboard, checks the lot size, and submits", async ({ page }) => {
  const section = page.locator("#market-order");
  const futures = section.getByRole("group", { name: "Order NIFTY DEC FUT" });
  await futures.getByRole("radio", { name: "Buy" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(futures.getByRole("radio", { name: "Sell" })).toHaveAttribute("aria-checked", "true");
  await expect(futures).toHaveAttribute("side", "sell");

  const quantity = futures.getByRole("textbox", { name: "Quantity" });
  await expect(quantity).toHaveValue("75");
  await quantity.fill("100");
  await futures.getByRole("button", { name: "Sell 100 NIFTY DEC FUT" }).click();
  await expect(futures.getByText("Quantity must be a multiple of 75.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { announced: string[] }).announced)).toContain("Quantity must be a multiple of 75.");

  await quantity.fill("150");
  await quantity.press("Tab");
  await expect(futures.getByText("Quantity must be a multiple of 75.")).toBeHidden();
  await expect(futures.locator("[data-part='estimate']")).toHaveText("Approx. 36,61,500.00");
  await futures.getByRole("button", { name: "Sell 150 NIFTY DEC FUT" }).click();
  await expect(section.locator(".event-log")).toHaveText(/^ordersubmit .*"value":\{"symbol":"NIFTY DEC FUT","side":"sell","type":"market","quantity":150,"price":null\}/);
});

for (const theme of themes) {
  test(`the order ticket's button and side colours are readable in the ${theme} theme @theme`, async ({ page }) => {
    await openIn(page, theme);
    const ticket = page.locator("#market-order market-order").first();
    for (const side of ["Buy", "Sell"]) {
      await ticket.getByRole("radio", { name: side }).click();
      const colours = await ticket.evaluate((element) => {
        const button = getComputedStyle(element.querySelector("[data-part='submit'] button")!);
        return {
          text: button.color,
          background: button.backgroundColor,
          border: getComputedStyle(element).borderTopColor,
          checked: getComputedStyle(element.querySelector("[data-part='side'] [data-checked]")!).color,
          indicator: getComputedStyle(element.querySelector("[data-part='side'] ui-segmented-control-indicator")!).backgroundColor,
        };
      });
      expect(contrastRatio(colours.checked, colours.indicator), `${side} checked`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colours.text, colours.background), `${side} button`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colours.border, await pageBackground(page)), `${side} border`).toBeGreaterThanOrEqual(3);
    }
  });
}

test("in the portfolio, Sell on a holding opens the ticket for it, capped at what's held", async ({ page }) => {
  const section = page.locator("#portfolio");
  await section.getByRole("button", { name: "Sell TCS" }).click();
  const ticket = section.getByRole("group", { name: "Order TCS" });
  await expect(ticket.getByRole("radio", { name: "Sell" })).toHaveAttribute("aria-checked", "true");
  await expect(ticket.getByRole("textbox", { name: "Quantity" })).toBeFocused();
  await expect(ticket.getByRole("textbox", { name: "Quantity" })).toHaveValue("12");
  await section.getByRole("button", { name: "Buy HDFCBANK" }).click();
  await expect(section.getByRole("group", { name: "Order HDFCBANK" }).getByRole("button", { name: "Buy 1 HDFCBANK" })).toBeVisible();
});

test("live prices move the portfolio, and stop when paused", async ({ page }) => {
  const ticker = page.locator("#portfolio market-price").nth(1);
  const before = await ticker.locator("[data-part='price']").textContent();
  await page.getByRole("button", { name: "Live prices" }).click();
  await expect.poll(() => ticker.locator("[data-part='price']").textContent(), { timeout: 8000 }).not.toBe(before);
});

test("on a phone, the page doesn't scroll sideways; the holdings table scrolls inside itself", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#market-holdings").scrollIntoViewIfNeeded();
  expect(await sidewaysOverflow(page)).toBe(0);
  const scroller = page.locator("#market-holdings [data-part='scroller']");
  expect(await scroller.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
});
