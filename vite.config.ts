import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { guidePages } from "./scripts/guide-pages.mjs";
import { siteHead } from "./scripts/site-head.mjs";

const page = (path: string) => resolve(import.meta.dirname, path);

/**
 * The showcase imports the components by their package name, as an app would. This points those
 * imports at the package's source, so the site needs no build of the package first.
 */
export const packageAlias = [
  { find: /^@samyakbhuta\/ui-components$/, replacement: page("packages/ui-components/src/index.ts") },
  { find: /^@samyakbhuta\/ui-components\/themes\/(.+)$/, replacement: page("packages/ui-components/themes/$1") },
  { find: /^@samyakbhuta\/ui-components\/(.+)$/, replacement: page("packages/ui-components/src/$1.ts") },
];

export default defineConfig({
  resolve: { alias: packageAlias },
  // The guides and component READMEs, as pages at /guides/…, and the icons every page shares.
  plugins: [guidePages(import.meta.dirname), siteHead()],
  build: {
    rollupOptions: {
      input: {
        main: page("index.html"),
        showcase: page("showcase.html"),
        // A preview of the theme presets, to pick one before it goes into the components.
        themes: page("themes.html"),
        "chat-shell": page("experiments/chat-shell.html"),
        "ai-composer": page("experiments/ai-composer.html"),
        market: page("experiments/market.html"),
        "search-field": page("experiments/search-field.html"),
        // The recipes in docs/making-ai-chat-your-own.md, each a page of its own.
        ...Object.fromEntries(
          readdirSync(page("recipes/ai-chat"))
            .filter((file) => file.endsWith(".html"))
            .map((file) => [`recipe-${file.replace(/\.html$/, "")}`, page(`recipes/ai-chat/${file}`)]),
        ),
      },
    },
  },
});
