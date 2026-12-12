import { createParts } from "@ui-sdk/web";
import { adoptStyles } from "../styles.ts";
import { sparkline, sparklinePoints, type SparklineFacts, type SparklineStrings } from "./sparkline.ts";
import styles from "./market-sparkline.css?inline";

export { defaultSparklineStrings, sparkline, sparklineFacts, sparklinePoints } from "./sparkline.ts";
export type { SparklineFacts, SparklineOptions, SparklineStrings } from "./sparkline.ts";

/**
 * `<market-sparkline>`: a small line chart of prices, green when they rose and red when they fell,
 * with the previous close as a dashed line. Screen readers hear a one-line summary in its place.
 * It's the `sparkline` primitive (`sparkline.ts`) rendered as a custom element. See README.md
 * beside this file.
 */
export interface MarketSparklineElement extends HTMLElement {
  /** The prices, oldest first. Reads back what was set. */
  values: number[] | string;
  previousClose: number | string | null;
  label: string;
  currency: string;
  locale: string;
  decimals: number;
  strings: Partial<SparklineStrings> | undefined;
  api: {
    getFacts(): SparklineFacts | null;
  };
}

type Instance = ReturnType<typeof sparkline>;

const svgNS = "http://www.w3.org/2000/svg";

const shape = (name: string, part: string) => {
  const element = document.createElementNS(svgNS, name);
  element.setAttribute("data-part", part);
  element.setAttribute("vector-effect", "non-scaling-stroke");
  return element;
};

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > svg")) {
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.append(shape("path", "area"), shape("line", "baseline"), shape("polyline", "line"));
    el.replaceChildren(svg);
  }
  const part = (name: string) => el.querySelector<SVGElement>(`:scope [data-part='${name}']`)!;
  const sync = () => {
    const { values, previousClose } = instance.get();
    const line = part("line");
    const area = part("area");
    const baseline = part("baseline");
    if (values.length < 2) {
      line.removeAttribute("points");
      area.removeAttribute("d");
      baseline.setAttribute("visibility", "hidden");
      return;
    }
    const { points, baseline: base } = sparklinePoints(values, previousClose);
    const list = points.map(([x, y]) => `${x},${y}`).join(" ");
    line.setAttribute("points", list);
    area.setAttribute("d", `M0,100 L${points.map(([x, y]) => `${x},${y}`).join(" L")} L100,100 Z`);
    if (base === null) {
      baseline.setAttribute("visibility", "hidden");
    } else {
      baseline.removeAttribute("visibility");
      for (const [name, value] of [["x1", 0], ["x2", 100], ["y1", base], ["y2", base]] as const) baseline.setAttribute(name, String(value));
    }
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(sparkline, {
  root: {
    tag: "market-sparkline",
    api: ["getFacts"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const MarketSparklineElement = parts.Root as unknown as { new (): MarketSparklineElement; prototype: MarketSparklineElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "market-sparkline": MarketSparklineElement;
  }
}
