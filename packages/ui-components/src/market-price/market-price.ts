import { createParts } from "@ui-sdk/web";
import { adoptStyles } from "../styles.ts";
import { price, priceText, type PriceStrings } from "./price.ts";
import styles from "./market-price.css?inline";

export { defaultPriceStrings, price } from "./price.ts";
export type { PriceOptions, PriceStrings } from "./price.ts";

/**
 * `<market-price>`: a ticker's latest price with its change and percent change since the previous
 * close, coloured up or down, flashing as the price moves. It's the `price` primitive (`price.ts`)
 * rendered as a custom element. See README.md beside this file.
 */
export interface MarketPriceElement extends HTMLElement {
  symbol: string;
  name: string;
  /** The latest price. Reads back what was set. */
  price: number | string | null;
  previousClose: number | string | null;
  currency: string;
  locale: string;
  decimals: number;
  strings: Partial<PriceStrings> | undefined;
  api: {
    getPrice(): number | null;
    getChange(): { change: number | null; percent: number | null };
  };
}

type Instance = ReturnType<typeof price>;

const span = (part: string) => {
  const element = document.createElement("span");
  element.dataset.part = part;
  return element;
};

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > [data-part='price']")) {
    const head = span("head");
    head.append(span("symbol"), span("name"));
    const change = span("change");
    const arrow = span("arrow");
    arrow.setAttribute("aria-hidden", "true");
    change.append(arrow, span("amount"), span("percent"));
    el.replaceChildren(head, span("price"), change);
  }
  const part = (name: string) => el.querySelector<HTMLElement>(`:scope [data-part='${name}']`)!;
  const sync = () => {
    const state = instance.get();
    const text = priceText(state);
    part("symbol").textContent = state.symbol;
    part("name").textContent = state.name;
    part("name").hidden = !state.name;
    part("price").textContent = text.price;
    part("arrow").textContent = text.arrow;
    part("amount").textContent = text.change;
    part("percent").textContent = text.percent;
    part("change").hidden = state.change === null;
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(price, {
  root: {
    tag: "market-price",
    api: ["getPrice", "getChange"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const MarketPriceElement = parts.Root as unknown as { new (): MarketPriceElement; prototype: MarketPriceElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "market-price": MarketPriceElement;
  }
}
