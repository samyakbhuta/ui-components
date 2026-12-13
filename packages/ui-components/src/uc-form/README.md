# `<uc-form>`

A whole form from a list of fields. Each field is a ui-sdk Field around ui-sdk's own control (Input, Textarea, Select, Radio Group, Checkbox or Switch), so its label, description and errors are wired up for you. The browser checks each field's rules when someone presses Save, and what's wrong shows under the field in your words or the browser's. Errors from your server show the same way.

It's built as a ui-sdk primitive, `form` (in `form.ts`), rendered as a custom element with ui-sdk's `createParts`. Labels, descriptions and messages are text, never HTML.

```ts
import "@samyakbhuta/ui-components/uc-form"; // registers <uc-form>, and loads its CSS
```

```html
<uc-form label="New person" resettable></uc-form>
```

```ts
const form = document.querySelector("uc-form")!;
form.fields = [
  { name: "name", label: "Full name", required: true, span: "half", messages: { valueMissing: "Enter a name." } },
  { name: "email", label: "Email", type: "email", required: true, span: "half" },
  { name: "team", label: "Team", type: "select", options: ["Research", "Platform", "Design"] },
  { name: "remote", label: "Works remotely", type: "switch" },
];
form.addEventListener("formsubmit", async (event) => {
  form.busy = true;
  const response = await fetch("/api/people", { method: "POST", body: JSON.stringify(event.detail.value) });
  form.busy = false;
  if (response.status === 409) form.api.setErrors({ email: "That email is already taken." });
});
```

To edit a record, set `value`. It loads without an event, and Reset goes back to it. [Building a page to edit records](../../../../docs/editing-records.md) does that with a `<uc-data-table>`, step by step, including a server's errors and adding new records.

## Fields

| Field | What it does |
| --- | --- |
| `name` | The key of its value, and the name it submits under. Keep them unique. |
| `label` | The field's label. |
| `type` | `text` (default), `email`, `url`, `tel`, `password`, `search`, `number`, `date`, `textarea`, `select`, `radio`, `checkbox` or `switch`. |
| `description` | A line under the field, which describes its control. |
| `placeholder` | For text boxes, and a `select` with nothing chosen. |
| `required`, `disabled`, `readOnly` | As on a native control. |
| `options` | The choices of a `select` or `radio`: strings, or `{ value, label, disabled? }`. |
| `min`, `max`, `step` | Bounds of a `number` or `date`. |
| `minLength`, `maxLength`, `pattern` | Rules for text. |
| `autocomplete` | A hint for the browser's autofill, like `"email"`. |
| `rows` | Lines a `textarea` shows; 4 by default. |
| `messages` | Your own words for the browser's problems: `valueMissing`, `typeMismatch`, `patternMismatch`, `tooShort`, `tooLong`, `rangeUnderflow`, `rangeOverflow`, `stepMismatch` and `badInput`. The browser's own message shows for any you leave out. |
| `span` | `half` puts two fields side by side where the form is at least 32rem wide. `full` by default. |

Each field's value is typed as it holds it: text for text boxes and dates (`"2026-03-01"`), a number or `null` for `number`, the chosen value or `null` for `select` and `radio`, and `true` or `false` for `checkbox` and `switch`.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `label` | none | The form's name, for screen readers and agents. |
| `resettable` | off | Shows Reset, which goes back to the values it started with or last loaded. |
| `cancelable` | off | Shows Cancel, which fires `formcancel`. |
| `disabled` | off | Disables every field and button. |
| `busy` | off | While saving: Save says so, stays focusable and won't submit again. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `fields` | `FormField[]` | The fields, in order. See [Fields](#fields). |
| `value` | `Record<string, string \| number \| boolean \| null>` | Every field's value. Setting it loads values, like a record to edit, without `valuechange`: fields left out are emptied, and errors are cleared. |
| `defaultValue` | the same | The values it starts with. Setting it again loads them. |
| `label`, `resettable`, `cancelable`, `disabled`, `busy` | | The same as the attributes. |
| `strings` | `Partial<FormStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.getValue()` | Every field's value. |
| `api.setValue(values)` | The same as setting `value`. |
| `api.setFieldValue(name, value)` | Sets one field, as typing in it does, and fires `valuechange`. Throws for a name it doesn't have. |
| `api.setErrors({ name: message })` | Shows errors from your code under their fields, until each field is edited. `{}` clears them. Names that aren't fields are ignored. |
| `api.getErrors()` | The errors your code set that still show. |
| `api.submit()` | Submits as Save does, through the browser's checks. Returns false while disabled or busy. |
| `api.reset()` | Goes back, as Reset does, and fires `valuechange`. |
| `api.cancel()` | Fires `formcancel`, as Cancel does. |

`valuesFor(fields, values)`, exported beside the element, types values the way the form does, for values from a server or a query string.

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `valuechange` | `{ value, reason, source }` | A field changed. `value` holds every field. `reason` is `"input"` for an edit, `"reset"` for Reset, and `"imperative"` for `api.setFieldValue()`. |
| `formsubmit` | `{ value, reason, source }` | Save was pressed, or `api.submit()` called, and every field passed the browser's checks. |
| `formcancel` | `{ value, reason, source }` | Cancel was pressed, or `api.cancel()` called. |

Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`. The controls inside fire their own `valuechange` and `checkedchange` too; check `event.target` when you capture.

## Translation

| String | Default |
| --- | --- |
| `submit` | `Save` |
| `busy` | `Saving…` |
| `reset` | `Reset` |
| `cancel` | `Cancel` |
| `choose` | `Choose…`: a `select`'s placeholder when the field has none |

## Accessibility

- It's a native `<form>`, named by `label`, so Enter in a text box submits and the browser's own checks run.
- ui-sdk's Field connects each label, description and error to its control with `aria-labelledby`, `aria-describedby` and `aria-invalid`. After a failed Save, the first field that's wrong takes focus.
- A checkbox or switch comes before its label, and pressing the label presses it. A radio group is named by its field's label.
- Busy keeps Save focusable, with `aria-disabled`, so focus doesn't drop to the page while it saves.
- Agents see each field as the ui-sdk control it is, named by its label, so they fill it with `setValue` and press Save; the form itself can `setValue`, `setFieldValue`, `submit` and `reset`.

## Styling

The CSS sits in the `uc-form` cascade layer. Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal and Paper presets in `themes/`) restyles it.

**Custom properties:**
- `--uc-form-border`: text boxes, choices and buttons (`--ui-input`)
- `--uc-form-muted`: descriptions and placeholders (`--ui-muted-foreground`)
- `--uc-form-hover`: hovered buttons and items, and read-only boxes (`--ui-muted`)
- `--uc-form-accent`, `--uc-form-accent-text`: Save, checked controls and focus rings (`--ui-primary`, `--ui-primary-foreground`)
- `--uc-form-error`: messages and invalid borders (`--ui-destructive`)
- `--uc-form-field-background`: text boxes and controls (`--ui-background`)
- `--uc-form-radius`

**Parts:** `form`, `fields` (a `<fieldset>`), each `field` (a `ui-field` with `data-name`, `data-type` and `data-span`) holding `label`, `control`, `inline` (a checkbox or switch with its label), `choice` (each radio), `select-trigger`, `chevron`, `popup`, `description`, `error` (one per browser problem) and `custom-error`; then `actions`, holding `submit`, `reset` and `cancel`.

## Tests

`uc-form.test.ts` covers each kind of field and how it's named and described, typed values, the browser's checks with your messages and focus on the first problem, loading a record and Reset, a default value, Cancel, errors from your code, busy and disabled, `api.submit()`, text that stays text, translation, agent use and the primitive on a server. `e2e/data.spec.ts` covers it in a real browser on the components page: filling it with the keyboard, a failed Save and contrast in light and dark in every theme.
