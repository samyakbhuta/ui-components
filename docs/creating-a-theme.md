# Creating your own theme

A theme for the chat is one stylesheet that sets ui-sdk's `--ui-*` tokens: a handful of colours, plus fonts and corners if you like. Every component reads those tokens, so one file restyles the whole chat, and any ui-sdk components on the same page match it.

This guide covers:

1. [How the chat picks its colours](#how-the-chat-picks-its-colours)
2. [The tokens](#the-tokens)
3. [A theme from scratch](#a-theme-from-scratch)
4. [Light and dark](#light-and-dark)
5. [Starting from a preset](#starting-from-a-preset)
6. [Checking it's readable](#checking-its-readable)
7. [Going further](#going-further)

To see four finished themes first, try Studio, Terminal, Paper and Comic at https://uicomponents.samyak.net/themes.html. [Using the components](using-the-components.md#themes) shows how to add one.

## How the chat picks its colours

For each colour, a component looks in three places, and uses the first one that's set:

1. **Its own property**, like `--ai-composer-accent` on `ai-composer`. Use these to change one part of one component.
2. **A ui-sdk token**, like `--ui-primary`. Use these for a theme: one value reaches every component.
3. **Your browser's colours**, when neither is set. This is the plain look you get with no theme.

So a theme only has to set tokens. You never need `!important`: each component's own CSS sits in a cascade layer, and your stylesheet beats it.

## The tokens

These are the tokens the components read. The first group is ui-sdk's own; the second are tokens the package's themes add, which ui-sdk doesn't have yet.

| Token | What it colours |
| --- | --- |
| `--ui-background` | The page behind the chat. The floating message box in the package's themes fades the conversation into it. |
| `--ui-foreground` | Text. |
| `--ui-muted` | Quiet fills: hovered buttons, code blocks, the chips in the message box. |
| `--ui-muted-foreground` | Quieter text: times, hints, "Thinking…", labels. |
| `--ui-border` | Lines around cards, code blocks, sources and suggestions. |
| `--ui-input` | The message box's border, and the rings of radio buttons and checkboxes. |
| `--ui-primary` | The accent: Send, Allow once, the chosen answer to a question. |
| `--ui-primary-foreground` | Text and icons on the accent, like the arrow on Send. |
| `--ui-destructive` | Errors, a denied approval or rejected plan, voice recording. |
| `--ui-font-sans`, `--ui-font-mono` | Fonts, in the package's themes. |
| `--ui-radius` | How round the corners are, in the package's themes. The chat list and Reminders always follow it, with 0.5rem when it isn't set. |

| Token | What it colours |
| --- | --- |
| `--ui-surface` | Raised things: the message box, approval, plan and tool-call cards, menus, dialogs, fields and plain buttons. Without it the cards use `--ui-muted`, and the rest `--ui-background`. |
| `--ui-accent-soft` | A quiet tint of the accent, for your own messages and source numbers. Without it they use `--ui-muted`. |
| `--ui-success` | Allowed, accepted, a finished tool call. |
| `--ui-info` | Something waiting for you, like a question, an approval or a plan, and links in plans. |
| `--ui-warning` | Warning notices, like a usage limit. |
| `--ui-font-reading` | The face replies are set in, in the package's themes. Without it, `--ui-font-sans`. |
| `--ui-shadow-raised` | The shadow under floating things, in the package's themes. |
| `--ui-blur` | How much the floating message box blurs what's behind it, in the package's themes. |

The tokens marked "in the package's themes" do something only when you also use the themes' shared stylesheet; see [Starting from a preset](#starting-from-a-preset). On their own, the components read only the colours.

## A theme from scratch

Here's a whole theme: a violet accent on a cool white page, with a dark mode. Save it as `my-theme.css` and import it after the components.

```css
:root {
  color-scheme: light dark;

  --ui-background: light-dark(#fbfaff, #16141c);
  --ui-surface: light-dark(#ffffff, #201d28);
  --ui-foreground: light-dark(#1d1a24, #ece9f2);
  --ui-muted: light-dark(#f0eef5, #2a2633);
  --ui-muted-foreground: light-dark(#5f5a6b, #a49fb0);
  --ui-border: light-dark(#e2dfe9, #34303e);
  --ui-input: light-dark(#a8a3b4, #57516a);

  --ui-primary: light-dark(#6d28d9, #c4b5fd);
  --ui-primary-foreground: light-dark(#ffffff, #1e1b4b);
  --ui-accent-soft: light-dark(#ede9fe, #2e2550);

  --ui-destructive: light-dark(#b3261e, #ff8a80);
  --ui-success: light-dark(#1f7a35, #7fd08f);
  --ui-info: light-dark(#6d28d9, #c4b5fd);
  --ui-warning: light-dark(#8a5300, #f0b35a);
}

body {
  background: var(--ui-background);
  color: var(--ui-foreground);
}
```

```js
import "@samyakbhuta/ui-components";
import "./my-theme.css";
```

**What's going on:**

- Every colour comes in a pair, `light-dark(light, dark)`: one for light mode, one for dark. See [Light and dark](#light-and-dark).
- `--ui-info` is the accent here too, so whatever's waiting for you is in your brand's colour.
- The `body` rule gives the page the theme's background, since the components only colour themselves.

Set the colours you care about and leave out the rest: anything you skip falls back to the browser's colours, as before.

## Light and dark

`light-dark()` picks its first colour in light mode and its second in dark mode, following the page's `color-scheme`:

| You want | Set |
| --- | --- |
| To follow the device | `:root { color-scheme: light dark; }` |
| Always light | `:root { color-scheme: light; }` |
| Always dark | `:root { color-scheme: dark; }` |
| A switch on your page | `color-scheme` on `<html>` from your script, like `document.documentElement.style.colorScheme = "dark"` |

**Set `color-scheme` on `:root` (the `<html>` element), not on `body`.** Some build tools, Vite and Next among them, rewrite `light-dark()` into variables for older browsers. Those work out each token's colour on the element that declares it, which is `:root` here, so a `color-scheme` set only on `body` comes too late and every token goes blank. On `:root`, it works with every tool.

Only want one mode? Use plain colours instead of `light-dark()`, and set `color-scheme` to match, so the browser's own scrollbars and form fields match too.

## Starting from a preset

The package's themes, `studio.css`, `terminal.css`, `paper.css` and `comic.css`, are each a set of tokens plus a shared stylesheet, `base.css`, that adds the rest of the look: the message box floating over the conversation, soft shadows, the fonts and corners from the tokens, and motion. There are three ways to build on them.

**Change a few tokens of a preset.** Import the preset, then your changes after it:

```js
import "@samyakbhuta/ui-components/themes/studio.css";
import "./my-changes.css";
```

```css
/* my-changes.css: Studio, in violet, with rounder corners. */
:root {
  /* The presets leave color-scheme to you; this follows the device. */
  color-scheme: light dark;
  --ui-primary: light-dark(#6d28d9, #c4b5fd);
  --ui-primary-foreground: light-dark(#ffffff, #1e1b4b);
  --ui-accent-soft: light-dark(#ede9fe, #2e2550);
  --ui-info: var(--ui-primary);
  --ui-radius: 1.25rem;
}
```

**Your own colours, the presets' look.** Import `base.css` yourself, with your tokens beside it. This is how the presets are built:

```css
@import "@samyakbhuta/ui-components/themes/base.css";

:root {
  /* Your colours, as in "A theme from scratch". Then the tokens base.css also reads: */
  --ui-radius: 0.75rem;
  --ui-font-sans: "Inter", system-ui, sans-serif;
  --ui-font-mono: ui-monospace, monospace;
  --ui-font-size: 0.9375rem;
  --ui-line-height: 1.6;
  --ui-shadow-raised: 0 1px 2px rgb(0 0 0 / 0.08), 0 8px 24px -8px rgb(0 0 0 / 0.16);
  --ui-blur: 16px;
}
```

`base.css` reads every token in the two tables above, and `--ui-font-size` and `--ui-line-height`, so set them all. Leave `--ui-font-reading` out to set replies in `--ui-font-sans`. With `base.css`, the message box floats over the conversation inside `<ai-chat>`, so give `<ai-chat>` a height, as you would anyway.

**Copy a preset and edit it.** The files are in `node_modules/@samyakbhuta/ui-components/dist/themes/`. Copy one into your project, change its first line to `@import "@samyakbhuta/ui-components/themes/base.css";`, and change anything below it. Terminal, Paper and Comic also show how to restyle parts beyond tokens, like Terminal's `›` before your messages and Comic's speech balloons.

**Fonts aren't included in any of these.** Name the faces you want in the font tokens, and load them yourself, for example from Fontsource.

## Checking it's readable

Pick colours with enough contrast in both modes. These are the pairs that matter most:

| Text | On | At least |
| --- | --- | --- |
| `--ui-foreground` | `--ui-background` and `--ui-surface` | 4.5:1, ideally 7:1 |
| `--ui-muted-foreground` | `--ui-background`, `--ui-surface` and `--ui-muted` | 4.5:1 |
| `--ui-primary-foreground` | `--ui-primary` | 4.5:1 |
| `--ui-primary`, `--ui-info`, `--ui-success`, `--ui-destructive`, `--ui-warning` | `--ui-surface` | 4.5:1 |

Any contrast checker works, like the one in your browser's developer tools: inspect a piece of text and look at its colour.

The code colours in replies keep their own defaults, which pass on light and dark backgrounds. If yours are unusual, set them too; [`<ai-message>`'s README](../packages/ui-components/src/ai-message/README.md#syntax-colouring) lists them.

## Going further

- **One chat, not the whole page:** set the tokens on that chat instead of `:root`, like `ai-chat.support { --ui-primary: … }`. Everything inside it takes them. Keep `color-scheme` on `:root`.
- **One part of one component:** its own `--ai-*` properties win over the tokens. Each component's README lists them under Styling, with the `data-part` names for anything deeper.
- **Your own motion or layout:** style the components' parts from your stylesheet, as `base.css` does. Respect reduced motion: put animations inside `@media (prefers-reduced-motion: no-preference)`, or turn them off inside `@media (prefers-reduced-motion: reduce)`.
