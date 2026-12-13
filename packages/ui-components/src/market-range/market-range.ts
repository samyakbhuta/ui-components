import "@ui-sdk/web/meter";
import { createParts } from "@ui-sdk/web";
import { formatMoney } from "../market.ts";
import { adoptStyles } from "../styles.ts";
import { range, type RangeStrings } from "./range.ts";
import styles from "./market-range.css?inline";

export { defaultRangeStrings, range, rangePosition } from "./range.ts";
export type { RangeOptions, RangeStrings } from "./range.ts";

/**
 * `<market-range>`: where a price sits between a low and a high, like the day's range or the
 * 52-week range: the ends as prices, and a bar with a marker. The bar is ui-sdk's Meter, so screen
 * readers and agents read the price in its range. It's the `range` primitive (`range.ts`) rendered
 * as a custom element. See README.md beside this file.
 */
export interface MarketRangeElement extends HTMLElement {
  low: number | string | null;
  high: number | string | null;
  value: number | string | null;
  label: string;
  currency: string;
  locale: string;
  decimals: number;
  strings: Partial<RangeStrings> | undefined;
  api: {
    getPosition(): number | null;
  };
}

type Instance = ReturnType<typeof range>;

type Meter = HTMLElement & { getValueLabel?: (value: number) => string };

const tag = (name: string, part: string) => {
  const element = document.createElement(name);
  element.dataset.part = part;
  return element;
};

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > ui-meter")) {
    const meter = tag("ui-meter", "meter");
    const label = tag("ui-meter-label", "label");
    const track = tag("ui-meter-track", "track");
    track.append(tag("ui-meter-indicator", "indicator"), tag("span", "marker"));
    const ends = tag("span", "ends");
    const low = tag("span", "low");
    const high = tag("span", "high");
    ends.append(low, high);
    // The meter's value text already says both ends.
    ends.setAttribute("aria-hidden", "true");
    meter.append(label, track);
    el.replaceChildren(meter, ends);
  }
  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;
  const sync = () => {
    const { low, high, value, label, format, strings } = instance.get();
    const meter = part<Meter>("meter");
    part("label").textContent = label;
    part("low").textContent = formatMoney(low, format);
    part("high").textContent = formatMoney(high, format);
    const placed = low !== null && high !== null && value !== null;
    // A meter needs a range wider than nothing; a day that hasn't moved sits in the middle.
    const max = placed && high === low ? high + 1 : high;
    const min = placed && high === low ? low - 1 : low;
    if (placed) {
      meter.setAttribute("min", String(min));
      meter.setAttribute("max", String(max));
      meter.setAttribute("value", String(value));
    }
    meter.hidden = !placed;
    part("ends").hidden = !placed;
    meter.getValueLabel = (reading) => strings.valueLabel(reading, low ?? reading, high ?? reading, format);
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(range, {
  root: {
    tag: "market-range",
    display: "block",
    api: ["getPosition"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const MarketRangeElement = parts.Root as unknown as { new (): MarketRangeElement; prototype: MarketRangeElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "market-range": MarketRangeElement;
  }
}
