const stroked = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true",
};

/**
 * A line icon's markup, hidden from screen readers. `paths` is what goes inside its `<svg>`, and
 * `attributes` add to the usual ones or replace them. Both are markup, so never pass an app's words.
 */
export const icon = (paths: string, attributes: Record<string, string> = {}) =>
  `<svg ${Object.entries({ ...stroked, ...attributes })
    .map(([name, value]) => `${name}="${value}"`)
    .join(" ")}>${paths}</svg>`;

/** Drawings that more than one component uses. */
export const paths = {
  warning: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};

/** A copy of an app's own icon, hidden from screen readers, so the app can use the same one again. */
export function copyIcon(icon: SVGElement) {
  const copy = icon.cloneNode(true) as SVGElement;
  copy.setAttribute("aria-hidden", "true");
  return copy;
}
