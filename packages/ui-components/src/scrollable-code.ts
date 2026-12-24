/**
 * Lets code that runs off the side be scrolled from the keyboard: a `pre` in `root` takes focus, with
 * a role and a name, only while it's wider than its box, so short code isn't an extra stop. `scan()`
 * picks up code added or taken away since the last one. `nameOf` gets the code's language, or "".
 * `onSize` hears of each `pre` as it's first laid out and whenever its size changes.
 */
export function watchScrollableCode(root: HTMLElement, nameOf: (language: string) => string, onSize?: (pre: HTMLElement) => void) {
  if (typeof ResizeObserver === "undefined") return { scan() {}, disconnect() {} };
  const watched = new Set<HTMLElement>();

  const update = (pre: HTMLElement) => {
    if (pre.scrollWidth > pre.clientWidth) {
      pre.tabIndex = 0;
      // A group, not a region: each region is a landmark, and a reply can hold many blocks of code.
      pre.setAttribute("role", "group");
      pre.setAttribute("aria-label", nameOf(pre.previousElementSibling?.querySelector("[data-part='code-language']")?.textContent ?? ""));
    } else if (!pre.matches(":focus")) {
      // Focused code stays focusable, since dropping it would drop the person's place too.
      for (const name of ["tabindex", "role", "aria-label"]) pre.removeAttribute(name);
    }
  };

  /** Whether the code is `root`'s own, not inside an app's element between a message's words, like a tool call. */
  const own = (pre: HTMLElement) => {
    const insert = pre.closest("[data-insert]");
    return !insert || insert.contains(root);
  };

  const observer = new ResizeObserver((entries) => {
    for (const pre of new Set(entries.map((entry) => entry.target.closest("pre")!))) {
      if (!watched.has(pre)) continue;
      update(pre);
      onSize?.(pre);
    }
  });
  const targets = (pre: HTMLElement) => [pre, ...pre.children];

  return {
    scan() {
      for (const pre of watched) {
        if (root.contains(pre)) continue;
        for (const target of targets(pre)) observer.unobserve(target);
        watched.delete(pre);
      }
      for (const pre of root.querySelectorAll("pre")) {
        if (watched.has(pre) || !own(pre)) continue;
        watched.add(pre);
        // The code too: a font that loads late changes its width, not the box's.
        for (const target of targets(pre)) observer.observe(target);
      }
    },
    disconnect() {
      observer.disconnect();
      watched.clear();
    },
  };
}
