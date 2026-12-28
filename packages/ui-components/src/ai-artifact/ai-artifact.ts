import "@ui-sdk/web/alert-dialog";
import "@ui-sdk/web/button";
import "@ui-sdk/web/menu";
import { keepFocus, type ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import { remember } from "../memory.ts";
import { adoptStyles } from "../styles.ts";
import { showTip, withTooltip } from "../tooltip.ts";
import {
  artifact,
  artifactView,
  isEarlier,
  shownVersion,
  versionsOf,
  type ArtifactOpenChangeReason,
  type ArtifactPage,
  type ArtifactPressReason,
  type ArtifactShareIconName,
  type ArtifactShareInfo,
  type ArtifactSharePoint,
  type ArtifactStrings,
  type ArtifactVersionReason,
  type ArtifactVersionValue,
} from "./artifact.ts";
import { createFrame, frameSource, webAddress } from "./frame.ts";
import styles from "./ai-artifact.css?inline";

export { artifact, defaultArtifactStrings } from "./artifact.ts";
export type {
  ArtifactOpenChangeReason,
  ArtifactOptions,
  ArtifactPage,
  ArtifactPressDetails,
  ArtifactPressReason,
  ArtifactShareIconName,
  ArtifactShareInfo,
  ArtifactSharePoint,
  ArtifactStrings,
  ArtifactVersion,
  ArtifactVersionReason,
  ArtifactVersionValue,
} from "./artifact.ts";

/** What `openchange` carries in `event.detail`. */
export type ArtifactOpenChangeDetail = { value: boolean; reason: ArtifactOpenChangeReason; source: ChangeSource; event?: Event };

/** What the events the app answers carry in `event.detail`. */
export type ArtifactPressDetail<Value = string, Reason = ArtifactPressReason> = {
  value: Value;
  reason: Reason;
  source: ChangeSource;
  event?: Event;
  /** Keeps the button waiting until the promise settles, then says it worked, or the text the promise gave, or why it failed. */
  waitUntil: (work: Promise<unknown>) => void;
};

/** The events this element fires, by name. */
export type ArtifactEvents = {
  /** The panel is about to open or close. Cancelable. */
  openchange: CustomEvent<ArtifactOpenChangeDetail>;
  /** The person agreed to share the page. `value` is its id. */
  pageshare: CustomEvent<ArtifactPressDetail>;
  /** Stop sharing was pressed. `value` is the page's id. */
  pageunshare: CustomEvent<ArtifactPressDetail>;
  /** Use this version was pressed. `value` is `{ id, version }`. */
  pagerestore: CustomEvent<ArtifactPressDetail<ArtifactVersionValue>>;
  /** Another version was picked. `value` is `{ id, version }`. */
  pageversion: CustomEvent<ArtifactPressDetail<ArtifactVersionValue, ArtifactVersionReason>>;
  /** Try again was pressed. `value` is the page's id, or null when there's no page yet. */
  pageretry: CustomEvent<ArtifactPressDetail<string | null>>;
};

/** Every event `<ai-artifact>` takes listeners for: its own and the usual HTML ones. */
export interface ArtifactElementEventMap extends HTMLElementEventMap, ArtifactEvents {}

/**
 * `<ai-artifact>`: a page the AI made, in a panel beside the chat, or over it on a smaller screen,
 * with sharing and versions. It's the `artifact` primitive (`artifact.ts`) rendered as custom
 * elements. See README.md beside this file.
 */
export interface AiArtifactElement extends HTMLElement {
  /** The page it shows. Null while there's none. */
  page: ArtifactPage | null | undefined;
  loading: boolean;
  /** Why the page couldn't be opened. */
  error: string | undefined;
  /** How wide the window may be for the panel to cover the page, `72rem` by default. */
  coverBelow: string | undefined;
  strings: Partial<ArtifactStrings> | undefined;
  /** Whether the panel is open. Setting it doesn't fire `openchange`. */
  open: boolean;
  api: {
    /** Opens or closes the panel. `focus: true` moves focus into it, for when the person pressed something to open it. */
    setOpen(open: boolean, options?: { focus?: boolean }): boolean;
    getOpen(): boolean;
    /** Whether the panel covers the page, or would if it opened now. */
    covers(): boolean;
    /** Asks the app to share the page, without the dialog. */
    share(): boolean;
    unshare(): boolean;
    restore(): boolean;
    showVersion(version: number): boolean;
    retry(): boolean;
    /** Copies a shared page's link, and says so. */
    copyLink(): boolean;
    /** Opens the browser's own share sheet with a shared page's link. */
    sendLink(): boolean;
  };
  // Its events are typed here, not in the global map, like the other elements built on ui-sdk.
  addEventListener<K extends keyof ArtifactElementEventMap>(
    type: K,
    listener: (this: AiArtifactElement, event: ArtifactElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ArtifactElementEventMap>(
    type: K,
    listener: (this: AiArtifactElement, event: ArtifactElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

const svg = (paths: string, name: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-icon="${name}">${paths}</svg>`;

const icons = {
  back: svg('<path d="m15 18-6-6 6-6"/>', "back"),
  close: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', "close"),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', "chevron"),
  warning: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>', "warning"),
};

const shareIcons: Record<ArtifactShareIconName, string> = {
  link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>', "link"),
  list: svg('<path d="m3 6 1.5 1.5L7.5 4.5"/><path d="m3 17 1.5 1.5 3-3"/><path d="M12 6h9"/><path d="M12 12h9"/><path d="M12 18h9"/>', "list"),
  hidden: svg(
    '<path d="M10.7 5.1A10.7 10.7 0 0 1 21.9 11.7a1 1 0 0 1 0 .7 10.7 10.7 0 0 1-1.4 2.5"/><path d="M14.1 14.2a3 3 0 0 1-4.2-4.2"/><path d="M17.5 17.5a10.7 10.7 0 0 1-15.4-5.1 1 1 0 0 1 0-.7 10.7 10.7 0 0 1 4.4-5.2"/><path d="m2 2 20 20"/>',
    "hidden",
  ),
};

type Instance = ReturnType<typeof artifact>;
type RadioGroup = HTMLElement & { value: string };

const setText = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

const shareElement = (name: string, ...children: (string | Node)[]) => {
  const element = document.createElement(`ai-artifact-share-${name}`);
  element.append(...children);
  return element;
};

const sharePoint = ({ icon, label, detail }: ArtifactSharePoint) => {
  const point = shareElement("point");
  if (icon instanceof SVGElement) {
    const copy = icon.cloneNode(true) as SVGElement;
    copy.removeAttribute("id");
    point.append(shareElement("point-icon", copy));
  } else if (icon && Object.hasOwn(shareIcons, icon)) {
    const tile = shareElement("point-icon");
    tile.innerHTML = shareIcons[icon];
    point.append(tile);
  }
  // The space keeps the two lines apart where they're read as one text.
  point.append(shareElement("point-label", label));
  if (detail) point.append(" ", shareElement("point-detail", detail));
  return point;
};

/** What the Share dialog says under its title: the page's own points, or the panel's usual words. */
const shareWords = ({ points, warning, note }: ArtifactShareInfo, usual: string) => {
  const words: Node[] = [];
  if (points?.length) words.push(shareElement("points", ...points.flatMap((point) => [sharePoint(point), " "])));
  if (warning) {
    const box = shareElement("warning");
    box.innerHTML = `${icons.warning}<span></span>`;
    box.lastElementChild!.textContent = warning;
    words.push(box);
  }
  if (note) words.push(shareElement("note", note));
  return words.length ? words.flatMap((word) => [word, " "]) : [usual];
};

const formatDate = (savedAt: number | string | Date | undefined) => {
  if (savedAt === undefined) return "";
  const date = new Date(savedAt);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
};

const markup = `
  <ai-artifact-header>
    <ai-artifact-back><ui-button><button type="button">${icons.back}<span></span></button></ui-button></ai-artifact-back>
    <ai-artifact-title></ai-artifact-title>
    <ai-artifact-close></ai-artifact-close>
  </ai-artifact-header>
  <ai-artifact-tools>
    <ui-alert-dialog>
      <ui-alert-dialog-trigger><button type="button"></button></ui-alert-dialog-trigger>
      <ui-alert-dialog-backdrop hidden></ui-alert-dialog-backdrop>
      <ui-alert-dialog-content hidden>
        <ui-alert-dialog-title></ui-alert-dialog-title>
        <ui-alert-dialog-description></ui-alert-dialog-description>
        <ai-artifact-share-actions>
          <ai-artifact-share-problem></ai-artifact-share-problem>
          <ui-alert-dialog-close><button type="button"></button></ui-alert-dialog-close>
          <ui-alert-dialog-close action value="confirm"><button type="button"></button></ui-alert-dialog-close>
        </ai-artifact-share-actions>
      </ui-alert-dialog-content>
    </ui-alert-dialog>
    <ui-button data-tool="send"><button type="button"></button></ui-button>
    <ui-button data-tool="copy"><button type="button"></button></ui-button>
    <ui-button data-tool="unshare"><button type="button"></button></ui-button>
    <ui-button data-tool="full-page"><a target="_blank" rel="noopener noreferrer"></a></ui-button>
    <ui-menu presentation="auto">
      <ui-menu-trigger><button type="button"><span></span>${icons.chevron}</button></ui-menu-trigger>
      <ui-menu-content hidden><ui-menu-radio-group></ui-menu-radio-group></ui-menu-content>
    </ui-menu>
  </ai-artifact-tools>
  <ai-artifact-note><ai-artifact-access></ai-artifact-access> <ai-artifact-said></ai-artifact-said></ai-artifact-note>
  <ai-artifact-earlier>
    <ai-artifact-earlier-text></ai-artifact-earlier-text>
    <ui-button data-tool="restore"><button type="button"></button></ui-button>
  </ai-artifact-earlier>
  <ai-artifact-problem>
    <ai-artifact-problem-text></ai-artifact-problem-text>
    <ui-button data-tool="retry"><button type="button"></button></ui-button>
  </ai-artifact-problem>
  <ai-artifact-opening></ai-artifact-opening>
  <ai-artifact-frame></ai-artifact-frame>`;

/** Builds the panel once, then keeps its words, buttons and frame in line with the state. */
function render(el: HTMLElement, instance: Instance) {
  const memory = remember(el, () => ({ frame: "", versions: "", share: "" }));
  const part = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(`:scope ${selector}`)!;
  const { api } = instance;

  if (!el.querySelector(":scope > ai-artifact-header")) {
    el.innerHTML = markup;
    const close = document.createElement("ui-button");
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.innerHTML = icons.close;
    close.append(closeButton);
    part("ai-artifact-close").append(withTooltip(close));

    /** Runs `press` when a ui-sdk part is pressed, with how it was and its own `waitUntil`. */
    const on = (target: HTMLElement, press: (detail: UiActionDetail, event: Event) => void) =>
      target.addEventListener("action", (event) => press((event as CustomEvent<UiActionDetail>).detail, event));
    const tool = (name: string) => part(`[data-tool="${name}"]`);
    const shut = ({ source }: UiActionDetail) => void api.setOpen(false, { reason: "close-press", source });
    on(close, shut);
    on(part("ai-artifact-back > ui-button"), shut);
    on(tool("send"), (detail) => void api.sendLink(detail));
    on(tool("copy"), (detail) => void api.copyLink(detail));
    on(tool("unshare"), (detail) => void api.unshare(detail));
    on(tool("restore"), (detail) => void api.restore(detail));
    on(tool("retry"), (detail) => void api.retry(detail));

    // The dialog waits for the app, and stays open to say why when it fails.
    const problem = part("ai-artifact-share-problem");
    on(part("ui-alert-dialog-close[action]"), ({ source, waitUntil }) => {
      setText(problem, "");
      api.share({
        source,
        waitUntil: (work) => {
          waitUntil(work);
          work.catch(() => setText(problem, instance.get().said));
        },
      });
    });
    part("ui-alert-dialog").addEventListener("openchange", () => setText(problem, ""));

    part("ui-menu-radio-group").addEventListener("valuechange", (event) => {
      const { value, source } = (event as CustomEvent<{ value: string; source: ChangeSource }>).detail;
      // The mark stays on the version showing until the app shows the other one.
      event.preventDefault();
      // Refused like that, the menu would stay open.
      queueMicrotask(() => (part<HTMLElement & { open: boolean }>("ui-menu").open = false));
      api.showVersion(Number(value), { source });
    });
  }

  const sync = () => {
    const state = instance.get();
    const { page, loading, error, said, covers, open, strings: s } = state;
    const tool = (name: string) => part(`[data-tool="${name}"]`);
    const view = artifactView(state);

    setText(part("ai-artifact-title"), page?.title || (error && !loading ? s.openFailed : s.untitled));
    setText(part("ai-artifact-back button > span"), s.back);
    const closeButton = part("ai-artifact-close button");
    if (closeButton.getAttribute("aria-label") !== s.close) {
      closeButton.setAttribute("aria-label", s.close);
      showTip(closeButton);
    }

    const shared = page?.shared === true;
    const link = shared && Boolean(page.link);
    part("ui-alert-dialog").hidden = page?.shared !== false;
    setText(part("ui-alert-dialog-trigger > button"), s.share);
    const info = page?.shareInfo ?? {};
    setText(part("ui-alert-dialog-title"), info.title || s.shareTitle);
    const shareKey = JSON.stringify([info.points, info.warning, info.note, s.shareDescription], (_key, value: unknown) => (value instanceof SVGElement ? value.outerHTML : value));
    if (shareKey !== memory.share) {
      memory.share = shareKey;
      part("ui-alert-dialog-description").replaceChildren(...shareWords(info, s.shareDescription));
    }
    setText(part("ui-alert-dialog-close:not([action]) > button"), s.cancel);
    setText(part("ui-alert-dialog-close[action] > button"), s.shareConfirm);
    needsPerson(part("ui-alert-dialog-close[action]"), s.shareAgent(page?.title || s.untitled));
    for (const [name, label, visible] of [
      ["send", s.send, link && typeof navigator.share === "function"],
      ["copy", s.copy, link],
      ["unshare", s.unshare, shared],
      ["restore", s.restore, true],
      ["retry", s.retry, true],
    ] as const) {
      setText(tool(name).querySelector("button")!, label);
      tool(name).hidden = !visible;
    }

    const address = webAddress(page?.fullPage);
    const fullPage = tool("full-page").querySelector("a")!;
    setText(fullPage, s.fullPage);
    fullPage.setAttribute("aria-label", `${s.fullPage} ${s.newTab}`);
    if (address) fullPage.setAttribute("href", address);
    else fullPage.removeAttribute("href");
    tool("full-page").hidden = !address;

    const versions = versionsOf(page);
    const version = shownVersion(page);
    part("ui-menu").hidden = versions.length < 2;
    setText(part("ui-menu-trigger span"), s.version(version ?? 1));
    const items = versions.map((entry) => ({ value: String(entry.version), label: s.versionItem(entry.version, formatDate(entry.savedAt)) }));
    const group = part<RadioGroup>("ui-menu-radio-group");
    const versionsKey = JSON.stringify(items);
    if (versionsKey !== memory.versions) {
      memory.versions = versionsKey;
      group.replaceChildren(
        ...items.map(({ value, label }) => {
          const item = document.createElement("ui-menu-radio-item");
          item.setAttribute("value", value);
          item.setAttribute("close-on-select", "");
          item.textContent = label;
          return item;
        }),
      );
    }
    group.value = version === undefined ? "" : String(version);

    setText(part("ai-artifact-access"), page?.access ?? (page?.shared === undefined ? "" : shared ? s.anyone : s.onlyYou));
    // With a page already showing, another version on its way is said here.
    setText(part("ai-artifact-said"), said || (loading && view === "page" ? s.opening : ""));
    setText(part("ai-artifact-earlier-text"), isEarlier(page) ? s.earlier(version!, versions[0]!.version, shared) : "");
    const failed = Boolean(error) && !loading;
    setText(part("ai-artifact-problem-text"), failed ? error : "");
    setText(part("ai-artifact-opening"), open && view === "loading" ? s.opening : "");

    // Closed, the page is taken away, so it can't go on playing or counting.
    const frame = part("ai-artifact-frame");
    const source = open ? frameSource(page) : null;
    const frameKey = source ? JSON.stringify([page!.id, version, source]) : "";
    if (frameKey !== memory.frame) {
      memory.frame = frameKey;
      frame.replaceChildren(...(source ? [createFrame(source)] : []));
    }
    const shownFrame = frame.querySelector("iframe");
    if (shownFrame) shownFrame.title = page!.title || s.untitled;

    // The button just pressed may be gone, like Stop sharing once it's private. Focus goes to what took its place.
    const active = document.activeElement;
    if (open && active instanceof HTMLElement && el.contains(active)) {
      keepFocus(() => {
        const next = [...el.querySelectorAll<HTMLElement>("ai-artifact-tools :is(button, a)")].find((control) => !control.closest("[hidden]"));
        return next ?? part(`ai-artifact-${covers ? "back" : "close"} button`);
      });
    }
  };

  sync();
  return instance.subscribe(sync);
}

const parts = createParts(artifact, {
  root: {
    tag: "ai-artifact",
    display: "block",
    events: { onShare: "pageshare", onUnshare: "pageunshare", onRestore: "pagerestore", onVersion: "pageversion", onRetry: "pageretry" },
    state: {
      open: { get: (api) => api.getOpen(), set: (api, value) => api.setOpen(value === true) },
    },
    api: ["setOpen", "getOpen", "covers", "share", "unshare", "restore", "showVersion", "retry", "copyLink", "sendLink"],
    render: (el, instance) => render(el, instance),
  },
  header: { tag: "ai-artifact-header", display: "block" },
  back: { tag: "ai-artifact-back", display: "block" },
  title: { tag: "ai-artifact-title", display: "block" },
  close: { tag: "ai-artifact-close", display: "block" },
  tools: { tag: "ai-artifact-tools", display: "block" },
  note: { tag: "ai-artifact-note", display: "block" },
  access: { tag: "ai-artifact-access", display: "contents" },
  said: { tag: "ai-artifact-said", display: "block" },
  earlier: { tag: "ai-artifact-earlier", display: "block" },
  "earlier-text": { tag: "ai-artifact-earlier-text", display: "block" },
  problem: { tag: "ai-artifact-problem", display: "block" },
  "problem-text": { tag: "ai-artifact-problem-text", display: "block" },
  opening: { tag: "ai-artifact-opening", display: "block" },
  frame: { tag: "ai-artifact-frame", display: "block" },
  "share-points": { tag: "ai-artifact-share-points", display: "block" },
  "share-point": { tag: "ai-artifact-share-point", display: "block" },
  "share-point-icon": { tag: "ai-artifact-share-point-icon", display: "block" },
  "share-point-label": { tag: "ai-artifact-share-point-label", display: "block" },
  "share-point-detail": { tag: "ai-artifact-share-point-detail", display: "block" },
  "share-warning": { tag: "ai-artifact-share-warning", display: "block" },
  "share-note": { tag: "ai-artifact-share-note", display: "block" },
  "share-problem": { tag: "ai-artifact-share-problem", display: "block" },
  "share-actions": { tag: "ai-artifact-share-actions", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const AiArtifactElement = parts.Root as unknown as { new (): AiArtifactElement; prototype: AiArtifactElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "ai-artifact": AiArtifactElement;
  }
}
