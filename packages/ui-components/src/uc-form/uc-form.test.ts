import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test } from "vitest";
import "./uc-form.ts";
import type { FormField, FormValues, UcFormElement } from "./uc-form.ts";
import { form as formPrimitive, valuesFor } from "./form.ts";

afterEach(() => document.body.replaceChildren());

const fields: FormField[] = [
  { name: "name", label: "Full name", required: true, autocomplete: "name", span: "half", messages: { valueMissing: "Enter a name." } },
  { name: "email", label: "Email", type: "email", required: true, span: "half", description: "Used for sign-in." },
  { name: "team", label: "Team", type: "select", options: ["Research", "Platform", { value: "design", label: "Design" }] },
  { name: "level", label: "Level", type: "radio", options: ["Junior", "Senior"] },
  { name: "salary", label: "Salary", type: "number", min: 0 },
  { name: "bio", label: "Bio", type: "textarea", maxLength: 200 },
  { name: "remote", label: "Works remotely", type: "switch" },
  { name: "terms", label: "Agrees to the policy", type: "checkbox" },
];

async function mount(markup = `<uc-form label="Person" resettable cancelable></uc-form>`, setup?: (form: UcFormElement) => void) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const element = document.querySelector("uc-form") as UcFormElement;
  element.fields = fields;
  setup?.(element);
  await settle();
  const events: { type: string; value: FormValues; reason: string }[] = [];
  for (const type of ["valuechange", "formsubmit", "formcancel"]) {
    element.addEventListener(type, (event) => {
      const { value, reason } = (event as CustomEvent).detail;
      events.push({ type, value, reason });
    });
  }
  return { form: element, events, view: within(element) };
}

test("each field is a ui-sdk Field: labelled, described, and the control it asks for", async () => {
  const { view, form } = await mount();
  expect(within(document.body).getByRole("form", { name: "Person" })).toBe(form);
  // One form landmark: the native form inside isn't named again.
  expect(within(document.body).getAllByRole("form")).toHaveLength(1);
  expect(view.getByRole("textbox", { name: "Full name" }).getAttribute("autocomplete")).toBe("name");
  const email = view.getByRole("textbox", { name: "Email", description: "Used for sign-in." }) as HTMLInputElement;
  expect(email.type).toBe("email");
  expect(email.required).toBe(true);
  expect(view.getByRole("combobox", { name: "Team" })).toBeTruthy();
  expect(within(view.getByRole("radiogroup", { name: "Level" })).getAllByRole("radio")).toHaveLength(2);
  expect(view.getByRole("spinbutton", { name: "Salary" })).toBeTruthy();
  expect(view.getByRole("textbox", { name: "Bio" }).tagName).toBe("TEXTAREA");
  expect(view.getByRole("switch", { name: "Works remotely" })).toBeTruthy();
  expect(view.getByRole("checkbox", { name: "Agrees to the policy" })).toBeTruthy();
  expect(form.querySelector("uc-form-field[value='name']")!.getAttribute("data-span")).toBe("half");
  expect(view.getByRole("button", { name: "Save" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Reset" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Cancel" })).toBeTruthy();
  // Every field starts empty, in the type it holds.
  expect(form.api.getValue()).toEqual({ name: "", email: "", team: null, level: null, salary: null, bio: "", remote: false, terms: false });
});

test("editing fires valuechange with every value, typed as each field holds it", async () => {
  const user = userEvent.setup();
  const { view, form, events } = await mount();
  await user.type(view.getByRole("textbox", { name: "Full name" }), "Ada");
  await user.type(view.getByRole("spinbutton", { name: "Salary" }), "120");
  await user.click(view.getByRole("radio", { name: "Senior" }));
  await user.click(view.getByRole("switch", { name: "Works remotely" }));
  await user.click(view.getByText("Agrees to the policy"));
  await settle();
  expect(form.api.getValue()).toMatchObject({ name: "Ada", salary: 120, level: "Senior", remote: true, terms: true });
  expect(events.at(-1)).toMatchObject({ type: "valuechange", reason: "input" });
  expect(events.at(-1)!.value.name).toBe("Ada");
  form.api.setFieldValue("team", "design");
  await settle();
  expect(view.getByRole("combobox", { name: "Team" }).textContent).toContain("Design");
  expect(events.at(-1)).toMatchObject({ reason: "imperative", value: { team: "design" } });
});

test("Save checks each field's rules first, shows your message under it, and only a valid form fires formsubmit", async () => {
  const user = userEvent.setup();
  const { view, events } = await mount();
  await user.click(view.getByRole("button", { name: "Save" }));
  await settle();
  expect(events.filter((event) => event.type === "formsubmit")).toEqual([]);
  const name = view.getByRole("textbox", { name: "Full name" });
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(name.getAttribute("aria-describedby")).toBeTruthy();
  expect(document.getElementById(name.getAttribute("aria-describedby")!.split(" ").at(-1)!)!.textContent).toBe("Enter a name.");
  expect(document.activeElement).toBe(name);

  await user.type(name, "Ada Lovelace");
  await user.type(view.getByRole("textbox", { name: "Email" }), "ada@example.com");
  await user.click(view.getByRole("button", { name: "Save" }));
  await settle();
  expect(events.at(-1)).toMatchObject({ type: "formsubmit", value: { name: "Ada Lovelace", email: "ada@example.com" } });
});

test("setting default-value loads a record without an event, and Reset goes back to it", async () => {
  const user = userEvent.setup();
  const { view, form, events } = await mount();
  form.defaultValue = { name: "Grace Hopper", email: "grace@example.com", team: "Platform", level: "Senior", salary: 142000, remote: true };
  await settle();
  expect(events).toEqual([]);
  expect((view.getByRole("textbox", { name: "Full name" }) as HTMLInputElement).value).toBe("Grace Hopper");
  expect((view.getByRole("spinbutton", { name: "Salary" }) as HTMLInputElement).value).toBe("142000");
  expect(view.getByRole("radio", { name: "Senior" }).getAttribute("aria-checked")).toBe("true");
  expect(view.getByRole("switch", { name: "Works remotely" }).getAttribute("aria-checked")).toBe("true");
  // A field left out is emptied.
  expect(form.api.getValue().bio).toBe("");

  await user.clear(view.getByRole("textbox", { name: "Full name" }));
  await user.type(view.getByRole("textbox", { name: "Full name" }), "G. Hopper");
  await user.click(view.getByRole("button", { name: "Reset" }));
  await settle();
  expect((view.getByRole("textbox", { name: "Full name" }) as HTMLInputElement).value).toBe("Grace Hopper");
  expect(events.at(-1)).toMatchObject({ type: "valuechange", reason: "reset", value: { name: "Grace Hopper" } });
});

test("a controlled value follows the property: edits only ask, until the app sets them", async () => {
  const user = userEvent.setup();
  const { view, form, events } = await mount(undefined, (f) => (f.value = { name: "Ada" }));
  const name = view.getByRole("textbox", { name: "Full name" }) as HTMLInputElement;
  await user.type(name, "x");
  await settle();
  expect(events.at(-1)).toMatchObject({ type: "valuechange", reason: "input", value: { name: "Adax" } });
  expect(name.value).toBe("Ada");
  expect(form.api.getValue().name).toBe("Ada");
  const remote = view.getByRole("switch", { name: "Works remotely" });
  await user.click(remote);
  await settle();
  expect(remote.getAttribute("aria-checked")).toBe("false");

  form.addEventListener("valuechange", (event) => (form.value = (event as CustomEvent).detail.value));
  await user.type(name, "!");
  await settle();
  expect(name.value).toBe("Ada!");
  expect(form.api.getValue().name).toBe("Ada!");
  form.value = { name: "Grace" };
  await settle();
  expect(name.value).toBe("Grace");
});

test("default-value is where it starts; Cancel fires formcancel", async () => {
  const user = userEvent.setup();
  const { view, form, events } = await mount(undefined, (f) => (f.defaultValue = { name: "Linus", remote: "true" }));
  expect(form.api.getValue()).toMatchObject({ name: "Linus", remote: true });
  await user.click(view.getByRole("button", { name: "Cancel" }));
  expect(events.at(-1)).toMatchObject({ type: "formcancel", reason: "press", value: { name: "Linus" } });
});

test("errors from your code show under their fields until the field is edited", async () => {
  const user = userEvent.setup();
  const { view, form } = await mount();
  form.api.setErrors({ email: "That email is already taken.", nope: "ignored" });
  await settle();
  expect(form.api.getErrors()).toEqual({ email: "That email is already taken." });
  const email = view.getByRole("textbox", { name: "Email" });
  expect(email.getAttribute("aria-invalid")).toBe("true");
  const message = view.getByText("That email is already taken.");
  expect(message.hidden).toBe(false);
  expect(email.getAttribute("aria-describedby")!.split(" ")).toContain(message.id);
  await user.type(email, "x");
  await settle();
  expect(form.api.getErrors()).toEqual({});
  expect(view.queryByText("That email is already taken.")).toBeNull();
});

test("busy keeps Save focusable but says it's saving and won't submit twice; disabled turns everything off", async () => {
  const user = userEvent.setup();
  const { view, form, events } = await mount(undefined, (f) => (f.defaultValue = { name: "Ada", email: "ada@example.com" }));
  form.busy = true;
  await settle();
  const save = view.getByRole("button", { name: "Saving…" });
  expect(save.getAttribute("aria-disabled")).toBe("true");
  expect(form.hasAttribute("data-busy")).toBe(true);
  await user.click(save);
  expect(form.api.submit()).toBe(false);
  await settle();
  expect(events.filter((event) => event.type === "formsubmit")).toEqual([]);

  form.busy = false;
  form.disabled = true;
  await settle();
  expect((view.getByRole("textbox", { name: "Full name" }) as HTMLInputElement).matches(":disabled")).toBe(true);
  expect((view.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
});

test("api.submit() submits through the browser's checks, as Save does", async () => {
  const { form, events } = await mount(undefined, (f) => (f.defaultValue = { name: "Ada", email: "ada@example.com" }));
  expect(form.api.submit()).toBe(true);
  await settle();
  expect(events.at(-1)).toMatchObject({ type: "formsubmit", reason: "imperative", value: { name: "Ada" } });
});

test("labels and words are text, never HTML, and every word can be replaced", async () => {
  const { view, form } = await mount(`<uc-form resettable></uc-form>`, (f) => {
    f.fields = [{ name: "x", label: "<img src=x onerror=alert(1)>", description: "<b>bold</b>" }];
    f.strings = { submit: "Enregistrer", reset: "Réinitialiser" };
  });
  expect(form.querySelector("img, b")).toBeNull();
  expect(view.getByRole("textbox", { name: "<img src=x onerror=alert(1)>" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Réinitialiser" })).toBeTruthy();
});

test("an agent fills the fields, which are ui-sdk controls, and submits through the form", async () => {
  const { form, events } = await mount();
  const result = await createAgent().act({
    steps: [
      { ref: "Full name", action: "setValue", args: ["Ada Lovelace"] },
      { ref: "Email", action: "setValue", args: ["ada@example.com"] },
      { ref: "Save", action: "press" },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  await settle();
  expect(form.api.getValue()).toMatchObject({ name: "Ada Lovelace", email: "ada@example.com" });
  expect(events.at(-1)).toMatchObject({ type: "formsubmit" });
});

test("every part takes its data-slot from the primitive's slots", async () => {
  const { form } = await mount();
  expect(form.querySelector("form")!.getAttribute("data-slot")).toBe("form-body");
  expect(form.querySelector("fieldset")!.getAttribute("data-slot")).toBe("form-fields");
  expect(form.querySelectorAll("uc-form-field[data-slot='form-field']")).toHaveLength(fields.length);
  expect(form.querySelector("uc-form-field[value='email']")!.getAttribute("data-type")).toBe("email");
  expect(form.querySelector("uc-form-actions")!.getAttribute("data-slot")).toBe("form-actions");
  expect(form.querySelector("[data-part]")).toBeNull();
});

test("an agent finds the form and every field by its label", async () => {
  await mount();
  const entries = createAgent().snapshot().filter((entry) => !entry.offPage && entry.component !== "more");
  for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  const labels = entries.map((entry) => entry.label);
  for (const label of ["Person", "Full name", "Email", "Team", "Level", "Salary", "Bio", "Works remotely", "Agrees to the policy", "Save", "Reset", "Cancel"]) expect(labels).toContain(label);
});

test("valuesFor types each value, and the primitive renders on a server", () => {
  expect(valuesFor(fields, { salary: "12", remote: "on", team: "" })).toMatchObject({ salary: 12, remote: true, team: null, name: "" });
  checkServer(formPrimitive, { fields, label: "Person" }, "<root></root>");
});
