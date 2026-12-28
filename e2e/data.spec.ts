import { contrastRatio, expect, sidewaysOverflow, test } from "./fixtures";
import type { Page } from "@playwright/test";

// <uc-data-table> and <uc-form> on the components page, in a real browser.

const section = (page: Page, id: string) => page.locator(`section#${id}`);

test("the table sorts, searches and pages with the keyboard", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html#data-table");
  const demo = section(page, "data-table");
  const table = demo.getByRole("table", { name: "People" });
  await expect(table.getByRole("rowheader")).toHaveCount(5);
  await expect(demo.getByRole("status")).toHaveText("1–5 of 12");

  const salary = demo.getByRole("button", { name: "Salary" });
  await salary.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(table.getByRole("columnheader", { name: "Salary" })).toHaveAttribute("aria-sort", "descending");
  await expect(table.getByRole("rowheader").first()).toHaveText("Alan Turing");

  await demo.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "Next page" }).press("Enter");
  await expect(demo.getByRole("status")).toHaveText("6–10 of 12");

  await demo.getByRole("searchbox", { name: "Search" }).fill("rene");
  await expect(table.getByRole("rowheader")).toHaveText(["René Descartes"]);
  await expect(demo.locator("mark")).toHaveText("René");
  await expect(demo.getByRole("status")).toHaveText("1 row (filtered from 12)");

  await demo.getByRole("checkbox", { name: "Select René Descartes" }).press("Space");
  await expect(demo.getByRole("status")).toHaveText("1 row (filtered from 12) · 1 selected");
});

test("the form shows what's wrong under each field, and the server's error", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html#form");
  const demo = section(page, "form");
  await demo.getByRole("button", { name: "Save" }).click();
  const name = demo.getByRole("textbox", { name: "Full name" });
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(demo.getByRole("form").getByText("Enter a name.")).toBeVisible();

  await name.fill("Ada Lovelace");
  await demo.getByRole("textbox", { name: "Email" }).fill("ada@example.com");
  await demo.getByRole("combobox", { name: "Team" }).click();
  await page.getByRole("option", { name: "Research" }).click();
  await demo.getByRole("radio", { name: "Senior" }).click();
  await demo.getByRole("switch", { name: "Works remotely" }).click();
  await demo.getByRole("button", { name: "Save" }).click();
  await expect(demo.getByRole("button", { name: "Saving…" })).toBeVisible();
  await expect(demo.getByRole("form").getByText("That email is already taken.")).toBeVisible();
  await expect(demo.locator(".event-log")).toContainText('"value":{"name":"Ada Lovelace","email":"ada@example.com","team":"Research"');
});

test("selecting a row edits it in the form, and Save writes it back", async ({ page }) => {
  await page.goto("/experiments/ai-composer.html#data-and-form");
  const demo = section(page, "data-and-form");
  const form = demo.getByRole("form", { name: "Edit person" });
  await expect(form).toBeHidden();
  await demo.getByRole("checkbox", { name: "Select Grace Hopper" }).click();
  await expect(demo.getByRole("checkbox", { name: "Select Grace Hopper" })).toHaveAttribute("aria-checked", "true");
  await expect(form.getByRole("textbox", { name: "Full name" })).toHaveValue("Grace Hopper");
  await form.getByRole("textbox", { name: "Full name" }).fill("Grace B. Hopper");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(demo.getByRole("rowheader", { name: "Grace B. Hopper" })).toBeVisible();
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toBeHidden();
  await expect(demo.getByRole("checkbox", { name: "Select Grace B. Hopper" })).toHaveAttribute("aria-checked", "false");
});

for (const theme of ["", "studio", "terminal", "paper", "comic"]) {
  test(`the table and form are readable in ${theme || "the default look"} @theme`, async ({ page }) => {
    await page.goto(`/experiments/ai-composer.html${theme ? `?theme=${theme}` : ""}#data-table`);
    const table = section(page, "data-table");
    await table.getByRole("checkbox", { name: "Select Ada Lovelace" }).click();
    await section(page, "form").getByRole("button", { name: "Save" }).click();
    const colours = await page.evaluate(() => {
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
      const background = (element: Element | null): string => {
        while (element) {
          const colour = getComputedStyle(element).backgroundColor;
          if (colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent") return colour;
          element = element.parentElement;
        }
        return "rgb(255, 255, 255)";
      };
      const selectedCell = document.querySelector("#data-table [data-slot='data-table-row'][data-selected] [data-slot='data-table-cell']:not([role='rowheader'])")!;
      const error = [...document.querySelectorAll<HTMLElement>("#form [data-slot='field-error']")].find((item) => item.offsetParent)!;
      return {
        page: background(document.querySelector("#data-table uc-data-table")),
        heading: style("#data-table [data-slot='data-table-heading']").color,
        cell: style("#data-table [data-slot='data-table-cell']:not([role='rowheader'])").color,
        summary: style("#data-table [data-slot='data-table-summary']").color,
        selected: background(selectedCell),
        selectedText: getComputedStyle(selectedCell).color,
        save: style("#form [data-slot='button'][type='submit']").backgroundColor,
        saveText: style("#form [data-slot='button'][type='submit']").color,
        error: getComputedStyle(error).color,
        formPage: background(document.querySelector("#form uc-form")),
      };
    });
    expect(contrastRatio(colours.cell, colours.page)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(colours.heading, colours.page)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.summary, colours.page)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.selectedText, colours.selected)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.saveText, colours.save)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colours.error, colours.formPage)).toBeGreaterThanOrEqual(4.5);
  });
}

test("both fit a phone, with the table scrolling inside its border", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/experiments/ai-composer.html#data-table");
  await expect(section(page, "data-table").getByRole("table")).toBeVisible();
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
});
