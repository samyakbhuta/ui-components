import { bindLayer, createChange, definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import { createCover } from "./cover.ts";
import { frameSource } from "./frame.ts";

/** One saved version of a page. */
export type ArtifactVersion = {
  version: number;
  /** When it was saved: milliseconds, an ISO time or a Date. */
  savedAt?: number | string | Date;
};

/** The icons that come with the panel, for the points in the Share dialog. */
export type ArtifactShareIconName = "link" | "list" | "hidden";

/** One thing to know before sharing. Its words are text, never HTML. */
export type ArtifactSharePoint = {
  label: string;
  /** A smaller line under it. */
  detail?: string;
  /** One of the built-in icons, or your own `<svg>`, which is copied. */
  icon?: ArtifactShareIconName | SVGElement;
};

/** What the Share dialog says about one page. Its words are text, never HTML. */
export type ArtifactShareInfo = {
  /** In place of `strings.shareTitle`. */
  title?: string;
  points?: ArtifactSharePoint[];
  /** What to check first, in a tinted box. */
  warning?: string;
  /** A small closing line. */
  note?: string;
};

/** The page the panel shows. The app fetches it: the panel only shows it. */
export type ArtifactPage = {
  id: string;
  title: string;
  /** The version showing. When `versions` has a higher one, the panel says this is an earlier one. */
  version?: number;
  /** Every version. With two or more, the panel offers a menu of them. */
  versions?: ArtifactVersion[];
  /** `true` when anyone with the link can open it, `false` while it's private. Leave it out where pages can't be shared. */
  shared?: boolean;
  /** The link that Share and Copy link send, once it's shared. */
  link?: string;
  /** What sharing this page means, for the Share dialog. Any points, warning or note replace `strings.shareDescription`. */
  shareInfo?: ArtifactShareInfo;
  /** The page's own address, for Open full page. */
  fullPage?: string;
  /** Who can open it, in place of the panel's own words, like "Shared, but only on this network." */
  access?: string;
  /** The address the frame shows. Give this or `html`; with both, `src` is used. */
  src?: string;
  /** The page's HTML. It's kept from loading anything from another site. */
  html?: string;
  /**
   * The address of the app's own page, shown in place of `src` or `html` with no sandbox, so it runs as
   * the app, with the person's sign-in. Only for a page the app's makers wrote, never one an AI wrote: such
   * a page must sandbox any AI page it holds. An address on another origin is refused.
   */
  trustedSrc?: string;
};

/** Every word `<ai-artifact>` shows or announces. Override any of them through `strings`. */
export type ArtifactStrings = {
  /** The panel's title while there's no page yet. */
  untitled: string;
  close: string;
  /** Closes the panel where it covers the chat. */
  back: string;
  opening: string;
  /** Who can open a private page. */
  onlyYou: string;
  /** Who can open a shared page. */
  anyone: string;
  share: string;
  shareTitle: string;
  shareDescription: string;
  shareConfirm: string;
  cancel: string;
  /** What an agent pressing the dialog's button would do, asked of the person first (`data-agent-confirm`). */
  shareAgent: (title: string) => string;
  /** Sends a shared page's link through the browser's own share sheet. */
  send: string;
  copy: string;
  unshare: string;
  fullPage: string;
  /** Added to Open full page's name. */
  newTab: string;
  /** The version menu's button. */
  version: (version: number) => string;
  /** One version in the menu. `date` is empty when it has no `savedAt`. */
  versionItem: (version: number, date: string) => string;
  /** The notice over an earlier version. `newest` is what people with the link see, while the page is shared. */
  earlier: (version: number, newest: number, shared: boolean) => string;
  restore: string;
  /** Said once each press has worked. */
  shareDone: string;
  unshareDone: string;
  restoreDone: string;
  copied: string;
  sent: string;
  /** Said when the browser wouldn't copy. */
  copyFailed: (link: string) => string;
  /** Said when the app's work for a press failed. */
  failed: (message: string) => string;
  openFailed: string;
  retry: string;
};

export const defaultArtifactStrings: ArtifactStrings = {
  untitled: "Page",
  close: "Close",
  back: "Back to chat",
  opening: "Opening…",
  onlyYou: "Only you can open it.",
  anyone: "Anyone with the link can open it.",
  share: "Share…",
  shareTitle: "Share this page?",
  shareDescription:
    "You get a link. Anyone who has it can open the page, and sees changes you make later. Check the page for anything private first, like a phone number or home address. You can stop sharing at any time.",
  shareConfirm: "Get a link",
  cancel: "Cancel",
  shareAgent: (title) => `Lets anyone with the link open “${title}”`,
  send: "Share",
  copy: "Copy link",
  unshare: "Stop sharing",
  fullPage: "Open full page",
  newTab: "(opens in a new tab)",
  version: (version) => `Version ${version}`,
  versionItem: (version, date) => `Version ${version}${date ? ` · ${date}` : ""}`,
  earlier: (version, newest, shared) => `This is version ${version}, from before.${shared ? ` People with the link see version ${newest}.` : ""}`,
  restore: "Use this version",
  shareDone: "Shared. Send the link to anyone you like.",
  unshareDone: "Not shared any more. The old link has stopped working.",
  restoreDone: "Brought back.",
  copied: "Link copied.",
  sent: "Shared.",
  copyFailed: (link) => `Couldn't copy it here. The link is ${link}`,
  failed: (message) => `That didn't work${message ? `: ${message}` : "."}`,
  openFailed: "Couldn't open this page",
  retry: "Try again",
};

/** Why the panel opened or closed. `back` is the browser's or the phone's own Back. */
export type ArtifactOpenChangeReason = "close-press" | "escape-key" | "back" | "imperative";
/** What asked the app for something: a press, or code. */
export type ArtifactPressReason = "press" | "imperative";
/** What picked a version: its menu item, or code. */
export type ArtifactVersionReason = "item-press" | "imperative";

/** How an event was caused, with `waitUntil()` for the app's work. */
export type ArtifactPressDetails<Reason extends string = ArtifactPressReason> = ChangeDetails<Reason> & {
  /**
   * Keeps the button waiting until the promise settles. Then the panel says it worked, or the text
   * the promise gave, or why it failed. Call it in the listener, before any `await`.
   */
  waitUntil: (work: Promise<unknown>) => void;
};

/** A page and one of its versions. */
export type ArtifactVersionValue = { id: string; version: number };

export type ArtifactOptions = {
  page?: ArtifactPage | null;
  /** The app is fetching the page, or another version of it. */
  loading?: boolean;
  /** Why the page couldn't be opened. Shows it with Try again. */
  error?: string;
  /** How wide the window may be for the panel to cover the page: a CSS length in `px`, `rem` or `em`. */
  coverBelow?: string;
  strings?: Partial<ArtifactStrings>;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ChangeDetails<ArtifactOpenChangeReason>) => void;
  /** The person agreed to share the page with this `id`. */
  onShare?: (id: string, details: ArtifactPressDetails) => void;
  /** Stop sharing was pressed. */
  onUnshare?: (id: string, details: ArtifactPressDetails) => void;
  /** Use this version was pressed on an earlier version. */
  onRestore?: (value: ArtifactVersionValue, details: ArtifactPressDetails) => void;
  /** Another version was picked from the menu. */
  onVersion?: (value: ArtifactVersionValue, details: ArtifactPressDetails<ArtifactVersionReason>) => void;
  /** Try again was pressed. The value is the page's `id`, or null when there's no page yet. */
  onRetry?: (id: string | null, details: ArtifactPressDetails) => void;
};

/** How a press happened. The part pressed passes its own `waitUntil`, so it shows as waiting. */
type Press = { event?: Event; source?: ChangeSource; waitUntil?: (work: Promise<unknown>) => void };

const COVER_BELOW = "72rem";

const shown = (options: ArtifactOptions) => ({
  page: options.page ?? null,
  loading: options.loading ?? false,
  error: options.error ?? "",
  coverBelow: /^\d*\.?\d+(?:px|rem|em)$/.test(options.coverBelow?.trim() ?? "") ? options.coverBelow!.trim() : COVER_BELOW,
  strings: { ...defaultArtifactStrings, ...options.strings } as ArtifactStrings,
});

type State = ReturnType<typeof shown>;

/** The page's versions, newest first. */
export const versionsOf = (page: ArtifactPage | null) => [...(page?.versions ?? [])].sort((a, b) => b.version - a.version);

/** The version showing: the page's own, or the newest. */
export const shownVersion = (page: ArtifactPage | null) => page?.version ?? versionsOf(page)[0]?.version;

/** Whether the page shows a version from before the newest one. */
export const isEarlier = (page: ArtifactPage | null) => (shownVersion(page) ?? 0) < (versionsOf(page)[0]?.version ?? 0);

/** What the panel's body shows: the page, why it couldn't be opened, or that it's opening. */
export const artifactView = ({ page, loading, error }: Pick<State, "page" | "loading" | "error">) =>
  frameSource(page) ? "page" : error && !loading ? "error" : "loading";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : typeof error === "string" ? error : "");

export const artifact = definePrimitive({
  name: "artifact",
  options: {
    page: "value",
    loading: "boolean",
    error: "string",
    coverBelow: "string",
    strings: "value",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    onShare: "callback",
    onUnshare: "callback",
    onRestore: "callback",
    onVersion: "callback",
    onRetry: "callback",
  },
  controlled: ["open"],
  state: (options: ArtifactOptions) => ({
    open: options.open ?? options.defaultOpen ?? false,
    /** The window is narrow enough for the panel to cover the page. */
    covers: false,
    /** What a press did, in the status line. */
    said: "",
    ...shown(options),
  }),
  sync: (options) => ({ ...shown(options), ...(options.open === undefined ? {} : { open: options.open }) }),
  api: (context) => {
    const change = createChange(context);
    /** Goes up with each press and each new page, so an older press can't speak over a newer one. */
    let turn = 0;
    let focusNext = false;
    const say = (said: string) => context.store.set({ said });

    let id = (context.options() as ArtifactOptions).page?.id;
    context.onOptions((options) => {
      const next = (options as ArtifactOptions).page?.id;
      if (next === id) return;
      id = next;
      turn += 1;
      if (context.store.get().said) say("");
    });

    const running = new Set<string>();
    /** Fires an event the app answers, then says how its work went. */
    const ask = (name: `on${string}`, value: unknown, press: Press, done: (s: ArtifactStrings) => string, reason = "press") => {
      if (running.has(name)) return false;
      const work: Promise<unknown>[] = [];
      const canceled = dispatch(context, name, value, {
        reason: press.event || press.source ? reason : "imperative",
        event: press.event,
        source: press.source,
        waitUntil: (promise: Promise<unknown>) => void work.push(Promise.resolve(promise)),
      });
      if (canceled) return false;
      const mine = ++turn;
      say("");
      if (!work.length) return true;
      running.add(name);
      const all = Promise.all(work);
      all.then(
        (results) => {
          running.delete(name);
          const words = results.find((result) => typeof result === "string") as string | undefined;
          if (mine === turn) say(words ?? done(context.store.get().strings));
        },
        (error: unknown) => {
          running.delete(name);
          if (mine === turn) say(context.store.get().strings.failed(messageOf(error)));
        },
      );
      // After those, so the part pressed finds what was said.
      press.waitUntil?.(all);
      return true;
    };

    const page = () => context.store.get().page;
    const link = () => (page()?.shared ? (page()!.link ?? "") : "");

    const copy = async (address: string, mine: number) => {
      const { strings } = context.store.get();
      let said = strings.copied;
      try {
        await navigator.clipboard.writeText(address);
      } catch {
        said = strings.copyFailed(address);
      }
      if (mine === turn) say(said);
    };

    return {
      /** Opens or closes the panel. `focus` moves focus into it, for when the person pressed something to open it. */
      setOpen(open: boolean, options: { event?: Event; reason?: ArtifactOpenChangeReason; source?: ChangeSource; focus?: boolean } = {}) {
        focusNext = open && options.focus === true;
        return change("open", open, { reason: options.reason ?? "imperative", event: options.event, source: options.source });
      },
      getOpen: () => context.store.get().open,
      /** Whether the panel covers the page, or would if it opened now. */
      covers: () => context.store.get().covers,
      /** Whether the opening under way asked for focus. Read once. */
      takeFocus() {
        const wanted = focusNext;
        focusNext = false;
        return wanted;
      },
      /** Asks the app to share the page, without the dialog. Returns false when nothing happened. */
      share(press: Press = {}) {
        const current = page();
        if (!current || current.shared !== false) return false;
        return ask("onShare", current.id, press, (s) => s.shareDone);
      },
      /** Asks the app to stop sharing it. */
      unshare(press: Press = {}) {
        const current = page();
        if (!current?.shared) return false;
        return ask("onUnshare", current.id, press, (s) => s.unshareDone);
      },
      /** Asks the app to make the earlier version showing the newest one. */
      restore(press: Press = {}) {
        const current = page();
        if (!current || !isEarlier(current)) return false;
        return ask("onRestore", { id: current.id, version: shownVersion(current)! }, press, (s) => s.restoreDone);
      },
      /** Asks the app for another version. */
      showVersion(version: number, press: Press = {}) {
        const current = page();
        if (!current || version === shownVersion(current) || !versionsOf(current).some((entry) => entry.version === version)) return false;
        return ask("onVersion", { id: current.id, version }, press, () => "", "item-press");
      },
      /** Asks the app to open the page again. */
      retry(press: Press = {}) {
        if (!context.store.get().error) return false;
        return ask("onRetry", page()?.id ?? null, press, () => "");
      },
      /** Copies a shared page's link, and says so. */
      copyLink(press: Press = {}) {
        const address = link();
        if (!address) return false;
        const work = copy(address, ++turn);
        press.waitUntil?.(work);
        return true;
      },
      /** Opens the browser's own share sheet with a shared page's link, or copies it where that fails. */
      sendLink(press: Press = {}) {
        const address = link();
        if (!address || typeof navigator.share !== "function") return false;
        const mine = ++turn;
        const { strings } = context.store.get();
        say("");
        const work = navigator.share({ title: page()!.title, url: address }).then(
          () => {
            if (mine === turn) say(strings.sent);
          },
          (error: unknown) => {
            // Closing the share sheet isn't a failure.
            if ((error as Error | null)?.name !== "AbortError") return copy(address, mine);
          },
        );
        press.waitUntil?.(work);
        return true;
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "region",
      attrs: (state, part) => ({
        "aria-labelledby": `${part.id}-title`,
        hidden: state.open ? undefined : "",
        "data-open": state.open ? "" : undefined,
        "data-covers": state.covers ? "" : undefined,
        "data-view": artifactView(state),
        "data-loading": state.loading ? "" : undefined,
      }),
      // Opening, covering and closing touch the page around the panel: focus, what's inert and the history.
      bind: (el, { api, store }) => {
        const cover = createCover(el, (event) => api.setOpen(false, { reason: "back", event }));
        let query: MediaQueryList | null = null;
        let below = "";
        let open = false;
        let opener: HTMLElement | null = null;
        let layer: (() => void) | null = null;

        const measure = () => store.set({ covers: query!.matches });
        const sync = () => {
          const state = store.get();
          if (state.coverBelow !== below) {
            below = state.coverBelow;
            query?.removeEventListener("change", measure);
            query = window.matchMedia(`(max-width: ${below})`);
            query.addEventListener("change", measure);
          }
          if (state.covers !== query!.matches) return measure();

          const covering = state.open && state.covers;
          const opened = state.open && !open;
          const closed = !state.open && open;
          open = state.open;
          const active = document.activeElement;
          if (opened) opener = active instanceof HTMLElement && active !== document.body && !el.contains(active) ? active : null;
          const enters = (opened && api.takeFocus()) || (covering && !el.contains(active));
          // What's behind can take focus again before it's given back.
          if (!covering) {
            cover.off();
            layer?.();
            layer = null;
          }
          if (closed) {
            cover.leave();
            if (!active || active === document.body || el.contains(active)) opener?.focus({ preventScroll: true });
            opener = null;
          }
          el.hidden = !open;
          if (enters) el.querySelector<HTMLElement>(`[data-slot="artifact-${covering ? "back" : "close"}"] button`)?.focus({ preventScroll: true });
          if (covering) {
            cover.on();
            // Escape closes a menu or the Share dialog opened inside it first. Everything else is inert, so no press is outside.
            layer ??= bindLayer(el, {
              contains: () => true,
              onDismiss: (_reason, event) => void api.setOpen(false, { reason: "escape-key", event }),
            });
          }
        };
        sync();
        const unsubscribe = store.subscribe(sync);
        return () => {
          unsubscribe();
          query?.removeEventListener("change", measure);
          layer?.();
          cover.stop();
        };
      },
    }),
    header: slot({}),
    // First in the panel, and only while it covers the page.
    back: slot({ attrs: (state) => ({ hidden: state.covers ? undefined : "" }) }),
    title: slot({
      role: "heading",
      attrs: (_state, part) => ({ id: `${part.id}-title`, "aria-level": "2" }),
    }),
    close: slot({ attrs: (state) => ({ hidden: state.covers ? "" : undefined }) }),
    // Sharing, the full page and the versions.
    tools: slot({ attrs: (state) => ({ hidden: state.page ? undefined : "" }) }),
    note: slot({}),
    // Who can open it.
    access: slot({}),
    // What a press did. Only this is read out: who can open it would be read again with it.
    said: slot({ role: "status" }),
    earlier: slot({ attrs: (state) => ({ hidden: isEarlier(state.page) ? undefined : "" }) }),
    "earlier-text": slot({}),
    // In place of the page, or over it when another version couldn't be opened.
    problem: slot({
      attrs: (state) => ({ hidden: state.error && !state.loading ? undefined : "" }),
    }),
    "problem-text": slot({ role: "alert" }),
    opening: slot({
      role: "status",
      attrs: (state) => ({ hidden: artifactView(state) === "loading" ? undefined : "" }),
    }),
    frame: slot({
      attrs: (state) => ({ hidden: artifactView(state) === "page" ? undefined : "", "aria-busy": state.loading ? "true" : undefined }),
    }),
    // The Share dialog's own. These sit inside ui-sdk's description, so it covers their words.
    "share-points": slot({ role: "list" }),
    "share-point": slot({ role: "listitem" }),
    "share-point-icon": slot({ attrs: () => ({ "aria-hidden": "true" }) }),
    "share-point-label": slot({}),
    "share-point-detail": slot({}),
    "share-warning": slot({}),
    "share-note": slot({}),
    // Below it.
    "share-problem": slot({ role: "alert" }),
    "share-actions": slot({}),
  }),
  // Its buttons, menu and dialog are ui-sdk parts an agent can press, and sharing asks the person first.
  agent: { actions: [], shown: () => false },
});
