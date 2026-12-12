// Where the composer takes dropped files beyond its own box: a wider area, like the whole chat or
// the whole page. The box itself stays ui-sdk's File Input drop zone; this adds the area around it,
// with an overlay in the top layer that says to drop, so it shows over anything, the box included.

/** What `drop-target` asks for: the box alone, the whole page, or the area a CSS selector names. */
export type DropTarget = "box" | "page" | (string & {});

type DropAreaOptions = {
  /** The composer element. */
  composer: HTMLElement;
  /** Whether files can be dropped now: attachments on, and the composer not disabled. */
  enabled: () => boolean;
  /** The overlay's words, and its icon's SVG markup. */
  label: () => string;
  icon: () => string;
  /** Called with the files dropped on the area, outside the box. */
  drop: (files: File[]) => void;
};

/** The element a `drop-target` names, from the composer: the page, the nearest match, or the first. */
export function resolveDropTarget(composer: Element, target: string | undefined): Element | null {
  if (!target || target === "box") return null;
  if (target === "page") return composer.ownerDocument.documentElement;
  try {
    return composer.closest(target) ?? composer.ownerDocument.querySelector(target);
  } catch {
    return null; // Not a selector.
  }
}

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

/**
 * Drag events an area has taken. Areas can sit inside each other, like a chat's inside a page's:
 * the innermost sees each event first, as it bubbles, and the ones around it leave it alone.
 */
const taken = new WeakSet<Event>();

/** Whether the event is over one of ui-sdk's drop zones, like a composer's box, which takes its own drops. */
const overDropZone = (event: Event) => event.composedPath().some((target) => target instanceof Element && target.localName === "ui-file-input-dropzone");

/**
 * Takes files dropped anywhere on an area, and shows "Drop files to attach" over it while files
 * are dragged over it. `set()` moves it to another area, or turns it off with null.
 */
export function createDropArea({ composer, enabled, label, icon, drop }: DropAreaOptions) {
  let area: Element | null = null;
  let depth = 0;
  let overlay: HTMLElement | null = null;

  const overlayOf = () => {
    if (overlay?.isConnected) return overlay;
    overlay = document.createElement("div");
    overlay.dataset.part = "drop-overlay";
    overlay.setAttribute("aria-hidden", "true");
    overlay.setAttribute("popover", "manual");
    overlay.innerHTML = '<span data-part="drop-icon"></span><span data-part="drop-label"></span>';
    composer.append(overlay);
    return overlay;
  };

  const show = () => {
    if (!area) return;
    const shown = overlayOf();
    shown.querySelector("[data-part='drop-label']")!.textContent = label();
    shown.querySelector("[data-part='drop-icon']")!.innerHTML = icon();
    // The whole page covers the window; an element, where it sits on screen now.
    const page = area === document.documentElement;
    const rect = page ? null : area.getBoundingClientRect();
    shown.toggleAttribute("data-page", page);
    Object.assign(shown.style, rect ? { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` } : { top: "", left: "", width: "", height: "" });
    composer.toggleAttribute("data-drop-active", true);
    area.toggleAttribute("data-drop-active", true);
    if (typeof shown.showPopover === "function" && !shown.matches(":popover-open")) shown.showPopover();
  };

  const hideOverlay = () => {
    composer.removeAttribute("data-drop-active");
    area?.removeAttribute("data-drop-active");
    if (overlay && typeof overlay.hidePopover === "function" && overlay.matches(":popover-open")) overlay.hidePopover();
  };

  const hide = () => {
    depth = 0;
    hideOverlay();
  };

  const hidden = () => !overlay || !composer.hasAttribute("data-drop-active");

  // Enter and leave count how deep the drag is in the area; over, which repeats while files are
  // dragged, shows the overlay unless an area inside this one has taken them.
  const onEnter = (event: Event) => {
    const drag = event as DragEvent;
    if (!hasFiles(drag) || !enabled()) return;
    drag.preventDefault();
    depth++;
  };
  const onOver = (event: Event) => {
    const drag = event as DragEvent;
    if (!hasFiles(drag) || !enabled()) return;
    if (taken.has(drag)) {
      if (!hidden()) hideOverlay();
      return;
    }
    taken.add(drag);
    drag.preventDefault();
    if (drag.dataTransfer) drag.dataTransfer.dropEffect = "copy";
    if (hidden()) show();
  };
  const onLeave = (event: Event) => {
    if (!hasFiles(event as DragEvent) || depth === 0) return;
    if (--depth <= 0) hide();
  };
  const onDrop = (event: Event) => {
    const drag = event as DragEvent;
    hide();
    if (!hasFiles(drag) || !enabled() || taken.has(drag)) return;
    taken.add(drag);
    drag.preventDefault();
    // A drop on a box is that box's own drop zone's.
    if (overDropZone(drag)) return;
    const files = Array.from(drag.dataTransfer?.files ?? []);
    if (files.length) drop(files);
  };
  // A drag that ends anywhere, like with Escape, takes the overlay away.
  const onEnd = () => hide();

  const listenOn = () => (area === document.documentElement ? document : area);

  const detach = () => {
    const target = listenOn();
    if (target) {
      target.removeEventListener("dragenter", onEnter);
      target.removeEventListener("dragover", onOver);
      target.removeEventListener("dragleave", onLeave);
      target.removeEventListener("drop", onDrop);
    }
    window.removeEventListener("dragend", onEnd);
    window.removeEventListener("blur", onEnd);
    hide();
    area = null;
  };

  return {
    /** The area now taking drops, or null. */
    get area() {
      return area;
    },
    set(next: Element | null) {
      if (next === area) return;
      detach();
      area = next;
      const target = listenOn();
      if (!target) return;
      target.addEventListener("dragenter", onEnter);
      target.addEventListener("dragover", onOver);
      target.addEventListener("dragleave", onLeave);
      target.addEventListener("drop", onDrop);
      window.addEventListener("dragend", onEnd);
      window.addEventListener("blur", onEnd);
    },
    destroy() {
      detach();
      overlay?.remove();
      overlay = null;
    },
  };
}
