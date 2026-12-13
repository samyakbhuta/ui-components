import { readFileSync } from "node:fs";
import { join } from "node:path";
import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { afterEach, expect, test, vi } from "vitest";
import "@samyakbhuta/ui-components/uc-data-table";
import "@samyakbhuta/ui-components/uc-form";
import type { UcDataTableElement } from "@samyakbhuta/ui-components/uc-data-table";
import type { UcFormElement } from "@samyakbhuta/ui-components/uc-form";

// docs/editing-records.md ends with a whole page. This runs it, so the guide keeps working.

const guide = readFileSync(join(import.meta.dirname, "../docs/editing-records.md"), "utf8");
const page = guide.match(/```html\n(<!doctype html>[\s\S]*?)```/)![1];

afterEach(() => {
  document.body.replaceChildren();
  history.replaceState(null, "", "/");
});

async function mount(address = "/") {
  history.replaceState(null, "", address);
  const doc = new DOMParser().parseFromString(page, "text/html");
  const script = doc.querySelector("script")!.textContent!;
  doc.querySelector("script")!.remove();
  document.body.replaceChildren(...[...doc.body.childNodes].map((node) => document.importNode(node, true)));
  // The imports are done above; the rest runs as the page would.
  new Function(script.replace(/^\s*import .*$/gm, ""))();
  await settle();
  return {
    view: within(document.body),
    table: document.querySelector("uc-data-table") as UcDataTableElement,
    form: document.querySelector("uc-form") as UcFormElement,
  };
}

test("the whole page in the guide imports the two components and nothing else", () => {
  expect([...page.matchAll(/^\s*import "(.+)";$/gm)].map((match) => match[1])).toEqual([
    "@samyakbhuta/ui-components/uc-data-table",
    "@samyakbhuta/ui-components/uc-form",
  ]);
});

test("selecting a row opens it in the form, and Save writes the change back", async () => {
  const user = userEvent.setup();
  const { view, table, form } = await mount();
  expect(form.hidden).toBe(true);
  await user.click(view.getByRole("checkbox", { name: "Select Grace Hopper" }));
  await settle();
  expect(form.hidden).toBe(false);
  const name = view.getByRole("textbox", { name: "Full name" }) as HTMLInputElement;
  expect(name.value).toBe("Grace Hopper");
  await user.clear(name);
  await user.type(name, "Grace B. Hopper");
  await user.click(view.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(view.getByRole("rowheader", { name: "Grace B. Hopper" })).toBeTruthy());
  expect(table.api.getSelected()).toEqual(["grace"]);
  expect(form.busy).toBe(false);

  await user.click(view.getByRole("button", { name: "Cancel" }));
  await settle();
  expect(form.hidden).toBe(true);
  expect(table.api.getSelected()).toEqual([]);
});

test("a taken email shows the server's error under the field", async () => {
  const user = userEvent.setup();
  const { view, form } = await mount();
  await user.click(view.getByRole("checkbox", { name: "Select Ada Lovelace" }));
  await settle();
  const email = view.getByRole("textbox", { name: "Email" });
  await user.clear(email);
  await user.type(email, "grace@example.com");
  await user.click(view.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(form.api.getErrors()).toEqual({ email: "Grace Hopper already uses this email." }));
  expect(email.getAttribute("aria-invalid")).toBe("true");
});

test("New person adds a row and selects it", async () => {
  const user = userEvent.setup();
  const { view, table, form } = await mount();
  await user.click(view.getByRole("button", { name: "New person" }));
  await settle();
  expect(form.hidden).toBe(false);
  expect(form.api.getValue()).toMatchObject({ name: "", team: null, salary: null, remote: false });
  await user.type(view.getByRole("textbox", { name: "Full name" }), "Hedy Lamarr");
  await user.type(view.getByRole("textbox", { name: "Email" }), "hedy@example.com");
  form.api.setFieldValue("team", "Platform");
  await user.click(view.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(view.getByRole("rowheader", { name: "Hedy Lamarr" })).toBeTruthy());
  const [id] = table.api.getSelected();
  expect(table.api.getSelectedRows()).toEqual([expect.objectContaining({ id, name: "Hedy Lamarr" })]);
  expect((view.getByRole("textbox", { name: "Full name" }) as HTMLInputElement).value).toBe("Hedy Lamarr");
});

test("the sort, search and page live in the address", async () => {
  const user = userEvent.setup();
  const { view, table } = await mount("/?sort=salary%20descending&q=r");
  expect(table.api.getSort()).toEqual({ column: "salary", direction: "descending" });
  expect(table.api.getSearch()).toBe("r");
  await user.click(view.getByRole("button", { name: "Name" }));
  await settle();
  expect(new URL(location.href).searchParams.get("sort")).toBe("name ascending");
  const search = view.getByRole("searchbox", { name: "Search" });
  await user.clear(search);
  await user.type(search, "ada");
  await settle();
  expect(new URL(location.href).searchParams.get("q")).toBe("ada");
  expect(view.getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["Ada Lovelace"]);
});
