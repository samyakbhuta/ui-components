import "@ui-sdk/web/button";
import "@ui-sdk/web/checkbox";
import "@ui-sdk/web/field";
import "@ui-sdk/web/input";
import "@ui-sdk/web/radio";
import "@ui-sdk/web/select";
import "@ui-sdk/web/switch";
import "@ui-sdk/web/textarea";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, wrappedChild, type UiActionDetail } from "@ui-sdk/web";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { form, formValidity, optionsOf, type FormField, type FormReason, type FormStrings, type FormValue, type FormValues } from "./form.ts";
import styles from "./uc-form.css?inline";

export { defaultFormStrings, emptyValue, form, formValidity, optionsOf, toFieldValue, valuesFor } from "./form.ts";
export type { FormField, FormFieldType, FormOption, FormOptions, FormReason, FormStrings, FormValidity, FormValue, FormValues } from "./form.ts";

/** What `valuechange`, `formsubmit` and `formcancel` carry in `event.detail`: every field's value. */
export type FormChangeDetail = { value: FormValues; reason: FormReason; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type FormEvents = {
  valuechange: CustomEvent<FormChangeDetail>;
  formsubmit: CustomEvent<FormChangeDetail>;
  formcancel: CustomEvent<FormChangeDetail>;
};

/** Every event `<uc-form>` takes listeners for: its own and the usual HTML ones. */
export interface FormElementEventMap extends HTMLElementEventMap, FormEvents {}

/**
 * `<uc-form>`: a whole form from a list of fields, each a ui-sdk Field around ui-sdk's own control,
 * with the browser's validation shown under each field, errors from your code, and Save, Reset and
 * Cancel. It's the `form` primitive (`form.ts`) rendered as a custom element. See README.md beside
 * this file.
 */
export interface UcFormElement extends HTMLElement {
  fields: FormField[];
  /** Controls every field's value. Setting it doesn't fire `valuechange`; edits fire it and wait for you to set the new value. */
  value: FormValues | undefined;
  /** The values it starts with, and goes back to on Reset. Setting a new one loads it, like a record to edit. */
  defaultValue: FormValues | undefined;
  label: string;
  resettable: boolean;
  cancelable: boolean;
  disabled: boolean;
  busy: boolean;
  strings: Partial<FormStrings> | undefined;
  api: {
    getValue(): FormValues;
    setValue(values: FormValues | null | undefined): boolean;
    setFieldValue(name: string, value: unknown): boolean;
    setErrors(errors: Record<string, string> | null | undefined): void;
    getErrors(): Record<string, string>;
    reset(): boolean;
    submit(): boolean;
    cancel(): boolean;
  };
  addEventListener<K extends keyof FormElementEventMap>(
    type: K,
    listener: (this: UcFormElement, event: FormElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof FormElementEventMap>(
    type: K,
    listener: (this: UcFormElement, event: FormElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof form>;
type Control = HTMLElement & { value?: unknown; checked?: unknown; invalid?: boolean };

const check =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const chevron = '<svg data-icon="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

const make = (name: string, attributes: Record<string, string> = {}) => {
  const element = document.createElement(name) as Control;
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

const inputTypes = new Set(["text", "email", "url", "tel", "password", "search", "number", "date"]);

/** The native attributes of a field's rules, on its input or textarea. */
function applyRules(input: HTMLInputElement | HTMLTextAreaElement, field: FormField) {
  const set = (name: string, value: unknown) => {
    if (value === undefined || value === null || value === "") input.removeAttribute(name);
    else input.setAttribute(name, String(value));
  };
  input.required = field.required === true;
  input.readOnly = field.readOnly === true;
  set("placeholder", field.placeholder);
  set("minlength", field.minLength);
  set("maxlength", field.maxLength);
  set("autocomplete", field.autocomplete);
  if (input instanceof HTMLInputElement) {
    set("min", field.min);
    set("max", field.max);
    set("step", field.step);
    set("pattern", field.pattern);
  } else {
    set("rows", field.rows ?? 4);
  }
}

/** Builds one field: a part around ui-sdk's Field and control. Its words and value are filled in by `sync`. */
function buildField(field: FormField, strings: FormStrings, onEdit: (name: string, value: unknown, event: Event, source?: ChangeSource) => void) {
  const type = field.type ?? "text";
  const part = make("uc-form-field", { value: field.name });
  const wrapper = make("ui-field", { name: field.name });
  if (field.disabled) wrapper.setAttribute("disabled", "");
  const label = make("ui-field-label");
  label.textContent = field.label;
  const edited = (event: Event) => {
    const detail = (event as CustomEvent<{ value: unknown; source?: ChangeSource }>).detail;
    onEdit(field.name, type === "checkbox" || type === "switch" ? detail.value === true : detail.value, event, detail.source);
  };

  if (inputTypes.has(type) || type === "textarea") {
    const box = make(type === "textarea" ? "ui-textarea" : "ui-input");
    const input = document.createElement(type === "textarea" ? "textarea" : "input");
    if (input instanceof HTMLInputElement) input.type = type;
    applyRules(input, field);
    input.addEventListener("input", (event) => onEdit(field.name, input instanceof HTMLInputElement && type === "number" ? (input.value === "" ? null : input.valueAsNumber) : input.value, event, "keyboard"));
    box.append(input);
    wrapper.append(label, box);
  } else if (type === "select") {
    const select = make("ui-select", { placeholder: field.placeholder ?? strings.choose, presentation: "auto" });
    if (field.required) select.setAttribute("required", "");
    if (field.readOnly) select.setAttribute("read-only", "");
    const trigger = make("ui-select-trigger");
    trigger.innerHTML = `<button type="button"><ui-select-value></ui-select-value>${chevron}</button>`;
    const content = make("ui-select-content");
    for (const option of optionsOf(field)) {
      const item = make("ui-select-item", { value: option.value, label: option.label });
      if (option.disabled) item.setAttribute("disabled", "");
      item.textContent = option.label;
      content.append(item);
    }
    select.append(trigger, content);
    select.addEventListener("valuechange", edited);
    wrapper.append(label, select);
  } else if (type === "radio") {
    const group = make("ui-radio-group");
    if (field.required) group.setAttribute("required", "");
    if (field.readOnly) group.setAttribute("read-only", "");
    for (const option of optionsOf(field)) {
      const choice = document.createElement("label");
      const radio = make("ui-radio", { value: option.value });
      if (option.disabled) radio.setAttribute("disabled", "");
      radio.append(make("ui-radio-indicator"));
      const text = document.createElement("span");
      text.textContent = option.label;
      choice.append(radio, text);
      group.append(choice);
    }
    group.addEventListener("valuechange", edited);
    wrapper.append(label, group);
  } else {
    // A checkbox or switch: the control first, then its label, which presses it.
    const box = make(type === "switch" ? "ui-switch" : "ui-checkbox");
    if (type === "switch") box.append(make("ui-switch-thumb"));
    else {
      const indicator = make("ui-checkbox-indicator");
      indicator.innerHTML = check;
      box.append(indicator);
    }
    if (field.required) box.setAttribute("required", "");
    if (field.readOnly) box.setAttribute("read-only", "");
    box.addEventListener("checkedchange", edited);
    wrapper.append(box, label);
  }

  if (field.description) {
    const description = make("ui-field-description");
    description.textContent = field.description;
    wrapper.append(description);
  }
  // One message for each of the browser's problems: yours where you gave one, the browser's otherwise.
  for (const key of formValidity) {
    const error = make("ui-field-error", { match: key });
    error.textContent = field.messages?.[key] ?? "";
    wrapper.append(error);
  }
  // And one for errors from your code, shown only while set. It's last, so `sync` finds it there.
  wrapper.append(make("ui-field-error", { match: "false" }));
  part.append(wrapper);
  return part;
}

/** Writes a value into a field's control, only when it differs, so typing isn't disturbed. */
function writeValue(wrapper: HTMLElement, field: FormField, value: FormValue) {
  const type = field.type ?? "text";
  const control = wrapper.querySelector<Control>("ui-input, ui-textarea, ui-select, ui-radio-group, ui-checkbox, ui-switch")!;
  if (inputTypes.has(type) || type === "textarea") {
    const input = control.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")!;
    const text = value === null || value === undefined ? "" : String(value);
    // A number being typed, like "1.", reads as 1: leave it while it means the same.
    if (type === "number" && input.value !== "" && Number(input.value) === value) return;
    if (input.value !== text) input.value = text;
  } else if (type === "checkbox" || type === "switch") {
    if (control.checked !== (value === true)) control.checked = value === true;
  } else if ((control.value ?? null) !== (value ?? null)) {
    control.value = value ?? null;
  }
}

/**
 * Builds the parts and fills them with words. The parts' ARIA and state attributes, and submitting,
 * come from the primitive's slots; ui-sdk's Fields, controls and Buttons inside are set from its state.
 */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ shape: "" }));

  if (!el.querySelector(":scope > uc-form-body")) {
    memory.shape = "";
    const body = make("uc-form-body");
    const formEl = document.createElement("form");
    const fields = make("uc-form-fields");
    fields.append(document.createElement("fieldset"));
    const actions = make("uc-form-actions");
    const button = (type: "submit" | "button", run?: (source: ChangeSource) => void) => {
      const wrapper = make("ui-button");
      const inner = document.createElement("button");
      inner.type = type;
      wrapper.append(inner);
      if (run) wrapper.addEventListener("action", (event) => run((event as CustomEvent<UiActionDetail>).detail.source));
      return wrapper;
    };
    actions.append(
      button("submit"),
      button("button", (source) => instance.api.reset({ source })),
      button("button", (source) => instance.api.cancel({ source })),
    );
    formEl.append(fields, actions);
    body.append(formEl);
    el.replaceChildren(body);
  }

  const onEdit = (name: string, value: unknown, event: Event, source?: ChangeSource) => {
    instance.api.setFieldValue(name, value, { event, source: source ?? "virtual" });
    // An edit a controlled form didn't take, or one that was cancelled, puts the control back after its handler.
    queueMicrotask(sync);
  };

  const sync = () => {
    const { fields, value, errors, strings: s, resettable, cancelable, disabled, busy } = instance.get();
    const fieldset = el.querySelector<HTMLFieldSetElement>(":scope uc-form-fields > fieldset")!;

    const shape = JSON.stringify([fields, s.choose]);
    if (shape !== memory.shape) {
      memory.shape = shape;
      fieldset.replaceChildren(...fields.map((field) => buildField(field, s, onEdit)));
    }

    fields.forEach((field, index) => {
      const wrapper = fieldset.children[index]?.querySelector<Control>(":scope > ui-field");
      if (!wrapper) return;
      writeValue(wrapper, field, value[field.name] ?? null);
      const message = errors[field.name] ?? "";
      const custom = wrapper.lastElementChild!;
      custom.textContent = message;
      custom.setAttribute("match", message ? "true" : "false");
      // While your code says it's wrong, the field shows it; otherwise it's the browser's to say.
      wrapper.invalid = message ? true : undefined;
    });

    const [submit, reset, cancel] = el.querySelectorAll<HTMLElement & { disabled: boolean; focusableWhenDisabled: boolean }>(":scope uc-form-actions > ui-button");
    const label = (button: HTMLElement, text: string) => {
      const inner = button.querySelector("button")!;
      if (inner.textContent !== text) inner.textContent = text;
    };
    label(submit, busy ? s.busy : s.submit);
    label(reset, s.reset);
    label(cancel, s.cancel);
    reset.hidden = !resettable;
    cancel.hidden = !cancelable;
    // Busy keeps Save focusable, so focus doesn't drop to the page while it saves.
    submit.focusableWhenDisabled = busy && !disabled;
    for (const button of [submit, reset, cancel]) button.disabled = disabled || (button === submit && busy);
  };

  sync();
  return instance.subscribe(sync);
}

const parts = createParts(form, {
  root: {
    tag: "uc-form",
    display: "block",
    events: { onValueChange: "valuechange", onSubmit: "formsubmit", onCancel: "formcancel" },
    api: ["getValue", "setValue", "setFieldValue", "setErrors", "getErrors", "reset", "submit", "cancel"],
    render: (el, instance) => render(el, instance),
  },
  body: { tag: "uc-form-body", display: "contents", target: wrappedChild("form") },
  fields: { tag: "uc-form-fields", display: "contents", target: wrappedChild("fieldset") },
  field: { tag: "uc-form-field", display: "block" },
  actions: { tag: "uc-form-actions", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcFormElement = parts.Root as unknown as { new (): UcFormElement; prototype: UcFormElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-form": UcFormElement;
  }
}
