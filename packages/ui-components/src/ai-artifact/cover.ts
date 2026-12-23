/** Marks the step in the browser's history that the panel adds, so Back closes it. */
const MARK = "aiArtifact";

const marked = () => Boolean((history.state as Record<string, unknown> | null)?.[MARK]);

/** Makes everything outside `el` inert, and returns what puts it back. What was inert already stays so. */
function inertAround(el: HTMLElement) {
  const changed: HTMLElement[] = [];
  let node: Element = el;
  while (node !== document.body) {
    const parent = node.parentNode;
    if (!(parent instanceof Element || parent instanceof ShadowRoot)) break;
    for (const sibling of parent.children) {
      // Live regions stay, or what they say isn't read out.
      if (sibling === node || !(sibling instanceof HTMLElement) || sibling.inert || sibling.matches("script, style, link, template, [aria-live]")) continue;
      sibling.inert = true;
      changed.push(sibling);
    }
    node = parent instanceof ShadowRoot ? parent.host : parent;
  }
  return () => {
    for (const element of changed) element.inert = false;
  };
}

/**
 * What the panel needs while it covers the page: the rest of the page inert, and a step in the
 * browser's history, so the phone's own Back closes it. `onBack` runs for that Back, and returns
 * false when the app kept the panel open.
 */
export function createCover(el: HTMLElement, onBack: (event: PopStateEvent) => boolean) {
  let release: (() => void) | null = null;
  /** The step under ours, where the browser can name it. */
  let entry: { below: string | undefined } | null = null;
  /** Our step is being taken off, which the browser does a moment later. */
  let leaving = false;
  let enterAgain = false;

  const enter = () => {
    if (entry) return;
    if (leaving) {
      enterAgain = true;
      return;
    }
    // After a reload, the step from before is still there.
    if (marked()) {
      entry = { below: undefined };
      return;
    }
    const below = globalThis.navigation?.currentEntry?.key;
    const state: unknown = history.state;
    history.pushState({ ...(typeof state === "object" ? state : null), [MARK]: true }, "");
    entry = { below };
  };

  const left = () => {
    leaving = false;
    if (enterAgain) enter();
    enterAgain = false;
  };

  const leave = () => {
    enterAgain = false;
    if (!entry) return;
    const { below } = entry;
    entry = null;
    // The app went somewhere else meanwhile, so the newest step isn't ours to take off.
    if (!marked()) return;
    leaving = true;
    // A link inside the page's frame adds steps above ours, so go straight to the one below it.
    const finished = below ? globalThis.navigation?.traverseTo(below).finished : undefined;
    if (finished) finished.then(left, left);
    else history.back();
  };

  const onPopState = (event: PopStateEvent) => {
    if (leaving) {
      if (!marked()) left();
      return;
    }
    if (!entry || marked()) return;
    entry = null;
    if (!onBack(event)) enter();
  };
  window.addEventListener("popstate", onPopState);

  return {
    /** Starts covering the page, or keeps on. */
    on() {
      release ??= inertAround(el);
      enter();
    },
    /** Lets the page be used again. */
    off() {
      release?.();
      release = null;
    },
    /** Takes the step off the history, once the panel closes. */
    leave,
    stop() {
      release?.();
      leave();
      // A Back already on its way still has to be ignored.
      setTimeout(() => window.removeEventListener("popstate", onPopState), 1000);
    },
  };
}
