import "@ui-sdk/web/button";
import "@ui-sdk/web/checkbox";
import "@ui-sdk/web/field";
import "@ui-sdk/web/input";
import "@ui-sdk/web/radio";
import "@ui-sdk/web/select";
import "@ui-sdk/web/switch";
import "@ui-sdk/web/textarea";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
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
  /** Every field's value. Setting it loads values, like a record to edit, without `valuechange`; Reset goes back to them. */
  value: FormValues;
  defaultValue: FormValues | undefined;
  label: string;
  resettable: boolean;
  cancelable: boolean;
  disabled: boolean;
  busy: boolean;
  strings: Partial<FormStrings> | undefined;
  api: {
    getValue(): FormValues;
    setValue(values: FormValues | null | undefined): void;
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
const chevron = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, part?: string) => {
  const element = document.createElement(name);
  if (part) element.dataset.part = part;
  return element;
};
const make = (name: string, part?: string) => {
  const element = document.createElement(name);
  if (part) element.dataset.part = part;
  return element as Control;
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

/** Builds one field's ui-sdk Field and control. Its words and value are filled in by `sync`. */
function buildField(field: FormField, strings: FormStrings, onEdit: (name: string, value: unknown, event: Event, source?: ChangeSource) => void) {
  const type = field.type ?? "text";
  const wrapper = make("ui-field", "field");
  wrapper.setAttribute("name", field.name);
  wrapper.dataset.name = field.name;
  wrapper.dataset.type = type;
  wrapper.dataset.span = field.span === "half" ? "half" : "full";
  if (field.disabled) wrapper.setAttribute("disabled", "");
  const label = make("ui-field-label", "label");
  label.textContent = field.label;

  let control: Control;
  if (inputTypes.has(type) || type === "textarea") {
    const box = make(type === "textarea" ? "ui-textarea" : "ui-input", "control");
    const input = type === "textarea" ? tag("textarea") : tag("input");
    if (input instanceof HTMLInputElement) input.type = type;
    applyRules(input, field);
    input.addEventListener("input", (event) => onEdit(field.name, input instanceof HTMLInputElement && type === "number" ? (input.value === "" ? null : input.valueAsNumber) : input.value, event, "keyboard"));
    box.append(input);
    control = box;
    wrapper.append(label, control);
  } else if (type === "select") {
    control = make("ui-select", "control");
    control.setAttribute("placeholder", field.placeholder ?? strings.choose);
    control.setAttribute("presentation", "auto");
    if (field.required) control.setAttribute("required", "");
    if (field.readOnly) control.setAttribute("read-only", "");
    const trigger = make("ui-select-trigger");
    const button = tag("button", "select-trigger");
    button.type = "button";
    const icon = tag("span", "chevron");
    icon.innerHTML = chevron;
    button.append(make("ui-select-value"), icon);
    trigger.append(button);
    const content = make("ui-select-content", "popup");
    for (const option of optionsOf(field)) {
      const item = make("ui-select-item");
      item.setAttribute("value", option.value);
      item.setAttribute("label", option.label);
      if (option.disabled) item.setAttribute("disabled", "");
      item.textContent = option.label;
      content.append(item);
    }
    control.append(trigger, content);
    control.addEventListener("valuechange", (event) => {
      const detail = (event as CustomEvent<{ value: unknown; source?: ChangeSource }>).detail;
      onEdit(field.name, detail.value, event, detail.source);
    });
    wrapper.append(label, control);
  } else if (type === "radio") {
    control = make("ui-radio-group", "control");
    if (field.required) control.setAttribute("required", "");
    if (field.readOnly) control.setAttribute("read-only", "");
    for (const option of optionsOf(field)) {
      const choice = tag("label", "choice");
      const radio = make("ui-radio");
      radio.setAttribute("value", option.value);
      if (option.disabled) radio.setAttribute("disabled", "");
      radio.append(make("ui-radio-indicator"));
      const text = tag("span");
      text.textContent = option.label;
      choice.append(radio, text);
      control.append(choice);
    }
    control.addEventListener("valuechange", (event) => {
      const detail = (event as CustomEvent<{ value: unknown; source?: ChangeSource }>).detail;
      onEdit(field.name, detail.value, event, detail.source);
    });
    wrapper.append(label, control);
  } else {
    // A checkbox or switch: the control first, then its label, which presses it.
    const box = type === "switch" ? make("ui-switch", "control") : make("ui-checkbox", "control");
    if (type === "switch") box.append(make("ui-switch-thumb"));
    else {
      const indicator = make("ui-checkbox-indicator");
      indicator.innerHTML = check;
      box.append(indicator);
    }
    if (field.required) box.setAttribute("required", "");
    if (field.readOnly) box.setAttribute("read-only", "");
    box.addEventListener("checkedchange", (event) => {
      const detail = (event as CustomEvent<{ value: unknown; source?: ChangeSource }>).detail;
      onEdit(field.name, detail.value === true, event, detail.source);
    });
    control = box;
    const row = tag("div", "inline");
    row.append(control, label);
    wrapper.append(row);
  }

  if (field.description) {
    const description = make("ui-field-description", "description");
    description.textContent = field.description;
    wrapper.append(description);
  }
  // One message for each of the browser's problems: yours where you gave one, the browser's otherwise.
  for (const key of formValidity) {
    const error = make("ui-field-error", "error");
    error.setAttribute("match", key);
    error.textContent = field.messages?.[key] ?? "";
    wrapper.append(error);
  }
  // And one for errors from your code, shown only while set.
  const custom = make("ui-field-error", "custom-error");
  custom.setAttribute("match", "false");
  wrapper.append(custom);
  return wrapper;
}

/** Writes a value into a field's control, only when it differs, so typing isn't disturbed. */
function writeValue(wrapper: HTMLElement, field: FormField, value: FormValue) {
  const type = field.type ?? "text";
  const control = wrapper.querySelector<Control>("[data-part='control']")!;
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

function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ shape: "", submitting: 0 }));

  if (!el.querySelector(":scope > form")) {
    memory.shape = "";
    const formEl = tag("form", "form");
    formEl.append(tag("fieldset", "fields"));
    const actions = tag("div", "actions");
    const button = (part: string, type: "submit" | "button", run?: (source: ChangeSource) => void) => {
      const wrapper = make("ui-button", part);
      const inner = tag("button");
      inner.type = type;
      wrapper.append(inner);
      if (run) wrapper.addEventListener("action", (event) => run((event as CustomEvent<UiActionDetail>).detail.source));
      return wrapper;
    };
    actions.append(
      button("submit", "submit"),
      button("reset", "button", (source) => instance.api.reset({ source })),
      button("cancel", "button", (source) => instance.api.cancel({ source })),
    );
    formEl.append(actions);
    // The browser checks each field first, and ui-sdk's Field shows what's wrong under it, so a
    // submit event only comes from a valid form.
    formEl.addEventListener("submit", (event) => {
      event.preventDefault();
      const submitter = (event as SubmitEvent).submitter;
      instance.api.sendValue(submitter ? { event, source: "virtual" } : {});
    });
    formEl.addEventListener("click", (event) => {
      // A busy form doesn't submit twice.
      if (instance.get().busy && (event.target as Element).closest("[data-part='submit']")) event.preventDefault();
    });
    el.replaceChildren(formEl);
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;
  const onEdit = (name: string, value: unknown, event: Event, source?: ChangeSource) => instance.api.setFieldValue(name, value, { event, source: source ?? "virtual" });

  const sync = () => {
    const { fields, value, errors, strings: s, label, resettable, cancelable, disabled, busy, submitting } = instance.get();
    const formEl = part<HTMLFormElement>("form");
    if (label) formEl.setAttribute("aria-label", label);
    else formEl.removeAttribute("aria-label");

    const shape = JSON.stringify([fields, s.choose]);
    if (shape !== memory.shape) {
      memory.shape = shape;
      part("fields").replaceChildren(...fields.map((field) => buildField(field, s, onEdit)));
    }
    const fieldset = part<HTMLFieldSetElement>("fields");
    fieldset.disabled = disabled;

    for (const field of fields) {
      const wrapper = fieldset.querySelector<Control>(`:scope > [data-name="${CSS.escape(field.name)}"]`);
      if (!wrapper) continue;
      writeValue(wrapper, field, value[field.name] ?? null);
      const message = errors[field.name] ?? "";
      const custom = wrapper.querySelector<HTMLElement>("[data-part='custom-error']")!;
      custom.textContent = message;
      custom.setAttribute("match", message ? "true" : "false");
      // While your code says it's wrong, the field shows it; otherwise it's the browser's to say.
      wrapper.invalid = message ? true : undefined;
    }

    const press = (name: string, text: string, shown: boolean) => {
      const wrapper = part(name);
      wrapper.hidden = !shown;
      const button = wrapper.querySelector("button")!;
      button.textContent = text;
      button.disabled = disabled;
    };
    press("submit", busy ? s.busy : s.submit, true);
    press("reset", s.reset, resettable);
    press("cancel", s.cancel, cancelable);
    const submit = part("submit").querySelector("button")!;
    // Busy keeps the button focusable, so focus doesn't drop to the page while it saves.
    if (busy) submit.setAttribute("aria-disabled", "true");
    else submit.removeAttribute("aria-disabled");
    submit.toggleAttribute("data-busy", busy);

    if (submitting !== memory.submitting) {
      memory.submitting = submitting;
      if (submitting) formEl.requestSubmit();
    }
  };

  sync();
  return instance.subscribe(sync);
}

const parts = createParts(form, {
  root: {
    tag: "uc-form",
    display: "block",
    events: { onValueChange: "valuechange", onSubmit: "formsubmit", onCancel: "formcancel" },
    state: {
      value: { get: (api) => api.getValue(), set: (api, value) => api.setValue(value) },
    },
    api: ["getValue", "setValue", "setFieldValue", "setErrors", "getErrors", "reset", "submit", "cancel"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcFormElement = parts.Root as unknown as { new (): UcFormElement; prototype: UcFormElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-form": UcFormElement;
  }
}
