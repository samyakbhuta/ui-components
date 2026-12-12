import { definePrimitive } from "@ui-sdk/core";
import { arrows, changeOf, directionOf, type Direction, formatMoney, formatPercent, marketFormat, toNumber } from "../market.ts";

/** Every word `<market-price>` shows or says. Override any of them through `strings`. */
export type PriceStrings = {
  /** The component's name for screen readers and agents, from the symbol and name. */
  label: (symbol: string, name: string) => string;
  /** Shown while there's no price yet. */
  empty: string;
  /** Said after the change, to say what it's measured from. */
  sinceClose: string;
};

export const defaultPriceStrings: PriceStrings = {
  label: (symbol, name) => (symbol && name ? `${name} (${symbol})` : symbol || name || "Price"),
  empty: "—",
  sinceClose: "today",
};

export type PriceOptions = {
  /** The ticker, like `RELIANCE` or `NIFTY 50`. */
  symbol?: string;
  /** The full name, like "Reliance Industries". */
  name?: string;
  /** The latest price. Set it again as prices come in. */
  price?: number | string | null;
  /** The price the change is measured from: usually the previous close. */
  previousClose?: number | string | null;
  /** An ISO 4217 code, `INR` by default. Empty for plain numbers, like an index's points. */
  currency?: string;
  /** How numbers are written, `en-IN` by default, which groups in lakhs and crores. */
  locale?: string;
  /** Digits after the decimal point, 2 by default. */
  decimals?: number;
  strings?: Partial<PriceStrings>;
};

/** What it shows, copied into state so a change to any option renders again. */
function shown(options: PriceOptions) {
  const format = marketFormat(options);
  const price = toNumber(options.price);
  const previousClose = toNumber(options.previousClose);
  const { change, percent } = changeOf(price, previousClose);
  return {
    symbol: options.symbol ?? "",
    name: options.name ?? "",
    price,
    // The bridge shows an agent a component's `value`: here, the price.
    value: price,
    previousClose,
    change,
    percent,
    direction: directionOf(change, format.decimals) as Direction,
    format,
    strings: { ...defaultPriceStrings, ...options.strings } as PriceStrings,
  };
}

/** The words each part shows, so the element and a server render agree. */
export function priceText(state: ReturnType<typeof shown>) {
  const { price, change, percent, direction, format, strings } = state;
  return {
    price: price === null ? strings.empty : formatMoney(price, format),
    change: change === null ? "" : formatMoney(change, format, { sign: true }),
    percent: percent === null ? "" : `(${formatPercent(percent, format, { sign: true })})`,
    arrow: arrows[direction],
  };
}

export const price = definePrimitive({
  name: "price",
  options: {
    symbol: "string",
    name: "string",
    price: (attribute: string | null) => toNumber(attribute),
    previousClose: (attribute: string | null) => toNumber(attribute),
    currency: "string",
    locale: "string",
    decimals: "number",
    strings: "value",
  },
  controlled: [],
  state: (options: PriceOptions) => ({
    ...shown(options),
    // Which way the latest tick went, and how many there have been, so the flash runs again on each.
    tick: null as Direction | null,
    ticks: 0,
  }),
  sync: (options) => shown(options),
  api: (context) => {
    let last = context.store.get().price;
    context.onOptions((options) => {
      const next = toNumber(options.price);
      if (next === last) return;
      const tick = last === null || next === null ? null : directionOf(next - last, 6);
      last = next;
      if (tick && tick !== "flat") context.store.set({ tick, ticks: context.store.get().ticks + 1 });
    });
    return {
      /** The latest price, or null. */
      getPrice: () => context.store.get().price,
      /** The change from the previous close, in money and as a fraction, or nulls. */
      getChange: () => {
        const { change, percent } = context.store.get();
        return { change, percent };
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state) => ({
        "aria-label": state.strings.label(state.symbol, state.name),
        direction: state.direction,
        tick: state.tick ?? undefined,
        // Two names for the same flash, so the animation starts over on every tick.
        "data-tick-parity": state.ticks ? (state.ticks % 2 ? "odd" : "even") : undefined,
      }),
    }),
  }),
  // An agent reads the price from the snapshot; there's nothing to change.
  agent: { actions: [] },
});
