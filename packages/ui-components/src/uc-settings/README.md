# `<uc-settings>`

An app's settings in a modal dialog: a sidebar of sections, a search over every setting, and each setting with its control at the end of the line. Changes apply at once, with no Save. On a narrow screen it fills the window and shows one thing at a time: the list of sections, one of them, or what a search found.

It's built as a ui-sdk primitive, `settings` (in `settings.ts`), rendered as custom elements with ui-sdk's `createParts`, inside ui-sdk's Dialog. Every word is text, never HTML.

```ts
import "@samyakbhuta/ui-components/uc-settings"; // registers <uc-settings>, and loads its CSS
```

```html
<uc-settings shortcut="mod+,"></uc-settings>
```

```ts
const settings = document.querySelector("uc-settings")!;
settings.sections = [
  {
    id: "general",
    label: "General",
    icon: "general",
    items: [
      { id: "language", label: "Language", type: "select", description: "For menus, buttons and messages.", options: ["English", "Hindi", "Gujarati"], keywords: ["locale"] },
      { id: "enter", label: "Send with Enter", type: "switch", description: "Shift+Enter adds a new line." },
    ],
  },
  {
    id: "privacy",
    label: "Privacy",
    icon: "privacy",
    items: [{ id: "delete", label: "Delete all chats", type: "button", action: "Delete…", destructive: true, confirm: "Deletes every chat" }],
  },
];
settings.values = { language: "English", enter: true };
settings.addEventListener("settingchange", (event) => {
  const { setting, value } = event.detail.value;
  save(setting, value);
});
```

It has its own button, for a header. To open it from your own menu instead, set `no-button` and call `api.setOpen(true)`, or `api.show("privacy")` to open it at a section.

If saving fails, set the old value back in `values` and tell the person. To refuse a change right away, call `event.preventDefault()`.

## Sections

| Field | What it does |
| --- | --- |
| `id` | Keep it unique. |
| `label` | Its name in the sidebar and its heading. One word is best, like "Privacy". |
| `icon` | One of `general`, `account`, `people`, `billing`, `usage`, `appearance`, `notifications`, `privacy`, `model`, `keyboard`, `plugins`, `code` or `about`, or your own `<svg>` element, which is copied. |
| `description` | A line under its heading. |
| `keywords` | Other words that find the whole section. Never shown. |
| `separated` | A line above it in the sidebar, to start a new group. |
| `items` | Its settings, in order. |

## Settings

| Field | What it does |
| --- | --- |
| `id` | The setting's key in `values`. Keep it unique across every section. |
| `label` | Its name. |
| `type` | `switch`, `select`, `button`, `link`, or `text` (default), which only shows the value. |
| `description` | A line under its name, which describes its control. |
| `keywords` | Other words people may search for, like "dark mode" on Theme. Never shown. |
| `group` | Settings next to each other with the same group sit under it as a heading. |
| `disabled` | Shows it, but it can't be changed. Say why in `description`. |
| `options` | The choices of a `select`: strings, or `{ value, label, disabled? }`. |
| `action` | The words on a `button` or `link`. Its label without it. |
| `destructive` | Colours a `button` as something that deletes. |
| `confirm` | What a `button` does, for a person to agree to before an agent presses it. |
| `href`, `newTab` | Where a `link` goes. Only `http:`, `https:`, `mailto:` and relative addresses become links. |
| `content` | Your own element in place of a control, like an [`<ai-appearance>`](../ai-appearance/README.md). It's moved into the dialog, and stays the same element when `sections` changes. |
| `layout` | Where `content` goes: `row` (default) at the end of the line, `stack` under the name, or `bare` alone, for content that says its own name. |

To show what an account used and cost, put [`<uc-limit-bar>`](../uc-limit-bar/README.md) and [`<uc-daily-bars>`](../uc-daily-bars/README.md) in `content`, with `layout: "bare"`.

For a text field, or several that are saved together, put a ui-sdk Field or a [`<uc-form>`](../uc-form/README.md) in `content`. In React, render into the element with `createPortal`.

A destructive button only fires `settingaction`. Ask before you delete, with ui-sdk's Alert Dialog.

## Search

- Each word has to be found, in any order, in a setting's name, description, options, group or keywords, or in its section's name or keywords. A search for a section's name finds everything in it.
- Results keep their section headings and order, with the words marked in names and descriptions. They're the same controls, so they work right there.
- The sidebar keeps only the sections with a result, each with its count. Pressing one goes to it and clears the search.
- Enter moves to the first result's control. Escape clears the search, and a second Escape closes the dialog.
- `searchSettings(sections, query)`, exported beside the element, is the same search as a function.

Give a setting the words people would use for it. "Dark mode" should find Theme, and "mute" should find Play a sound.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `no-button` | off | Leaves out the button, for an app that opens the dialog itself. |
| `shortcut` | none | Keys that open it from anywhere on the page, like `mod+,`: Command on Apple platforms and Control elsewhere. |
| `open` | off | Whether the dialog is open. |
| `default-open` | off | Starts open. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `sections` | `SettingSection[]` | See [Sections](#sections) and [Settings](#settings). New words change in place, and focus stays where it was. |
| `values` | `Record<string, string \| boolean \| null>` | Every setting's value, by `id`. A new object loads without `settingchange`. After that the dialog keeps the person's changes itself; read them with `api.getValues()`. |
| `links` | `{ label, href, newTab? }[]` | Links at the foot of the sidebar, like "API keys". |
| `open` | `boolean` | Whether the dialog is open. Setting it doesn't fire `openchange`. |
| `noButton`, `shortcut` | | The same as the attributes. |
| `strings` | `Partial<SettingsStrings>` | Words to replace; see [Translation](#translation). |

## Methods

| Method | What it does |
| --- | --- |
| `api.setOpen(open)`, `api.getOpen()` | Opens or closes the dialog. It opens on the section last seen, without the last search. |
| `api.show(section)` | Opens the dialog at a section. Returns false when there's no such section. |
| `api.showSection(section)`, `api.getSection()` | Goes to a section, as the sidebar does. |
| `api.setSearch(text)`, `api.getSearch()` | Searches, as typing does. |
| `api.setValue(setting, value)` | Changes a setting and fires `settingchange`. |
| `api.getValues()` | Every setting's value. |
| `api.act(setting)` | Presses a setting's button. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `settingchange` | `{ value: { setting, value }, reason, source }` | A setting was changed. `preventDefault()` keeps the old value. |
| `settingaction` | `{ value, reason, source }` | A setting's button was pressed. `value` is the setting's `id`. |
| `sectionchange` | `{ value, reason, source }` | Another section was opened. `value` is its `id`. |
| `openchange` | `{ value, reason, source }` | The dialog opened or closed. `reason` is ui-sdk's, like `trigger-press` or `escape-key`. |

Like ui-sdk's change events, these don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

## Translation

| String | Default |
| --- | --- |
| `title` | `Settings`: the button and the dialog's title |
| `close` | `Close` |
| `search` | `Search settings` |
| `clearSearch` | `Clear search` |
| `sections` | `Sections`: the sidebar's name for screen readers |
| `back` | `All settings`: back to the list, on a narrow screen |
| `found(count)` | `3 settings found` |
| `empty(query)` | `No settings match “query”.` |
| `emptyHint` | `Try another word, or clear the search to see every section.` |
| `choose` | `Choose…`: a `select` with nothing chosen |
| `newTab` | `(opens in a new tab)` |

## Accessibility

- ui-sdk's Dialog keeps focus inside, closes on Escape and returns focus to what opened it. With a mouse or keyboard, focus starts in the search box; a touch focuses the dialog, so the on-screen keyboard stays down.
- The sidebar is a navigation of buttons, with `aria-current` on the open section. It isn't a tab list, because a search shows several sections at once.
- Each switch and select is a ui-sdk Field, named by its label and described by its description. A button like "Delete…" is described by its setting's name.
- How many settings a search found is a status, so screen readers hear it.
- On a narrow screen, opening a section focuses its heading, and going back focuses the section it came from. Android's Back leaves the section first, then the dialog.
- On a touch screen each of its own controls takes a tap of at least 44px.
- An agent does all of it by name, through ui-sdk's own parts: it opens "Settings", presses a section or fills "Search settings", then changes each control by its label. Its changes fire the same events, with `source: "agent"`. Give every setting a label of its own, and a `confirm` to a button an agent must not press alone.

## Styling

The CSS sits in the `uc-settings` cascade layer. Each colour falls back to one of ui-sdk's `--ui-*` tokens, then to the browser's own colours, so a ui-sdk theme (or the Studio, Terminal, Paper and Comic presets in `themes/`) restyles it.

**Custom properties:**
- `--uc-settings-width`, `--uc-settings-height`: the dialog's size, `60rem` by `42rem` where there's room. It's the same for every section, so it doesn't jump.
- `--uc-settings-background`, `--uc-settings-sidebar`: the dialog (`--ui-background`) and its sidebar
- `--uc-settings-border`: lines (`--ui-border`)
- `--uc-settings-control`: the edges of controls, and a switch that's off (`--ui-muted-foreground`, since some themes' `--ui-input` is too faint for a switch)
- `--uc-settings-muted`: descriptions, counts and links (`--ui-muted-foreground`)
- `--uc-settings-hover`, `--uc-settings-current`: a hovered control (`--ui-muted`) and the open section
- `--uc-settings-accent`: a switch that's on, and focus rings (`--ui-primary`)
- `--uc-settings-destructive`: a destructive button (`--ui-destructive`)
- `--uc-settings-mark`: the words a search found (`--ui-accent-soft`)
- `--uc-settings-backdrop`: the dimmed page (`--ui-overlay`)
- `--uc-settings-radius` (`--ui-radius`)

**Parts**, each with its `data-slot`: `settings` (`<uc-settings>`), `settings-layout` (`data-view` is `list`, `section` or `results`), `settings-sidebar`, `settings-nav`, `settings-nav-item` (`data-current`, `data-separated`), `settings-nav-label`, `settings-nav-count`, `settings-links`, `settings-main`, `settings-back`, `settings-results`, `settings-status`, `settings-hint`, `settings-section`, `settings-heading`, `settings-description`, `settings-group`, `settings-group-heading`, `settings-item` (`data-type`, `data-layout`), `settings-item-label`, `settings-item-description`, `settings-value` and `settings-content`, around ui-sdk's `dialog-*`, `input-*`, `field-*`, `switch`, `select-*` and `button`.

## Tests

`uc-settings.test.ts` covers opening, sections, changes and refusing them, loading values, the search, buttons and links, your own content, focus through new data and after closing, the keyboard, the shortcut, translation, an agent doing all of it by name and the primitive on a server. `e2e/settings.spec.ts` covers it in a real browser on the components page: the search from the keyboard, the phone layout and its focus, tap sizes, ui-sdk's stylesheet, and contrast in light and dark in every theme.
