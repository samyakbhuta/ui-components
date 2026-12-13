# AGENTS.md

## ui-sdk

This project uses ui-sdk for Web Components: `@ui-sdk/web`, with `@ui-sdk/core` as its peer dependency. Each component registers its tags when you import its entry, like `@ui-sdk/web/dialog`.

Before using ui-sdk:

- Follow the `ui-sdk` skill if it's installed. In this project it's at `.claude/skills/ui-sdk/SKILL.md`.
- Read `node_modules/@ui-sdk/web/docs/llms.txt`.

To build a new component, also:

- Search `node_modules/@ui-sdk/web/docs/core.md` by heading. It's large, so list its headings (for example `grep -n '^#' node_modules/@ui-sdk/web/docs/core.md`) and read only the sections you need.
- Read `node_modules/@ui-sdk/web/docs/rendering.md`.

## Components

Our own components live in the package `packages/ui-components/` (`@samyakbhuta/ui-components`), one folder each under `src/`, each with a README that documents its full API. The showcase imports them by package name; `vite.config.ts` and `tsconfig.json` point that name at the package's source.

- `<ai-composer>` (`packages/ui-components/src/ai-composer/README.md`): the input box of an AI chat. It's ui-sdk's `composer` primitive (`composer.ts`), which holds the text, the choices, the quotes, the history and voice input, rendered as ui-sdk parts; the files and the caret stay with its File Input and Textarea, which it reaches through a view the render connects. Every extra (attachments, voice, mode, model, thinking, `/` commands, `@` references) is opt-in. Its events carry only `{ value, reason, source }`, so `promptsubmit`'s prompt is `detail.value` (read `event.detail.value.text`), with nothing else beside it.
- `<ai-message>` (`packages/ui-components/src/ai-message/README.md`): one message. Renders Markdown with its own safe renderer (`markdown.ts`) and colours code with `highlight.ts`; both build DOM nodes and never parse model text as HTML. Keep it that way. It also shows attachments, errors, feedback and versions of a reply. It's ui-sdk's `message` primitive, with Copy, Retry, Edit, the version arrows and the ratings in one ui-sdk Toolbar; its events don't bubble, so `<ai-chat>` listens on each message and the chat shell with `{ capture: true }` on the transcript.
- `<ai-transcript>` (`packages/ui-components/src/ai-transcript/README.md`): the scrolling conversation, which follows streaming replies with ui-sdk's `createStickToBottom` and announces finished ones. Messages are its children.
- `<ai-thinking>` (`packages/ui-components/src/ai-thinking/README.md`): the "Thinking…" indicator for a conversation. Its reasoning opens from ui-sdk's Collapsible and is text only. Keep it that way.
- `<ai-tool-call>` (`packages/ui-components/src/ai-tool-call/README.md`): one step an agent takes, like a web search, with its input and result in ui-sdk's Collapsible. It shows tool output as text only. Keep it that way.
- `<ai-sources>` (`packages/ui-components/src/ai-sources/README.md`): the sources a reply cites. Inside an `<ai-message>`, it turns `[1]` markers into links with a preview. Only `http:` and `https:` addresses become links. Keep it that way.
- `<ai-suggestions>` (`packages/ui-components/src/ai-suggestions/README.md`): prompts to send with one press, through the `<ai-composer>` named by `for`.
- `<ai-question>` (`packages/ui-components/src/ai-question/README.md`): a question the model asks, with radio buttons or checkboxes and an optional "Other" text box. Questions, choices and typed answers are text only. Keep it that way.
- `<ai-approval>` (`packages/ui-components/src/ai-approval/README.md`): an agent asks permission before it acts, with Allow once, Always allow and Deny. What the tool would get is shown as text only. Keep it that way, so people see exactly what they allow.
- `<ai-plan>` (`packages/ui-components/src/ai-plan/README.md`): an agent proposes a plan, shown in place as Markdown when opened, with Reject, Revise… (a box for what to change), Accept and "Accept and use …" options that switch the composer's Mode inside `<ai-chat>`. The plan goes through `<ai-message>`'s Markdown renderer, so it's never parsed as HTML.
- `<ai-notice>` (`packages/ui-components/src/ai-notice/README.md`): something that stops the chat and needs action, like a usage limit: a heading, a message, a reset time that counts down, and buttons and links. Text is text only, and links keep only safe addresses. Keep it that way. In `<ai-chat>`, a `notice` chunk locks the composer until the reset time, a dismissal or `chat.unlock()`; a button press alone doesn't unlock, since only the app knows whether the way round worked.
- `<ai-questions>` (`packages/ui-components/src/ai-questions/README.md`): several `<ai-question>` cards shown one at a time in ui-sdk's Carousel, with "1 of 3" and its arrows. It catches each question's `answerchange` on the way down (they don't bubble) and cancels it, keeps the answers, and fires one `answerschange` from Send on the last. A single choice picked by pointer moves on by itself; arrow keys don't. The carousel keeps the questions out of view `inert`. jsdom can't measure, so the carousel's paging is tested in the browser.
- `<ai-chat>` (`packages/ui-components/src/ai-chat/README.md`): a whole chat in one tag. It's ui-sdk's `chat` primitive (`chat.ts`), whose state is the conversation as plain data (`messages`, `status`), rendered from the other components. The runner (`runner.ts`, `createChatRunner()`) runs a `model` that yields chunks and writes the reply into that data, with no DOM; a yielded question or approval waits for the person, and the answer comes back as the value of that `yield`. Keep the runner free of DOM, so `runner.test.ts` runs in Node. The render reuses each message element while its role stays the same and patches only what changed. A new kind of chunk needs a field on `ChatMessage` (`types.ts`), handling in the runner, a part in the render, and a row in the README's table.
- `<ai-chat-list>` (`packages/ui-components/src/ai-chat-list/README.md`): the list of saved chats for a sidebar, with Rename, Export and Delete. The chat shell keeps its chats in `src/experiments/chat-shell/chat-store.ts`.

Components beyond chat use the `uc-` prefix and sit in their own "Data and forms" group on the front page, the components page and the guides' sidebar. The places that list prefixes (the build's manifest glob, `scripts/component-files.mjs`, `scripts/editor-data.mjs`, `scripts/guide-pages.mjs`, `css-variables.test.ts`, `elements.test.ts` and `e2e/home.spec.ts`) match `(?:ai|uc)-`; a new family adds its prefix there.

- `<uc-data-table>` (`packages/ui-components/src/uc-data-table/README.md`): rows of data with sortable headings, search, pages (ui-sdk Pagination) and row selection (ui-sdk Checkbox). It's the `dataTable` primitive (`data-table.ts`); sorting, searching and formatting are plain functions there (`sortRows`, `searchRows`, `cellText`), and the search uses ui-sdk's `matchRanges`. Rows are kept by key so focus survives new data. Cells are text only, with search matches in `<mark>`. Keep it that way. A ui-sdk part's change cancelled from its own handler is put back after the handler returns, so the table re-syncs its checkboxes and pagination in a microtask.
- `<uc-form>` (`packages/ui-components/src/uc-form/README.md`): a form from a list of fields, each a ui-sdk Field around ui-sdk's own control. It's the `form` primitive (`form.ts`), which holds the values, typed per field, the reset point and errors from code; validation is the browser's own, shown by ui-sdk's Field through one `ui-field-error` per validity problem plus one for code errors. Labels and messages are text only.

`docs/editing-records.md` builds a page to edit records with both, ending with the whole page; `src/editing-records.test.ts` runs that page from the guide's code block, so change them together. The page uses unreleased components, so it isn't a recipe or a starter installed from npm.

Icon-only buttons show their name in a ui-sdk Tooltip, never a `title`, which keyboard users never see. Wrap the button, or the ui-sdk part around it, with `withTooltip()` or `tooltipMarkup()` from `packages/ui-components/src/tooltip.ts`, keep the button's `aria-label`, and call `showTip(button)` whenever the name changes. The tooltip's trigger goes outside any other part on the same button, like a Menu trigger, a Toggle or a File Input trigger, or that part stops binding the button. Its content carries `data-agent-hidden`: an agent finds a control by name, and would otherwise find the tooltip too. ui-sdk warns about a tooltip whose button is natively disabled when it binds, so use `focusable-when-disabled` where the part has it, or lock the button with `afterTipBinds()`. Each component's stylesheet styles `[data-slot="tooltip-content"]` itself, so its .css file still works in a shadow root. The image viewer's Close keeps its `title`: it takes focus as the viewer opens, and a tooltip there would take the first Escape.

The site's front page, `index.html`, introduces the package and lists every component, each linking to its live example on the docs page. Netlify deploys the site from `main` to https://uicomponents.samyak.net. A new component needs a card there too, and `e2e/home.spec.ts` counts them.

The front page opens with a working `<ai-chat>` (`src/home-chat.ts`). Until a visitor adds their own OpenRouter key it runs on recorded replies, with a question, an approval and a tool call; with a key it calls OpenRouter's free models straight from the browser, with no server, and keeps the key only in that browser's `localStorage` until Forget key. Never put a key in the site. `src/home-chat.test.ts` runs it against recorded OpenRouter streams, and `e2e/home.spec.ts` answers for OpenRouter, so no test needs a key or the network.

The front page's share image (`public/share.png`, in its `og:` and `twitter:` tags) and the README's recording (`public/front-page-chat.gif`) come from `scripts/capture.mjs`, which runs the recorded demo in the built site. Run `npm run capture` with `vite preview` running, and commit both, when the front page's chat changes how it looks.

The site's icon is `public/favicon.svg`, which follows dark mode. `scripts/icons.mjs` (`node scripts/icons.mjs`) draws it into `favicon.ico`, `favicon-32x32.png`, `apple-touch-icon.png` and the manifest's `icon-192.png` and `icon-512.png`; commit them with any change to the SVG. `scripts/site-head.mjs`, a Vite plugin, adds the icons, `site.webmanifest` and `theme-color` to every page's `<head>`, so pages don't list them. The front page's `<head>` has its canonical address, `og:` and `twitter:` tags and JSON-LD; the guide pages get theirs from `guidePage()` in `scripts/guide-pages.mjs`. Keep meta descriptions under 155 characters.

The front page's two quick starts are also projects of their own, installed from npm: `examples/quick-start/`, a chat in one `<ai-chat>` tag, and `examples/from-parts/`, the same chat built from the parts. `npx degit samyakbhuta/ui-components/examples/<name>` starts from either. "Open in StackBlitz" sends the quick start's files to StackBlitz from the page (`src/home.ts`), because StackBlitz's import from GitHub never finishes for this repository; don't switch it back to a `stackblitz.com/github/…` link. `src/home.test.ts` fails unless each starter's page matches its tab on the front page word for word, and the starters use the ui-sdk version the package is built against; change them together. The front page reads the newest version from jsDelivr, since npm's registry doesn't let other sites read it; the browser tests answer for jsDelivr, so they don't need the network.

The quick start also comes as a component for each framework: `examples/react/`, `examples/vue/` and `examples/svelte/`, Vite projects whose `src/App.*` sets `<ai-chat>`'s `model`, `messages` and `suggestions` and saves the chat on `chatchange`, typed through the package's `/react`, `/vue` or `/svelte` entry. `npm run build` there type-checks first (`tsc`, `vue-tsc`, `svelte-check`), so a wrong prop fails it. They use TypeScript 6, since StackBlitz can't run TypeScript 7's native compiler. The front page shows each `App` file in a tab under "React, Vue or Svelte", with its own Open in StackBlitz button; `src/starters.ts` lists the files it sends, one by one. `src/home.test.ts` fails unless each tab matches its `App` file word for word, the stand-in model matches the quick start's, and the versions match the quick start's. Like the quick start, they install from npm, so use nothing unreleased in them.

`docs/making-ai-chat-your-own.md` is a beginner's guide to changing `<ai-chat>`, as recipes. Each recipe is a whole page in `recipes/ai-chat/`, a variation of the quick start's `index.html`, and `vite.config.ts` builds every page there into the site, at `/recipes/ai-chat/…`. The guide shows each page in full: `src/recipes.test.ts` fails unless each code block matches its file word for word, the guide links to it, and the page keeps the quick start's `<head>` setup. `e2e/recipes.spec.ts` checks that each recipe does what the guide says. The recipes must work with the version the quick start installs from npm, so don't use anything unreleased in them; to change a recipe, edit its file and paste it into the guide.

`docs/connecting-a-real-model.md` connects `<ai-chat>` to Anthropic's API or an OpenAI-compatible one, through the starter `examples/real-model/`: a server function from a web `Request` to a `Response` per API (`server/`), which keeps the key and passes the SDK's stream on with `toReadableStream()`, a Vite plugin that serves it in dev (`server/chat-api.js`), and a `chat.model` per API (`model/`), which reads that stream with the SDK's `fromReadableStream()`, turns its events into chunks and runs the page's tools. The guide shows every file in full, and `src/real-model.test.ts` fails unless each matches its code block word for word; it also runs both models through `createChatRunner` against recorded API streams. Like the quick start, the starter installs from npm, so use nothing unreleased in it, and keep its versions the same as the quick start's.

The site also shows the guides in `docs/` and each component's README as pages, at `/guides/…`. `scripts/guide-pages.mjs` renders them from the Markdown with `marked` as a Vite plugin, into `guides/` (not committed), when the site builds or the dev server starts, and again in dev when the Markdown changes. The Markdown stays the one source: edit it, never the pages. Links between the guides and READMEs go to their pages, keeping `#sections`; links to other repo files go to GitHub. `src/guide-pages.test.ts` checks every link on those pages leads somewhere that exists, including each `#section`, so a renamed heading fails the tests. A new guide in `docs/` needs adding to `guideSources()`; a new component's README is picked up on its own.

When you change a component's API, update its README, its tests, the live examples in `src/experiments/ai-composer/main.ts` (`/experiments/ai-composer.html`), `packages/ui-components/CHANGELOG.md`, and its props or events in `packages/ui-components/src/elements.ts`.

`elements.ts` is the map of every tag's props and events that `react.ts`, `vue.ts` and `svelte.ts` turn into JSX and template types. `elements.test.ts` fails when an attribute or writable property is missing from it. Type a prop as its setter takes it. Frameworks set a property whenever the element has one, so a property must accept what a framework passes for the attribute of the same name, like `true` for a bare attribute or a string of words. The type tests in `packages/ui-components/types-test/` run with `npm run typecheck`; each `@ts-expect-error` there must stay an error.

## Themes

The package ships three theme presets as plain stylesheets in `packages/ui-components/themes/`: `studio.css`, `terminal.css` and `paper.css`, each importing the shared `base.css`. A preset sets ui-sdk's `--ui-*` tokens on `:root` with `light-dark()`, plus a few tokens of our own (listed in `base.css`); `base.css` styles the chat from those tokens through `data-part` and `data-slot`, unlayered. Each component's colour properties fall back to a `--ui-*` token before the browser's colours (`css-variables.test.ts` checks it), and `docs/using-the-components.md#themes` lists which. The build copies the folder to `dist/themes/`, exported as `./themes/*.css`. `/themes.html` (`src/themes/`) previews them, swapping each preset in with `?inline`; `e2e/themes.spec.ts` checks every preset's contrast in light and dark. Builds that rewrite `light-dark()` resolve it where the tokens are declared, so the preview sets `color-scheme` on `<html>`, and so must apps.

The site's theme picker (`src/theme-picker.ts`, a ui-sdk Select named Theme) sits on the chat shell, above the front page's chat and on the components page. Default is no theme; a choice is kept in `localStorage` (`site:theme`) and carries across pages, and `?theme=<name>` opens a page in one. It marks `<html data-site-theme>`. Pages it's on read the tokens with their old colours as fallbacks, like `var(--ui-background, Canvas)`, so Default looks as before.

## The package

- `npm run build:package` builds `packages/ui-components/dist/` with the steps below. Its output is gitignored.
  - Vite's library build, one entry per component, with ui-sdk kept external as a peer dependency.
  - Type declarations.
  - The Custom Elements Manifest.
  - `scripts/finish-build.mjs`, which copies the plain CSS files and READMEs, cleans the manifest, and points declarations at `.js`.
- Each component adds its CSS to the page through `adoptStyles()` and registers through `define()`, both in `src/styles.ts`. Keep it that way, so the package needs no CSS setup and is safe to import on a server (`src/server-import.test.ts`).
- Every file that registers an element must stay covered by `sideEffects` in the package's `package.json`, both `dist/` and `src/`, or bundlers tree-shake the registration away and the tags stay empty.
- New entry points need a one-line file in `packages/ui-components/src/` (like `ai-composer.ts`), an entry in its `vite.config.ts`, and an `exports` entry in its `package.json`. A new component also needs its tag in `src/elements.ts`.
- The build also writes editor data: `dist/vscode.html-custom-data.json` for VS Code and `dist/web-types.json` for JetBrains IDEs, from `scripts/editor-data.mjs`. Attribute names come from each element's `observedAttributes`, values from the prop types in `src/elements.ts`, descriptions from the README tables (a row whose first cell names the attribute or event), and live example links from the front page. `src/editor-data.test.ts` runs the data through VS Code's HTML language service, and fails when an attribute or event has no README row. So document a new attribute or event in a README table, not only in prose.
- `./react`, `./vue`, `./svelte` and `./elements` export types only, with no JavaScript. The framework types come from devDependencies (`@types/react`, `vue`, `svelte`), so the package doesn't depend on any framework.
- Don't publish from your machine: CircleCI stages releases and the owner approves them (see Releasing). To check what a release would contain, run `npm publish --dry-run --tag beta` in `packages/ui-components/`. `scripts/check-tag.mjs` refuses to publish a prerelease under `latest`, since npm 10 doesn't always apply `publishConfig.tag`.

## Releasing

The package is on npm as `@samyakbhuta/ui-components`. CircleCI stages each release through npm trusted publishing (the `release` workflow in `.circleci/config.yml`), and the owner approves it with 2FA. No npm token is stored anywhere, and CircleCI's trusted publisher can only stage, not publish.

1. Bump `version` in `packages/ui-components/package.json`. Use `X.Y.Z-beta.N` while ui-sdk is in beta.
2. Date its entry in `packages/ui-components/CHANGELOG.md`, and merge to `main`.
3. Create a GitHub release on the merge commit with the tag `ui-components-v<version>`, and paste that version's changelog entry as its notes. The tag starts the release workflow.
4. The owner approves the staged version on npmjs.com (Staged Packages) or with `npm stage approve <stage-id>`. Only then is it on npm.
5. While the package is in beta, the owner also moves `latest` to it, so a plain `npm install` gets it: `npm dist-tag add @samyakbhuta/ui-components@<version> latest`, with 2FA. CircleCI can't: its trusted publisher can only stage.

The workflow:

- checks that the tag matches the version;
- runs the type-check, unit tests and package build;
- stages the version with `npm stage publish`, under `beta` for a version with a hyphen and under `latest` otherwise.

A beta is staged under `beta` only, so `latest` stays where it was until step 5. Docs tell people to install `@beta`, which is right whether or not `latest` has caught up.

npm only accepts a trusted publisher for a package that already exists, so the first release was published with a temporary token, which has been removed. Don't add an npm token to CircleCI: it would let releases skip the owner's approval.

## Testing

- `npm test` runs the unit tests: Vitest in jsdom, in `*.test.ts` files beside the code.
- `npm run test:e2e` builds the site, serves it with `vite preview`, and runs the browser tests in `e2e/` with Playwright in Chromium. Every test runs in light mode, and tests tagged `@theme` run in dark mode too. Add `--trace on` to record a trace while debugging a failure.
- `npm run typecheck` checks both `src/` and `e2e/`.
- The chat shell offers its controls to browser agents through WebMCP (`src/experiments/chat-shell/webmcp.ts`, ui-sdk's `registerTools`), and asks the person in an Alert Dialog, hidden from agents, before a step on a control marked `data-agent-confirm` runs. `webmcp.test.ts` beside it and `e2e/webmcp.spec.ts` call its tools through `document.modelContext`, which the W3C polyfill (`@w3c/webmcp-polyfill`) provides, since Chromium only has WebMCP behind a flag.
- Every browser test fails on a console error, an uncaught error or a dialog, so a reply whose text runs as script fails the suite.
- Playwright is pinned to 1.63.0. It uses an installed Chromium for that version when `PLAYWRIGHT_BROWSERS_PATH` points at one; otherwise run `npx playwright install chromium` once, or set `PLAYWRIGHT_CHROMIUM_PATH` to a Chromium binary.
- When you change how something behaves, update its browser test as well as its unit test. CircleCI (`.circleci/config.yml`) runs the type-check, unit tests and browser tests on every push. It runs both test suites with `circleci testsuite run`, as defined in `.circleci/test-suites.yml`, so update a suite there if you change how its tests are found or run. GitHub Actions is not used.
