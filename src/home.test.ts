import { expect, test } from "vitest";
import partsPackage from "../examples/from-parts/package.json";
import partsPage from "../examples/from-parts/index.html?raw";
import starterPackage from "../examples/quick-start/package.json";
import starterPage from "../examples/quick-start/index.html?raw";
import frontPage from "../index.html?raw";
import componentsPackage from "../packages/ui-components/package.json";
import { frameworkStarters } from "./starters.ts";

const frameworks = { react: "React", vue: "Vue", svelte: "Svelte" } as const;
const app = (key: string) => Object.entries(frameworkStarters[key].files).find(([path]) => /^src\/App\./.test(path))!;

const unescape = (html: string) => html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const dedent = (text: string) => {
  const lines = text.split("\n");
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^ */)![0].length));
  return lines.map((line) => line.slice(indent)).join("\n").trim();
};
const shown = (label: string) => unescape(frontPage.match(new RegExp(`data-copy-label="${label}"><code>([\\s\\S]*?)</code></pre>`))![1]).trim();
const body = (page: string) => dedent(page.match(/<body>([\s\S]*?)<\/body>/)![1]);

test("the front page's quick starts are the starter projects' pages, word for word", () => {
  expect(body(starterPage)).toBe(shown("quick start"));
  expect(body(partsPage)).toBe(shown("parts example"));
  expect(shown("starter command")).toBe("npx degit samyakbhuta/ui-components/examples/quick-start my-chat");
  expect(shown("parts starter command")).toBe("npx degit samyakbhuta/ui-components/examples/from-parts my-chat");
});

test("one starter uses <ai-chat>, and the other builds the chat from the parts", () => {
  expect(starterPage).toContain("<ai-chat");
  expect(partsPage).not.toContain("<ai-chat");
  expect(partsPage).toContain("<ai-composer></ai-composer>");
});

test("the starters depend on the ui-sdk version the package is built against", () => {
  const { peerDependencies } = componentsPackage;
  for (const { dependencies } of [starterPackage, partsPackage]) {
    expect(`^${dependencies["@ui-sdk/web"]}`).toBe(peerDependencies["@ui-sdk/web"]);
    expect(`^${dependencies["@ui-sdk/core"]}`).toBe(peerDependencies["@ui-sdk/core"]);
  }
  expect(partsPackage.dependencies).toEqual(starterPackage.dependencies);
});

test("the front page shows each framework starter's component, word for word, and how to start from it", () => {
  for (const [key, name] of Object.entries(frameworks)) {
    const [path, contents] = app(key);
    expect(shown(`${name} starter`)).toBe(contents.trim());
    expect(frontPage).toContain(`That's <code>${path}</code>.`);
    expect(shown(`${name} starter command`)).toBe(`npx degit samyakbhuta/ui-components/examples/${key} my-chat`);
    expect(frontPage).toContain(`data-starter="${key}"`);
    expect(frameworkStarters[key].open).toBe(path);
  }
});

test("each framework starter uses <ai-chat> with its framework's types, and runs the quick start's model", () => {
  const model = starterPage.match(/\/\/ A stand-in for your model[\s\S]*?\n {6}\};/)![0].replace(/^ {6}/gm, "");
  for (const key of Object.keys(frameworks)) {
    const [, contents] = app(key);
    expect(contents).toContain('import "@samyakbhuta/ui-components/ai-chat";');
    expect(contents).toContain(`import type {} from "@samyakbhuta/ui-components/${key}";`);
    expect(contents).toContain("<ai-chat");
    const indent = key === "svelte" ? "  " : "";
    const ownModel = model.replace("chat.model = async", "const model: ChatModel = async").replace(/^/gm, indent);
    expect(contents).toContain(ownModel);
  }
});

test("the framework starters install the quick start's versions, and type-check before they build", () => {
  for (const key of Object.keys(frameworks)) {
    const { dependencies, scripts } = JSON.parse(frameworkStarters[key].files["package.json"]);
    for (const [name, version] of Object.entries(starterPackage.dependencies)) expect(dependencies[name]).toBe(version);
    expect(scripts.build).toMatch(/^(tsc|vue-tsc|svelte-check) && vite build$/);
  }
});
