import { definePrimitive } from "@ui-sdk/core";
import { formatMoney, marketFormat, type MarketFormat, toNumber } from "../market.ts";

/** Every word `<market-range>` shows or says. Override any of them through `strings`. */
export type RangeStrings = {
  /** Its name, shown above the bar: "Day's range". The `label` attribute replaces it. */
  label: string;
  /** What screen readers hear for the value. */
  valueLabel: (value: number, low: number, high: number, format: MarketFormat) => string;
};

export const defaultRangeStrings: RangeStrings = {
  label: "Day's range",
  valueLabel: (value, low, high, format) => `${formatMoney(value, format)}, between ${formatMoney(low, format)} and ${formatMoney(high, format)}`,
};

export type RangeOptions = {
  /** The lowest price in the range, like the day's low or the 52-week low. */
  low?: number | string | null;
  /** The highest price in the range. */
  high?: number | string | null;
  /** Where the price is now. */
  value?: number | string | null;
  /** Its name, like "52-week range". */
  label?: string;
  currency?: string;
  locale?: string;
  decimals?: number;
  strings?: Partial<RangeStrings>;
};

function shown(options: RangeOptions) {
  const strings = { ...defaultRangeStrings, ...options.strings } as RangeStrings;
  let low = toNumber(options.low);
  let high = toNumber(options.high);
  if (low !== null && high !== null && low > high) [low, high] = [high, low];
  return {
    low,
    high,
    value: toNumber(options.value),
    label: options.label || strings.label,
    format: marketFormat(options),
    strings,
  };
}

/** Where the value sits between low and high, from 0 to 1, or null when it can't be placed. */
export function rangePosition(value: number | null, low: number | null, high: number | null) {
  if (value === null || low === null || high === null) return null;
  if (high === low) return 0.5;
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}

export const range = definePrimitive({
  name: "range",
  options: {
    low: (attribute: string | null) => toNumber(attribute),
    high: (attribute: string | null) => toNumber(attribute),
    value: (attribute: string | null) => toNumber(attribute),
    label: "string",
    currency: "string",
    locale: "string",
    decimals: "number",
    strings: "value",
  },
  controlled: [],
  state: (options: RangeOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => ({
    /** Where the value sits between low and high, from 0 to 1, or null. */
    getPosition: () => {
      const { value, low, high } = context.store.get();
      return rangePosition(value, low, high);
    },
  }),
  slots: (slot) => ({
    root: slot({
      attrs: (state) => {
        const position = rangePosition(state.value, state.low, state.high);
        return { empty: position === null ? "" : undefined };
      },
    }),
  }),
  // Its ui-sdk Meter, named by the label, is what an agent reads.
  agent: { actions: [], shown: () => false },
});
