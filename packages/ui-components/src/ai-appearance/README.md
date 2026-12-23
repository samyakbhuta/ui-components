# `<ai-appearance>`

An appearance picker an app drops into its own menu, settings or panel. People choose a look from tiles, each drawn in that theme's own colours and reading font, so they see it before they pick, and Light, Dark or Device. The picker applies the choice to the page and remembers it in this browser, and a script in `<head>` brings it back before the first paint, so the page never flashes the wrong look.

It's built as a ui-sdk primitive, `appearance` (in `picker.ts`), rendered as custom elements with ui-sdk's `createParts`. The tiles are ui-sdk's Radio Group and the modes ui-sdk's Segmented Control. The choice is kept by ui-sdk's `createPreference` (the theme) and `createColorScheme` (the mode), each saved with `createLocalStorage`, in `appearance.ts`.

```ts
import "@samyakbhuta/ui-components/ai-appearance"; // registers <ai-appearance>, and loads its CSS
```

```html
<ai-appearance></ai-appearance>
```

That's all a page needs to offer the package's four looks: Classic (no theme, the app's own look), Studio, Terminal and Paper. The themes' fonts aren't bundled; load them as the [Themes](../../../../docs/using-the-components.md#themes) section says, or the tiles and the page use the fallbacks.

## How it looks and behaves

- **The looks** are tiles: "Aa" in the theme's reading font, its accent and two quiet bars, and its name. The picked one has a ring and a ✓. The tiles follow Light and Dark too. Arrow keys move between them, like any radio group.
- **Light, Dark or Device** is a segmented control below them. Device, the default, follows the device's own setting.
- **Phones:** on a touch screen the tiles sit in one row of four, and every target is at least 44px tall, so the picker fits a menu that opens as a bottom sheet. Where the picker is narrower than `19.75rem`, like on a 320 or 375px phone, they go two by two so each name fits on one line. With a mouse they're two by two. Set `--ai-appearance-columns` to choose.
- **It applies the choice:** the theme's stylesheet goes in `<head>` (a `<link>` for a theme with an `href`, a `<style>` for one with `css`), `<html>` gets `data-ai-theme` and `data-color-scheme`, and `color-scheme` on `:root` follows the mode, so every `light-dark()` colour does too. A new `<link>` replaces the old one only once it has loaded, so nothing flashes between them.
- **It remembers the choice** in `localStorage`, as `ai-appearance:theme` and `ai-appearance:mode`, and other tabs follow it.
- **Every picker on a page stays in step**, like one in a desktop menu and one in a phone's sheet, since they share one appearance.

## Before the first paint

The picker applies the saved look once its script runs, which can be after the page first draws. To show the right look from the start, put the appearance's script in `<head>`, after the page's own stylesheets:

```ts
import { defaultAppearance } from "@samyakbhuta/ui-components/ai-appearance";

// On the server, or in a build step, as an inline script in <head>:
const head = `<script>${defaultAppearance().script()}</script>`;
```

The script reads the saved choice, puts `data-ai-theme` and `data-color-scheme` on `<html>` (through ui-sdk's `preferencesScript`), sets `color-scheme` from them, and puts the theme's stylesheet in `<head>`: a `<link>` with `blocking="render"` for a theme with an `href`, or a copy of a `css` theme that the picker saved when it applied it. It has no `<` in it, and nothing but the saved names and your themes' addresses changes it, so a page can paste its output once. Give it a `nonce` attribute if your Content Security Policy asks for one.

## Your own looks

Make one appearance for the app, in its own module, and give it to every picker:

```ts
import { createAppearance, defaultAppearanceThemes } from "@samyakbhuta/ui-components/ai-appearance";

export const appearance = createAppearance({
  themes: [
    // Rename Classic, and leave Terminal out.
    { value: "default", label: "Plain" },
    ...defaultAppearanceThemes.filter((theme) => theme.value === "studio" || theme.value === "paper"),
    // A look of your own, with the colours its tile is drawn in.
    {
      value: "voila",
      label: "Voilà",
      href: "/themes/voila.css",
      preview: { background: "light-dark(#fff, #111)", foreground: "light-dark(#111, #eee)", primary: "light-dark(#d33, #f88)" },
    },
  ],
  storageKey: "voila-appearance",
});
```

```ts
document.querySelector("ai-appearance")!.appearance = appearance;
```

- A theme is `{ value, label, href?, css?, preview? }`. One with neither `href` nor `css` puts no stylesheet on the page, like Classic.
- A tile is drawn from the theme's `preview`, and anything it leaves out is read from the `--ui-*` tokens in its `css` (`--ui-background`, `--ui-foreground`, `--ui-primary`, `--ui-muted`, `--ui-border`, `--ui-font-sans`, `--ui-font-reading`, `--ui-radius`), else a plain look. A theme with only an `href` needs its `preview`.
- `href` is the fastest to apply before the first paint. To use the package's own stylesheets that way, point each at its file, like `import studio from "@samyakbhuta/ui-components/themes/studio.css?url"` in Vite: `{ ...defaultAppearanceThemes[1], css: undefined, href: studio }`.
- `defaultTheme` and `defaultMode` choose where it starts, before anything is saved. `storageKey: ""` saves nothing.

To hide a look in one picker only, set its `themes` to the ones it should show.

## Attributes

It has no attributes of its own: everything it takes is an object, set as a property.

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `appearance` | `Appearance \| null` | Where the choice is kept and applied. Defaults to `defaultAppearance()`, shared by every picker that isn't given one. `null` keeps the choice in the picker alone and applies nothing. |
| `value` | `{ theme, mode }` | Controls the choice. A pick then only fires `appearancechange`, and nothing is applied or saved until you set `value` (and, to apply it, call `appearance.set()`). Leave it unset to let the picker apply and save. |
| `themes` | `AppearanceTheme[]` | The looks to show, to rename or hide some here. Defaults to the appearance's own. |
| `strings` | `Partial<AppearanceStrings>` | Words to replace; see below. |

## Methods

| Method | What it does |
| --- | --- |
| `api.getValue()` | The theme and mode picked now, as `{ theme, mode }`. |
| `api.setValue({ theme?, mode? })` | Picks as a press does, fires `appearancechange`, and applies and saves it unless the picker is controlled. Returns `false` when nothing changed or a listener cancelled it. |
| `api.setTheme(theme)`, `api.setMode(mode)` | The same, for one of them. |

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `appearancechange` | `{ value: { theme, mode }, reason, source }` | Someone picked a look or a mode (`reason` is ui-sdk's `"item-press"` or `"list-navigation"`), or code called `api.setValue()` (`"imperative"`). `source` says how: `"mouse"`, `"keyboard"`, `"agent"` and so on. Fires before anything is applied; `preventDefault()` keeps the current choice. |

Like ui-sdk's change events, it doesn't bubble: listen on the element. It fires only for picks in that picker. To hear every change, from any picker, another tab, the device or your code, subscribe to the appearance:

```ts
const stop = appearance.subscribe(({ theme, mode }) => saveToAccount({ theme, mode }));
```

## The appearance

`createAppearance(options)` and `defaultAppearance()` return an object with:

| Member | What it does |
| --- | --- |
| `themes` | The looks it offers. |
| `get()` | The choice now, `{ theme, mode }`. In the browser it's the saved one from the start. |
| `set({ theme?, mode? })` | Changes and saves the choice, and applies it while started. Every picker that shares it follows. |
| `subscribe(listener)` | Hears every change. Returns the function that stops it. |
| `start()` | Applies the choice to the page and keeps it applied. Every picker starts it while connected; call it yourself on pages without one, after the head script. Returns the function that stops it. |
| `script()` | The inline script for `<head>`; see [Before the first paint](#before-the-first-paint). |
| `theme`, `colorScheme` | ui-sdk's preference and color scheme underneath, for `<ui-preferences>` or a primitive's `follow`. |

None of it touches the page until `start()` or a picker runs, so it's safe to import on a server.

## Translation

| String | Default |
| --- | --- |
| `heading` | `Appearance`: the heading over both controls, which names the picker |
| `themes` | `Theme`: the tiles' group name, for screen readers and agents |
| `modes` | `Light or dark`: the segmented control's name |
| `light`, `dark`, `system` | `Light`, `Dark`, `Device` |
| `themeNames` | `{}`: names by theme value, like `{ default: "Standard", paper: "Papier" }`. A theme left out shows its `label`. |

## Accessibility

- The picker is a group named by its heading, "Appearance".
- The tiles are a ui-sdk Radio Group named "Theme": each tile is a radio named by the theme's name, inside a label, so a click anywhere on the tile picks it. The drawing is hidden from screen readers. Arrow keys move and pick, as in any radio group.
- Light, Dark and Device are a ui-sdk Segmented Control named "Light or dark".
- Agents set both through ui-sdk's agent bridge by name: `{ ref: "Theme", action: "setValue", args: ["Paper"] }`, with `source: "agent"` on `appearancechange`.
- On a touch screen every tile and mode is at least 44px tall.

## Styling

The CSS sits in the `ai-appearance` cascade layer. The picker takes the page's tokens for its own text, borders and ring, while each tile wears its own theme's.

**Custom properties:**
- `--ai-appearance-columns`: tiles per row (2 with a mouse, 4 on a touch screen, 2 where the picker is narrower than `19.75rem`)
- `--ai-appearance-ring`: the picked and focused tile's ring (defaults to `--ui-ring`, then `--ui-primary`)

**Parts:** each carries ui-sdk's `data-slot`: `appearance` on the element (with `data-theme` and `data-mode`), and `appearance-heading`, `appearance-themes` (around the `ui-radio-group`), `appearance-theme` (one per tile, with `data-value`), `appearance-preview`, `appearance-sample`, `appearance-bar`, `appearance-name` and `appearance-modes` (around the `ui-segmented-control`). A tile's colours are on its `appearance-theme` as `--_ai-appearance-background`, `-foreground`, `-primary`, `-muted`, `-border`, `-font`, `-reading-font` and `-radius`. Style the picked tile with `[data-slot="appearance-theme"]:has(ui-radio[data-checked])`.

## Tests

`ai-appearance.test.ts` covers:
- the group, the radios and the segmented control, and their names;
- picking a look and a mode: the stylesheet, `data-ai-theme`, `data-color-scheme`, `color-scheme` and what's saved;
- cancelling a pick, and controlled use;
- pickers sharing an appearance, and changes made in code;
- a saved choice on connect, your own looks, renames, hiding and translation;
- tiles drawn from each theme's tokens;
- the head script, with an `href` theme and a saved `css` one;
- agent use, and the primitive on a server.

The browser tests in `e2e/appearance.spec.ts` cover the docs page demo, a look and mode surviving a reload with no flash, contrast in light and dark, and a phone's row of four; `e2e/small-phone.spec.ts` covers a 320px phone.
