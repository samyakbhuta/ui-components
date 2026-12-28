// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The theme presets in packages/ui-components/themes/: each sets the same tokens, and nothing
// they style reads a token none of them sets.

const read = (name: string) => readFileSync(new URL(`../themes/${name}.css`, import.meta.url), "utf8");
const presets = Object.fromEntries(["studio", "terminal", "paper", "comic"].map((name) => [name, read(name)]));
const base = read("base");
// Optional: Paper sets --ui-font-reading, and the others fall back to --ui-font-sans. Comic sets
// --ui-page-background, and a page falls back to --ui-background.
const optional = new Set(["--ui-font-reading", "--ui-page-background"]);
const declared = (css: string) =>
  new Set([...css.matchAll(/^\s*(--ui-[a-z0-9-]+)\s*:/gm)].map((match) => match[1]).filter((token) => !optional.has(token)));

test("each preset imports the shared base and sets the same tokens", () => {
  const studio = declared(presets.studio);
  expect(studio.size).toBeGreaterThan(15);
  for (const [name, css] of Object.entries(presets)) {
    expect(css.startsWith('@import "./base.css";'), name).toBe(true);
    expect(declared(css), name).toEqual(studio);
  }
});

test("every token the presets read is one each of them sets", () => {
  const studio = declared(presets.studio);
  for (const css of [base, ...Object.values(presets)]) {
    for (const [, token] of css.matchAll(/var\((--ui-[a-z0-9-]+)/g)) {
      if (!optional.has(token)) expect(studio.has(token), token).toBe(true);
    }
  }
});

test("each preset defines its colours for light and dark", () => {
  for (const [name, css] of Object.entries(presets)) {
    for (const [, token, value] of css.matchAll(/^\s*(--ui-(?:background|surface|foreground|muted|muted-foreground|border|primary|primary-foreground))\s*:\s*(.+);$/gm)) {
      expect(value.startsWith("light-dark("), `${name}: ${token}`).toBe(true);
    }
  }
});
