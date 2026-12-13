// Where the composer takes dropped files beyond its own box. A wider area is a second drop zone in
// the composer's ui-sdk File Input, so ui-sdk takes the drop there too: it checks the files, reads
// folders, and keeps a drop outside every zone from opening the file in the tab.
//
// - `page` is ui-sdk's page-wide zone (`target="document"`). It shows over the window while files
//   are over it, and lets the pointer through, so a drop on another zone stays with that zone.
// - An element, like the chat, gets a zone laid over its part of the screen while files are
//   dragged into it, which takes the drop itself.
//
// Either sits in the top layer, as a popover: the composer's container query would keep a fixed
// child inside the composer.

/** What `drop-target` asks for: the box alone, the whole page, or the area a CSS selector names. */
export type DropTarget = "box" | "page" | (string & {});

/** Which zone a `drop-target` needs beside the box: none, the page's, or one over an element. */
export type DropKind = "box" | "page" | "area";

export const dropKind = (target: string | undefined): DropKind => (!target || target === "box" ? "box" : target === "page" ? "page" : "area");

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

const zones = '[data-slot="file-input-dropzone"]';

/** Whether a drag started on the page itself, like an image or a link: ui-sdk's zones don't take those, though the browser can say they carry files. */
let pageDrag = false;
let watchingPageDrags = false;
const watchPageDrags = () => {
  if (watchingPageDrags) return;
  watchingPageDrags = true;
  window.addEventListener("dragstart", () => (pageDrag = true), true);
  window.addEventListener("dragend", () => (pageDrag = false), true);
};

const carriesFiles = (event: DragEvent) => !pageDrag && Array.from(event.dataTransfer?.types ?? []).includes("Files");

const isFileInput = (node: EventTarget | undefined) => node instanceof HTMLInputElement && node.type === "file";

const isOpen = (node: HTMLElement) => typeof node.showPopover === "function" && node.matches(":popover-open");

/**
 * Drag events an area has answered. Areas can sit inside each other, like a chat inside a panel:
 * the innermost sees each event first, as it bubbles, and the ones around it leave it alone.
 */
const answered = new WeakSet<Event>();

/** The elements that are areas now, so an area knows the ones inside it. */
const areas = new Set<Element>();

/**
 * How long without a drag event before a zone goes, in milliseconds. Browsers repeat dragover every
 * few hundred milliseconds while files are over the page, even held still.
 */
const idleTime = 1500;

/**
 * Shows the composer's second drop zone, `[data-part="drop-overlay"]` in its File Input, over the
 * area `set()` names while files are dragged over it.
 */
export function createDropArea({ composer, enabled }: { composer: HTMLElement; enabled: () => boolean }) {
  let kind: DropKind = "box";
  let area: Element | null = null;
  let showing = false;
  /** Whether an area's zone has had the files over it since it showed. */
  let reached = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const zone = () => composer.querySelector<HTMLElement>(":scope > ui-file-input > [data-part='drop-overlay']");

  /** Covers the part of the area on screen, so the words stay in view; the page's zone covers the window. */
  const place = (shown: HTMLElement) => {
    if (kind === "page" || !area) return;
    const rect = area.getBoundingClientRect();
    const view = area.ownerDocument.documentElement;
    const top = Math.max(rect.top, 0);
    const left = Math.max(rect.left, 0);
    const width = Math.max(Math.min(rect.right, view.clientWidth || rect.right) - left, 0);
    const height = Math.max(Math.min(rect.bottom, view.clientHeight || rect.bottom) - top, 0);
    Object.assign(shown.style, { top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px` });
  };

  const hide = () => {
    clearTimeout(timer);
    if (!showing) return;
    showing = false;
    composer.removeAttribute("data-drop-active");
    area?.removeAttribute("data-drop-active");
    const shown = zone();
    if (shown && isOpen(shown)) shown.hidePopover();
  };

  /** Hides the zone unless a drag event comes soon: a drag cancelled with Escape doesn't always end with a leave. */
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(hide, idleTime);
  };

  const show = () => {
    const shown = zone();
    if (!shown || !area) return;
    if (!showing) reached = false;
    showing = true;
    composer.toggleAttribute("data-drop-active", true);
    area.toggleAttribute("data-drop-active", true);
    place(shown);
    if (typeof shown.showPopover === "function" && !isOpen(shown)) shown.showPopover();
  };

  // ui-sdk's zones say they're dragged over with `data-dragging`.
  const update = () => {
    const shown = zone();
    const dragging = Boolean(shown?.hasAttribute("data-dragging"));
    if (kind === "page") {
      // Over another zone, like a box or a chat's, the drop is that zone's, so the page's steps back.
      const other = [...composer.ownerDocument.querySelectorAll<HTMLElement>(zones)].some(
        (node) => node !== shown && node.getAttribute("target") !== "document" && (node.hasAttribute("data-dragging") || isOpen(node)),
      );
      if (dragging && !other && enabled()) {
        show();
        wait();
      } else hide();
    } else if (kind === "area" && showing) {
      // Files left the zone, or were dropped, once they'd reached it. Other zones change too.
      if (dragging) {
        reached = true;
        wait();
      } else if (reached) hide();
    }
  };
  const watcher = typeof MutationObserver === "function" ? new MutationObserver(update) : null;
  // The page's zone also steps back while another composer's zone shows over its area, from the
  // moment it opens, before the files reach it.
  const onToggle = (event: Event) => {
    if (kind === "page" && event.target !== zone()) update();
  };

  /** Files dragged into the area bring its zone over it, unless an area inside it or another zone took them. */
  const onAreaDrag = (event: Event) => {
    const drag = event as DragEvent;
    if (!carriesFiles(drag) || answered.has(drag) || !enabled()) return;
    const path = drag.composedPath();
    if (isFileInput(path[0]) || path.some((node) => node instanceof Element && node.matches(zones) && !composer.contains(node))) return;
    answered.add(drag);
    if (showing) return;
    show();
    // The browser finds the zone under the pointer at the next dragover.
    wait();
  };

  /**
   * Over something under the zone that takes files itself, like an area inside this one or another
   * composer's box, the zone steps aside, so the next move reaches it.
   */
  const onZoneOver = (event: Event) => {
    const shown = zone();
    if (kind !== "area" || !area || !shown?.contains(event.target as Node)) return;
    wait();
    if (typeof document.elementsFromPoint !== "function") return;
    const drag = event as DragEvent;
    const under = document.elementsFromPoint(drag.clientX, drag.clientY).find((node) => !shown.contains(node));
    if (!under) return;
    const otherZone = under.closest(zones);
    const inner = [...areas].some((other) => other !== area && area!.contains(other) && other.contains(under));
    if ((otherZone && !composer.contains(otherZone)) || isFileInput(under) || inner) hide();
  };

  /**
   * The page's zone lets the pointer through, so it hears dragover on the window. An area's zone goes
   * once files are over something that's neither the area nor the zone, even before they reached it.
   */
  const onWindowOver = (event: Event) => {
    if (!showing) return;
    if (kind === "page") return wait();
    const path = event.composedPath();
    const shown = zone();
    if (!path.includes(area!) && !(shown && path.includes(shown))) hide();
  };

  const detach = () => {
    if (area && kind === "area") {
      area.removeEventListener("dragenter", onAreaDrag);
      area.removeEventListener("dragover", onAreaDrag);
      areas.delete(area);
    }
    composer.removeEventListener("dragover", onZoneOver);
    window.removeEventListener("dragover", onWindowOver);
    window.removeEventListener("drop", hide, true);
    composer.ownerDocument.removeEventListener("toggle", onToggle, true);
    watcher?.disconnect();
    hide();
    area = null;
    kind = "box";
  };

  return {
    /** The area now taking drops, or null. */
    get area() {
      return area;
    },
    /** Takes drops on the page, on an element, or on the box alone. */
    set(nextKind: DropKind, next: Element | null) {
      const target = nextKind === "box" ? null : next;
      if (nextKind === kind && target === area) return;
      detach();
      if (!target) return;
      kind = nextKind;
      area = target;
      watchPageDrags();
      if (kind === "area") {
        area.addEventListener("dragenter", onAreaDrag);
        area.addEventListener("dragover", onAreaDrag);
        areas.add(area);
      }
      composer.addEventListener("dragover", onZoneOver);
      window.addEventListener("dragover", onWindowOver);
      // A drop anywhere ends the drag, even one another zone took.
      window.addEventListener("drop", hide, true);
      composer.ownerDocument.addEventListener("toggle", onToggle, true);
      watcher?.observe(composer.ownerDocument.documentElement, { subtree: true, attributes: true, attributeFilter: ["data-dragging"] });
    },
    destroy: detach,
  };
}
