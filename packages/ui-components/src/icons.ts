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
  cross: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  arrow: '<path d="m9 6 6 6-6 6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  bell: '<path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>',
  warning: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};

/** A copy of an app's own icon, hidden from screen readers, so the app can use the same one again. */
export function copyIcon(icon: SVGElement) {
  const copy = icon.cloneNode(true) as SVGElement;
  copy.setAttribute("aria-hidden", "true");
  return copy;
}
