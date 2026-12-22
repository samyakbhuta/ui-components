/**
 * What a page an AI wrote may do. Never add `allow-same-origin`, and never make this an option: an app
 * may serve the page from its own address, so it could use the person's sign-in. Only the app's own
 * page, given as `trustedSrc`, goes without it.
 */
export const SANDBOX = "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads";

/** Nothing loads from another site, and no form or script request goes to one. */
const POLICY =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

/**
 * A page's HTML with the policy before everything in it. It goes even before the page's doctype:
 * a `srcdoc` page is in standards mode without one, and finding where a doctype or the comments
 * before it end, differently from the browser, would let a script run ahead of the policy.
 *
 * The base comes first, since the policy forbids one. Without it, a page's `#section` links would
 * open the app itself in the frame.
 */
export const lockedDown = (html: string) => `<base href="about:srcdoc"><meta http-equiv="Content-Security-Policy" content="${POLICY}">${html}`;

/** An address a frame or a link may have: `http:`, `https:` or relative. Anything else gives "". */
export function webAddress(address: string | undefined) {
  const trimmed = address?.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed, globalThis.document?.baseURI ?? "https://localhost/");
    return url.protocol === "http:" || url.protocol === "https:" ? trimmed : "";
  } catch {
    return "";
  }
}

/** The full address of a page on the app's own origin. Anything else gives "". */
export function ownAddress(address: string | undefined) {
  const web = webAddress(address);
  if (!web) return "";
  const url = new URL(web, globalThis.document?.baseURI ?? "https://localhost/");
  return url.origin === (globalThis.location?.origin ?? "https://localhost") ? url.href : "";
}

/** What a frame shows: an address or HTML, and whether it's the app's own page, which gets no sandbox. */
export type FrameSource = { trusted: boolean; src: string } | { trusted: false; html: string };

/** What to show for a page: `trustedSrc`, then `src`, then `html`. An address that isn't allowed counts as left out. */
export function frameSource(page: { trustedSrc?: string; src?: string; html?: string } | null): FrameSource | null {
  const own = ownAddress(page?.trustedSrc);
  if (own) return { trusted: true, src: own };
  const src = webAddress(page?.src);
  if (src) return { trusted: false, src };
  return typeof page?.html === "string" ? { trusted: false, html: page.html } : null;
}

/** A new frame for a page. Always a new one: changing a frame's address adds a step to the browser's Back. */
export function createFrame(source: FrameSource) {
  const frame = document.createElement("iframe");
  if (!source.trusted) frame.setAttribute("sandbox", SANDBOX);
  frame.setAttribute("referrerpolicy", "no-referrer");
  if ("src" in source) frame.src = source.src;
  else frame.srcdoc = lockedDown(source.html);
  return frame;
}
