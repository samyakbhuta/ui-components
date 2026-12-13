import { createChange, definePrimitive, dispatch, type ChangeSource } from "@ui-sdk/core";

/** The kinds of field `<uc-form>` builds, each from ui-sdk's own control. */
export type FormFieldType = "text" | "email" | "url" | "tel" | "password" | "search" | "number" | "date" | "textarea" | "select" | "radio" | "checkbox" | "switch";

/** The browser's own validation problems, each of which can have its own message. */
export type FormValidity = "valueMissing" | "typeMismatch" | "patternMismatch" | "tooShort" | "tooLong" | "rangeUnderflow" | "rangeOverflow" | "stepMismatch" | "badInput";

export const formValidity: FormValidity[] = ["valueMissing", "typeMismatch", "patternMismatch", "tooShort", "tooLong", "rangeUnderflow", "rangeOverflow", "stepMismatch", "badInput"];

/** A choice of a `select` or `radio` field. A string is both its value and its label. */
export type FormOption = string | { value: string; label: string; disabled?: boolean };

/** One field: what it's called, what kind it is, and the rules it keeps. */
export type FormField = {
  /** The key of its value, and the name it submits under. Keep them unique. */
  name: string;
  label: string;
  /** `text` by default. */
  type?: FormFieldType;
  /** A line under the field. */
  description?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  /** The choices of a `select` or `radio` field. */
  options?: FormOption[];
  /** Bounds of a `number` or `date` field. */
  min?: number | string;
  max?: number | string;
  step?: number | string;
  minLength?: number;
  maxLength?: number;
  /** A regular expression the whole value must match. */
  pattern?: string;
  /** A hint for the browser's autofill, like `"email"` or `"given-name"`. */
  autocomplete?: string;
  /** Lines a `textarea` shows. */
  rows?: number;
  /** Your own words for the browser's validation problems, like `{ valueMissing: "Enter your email." }`. */
  messages?: Partial<Record<FormValidity, string>>;
  /** `half` puts two fields side by side where there's room. `full` by default. */
  span?: "full" | "half";
};

/** One field's value: text, a number, true or false, or null for nothing. */
export type FormValue = string | number | boolean | null;
export type FormValues = Record<string, FormValue>;

/** Every word `<uc-form>` shows. Override any of them through `strings`. */
export type FormStrings = {
  submit: string;
  /** The submit button while `busy`. */
  busy: string;
  reset: string;
  cancel: string;
  /** The placeholder of a `select` with nothing chosen. */
  choose: string;
};

export const defaultFormStrings: FormStrings = {
  submit: "Save",
  busy: "Saving…",
  reset: "Reset",
  cancel: "Cancel",
  choose: "Choose…",
};

/** Why the values changed: someone edited a field (`input`), the form was reset (`reset`), or your code or an agent changed them (`imperative`). */
export type FormReason = "input" | "reset" | "press" | "imperative";

export type FormOptions = {
  fields?: FormField[];
  /** Controls every field's value. Edits only ask, through `onValueChange`, until you set the new value. */
  value?: FormValues;
  /** The values it starts with, and goes back to on Reset. Setting a new one loads it, like a record to edit. */
  defaultValue?: FormValues;
  /** The form's name, for screen readers and agents. */
  label?: string;
  /** Shows a Reset button. */
  resettable?: boolean;
  /** Shows a Cancel button, which fires `formcancel`. */
  cancelable?: boolean;
  /** Disables every field and button. */
  disabled?: boolean;
  /** While saving: the submit button says so and can't be pressed again. */
  busy?: boolean;
  strings?: Partial<FormStrings>;
  onValueChange?: (value: FormValues, details: { reason: FormReason; source: ChangeSource }) => void;
  onSubmit?: (value: FormValues, details: { reason: FormReason; source: ChangeSource }) => void;
  onCancel?: (value: FormValues, details: { reason: FormReason; source: ChangeSource }) => void;
};

/** The options of a field, each as `{ value, label, disabled }`. */
export const optionsOf = (field: FormField) =>
  (Array.isArray(field.options) ? field.options : []).map((option) => (typeof option === "string" ? { value: option, label: option, disabled: false } : { value: String(option.value), label: String(option.label ?? option.value), disabled: option.disabled === true }));

/** What a field holds when nothing is set: false for a checkbox or switch, null for a number or a choice, and empty text otherwise. */
export function emptyValue(field: FormField): FormValue {
  switch (field.type ?? "text") {
    case "checkbox":
    case "switch":
      return false;
    case "number":
    case "select":
    case "radio":
      return null;
    default:
      return "";
  }
}

/** A value as a field of that type holds it. */
export function toFieldValue(field: FormField, value: unknown): FormValue {
  if (value === undefined) return emptyValue(field);
  switch (field.type ?? "text") {
    case "checkbox":
    case "switch":
      return value === true || value === "true" || value === "on";
    case "number": {
      if (value === null || value === "") return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
    case "select":
    case "radio":
      return value === null || value === "" ? null : String(value);
    default:
      return value === null ? "" : String(value);
  }
}

/** Every field's value, from what was given, with the rest empty. Values for names that aren't fields are kept as they are. */
export function valuesFor(fields: FormField[], given: FormValues | undefined): FormValues {
  const values: FormValues = { ...(given ?? {}) };
  for (const field of fields) values[field.name] = toFieldValue(field, given?.[field.name]);
  return values;
}

function shown(options: FormOptions) {
  const fields = (Array.isArray(options.fields) ? options.fields : []).filter((field) => field && typeof field.name === "string" && field.name);
  return {
    fields,
    label: options.label ?? "",
    resettable: options.resettable === true,
    cancelable: options.cancelable === true,
    disabled: options.disabled === true,
    busy: options.busy === true,
    strings: { ...defaultFormStrings, ...options.strings } as FormStrings,
  };
}

export type FormState = ReturnType<typeof shown> & {
  value: FormValues;
  /** Where Reset goes back to: the default value. */
  initial: FormValues;
  /** Errors your code set, by field name. */
  errors: Record<string, string>;
  /** Bumped by `submit()`, so the render asks the native form to submit. */
  submitting: number;
};

export const form = definePrimitive({
  name: "form",
  options: {
    fields: "value",
    value: "value",
    defaultValue: "value",
    label: "string",
    resettable: "boolean",
    cancelable: "boolean",
    disabled: "boolean",
    busy: "boolean",
    strings: "value",
    onValueChange: "callback",
    onSubmit: "callback",
    onCancel: "callback",
  },
  controlled: ["value"],
  state: (options: FormOptions): FormState => {
    const base = shown(options);
    const initial = valuesFor(base.fields, options.defaultValue);
    const value = options.value === undefined ? initial : valuesFor(base.fields, options.value);
    return { ...base, value, initial, errors: {}, submitting: 0 };
  },
  sync: (options) => {
    const base = shown(options);
    return options.value === undefined ? base : { ...base, value: valuesFor(base.fields, options.value) };
  },
  api: (context) => {
    const change = createChange(context);
    const get = () => context.store.get();
    const fieldOf = (name: string) => {
      const field = get().fields.find((item) => item.name === name);
      if (!field) throw new Error(`No field "${name}". Fields: ${get().fields.map((item) => item.name).join(", ") || "none"}.`);
      return field;
    };
    // New fields take the values given for them, or start empty; a new default value loads.
    const shapeOf = (fields: FormField[]) => JSON.stringify(fields.map((field) => [field.name, field.type]));
    let names = shapeOf(get().fields);
    let defaults = context.options().defaultValue;
    context.onOptions((options) => {
      const fields = shown(options).fields;
      const next = shapeOf(fields);
      const controlled = options.value !== undefined;
      if (options.defaultValue !== defaults) {
        defaults = options.defaultValue;
        names = next;
        const initial = valuesFor(fields, defaults);
        context.store.set(controlled ? { initial, errors: {} } : { value: initial, initial, errors: {} });
        return;
      }
      if (next === names) return;
      names = next;
      const { value, initial } = get();
      context.store.set(controlled ? { initial: valuesFor(fields, initial) } : { value: valuesFor(fields, value), initial: valuesFor(fields, initial) });
    });
    return {
      /** Every field's value. */
      getValue: () => ({ ...get().value }),
      /** Sets every field's value and fires `valuechange`. Fields left out are emptied. */
      setValue(values: FormValues | null | undefined, options: { event?: Event; source?: ChangeSource } = {}) {
        const next = valuesFor(get().fields, values ?? {});
        return change("value", next, { reason: options.event || options.source ? "input" : "imperative", event: options.event, source: options.source });
      },
      /** Sets one field's value, as typing in it does, and fires `valuechange`. Clears an error your code set on it. */
      setFieldValue(name: string, value: unknown, options: { event?: Event; source?: ChangeSource; reason?: FormReason } = {}) {
        const field = fieldOf(name);
        const next = { ...get().value, [name]: toFieldValue(field, value) };
        const reason = options.reason ?? (options.event || options.source ? "input" : "imperative");
        const done = change("value", next, { reason, event: options.event, source: options.source });
        if (done && get().errors[name]) {
          const { [name]: _, ...rest } = get().errors;
          context.store.set({ errors: rest });
        }
        return done;
      },
      /** Shows errors from your code, like a server's, under their fields: `{ email: "That email is taken." }`. An empty object clears them. */
      setErrors(errors: Record<string, string> | null | undefined) {
        const known = new Set(get().fields.map((field) => field.name));
        context.store.set({ errors: Object.fromEntries(Object.entries(errors ?? {}).filter(([name, message]) => known.has(name) && message)) });
      },
      getErrors: () => ({ ...get().errors }),
      /** Goes back to the default value and fires `valuechange`. */
      reset(options: { event?: Event; source?: ChangeSource } = {}) {
        const { initial } = get();
        context.store.set({ errors: {} });
        return change("value", { ...initial }, { reason: "reset", event: options.event, source: options.source });
      },
      /**
       * Submits as the submit button does: the browser checks each field's rules first, shows what's
       * wrong under each field and focuses the first, and only a valid form fires `formsubmit`.
       */
      submit() {
        if (get().disabled || get().busy) return false;
        context.store.set({ submitting: get().submitting + 1 });
        return true;
      },
      /** Fires `formsubmit` with the values, once the render found them valid. Returns false when it was cancelled. */
      sendValue(options: { event?: Event; source?: ChangeSource } = {}) {
        // A busy form doesn't submit twice, even by Enter in a field.
        if (get().disabled || get().busy) return false;
        const reason = options.event || options.source ? "press" : "imperative";
        return !dispatch(context, "onSubmit", { ...get().value }, { reason, event: options.event, source: options.source });
      },
      /** Cancels, as the Cancel button does, and fires `formcancel`. */
      cancel(options: { event?: Event; source?: ChangeSource } = {}) {
        const reason = options.event || options.source ? "press" : "imperative";
        return !dispatch(context, "onCancel", { ...get().value }, { reason, event: options.event, source: options.source });
      },
    };
  },
  slots: (slot) => ({
    // The root carries the form's name, so screen readers and the agent bridge find the same one.
    root: slot({
      role: "form",
      attrs: (state) => ({ "aria-label": state.label || undefined, "data-busy": state.busy ? "" : undefined, "data-disabled": state.disabled ? "" : undefined }),
    }),
    // The native form: the browser checks each field before it fires submit, and ui-sdk's Field
    // shows what's wrong under it, so a submit event only comes from a valid form.
    body: slot({
      on: {
        submit: (event, { api }) => {
          event.preventDefault();
          api.sendValue((event as SubmitEvent).submitter ? { event, source: "virtual" } : {});
        },
      },
      bind: (el, part) => {
        let asked = part.store.get().submitting;
        return part.store.subscribe(() => {
          const { submitting } = part.store.get();
          if (submitting === asked) return;
          asked = submitting;
          (el as HTMLFormElement).requestSubmit();
        });
      },
    }),
    fields: slot({
      attrs: (state) => ({ disabled: state.disabled ? "" : undefined }),
    }),
    field: slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => {
        const field = state.fields.find((item) => item.name === part.key);
        return { "data-type": field?.type ?? "text", "data-span": field?.span === "half" ? "half" : "full" };
      },
    }),
    actions: slot({}),
  }),
  // An agent fills the fields themselves, which are ui-sdk controls; the form adds loading, errors and submitting.
  agent: { actions: ["setValue", "setFieldValue", "submit", "reset"] },
});
