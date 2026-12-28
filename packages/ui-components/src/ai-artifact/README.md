# `<ai-artifact>`

A page the AI made for the person, like a resume, a calculator or a quiz, in a panel beside the chat. It shows the page in a locked-down frame, with buttons to share it, open it full size and go back to an earlier version. Where there's no room for both, it covers everything, with **Back to chat** first.

People see the word "page"; "artifact" is only in the code. To list the pages in a sidebar, use [`<ai-artifact-list>`](../ai-artifact-list/README.md). For the card in a reply that opens one, use [`<ai-card>`](../ai-card/README.md).

It's built as a ui-sdk primitive, `artifact` (in `artifact.ts`), rendered as custom elements with ui-sdk's `createParts`. Its buttons, version menu and Share dialog are ui-sdk's own.

The panel fetches nothing and changes nothing by itself. Your app gives it the page, does the work for each press, and sets the page again, so the panel shows what's true.

```ts
import "@samyakbhuta/ui-components/ai-artifact"; // registers <ai-artifact> and loads its CSS
```

```html
<div class="app">
  <ai-chat></ai-chat>
  <ai-artifact></ai-artifact>
</div>
```

```css
.app { display: flex; height: 100dvh; }
.app > ai-chat { flex: 2 1 0; min-width: 22rem; }
/* <ai-artifact> takes the other three parts of five, and no room while it's closed. */
```

```ts
const panel = document.querySelector("ai-artifact")!;

async function open(id: string, { version, focus }: { version?: number; focus?: boolean } = {}) {
  if (panel.page?.id !== id) panel.page = null; // shows "Opening…"
  panel.error = "";
  panel.loading = true;
  panel.api.setOpen(true, { focus });
  try {
    panel.page = await api.getPage(id, version);
  } catch (error) {
    panel.error = error.message; // shows why, with Try again
  }
  panel.loading = false;
}

// The person pressed Open on a card, so focus goes with them.
chat.addEventListener("cardaction", (event) => open(event.detail.card, { focus: true }));
panel.addEventListener("pageversion", (event) => event.detail.waitUntil(open(event.detail.value.id, event.detail.value)));
panel.addEventListener("pageretry", (event) => open(event.detail.value ?? lastId));

panel.addEventListener("pageshare", (event) => {
  // The button waits, then the panel says it worked, or why it didn't.
  event.detail.waitUntil(api.share(event.detail.value).then((page) => { panel.page = page; }));
});

// The AI made a page by itself: show it only where it doesn't cover the chat.
function made(id: string) {
  if (!panel.api.covers()) open(id);
}
```

## How it looks and behaves

- **Beside the chat:** in a window wider than `72rem` it's a column, and the chat stays usable. The panel is a flex item that takes three parts; the chat's own size is up to your CSS, as above. In a grid, put it in a column of its own; `ai-artifact[data-open]` tells you when it needs one.
- **Over everything:** at `72rem` or less it covers the window, and everything behind it is `inert`. **Back to chat** comes first. Escape and the browser's or phone's own Back close it too. It adds one step to the browser's history while it's open there, and takes it off again however it closes. Change the width with `cover-below`.
- **Focus** moves into the panel when it covers the chat, or when you open it with `{ focus: true }`. Without that, a page opening beside the chat leaves the person where they were typing. When it closes, focus goes back to what had it as it opened.
- **Sharing:** while `shared` is `false` there's a **Share…** button. It asks first, in an alert dialog, and `pageshare` fires only once the person agrees. Once it's shared there's **Share** (where the browser has a share sheet), **Copy link** and **Stop sharing**. The panel sends and copies the link itself. Without `shared`, none of this shows.
- **The status line** says who can open the page, and what the last press did, like "Link copied."
- **Versions:** with two or more, a menu lists them, newest first, with their dates. An earlier one shows "This is version 1, from before." with **Use this version**.
- **States:** "Opening…" until there's a page to show. With `error`, why it couldn't be opened, and **Try again**; if a page is already showing, that sits above it.
- **The frame** is made anew when the page, its version or its contents change, since changing a frame's address would add a step to the browser's Back. Closing the panel takes the frame away. It's white in dark mode too, because a page with no colours of its own is black on white.

## Attributes

| Attribute | Default | What it does |
| --- | --- | --- |
| `loading` | off | The app is fetching the page or another version. Says "Opening…". |
| `error` | none | Why the page couldn't be opened. Shows it with Try again, once `loading` is off. |
| `cover-below` | `72rem` | The widest window in which the panel covers the chat, in `px`, `rem` or `em`. |
| `open` | off | Whether the panel is open. Setting it doesn't fire `openchange`. |
| `default-open` | off | Whether the panel starts open. |

## Properties

| Property | Type | What it holds |
| --- | --- | --- |
| `loading`, `error`, `coverBelow`, `open` | | The same as the attributes. |
| `page` | `ArtifactPage` or `null` | The page; see below. |
| `strings` | `Partial<ArtifactStrings>` | Words to replace; see below. |

A page is:

| Field | What it holds |
| --- | --- |
| `id`, `title` | Which page it is, and its title. |
| `src` or `html` | The address the frame shows, or the page's HTML. With both, `src` is used. |
| `trustedSrc` | The address of **your app's own page**, in place of `src`. The frame gets no sandbox. Never for a page an AI wrote; see [Your app's own page](#your-apps-own-page). |
| `version` | The number of the version showing. |
| `versions` | Every version, `{ version, savedAt? }`. `savedAt` is milliseconds, an ISO time or a `Date`. |
| `shared` | `true` when anyone with the link can open it, `false` while it's private. Leave it out where pages can't be shared. |
| `link` | The link Share and Copy link send. |
| `shareInfo` | What sharing this page means, for the Share dialog; see [Before sharing](#before-sharing). |
| `fullPage` | The page's own address, for Open full page. Without it there's no such button. |
| `access` | Who can open it, in place of the panel's own words, like "Shared, but only on this network." |

## Before sharing

The Share dialog explains sharing in one paragraph, `strings.shareDescription`. When there's more to say, or it differs from page to page, give the page a `shareInfo`. It shows short points with icons, a warning in a tinted box and a small closing line:

```ts
panel.page = {
  id: "dinner",
  title: "Saturday dinner",
  shared: false,
  html,
  shareInfo: {
    title: "Share “Saturday dinner”?",
    points: [
      { icon: "link", label: "Anyone with the link can answer", detail: "They don't need to sign in" },
      { icon: "list", label: "Answers go in your RSVP list", detail: "You get a notification when they come" },
      { icon: "hidden", label: "Others can't see the answers", detail: "Not even the people who answered" },
    ],
    warning: "Check the page for private details first, like your phone number or address.",
    note: "You can stop sharing at any time.",
  },
};
```

| Field | What it holds |
| --- | --- |
| `title` | The question, in place of `strings.shareTitle`. |
| `points` | A list of `{ label, detail?, icon? }`. `detail` is a smaller line under the label. `icon` is `link`, `list` or `hidden`, or your own `<svg>` element, which is copied. |
| `warning` | What to check first. |
| `note` | A closing line. |

Every field is optional. Any points, warning or note replace `strings.shareDescription`; with only a `title`, that paragraph stays. The words are text, never HTML. The buttons stay in view when the text is long enough to scroll.

## Your app's own page

`src` and `html` are always locked down, which is right for a page an AI wrote. If your app has a page of its own to show there, like one that holds the AI's page in a locked frame and passes on what it asks for, give its address as `trustedSrc`:

```ts
panel.page = { id: "walks", title: "Walk tracker", trustedSrc: "/pages/walks/full" };
```

That frame has no `sandbox`, so the page runs as your app: it has the person's sign-in, and can read your app's storage and change the page around it.

- **Never give it a page an AI wrote**, even one your own server serves. Use `src` or `html` for those.
- **Your page must sandbox any AI page it holds**, in an `<iframe sandbox="allow-scripts">` without `allow-same-origin`, and check every message that page sends before acting on it.
- Only an `http:` or `https:` address on the same origin as your app works. Anything else is refused: it counts as left out, so `src` or `html` is shown if there is one, locked down as always, and otherwise the panel stays on "Opening…".
- The panel checks the address you give, not where it leads, so don't let that address redirect to another site.

Versions, `access`, Open full page and sharing work the same.

## Methods

| Method | What it does |
| --- | --- |
| `api.setOpen(open, { focus })` | Opens or closes the panel, and fires `openchange`. `focus: true` moves focus into it. Returns `false` when a listener cancelled it. |
| `api.getOpen()` | Whether it's open. |
| `api.covers()` | Whether it covers the chat, or would if it opened now. |
| `api.share()` | Fires `pageshare` without the dialog, for an app that has asked already. |
| `api.unshare()`, `api.restore()`, `api.showVersion(version)`, `api.retry()` | The same as their buttons. |
| `api.copyLink()`, `api.sendLink()` | Copies a shared page's link, or opens the browser's share sheet with it. |

Each returns `false` when it didn't apply or a listener cancelled it.

## Events

| Event | `detail` | When |
| --- | --- | --- |
| `openchange` | `{ value, reason, source }` | The panel is about to open or close. `reason` is `close-press`, `escape-key`, `back` (the browser's Back) or `imperative`. Cancelable. |
| `pageshare` | `{ value, reason, source, waitUntil }` | The person agreed to share the page with this `id`. Cancelable. |
| `pageunshare` | `{ value, reason, source, waitUntil }` | Stop sharing was pressed. `value` is the page's `id`. Cancelable. |
| `pagerestore` | `{ value: { id, version }, reason, source, waitUntil }` | Use this version was pressed. Save that version again as the newest, so nothing is lost. Cancelable. |
| `pageversion` | `{ value: { id, version }, reason, source, waitUntil }` | Another version was picked. Set `page` to it. Cancelable. |
| `pageretry` | `{ value, reason, source, waitUntil }` | Try again was pressed. `value` is the page's `id`, or `null` when there's no page yet. Cancelable. |

Pass your work to `detail.waitUntil(promise)` in the listener, before any `await`. The button ignores more presses until the promise settles. Then the status line says it worked, or says the text the promise gave, if any. If it fails, the line says "That didn't work" with the error's message; the Share dialog stays open and says so too. Without `waitUntil`, the panel says nothing.

Like ui-sdk's change events, they don't bubble: listen on the element, or on an element around it with `{ capture: true }`.

## Translation

| String | Default |
| --- | --- |
| `untitled` | `Page`: the title while there's no page |
| `close`, `back` | `Close`, `Back to chat` |
| `opening` | `Opening…` |
| `onlyYou`, `anyone` | `Only you can open it.`, `Anyone with the link can open it.` |
| `share` | `Share…` |
| `shareTitle`, `shareDescription`, `shareConfirm`, `cancel` | The Share dialog: `Share this page?`, what sharing means, `Get a link`, `Cancel`. A page's [`shareInfo`](#before-sharing) replaces the first two |
| `shareAgent(title)` | What an agent sharing it would do, asked of the person first |
| `send`, `copy`, `unshare` | `Share`, `Copy link`, `Stop sharing` |
| `fullPage`, `newTab` | `Open full page`, and `(opens in a new tab)` added to its name |
| `version(version)` | `Version 2`: the menu's button |
| `versionItem(version, date)` | `Version 2 · 22 Dec 2026, 3:06 PM` |
| `earlier(version, newest, shared)` | `This is version 1, from before.`, and while it's shared, `People with the link see version 2.` |
| `restore` | `Use this version` |
| `shareDone`, `unshareDone`, `restoreDone` | Said once each has worked |
| `copied`, `sent`, `copyFailed(link)` | `Link copied.`, `Shared.`, and the link itself when it couldn't be copied |
| `failed(message)` | `That didn't work: …` |
| `openFailed`, `retry` | `Couldn't open this page`, `Try again` |

## Safety

An AI writes the page's code, so the limits on `src` and `html` are fixed and there's no option to loosen them. Only [your app's own page](#your-apps-own-page), given as `trustedSrc`, goes without them.

- The sandbox is `allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads`. Never `allow-same-origin`: even when your own server serves the page, it can't read your app's storage or use the person's sign-in.
- With `html`, a Content-Security-Policy goes before everything in the page, so scripts, styles, images and requests can't load from or go to another site. With `src`, your server should send the same policy.
- With `html`, links to a part of the page, like `#prices`, work. Relative addresses don't: the page has no address of its own.
- A page can still follow a link, open a window or move its own frame to another address, which a policy can't stop. Don't put anything in a page's HTML that the person hasn't seen.
- `src` and `fullPage` keep only `http:`, `https:` and relative addresses. Titles, errors and every other word are text, never parsed as HTML.

## Accessibility

- The panel is a region named by the page's title, a level 2 heading. The frame is named by it too.
- While it covers the chat, everything outside it is `inert`, except live regions.
- What a press did is a polite status line. Who can open the page isn't part of it, so it isn't read again each time. Errors are alerts.
- When the pressed button goes away, like Stop sharing, focus moves to the first button left.
- While focus is inside the page's frame, Escape goes to the page, not the panel. Back to chat and the phone's Back still work.
- The points in the Share dialog are a list, and their icons are hidden from screen readers. The dialog's description covers all of its words.
- An agent can use every button through ui-sdk's agent bridge. Agreeing to share carries `data-agent-confirm`, so the person is asked first.

## Styling

The CSS sits in the `ai-artifact` cascade layer. Set its custom properties on `ai-artifact` itself, or once on an element around it, like `:root`.

**Custom properties:**
- `--ai-artifact-background`, `--ai-artifact-border`
- `--ai-artifact-muted`: the status line, and "Opening…"
- `--ai-artifact-hover`: buttons under the pointer, and the notices
- `--ai-artifact-accent`, `--ai-artifact-accent-text`: the main button, focus rings, and the icons in the Share dialog with their tint
- `--ai-artifact-warning`: the Share dialog's warning icon and tint, `--ui-warning` by default
- `--ai-artifact-error`: why sharing failed, in the dialog
- `--ai-artifact-backdrop`: behind the dialog

**Parts:** each carries ui-sdk's `data-slot`: `artifact` on the element, `artifact-header`, `artifact-back`, `artifact-title`, `artifact-close`, `artifact-tools`, `artifact-note`, `artifact-access`, `artifact-said`, `artifact-earlier`, `artifact-earlier-text`, `artifact-problem`, `artifact-problem-text`, `artifact-opening`, `artifact-frame`, `artifact-share-points`, `artifact-share-point`, `artifact-share-point-icon`, `artifact-share-point-label`, `artifact-share-point-detail`, `artifact-share-warning`, `artifact-share-note`, `artifact-share-problem` and `artifact-share-actions`. `ai-artifact[data-open]`, `[data-covers]`, `[data-loading]` and `[data-view]` (`page`, `loading` or `error`) style by state.

## Tests

`ai-artifact.test.ts` covers the frame's sandbox and policy, `trustedSrc` and the addresses it refuses, a new frame for each version, the buttons for a private and a shared page, the dialog, `shareInfo`, `waitUntil` working and failing, versions, the states, focus, and agent use.

The browser tests in `e2e/artifact.spec.ts` cover the column beside a usable chat, the panel covering it with Back and Escape, the history left as it was, what a page in the frame can't reach, the app's own page keeping its sign-in while the page it holds stays locked, the Share dialog in every theme and on a small phone, sizes on a phone, and contrast in light and dark.
