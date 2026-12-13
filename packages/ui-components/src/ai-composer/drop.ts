// Where the composer takes dropped files beyond its own box: a wider area, like the whole chat or
// the whole page. The box itself stays ui-sdk's File Input drop zone; this adds the area around it,
// with an overlay in the top layer that says to drop, so it shows over anything, the box included.
//
// ui-sdk guards the page: a file dragged over anything that isn't a drop zone is turned away, so a
// drop there can't open the file in the tab. An area takes its drags before that guard sees them,
// and stops them there, the way ui-sdk's own zones claim theirs.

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

/** Whether a drag started on the page itself, like an image or a link: it isn't files to attach, though the browser can say it carries some. */
let pageDrag = false;
let watchingPageDrags = false;
const watchPageDrags = () => {
  if (watchingPageDrags) return;
  watchingPageDrags = true;
  window.addEventListener("dragstart", () => (pageDrag = true), true);
  window.addEventListener("dragend", () => (pageDrag = false), true);
};

/** Whether the drag carries files from outside the page, as ui-sdk's drop zones decide it. */
const carriesFiles = (event: DragEvent) => {
  const data = event.dataTransfer;
  if (pageDrag || !data) return false;
  const types = Array.from(data.types ?? []);
  return types.includes("Files") || types.includes("application/x-moz-file") || Array.from(data.items ?? []).some((item) => item.kind === "file");
};

/**
 * Drag events an area has taken. Areas can sit inside each other, like a chat's inside a page's:
 * the innermost sees each event first, as it bubbles, and the ones around it leave it alone.
 */
const taken = new WeakSet<Event>();

/** What's under the pointer, inside any shadow root, so moving within a component isn't leaving it. */
const targetOf = (event: Event) => event.composedPath()[0] ?? event.target;

/**
 * Whether the drag is over something that takes files itself: a file input, or a ui-sdk drop zone
 * other than this composer's own box, like another composer's box or an upload field on the page.
 */
const takesFilesItself = (event: Event, composer: Element) => {
  const target = targetOf(event);
  if (target instanceof HTMLInputElement && target.type === "file") return true;
  return event
    .composedPath()
    .some((node) => node instanceof Element && (node.localName === "ui-file-input-dropzone" || node.getAttribute("data-slot") === "file-input-dropzone") && !composer.contains(node));
};

/** How long without a drag event over the area before its overlay goes, in milliseconds. */
const idleTime = 1500;

/** Files the system puts in folders, which aren't attached when a folder is dropped. */
const systemFiles = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

/** The files in dropped folders and their folders, up to `limit`. */
async function readEntries(entries: FileSystemEntry[], limit = 1000): Promise<File[]> {
  const files: File[] = [];
  const visit = async (entry: FileSystemEntry): Promise<void> => {
    if (files.length >= limit) return;
    if (entry.isFile) {
      if (!systemFiles.has(entry.name)) files.push(await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)));
      return;
    }
    if (!entry.isDirectory) return;
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A folder gives its entries in batches, until an empty one.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length || files.length >= limit) return;
      for (const child of batch) await visit(child);
    }
  };
  for (const entry of entries) await visit(entry).catch(() => {});
  return files;
}

/** The files dropped, with what's inside any folder dropped among them, as a box's own drop zone reads them. */
function droppedFiles(data: DataTransfer): File[] | Promise<File[]> {
  const items = Array.from(data.items ?? []).filter((item) => item.kind === "file");
  // Now, during the drop: the browser takes the items back once it's over.
  const entries = items.map((item) => item.webkitGetAsEntry?.() ?? null);
  if (!entries.some((entry) => entry?.isDirectory)) return Array.from(data.files ?? []);
  const loose = items.flatMap((item, index) => (entries[index] ? [] : [item.getAsFile()])).filter((file): file is File => file !== null);
  return readEntries(entries.filter((entry): entry is FileSystemEntry => entry !== null)).then((files) => [...loose, ...files]);
}

/**
 * Takes files dropped anywhere on an area, and shows "Drop files to attach" over it while files
 * are dragged over it. `set()` moves it to another area, or turns it off with null.
 */
export function createDropArea({ composer, enabled, label, icon, drop }: DropAreaOptions) {
  let area: Element | null = null;
  let overlay: HTMLElement | null = null;
  let showing = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  /** What the drag has entered in the area and not left yet, the way ui-sdk's drop zones track it. */
  const entered = new Set<EventTarget>();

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

  /** Covers the part of the area on screen, so the words stay in view; the whole page covers the window. */
  const place = (shown: HTMLElement) => {
    const page = area === area?.ownerDocument.documentElement;
    shown.toggleAttribute("data-page", page);
    if (page || !area) return Object.assign(shown.style, { top: "", left: "", width: "", height: "" });
    const rect = area.getBoundingClientRect();
    const view = area.ownerDocument.documentElement;
    const top = Math.max(rect.top, 0);
    const left = Math.max(rect.left, 0);
    const width = Math.max(Math.min(rect.right, view.clientWidth || rect.right) - left, 0);
    const height = Math.max(Math.min(rect.bottom, view.clientHeight || rect.bottom) - top, 0);
    Object.assign(shown.style, { top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px` });
  };

  const show = () => {
    if (!area) return;
    const fresh = !overlay?.isConnected;
    const shown = overlayOf();
    if (fresh || !showing) {
      shown.querySelector("[data-part='drop-label']")!.textContent = label();
      shown.querySelector("[data-part='drop-icon']")!.innerHTML = icon();
    }
    showing = true;
    composer.toggleAttribute("data-drop-active", true);
    area.toggleAttribute("data-drop-active", true);
    // Again on each move: the page can scroll while files are dragged.
    place(shown);
    if (typeof shown.showPopover === "function" && !shown.matches(":popover-open")) shown.showPopover();
    // Browsers repeat dragover while files are over the page, even held still. When they stop, the
    // drag is over, though a drag cancelled with Escape doesn't always say so with a leave.
    clearTimeout(idle);
    idle = setTimeout(hide, idleTime);
  };

  const hideOverlay = () => {
    clearTimeout(idle);
    if (!showing) return;
    showing = false;
    composer.removeAttribute("data-drop-active");
    area?.removeAttribute("data-drop-active");
    if (overlay && typeof overlay.hidePopover === "function" && overlay.matches(":popover-open")) overlay.hidePopover();
  };

  const hide = () => {
    entered.clear();
    hideOverlay();
  };

  /** Whether this area takes the drag: attaching now, not taken by an area inside it, and not over something that takes files itself. */
  const takes = (event: DragEvent) => !taken.has(event) && enabled() && !takesFilesItself(event, composer);

  const onEnter = (event: Event) => {
    const drag = event as DragEvent;
    if (!carriesFiles(drag)) return;
    entered.add(targetOf(drag)!);
    if (!takes(drag)) return hideOverlay();
    taken.add(drag);
    drag.preventDefault();
    show();
  };

  const onOver = (event: Event) => {
    const drag = event as DragEvent;
    if (!carriesFiles(drag)) return;
    if (!takes(drag)) return hideOverlay();
    taken.add(drag);
    drag.preventDefault();
    if (drag.dataTransfer) drag.dataTransfer.dropEffect = "copy";
    // Past here, ui-sdk's guard would turn the files away, and the drop with them.
    drag.stopPropagation();
    if (!entered.size) entered.add(targetOf(drag)!);
    show();
  };

  const onLeave = (event: Event) => {
    if (!entered.delete(targetOf(event)!)) return;
    // What was taken off the page while files were over it never sends its own leave.
    for (const node of entered) if (node instanceof Node && !node.isConnected) entered.delete(node);
    if (!entered.size) hideOverlay();
  };

  const onDrop = (event: Event) => {
    const drag = event as DragEvent;
    if (!carriesFiles(drag) || !drag.dataTransfer || !takes(drag)) return;
    taken.add(drag);
    drag.preventDefault();
    drag.stopPropagation();
    const files = droppedFiles(drag.dataTransfer);
    if (Array.isArray(files)) {
      if (files.length) drop(files);
    } else void files.then((read) => read.length && drop(read));
  };

  // A drop anywhere ends the drag, the box's own included, which stops its drop before it reaches
  // the area; so does a drag that ends without one.
  const onEnd = () => hide();

  const listenOn = () => (area && area === area.ownerDocument.documentElement ? area.ownerDocument : area);

  const detach = () => {
    const target = listenOn();
    if (target) {
      target.removeEventListener("dragenter", onEnter);
      target.removeEventListener("dragover", onOver);
      target.removeEventListener("dragleave", onLeave);
      target.removeEventListener("drop", onDrop);
    }
    window.removeEventListener("drop", onEnd, true);
    window.removeEventListener("dragend", onEnd, true);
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
      watchPageDrags();
      target.addEventListener("dragenter", onEnter);
      target.addEventListener("dragover", onOver);
      target.addEventListener("dragleave", onLeave);
      target.addEventListener("drop", onDrop);
      window.addEventListener("drop", onEnd, true);
      window.addEventListener("dragend", onEnd, true);
    },
    destroy() {
      detach();
      overlay?.remove();
      overlay = null;
    },
  };
}
