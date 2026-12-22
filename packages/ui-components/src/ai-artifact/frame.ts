/**
 * What a page may do. Never add `allow-same-origin`, and never make this an option: an AI writes
 * the page's code, and an app may serve it from its own address, so it could use the person's sign-in.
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

/** A new frame for a page. Always a new one: changing a frame's address adds a step to the browser's Back. */
export function createFrame(page: { src: string; html: string | null }) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", SANDBOX);
  frame.setAttribute("referrerpolicy", "no-referrer");
  if (page.src) frame.src = page.src;
  else frame.srcdoc = lockedDown(page.html ?? "");
  return frame;
}
