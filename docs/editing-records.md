# Building a page to edit records

Most apps have a page like this somewhere: a list of things on one side, and a form to change the one you picked. This guide builds one from [`<uc-data-table>`](../packages/ui-components/src/uc-data-table/README.md) and [`<uc-form>`](../packages/ui-components/src/uc-form/README.md), a step at a time. By the end you'll have a page that:

- lists people in a table you can sort, search and page through;
- opens the person you select in a form;
- checks the form before saving, shows a server's errors under the right field, and writes the change back into the table;
- adds new people, and keeps its sort, search and page in the address, so a reload or a shared link opens the same view.

You can try the finished idea on the [components page](https://uicomponents.samyak.net/experiments/ai-composer.html#data-and-form).

This guide covers:

1. [Set up](#set-up)
2. [Show the records](#show-the-records)
3. [Edit the selected one](#edit-the-selected-one)
4. [Save it](#save-it)
5. [Add a new record](#add-a-new-record)
6. [Keep the view in the address](#keep-the-view-in-the-address)
7. [The whole page](#the-whole-page)
8. [Going further](#going-further)

## Set up

Install the package with ui-sdk beside it, as [Using the components](using-the-components.md#option-1-install-the-package) shows, then import the two components. Each import registers its tag and adds its styles; there's no CSS to set up.

```ts
import "@samyakbhuta/ui-components/uc-data-table";
import "@samyakbhuta/ui-components/uc-form";
```

Then put both on the page. The form starts hidden, and a line says what to do until something is selected:

```html
<uc-data-table caption="People" searchable selectable="single" page-size="10"></uc-data-table>
<uc-form label="Edit person" cancelable resettable hidden></uc-form>
<p id="hint">Select a person to edit them.</p>
```

- `selectable="single"` gives each row a checkbox, and selecting one unselects the rest.
- `page-size="10"` shows ten rows at a time, with pages under the table.
- `cancelable` and `resettable` add Cancel and Reset beside Save.

## Show the records

A table needs two things: its columns and its rows. A column names the field it shows, its heading, and its `type`, which decides how values are written, aligned and sorted:

```js
const table = document.querySelector("uc-data-table");

table.columns = [
  { key: "name", label: "Name" },
  { key: "team", label: "Team" },
  { key: "salary", label: "Salary", type: "currency", decimals: 0 },
  { key: "joined", label: "Joined", type: "date" },
  { key: "remote", label: "Remote", format: (value) => (value ? "Yes" : "No") },
];

let people = [
  { id: "ada", name: "Ada Lovelace", email: "ada@example.com", team: "Research", salary: 128000, joined: "2021-03-01", remote: true },
  { id: "grace", name: "Grace Hopper", email: "grace@example.com", team: "Platform", salary: 142000, joined: "2019-07-15", remote: false },
  { id: "rene", name: "René Descartes", email: "rene@example.com", team: "Design", salary: 118500, joined: "2024-11-20", remote: false },
];
table.rows = people;
```

Each row's `id` keeps it apart from the others. If your records use another field, say so with `row-key`, like `<uc-data-table row-key="uuid">`.

Rows are plain objects, and a row can hold fields no column shows, like `email` here: the form will edit it. Every cell is written as text, so a name like `<b>Ada</b>` shows those characters rather than bold text.

Now people can sort by any heading, search every column (typing "rene" finds "René"), and page through. None of it needs code.

## Edit the selected one

When the selection changes, the table fires `selectedchange` with every selected row's `id`. With `single` there's at most one. Load that person into the form by setting its `defaultValue`:

```js
const form = document.querySelector("uc-form");
const hint = document.querySelector("#hint");

form.fields = [
  { name: "name", label: "Full name", required: true, span: "half", messages: { valueMissing: "Enter a name." } },
  { name: "email", label: "Email", type: "email", required: true, span: "half" },
  { name: "team", label: "Team", type: "select", required: true, options: ["Research", "Platform", "Design"] },
  { name: "joined", label: "Joined", type: "date", span: "half" },
  { name: "salary", label: "Salary", type: "number", min: 0, step: 500, span: "half", description: "Yearly, in US dollars." },
  { name: "remote", label: "Works remotely", type: "switch" },
];

function edit(id) {
  form.hidden = !id;
  hint.hidden = Boolean(id);
  if (id) form.defaultValue = { ...people.find((person) => person.id === id) };
}

table.addEventListener("selectedchange", (event) => edit(event.detail.value[0]));
```

Setting `defaultValue` loads the record without firing any event, and it becomes what Reset goes back to. Each new object loads again, so the copy (`{ ...person }`) makes picking the same person twice start over. Fields the record doesn't have are emptied, and fields the form doesn't have, like `id`, are kept in the form's value as they are.

The form keeps its own value as people type. To own it instead, like a form library or a store does, set `value` and set it again in each `valuechange`: the form then shows only what you set.

Each field's value comes back typed as the field holds it: text for text boxes and dates, a number (or `null`) for `salary`, and `true` or `false` for the switch. So what the form gives you can go straight back into a row.

Cancel should close the form and clear the selection:

```js
form.addEventListener("formcancel", () => {
  const [id] = table.api.getSelected();
  if (id) table.api.select(id, false);
  edit(undefined);
});
```

## Save it

Save runs the browser's own checks first. A required field left empty, or an email that isn't one, stops the save: the message shows under the field, in your words where you gave some (`messages`) and the browser's otherwise, and the first field that's wrong takes focus. Only a form that passes fires `formsubmit`, with every field's value.

That's where you send it to your server. Set `busy` while you wait: Save says "Saving…" and can't be pressed twice. If the server refuses a value, show its message under that field with `api.setErrors()`. The message stays until someone edits the field.

```js
form.addEventListener("formsubmit", async (event) => {
  const changes = event.detail.value;
  form.busy = true;
  try {
    const saved = await save(changes);
    people = people.map((person) => (person.id === saved.id ? saved : person));
    table.rows = people;
    // What was saved is the new starting point for Reset.
    form.defaultValue = saved;
  } catch (error) {
    if (error.field) form.api.setErrors({ [error.field]: error.message });
  } finally {
    form.busy = false;
  }
});
```

Setting `rows` again updates the table in place. It keeps rows by `id`, so the sort, the search, the page and the selection all stay where they were, and so does keyboard focus.

`save()` is yours: it might `fetch()` your API. Here's a stand-in that takes a moment and refuses an email someone else already has, so you can see an error:

```js
function save(changes) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const taken = people.find((person) => person.email === changes.email && person.id !== changes.id);
      if (taken) reject({ field: "email", message: `${taken.name} already uses this email.` });
      else resolve({ ...changes, id: changes.id ?? crypto.randomUUID() });
    }, 400);
  });
}
```

Because the form keeps the `id` it was loaded with, `changes.id` says which person was edited. A new person has none yet, so the stand-in makes one.

## Add a new record

A New button clears the selection and opens an empty form. Empty means every field in the type it holds: empty text, `null` for the select and the number, `false` for the switch.

```html
<button type="button" id="new">New person</button>
```

```js
document.querySelector("#new").addEventListener("click", () => {
  const [id] = table.api.getSelected();
  if (id) table.api.select(id, false);
  form.hidden = false;
  hint.hidden = true;
  form.defaultValue = {};
  form.querySelector("input")?.focus();
});
```

Saving it goes through the same `formsubmit` listener. The stand-in gives the new person an `id`, but they're not in `people` yet, so the listener needs to add them rather than replace someone. Change its first lines to:

```js
const saved = await save(changes);
const exists = people.some((person) => person.id === saved.id);
people = exists ? people.map((person) => (person.id === saved.id ? saved : person)) : [...people, saved];
table.rows = people;
if (exists) form.defaultValue = saved;
else table.api.select(saved.id, true);
```

Selecting the new row loads it into the form, through `selectedchange`, like any other.

## Keep the view in the address

So far the table keeps its own sort, search and page. To keep them in the address instead, so a reload or a shared link opens the same view, read them from the address as the page starts, and write each change back:

```js
const address = new URL(location.href);
table.sort = address.searchParams.get("sort") ?? "";
table.search = address.searchParams.get("q") ?? "";
table.page = Number(address.searchParams.get("page") ?? 1);

function remember(name, value) {
  if (value) address.searchParams.set(name, value);
  else address.searchParams.delete(name);
  history.replaceState(null, "", address);
}

table.addEventListener("sortchange", (event) => {
  const sort = event.detail.value;
  table.sort = sort ?? "";
  remember("sort", sort ? `${sort.column} ${sort.direction}` : "");
});
table.addEventListener("searchchange", (event) => {
  table.search = event.detail.value;
  remember("q", event.detail.value);
});
table.addEventListener("pagechange", (event) => {
  table.page = event.detail.value;
  remember("page", event.detail.value > 1 ? String(event.detail.value) : "");
});
```

Once you set `sort`, `search` or `page`, the table shows what you set and only asks for changes through its events, so each listener sets the new value back. That's also the place to refuse one: call `event.preventDefault()` instead, and nothing changes. The sort takes words, like `salary descending`, or an object, `{ column, direction }`.

A new search goes back to page 1 on its own: the table fires `pagechange` with the reason `"search"`, so the address follows.

## The whole page

Here's everything together, as one page.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>People</title>
    <style>
      :root { color-scheme: light dark; }
      body { max-width: 72rem; margin: 2rem auto; padding: 0 1rem; font-family: system-ui, sans-serif; }
      .editor { display: grid; gap: 2rem; }
      @media (min-width: 64rem) { .editor { grid-template-columns: 3fr 2fr; align-items: start; } }
    </style>
  </head>
  <body>
    <button type="button" id="new">New person</button>
    <div class="editor">
      <uc-data-table caption="People" searchable selectable="single" page-size="10"></uc-data-table>
      <div>
        <uc-form label="Edit person" cancelable resettable hidden></uc-form>
        <p id="hint">Select a person to edit them.</p>
      </div>
    </div>
    <script type="module">
      import "@samyakbhuta/ui-components/uc-data-table";
      import "@samyakbhuta/ui-components/uc-form";

      const table = document.querySelector("uc-data-table");
      const form = document.querySelector("uc-form");
      const hint = document.querySelector("#hint");

      table.columns = [
        { key: "name", label: "Name" },
        { key: "team", label: "Team" },
        { key: "salary", label: "Salary", type: "currency", decimals: 0 },
        { key: "joined", label: "Joined", type: "date" },
        { key: "remote", label: "Remote", format: (value) => (value ? "Yes" : "No") },
      ];
      let people = [
        { id: "ada", name: "Ada Lovelace", email: "ada@example.com", team: "Research", salary: 128000, joined: "2021-03-01", remote: true },
        { id: "grace", name: "Grace Hopper", email: "grace@example.com", team: "Platform", salary: 142000, joined: "2019-07-15", remote: false },
        { id: "rene", name: "René Descartes", email: "rene@example.com", team: "Design", salary: 118500, joined: "2024-11-20", remote: false },
      ];
      table.rows = people;

      form.fields = [
        { name: "name", label: "Full name", required: true, span: "half", messages: { valueMissing: "Enter a name." } },
        { name: "email", label: "Email", type: "email", required: true, span: "half" },
        { name: "team", label: "Team", type: "select", required: true, options: ["Research", "Platform", "Design"] },
        { name: "joined", label: "Joined", type: "date", span: "half" },
        { name: "salary", label: "Salary", type: "number", min: 0, step: 500, span: "half", description: "Yearly, in US dollars." },
        { name: "remote", label: "Works remotely", type: "switch" },
      ];

      function edit(id) {
        form.hidden = !id;
        hint.hidden = Boolean(id);
        if (id) form.defaultValue = { ...people.find((person) => person.id === id) };
      }
      table.addEventListener("selectedchange", (event) => edit(event.detail.value[0]));

      form.addEventListener("formcancel", () => {
        const [id] = table.api.getSelected();
        if (id) table.api.select(id, false);
        edit(undefined);
      });

      document.querySelector("#new").addEventListener("click", () => {
        const [id] = table.api.getSelected();
        if (id) table.api.select(id, false);
        form.hidden = false;
        hint.hidden = true;
        form.defaultValue = {};
        form.querySelector("input")?.focus();
      });

      // A stand-in for your server: it takes a moment, and refuses an email someone else has.
      function save(changes) {
        return new Promise((resolve, reject) => {
          setTimeout(() => {
            const taken = people.find((person) => person.email === changes.email && person.id !== changes.id);
            if (taken) reject({ field: "email", message: `${taken.name} already uses this email.` });
            else resolve({ ...changes, id: changes.id ?? crypto.randomUUID() });
          }, 400);
        });
      }

      form.addEventListener("formsubmit", async (event) => {
        form.busy = true;
        try {
          const saved = await save(event.detail.value);
          const exists = people.some((person) => person.id === saved.id);
          people = exists ? people.map((person) => (person.id === saved.id ? saved : person)) : [...people, saved];
          table.rows = people;
          if (exists) form.defaultValue = saved;
          else table.api.select(saved.id, true);
        } catch (error) {
          if (error.field) form.api.setErrors({ [error.field]: error.message });
        } finally {
          form.busy = false;
        }
      });

      // The sort, search and page live in the address.
      const address = new URL(location.href);
      table.sort = address.searchParams.get("sort") ?? "";
      table.search = address.searchParams.get("q") ?? "";
      table.page = Number(address.searchParams.get("page") ?? 1);
      function remember(name, value) {
        if (value) address.searchParams.set(name, value);
        else address.searchParams.delete(name);
        history.replaceState(null, "", address);
      }
      table.addEventListener("sortchange", (event) => {
        const sort = event.detail.value;
        table.sort = sort ?? "";
        remember("sort", sort ? `${sort.column} ${sort.direction}` : "");
      });
      table.addEventListener("searchchange", (event) => {
        table.search = event.detail.value;
        remember("q", event.detail.value);
      });
      table.addEventListener("pagechange", (event) => {
        table.page = event.detail.value;
        remember("page", event.detail.value > 1 ? String(event.detail.value) : "");
      });
    </script>
  </body>
</html>
```

`src/editing-records.test.ts` runs this page in the test suite: it selects a row, edits it, saves, sees a taken email refused, adds a person and checks the address, so the page here keeps working as the components change.

## Going further

- **Pick several rows.** `selectable="multiple"` adds Select all, which takes every row the search matches, on every page. `table.api.getSelectedRows()` hands you the rows, for a Delete or an Export button.
- **Your own text in a cell.** A column's `format(value, row)` returns the text to show, like "Yes" and "No" above. It sorts by that text, too.
- **Money in another currency.** Set `currency="EUR"` on the table, or `currency` on one column. `locale="en-IN"` writes numbers the Indian way, in lakhs and crores.
- **A long form.** `span: "half"` puts two fields side by side where the form is at least 32rem wide; on a phone they stack.
- **Your own words.** Both components take `strings`, for every word they show, like `form.strings = { submit: "Save changes" }`.
- **Themes.** Both read ui-sdk's `--ui-*` tokens, so the Studio, Terminal, Paper and Comic themes restyle them with the chat; see [Creating your own theme](creating-a-theme.md).
- **Agents.** Both work with ui-sdk's agent bridge: an agent can sort, search, page and select rows by name, fill each field with `setValue`, and press Save. See [AI agents](using-the-components.md#ai-agents).
