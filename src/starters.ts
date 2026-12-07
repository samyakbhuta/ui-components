// The React, Vue and Svelte starters' files, as Open in StackBlitz sends them. Listed one by
// one, so nothing installed or built in examples/ is ever sent.
import reactPage from "../examples/react/index.html?raw";
import reactPackage from "../examples/react/package.json?raw";
import reactReadme from "../examples/react/README.md?raw";
import reactApp from "../examples/react/src/App.tsx?raw";
import reactMain from "../examples/react/src/main.tsx?raw";
import reactTsconfig from "../examples/react/tsconfig.json?raw";
import reactVite from "../examples/react/vite.config.ts?raw";
import sveltePage from "../examples/svelte/index.html?raw";
import sveltePackage from "../examples/svelte/package.json?raw";
import svelteReadme from "../examples/svelte/README.md?raw";
import svelteApp from "../examples/svelte/src/App.svelte?raw";
import svelteMain from "../examples/svelte/src/main.ts?raw";
import svelteTsconfig from "../examples/svelte/tsconfig.json?raw";
import svelteVite from "../examples/svelte/vite.config.ts?raw";
import vuePage from "../examples/vue/index.html?raw";
import vuePackage from "../examples/vue/package.json?raw";
import vueReadme from "../examples/vue/README.md?raw";
import vueApp from "../examples/vue/src/App.vue?raw";
import vueMain from "../examples/vue/src/main.ts?raw";
import vueTsconfig from "../examples/vue/tsconfig.json?raw";
import vueVite from "../examples/vue/vite.config.ts?raw";

export type Starter = {
  title: string;
  /** The file StackBlitz opens first. */
  open: string;
  files: Record<string, string>;
};

export const frameworkStarters: Record<string, Starter> = {
  react: {
    title: "AI chat in React",
    open: "src/App.tsx",
    files: {
      "index.html": reactPage,
      "package.json": reactPackage,
      "README.md": reactReadme,
      "tsconfig.json": reactTsconfig,
      "vite.config.ts": reactVite,
      "src/App.tsx": reactApp,
      "src/main.tsx": reactMain,
    },
  },
  vue: {
    title: "AI chat in Vue",
    open: "src/App.vue",
    files: {
      "index.html": vuePage,
      "package.json": vuePackage,
      "README.md": vueReadme,
      "tsconfig.json": vueTsconfig,
      "vite.config.ts": vueVite,
      "src/App.vue": vueApp,
      "src/main.ts": vueMain,
    },
  },
  svelte: {
    title: "AI chat in Svelte",
    open: "src/App.svelte",
    files: {
      "index.html": sveltePage,
      "package.json": sveltePackage,
      "README.md": svelteReadme,
      "tsconfig.json": svelteTsconfig,
      "vite.config.ts": svelteVite,
      "src/App.svelte": svelteApp,
      "src/main.ts": svelteMain,
    },
  },
};
