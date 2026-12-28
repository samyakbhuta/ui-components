// @vitest-environment node
import { expect, test } from "vitest";
import { readComponents } from "../scripts/component-files.mjs";

// Each component's stylesheet and README, by component name.
const components = readComponents(new URL(".", import.meta.url).pathname);
const stylesheets = Object.fromEntries(components.map(({ name, css }) => [name, css]));
const readmes = Object.fromEntries(components.map(({ name, readme }) => [name, readme]));

test("no component declares its public custom properties, so they can be set on any element around it", () => {
  expect(Object.keys(stylesheets).length).toBeGreaterThanOrEqual(21);
  for (const [name, css] of Object.entries(stylesheets)) {
    const prefix = name.split("-")[0];
    expect(css, name).toContain(`--_${prefix}-`);
    // A declaration on the component itself would beat a value set on `ai-chat` or `:root`.
    expect(css.match(/^\s*--(?:ai|uc|market)-[a-z0-9-]+\s*:/gm), `${name} declares a public property`).toBeNull();
    // Instead, each default sits in a private property that reads the public one first.
    for (const [, privateName, value] of css.matchAll(/^\s*--_((?:ai|uc|market)-[a-z0-9-]+)\s*:\s*(.+);$/gm)) {
      expect(value.startsWith(`var(--${privateName}, `), `${name}: --_${privateName}`).toBe(true);
    }
  }
});

test("every custom property a README lists is one its component reads", () => {
  const used = new Set(Object.values(stylesheets).flatMap((css) => [...css.matchAll(/var\((--(?:ai|uc|market)-[a-z0-9-]+)/g)].map((match) => match[1])));
  for (const [name, readme] of Object.entries(readmes)) {
    for (const [property] of readme.matchAll(/--(?:ai|uc|market)-[a-z0-9-]+/g)) {
      expect(used.has(property), `${name}/README.md lists ${property}`).toBe(true);
    }
  }
});

test("no part is painted the browser's own background where a theme has a colour for it", () => {
  // Its hover and highlight colours are mixed into the same surface, so they aren't checked here.
  for (const [name, css] of Object.entries(stylesheets)) {
    expect(css.match(/^\s*background(?:-color)?:\s*(?:Canvas|Field);/gm), `${name}: read --ui-surface or --ui-background first`).toBeNull();
  }
});

test("each colour property falls back to one of ui-sdk's --ui-* tokens before the browser's colours", () => {
  // Sizes, fonts and the syntax colours keep their own defaults; everything else reads a token.
  const own = /-(radius|max-height|max-width|inset|gap|band|duration|thumbnail-size|font|recording-text|current|flash|width|height|stroke|columns)$|-syntax-/;
  for (const [name, css] of Object.entries(stylesheets)) {
    for (const [, privateName, value] of css.matchAll(/^\s*--_((?:ai|uc|market)-[a-z0-9-]+)\s*:\s*(.+);$/gm)) {
      if (own.test(privateName)) continue;
      expect(value, `${name}: --_${privateName}`).toMatch(new RegExp(`^var\\(--${privateName}, (1px solid )?var\\(--ui-`));
    }
  }
});
