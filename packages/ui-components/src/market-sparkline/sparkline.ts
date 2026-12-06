import { definePrimitive } from "@ui-sdk/core";
import { changeOf, directionOf, type Direction, formatMoney, formatPercent, marketFormat, type MarketFormat, toNumber, toNumbers } from "../market.ts";

/** Every word `<market-sparkline>` says. Override any of them through `strings`. */
export type SparklineStrings = {
  /** What it is, said first: "Price trend". The `label` attribute replaces it. */
  label: string;
  /** The summary screen readers hear in place of the chart. */
  summary: (facts: SparklineFacts, format: MarketFormat) => string;
  /** Said while there are fewer than two prices. */
  empty: string;
};

/** What the summary is built from. */
export type SparklineFacts = {
  first: number;
  last: number;
  low: number;
  high: number;
  /** The change from the previous close when there is one, otherwise from the first price. */
  change: number;
  percent: number | null;
  direction: Direction;
};

function summary(facts: SparklineFacts, format: MarketFormat) {
  const money = (value: number) => formatMoney(value, format);
  const moved = facts.direction === "flat" ? "unchanged" : `${facts.direction} ${formatMoney(Math.abs(facts.change), format)}${facts.percent === null ? "" : ` (${formatPercent(Math.abs(facts.percent), format)})`}`;
  return `${money(facts.last)}, ${moved}. Low ${money(facts.low)}, high ${money(facts.high)}.`;
}

export const defaultSparklineStrings: SparklineStrings = {
  label: "Price trend",
  summary,
  empty: "No prices yet.",
};

export type SparklineOptions = {
  /** The prices, oldest first: a list of numbers, or text like `"10, 12.5, 11"`. */
  values?: number[] | string;
  /** The price the trend is measured from, drawn as a dashed line: usually the previous close. */
  previousClose?: number | string | null;
  /** What it shows, like "RELIANCE today". Said before the summary. */
  label?: string;
  currency?: string;
  locale?: string;
  decimals?: number;
  strings?: Partial<SparklineStrings>;
};

/** The facts the summary and the colour come from, or null with fewer than two prices. */
export function sparklineFacts(values: number[], previousClose: number | null, decimals = 2): SparklineFacts | null {
  if (values.length < 2) return null;
  const first = values[0];
  const last = values[values.length - 1];
  const { change, percent } = changeOf(last, previousClose ?? first);
  return { first, last, low: Math.min(...values), high: Math.max(...values), change: change!, percent, direction: directionOf(change, decimals) };
}

/**
 * The line's points in a 100 × 100 box, y down, with the previous close's height when it's given.
 * The range takes in the previous close too, so its line always shows.
 */
export function sparklinePoints(values: number[], previousClose: number | null) {
  const all = previousClose === null ? values : [...values, previousClose];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const span = high - low || 1;
  // A flat line sits in the middle rather than on an edge.
  const y = (value: number) => (high === low ? 50 : 100 - ((value - low) / span) * 100);
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  return {
    points: values.map((value, index) => [Number((index * step).toFixed(3)), Number(y(value).toFixed(3))] as const),
    baseline: previousClose === null ? null : Number(y(previousClose).toFixed(3)),
  };
}

function shown(options: SparklineOptions) {
  const format = marketFormat(options);
  const values = toNumbers(options.values);
  const previousClose = toNumber(options.previousClose);
  const strings = { ...defaultSparklineStrings, ...options.strings } as SparklineStrings;
  const facts = sparklineFacts(values, previousClose, format.decimals);
  return {
    values,
    previousClose,
    label: options.label || strings.label,
    format,
    facts,
    // The bridge shows an agent a component's `value`: here, the latest price.
    value: values.length ? values[values.length - 1] : null,
    strings,
  };
}

export const sparkline = definePrimitive({
  name: "sparkline",
  options: {
    values: (attribute: string | null) => toNumbers(attribute),
    previousClose: (attribute: string | null) => toNumber(attribute),
    label: "string",
    currency: "string",
    locale: "string",
    decimals: "number",
    strings: "value",
  },
  controlled: [],
  state: (options: SparklineOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => ({
    /** The facts it summarises, or null with fewer than two prices. */
    getFacts: () => context.store.get().facts,
  }),
  slots: (slot) => ({
    root: slot({
      role: "img",
      attrs: (state) => ({
        "aria-label": `${state.label}: ${state.facts ? state.strings.summary(state.facts, state.format) : state.strings.empty}`,
        trend: state.facts?.direction ?? "flat",
      }),
    }),
  }),
  agent: { actions: [] },
});
