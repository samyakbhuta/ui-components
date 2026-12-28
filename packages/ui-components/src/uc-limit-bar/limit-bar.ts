import { css, definePrimitive, pageLocale } from "@ui-sdk/core";
import { formatAmount, toAmount, type AmountFormat } from "../amount.ts";

/** How it's going: within the limit, heading over it, or at or past it. */
export type LimitStatus = "within" | "heading-over" | "over";

/** The amounts the words are made from, written in the bar's format. */
export type LimitAmounts = {
  value: string;
  max: string;
  /** What's left, or nothing once it's over. */
  left: string;
  /** How far past the limit it is. */
  over: string;
};

/** Every word `<uc-limit-bar>` shows or says. Override any of them through `strings`. */
export type LimitBarStrings = {
  /** The name, without a `label`. */
  label: string;
  /** The figures beside the name. Screen readers hear them for the bar too. */
  amount: (amounts: LimitAmounts) => string;
  /** What screen readers hear about the mark. `words` is the `mark-label`, if there is one. */
  mark: (mark: string, words: string) => string;
  /** The line under the bar, without `words`. */
  within: (amounts: LimitAmounts) => string;
  headingOver: (amounts: LimitAmounts) => string;
  reached: (amounts: LimitAmounts) => string;
  over: (amounts: LimitAmounts) => string;
};

export const defaultLimitBarStrings: LimitBarStrings = {
  label: "Used",
  amount: ({ value, max }) => `${value} of ${max}`,
  mark: (mark, words) => `${words || "Even pace today"}: ${mark}`,
  within: ({ left }) => `${left} left`,
  headingOver: ({ max }) => `Heading over ${max}`,
  reached: ({ max }) => `Reached ${max}`,
  over: ({ over, max }) => `${over} over ${max}`,
};

export type LimitBarOptions = {
  value?: number | string | null;
  max?: number | string | null;
  /** Where an even pace would be today, on the same scale as `value`. */
  mark?: number | string | null;
  /** What the mark is, shown under the bar with a picture of it. */
  markLabel?: string;
  label?: string;
  /** Hides the name and figures above the bar. Screen readers still hear them. */
  noHeader?: boolean;
  /** Set it when your own forecast says so. Otherwise it comes from the value, the mark and the maximum. */
  status?: LimitStatus | string;
  /** The line under the bar, like "Heading for about $1.83, over your $1.80". */
  words?: string;
  /** A quieter second line, like what to do about it. */
  detail?: string;
  format?: AmountFormat;
  locale?: string;
  strings?: Partial<LimitBarStrings>;
};

const statuses: LimitStatus[] = ["within", "heading-over", "over"];

/** How it's going: past the maximum is over, and past the mark is heading over. */
export function limitStatus(value: number, max: number, mark: number | null = null): LimitStatus {
  if (value >= max) return "over";
  return mark !== null && value > mark ? "heading-over" : "within";
}

function shown(options: LimitBarOptions) {
  const strings = { ...defaultLimitBarStrings, ...options.strings } as LimitBarStrings;
  const locale = options.locale || pageLocale();
  const write = (value: number) => formatAmount(value, options.format, locale);
  const value = Math.max(0, toAmount(options.value) ?? 0);
  const limit = toAmount(options.max);
  const max = limit !== null && limit > 0 ? limit : null;
  const given = toAmount(options.mark);
  const mark = max === null || given === null ? null : Math.min(max, Math.max(0, given));
  const base = { value, max, mark, label: options.label || strings.label, noHeader: options.noHeader === true, detail: options.detail ?? "", markLabel: options.markLabel ?? "" };
  if (max === null) return { ...base, status: "within" as LimitStatus, words: "", amount: "", markWords: "" };
  const status = statuses.find((item) => item === options.status) ?? limitStatus(value, max, mark);
  const amounts = { value: write(value), max: write(max), left: write(Math.max(0, max - value)), over: write(Math.max(0, value - max)) };
  const own = status === "within" ? strings.within : status === "heading-over" ? strings.headingOver : value > max ? strings.over : strings.reached;
  return {
    ...base,
    status,
    words: options.words || own(amounts),
    amount: strings.amount(amounts),
    markWords: mark === null ? "" : strings.mark(write(mark), base.markLabel),
  };
}

export const limitBar = definePrimitive({
  name: "limit-bar",
  options: {
    value: (attribute: string | null) => toAmount(attribute),
    max: (attribute: string | null) => toAmount(attribute),
    mark: (attribute: string | null) => toAmount(attribute),
    markLabel: "string",
    label: "string",
    noHeader: "boolean",
    status: "string",
    words: "string",
    detail: "string",
    format: "value",
    locale: "string",
    strings: "value",
  },
  controlled: [],
  state: (options: LimitBarOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => ({
    /** How it's going: `within`, `heading-over` or `over`. */
    getStatus: () => context.store.get().status,
  }),
  slots: (slot) => ({
    root: slot({ attrs: (state) => ({ "data-status": state.status, "data-empty": state.max === null ? "" : undefined }) }),
    header: slot({ attrs: (state) => ({ hidden: state.noHeader ? "" : undefined }) }),
    // The meter says the figures and the mark itself.
    amount: slot({ attrs: () => ({ "aria-hidden": "true" }) }),
    mark: slot({
      attrs: (state) => ({
        "aria-hidden": "true",
        hidden: state.mark === null ? "" : undefined,
        style: css({ "--limit-bar-mark": `${state.mark === null || !state.max ? 0 : Math.round((state.mark / state.max) * 10000) / 100}%` }),
      }),
    }),
    key: slot({ attrs: (state) => ({ "aria-hidden": "true", hidden: state.mark !== null && state.markLabel ? undefined : "" }) }),
    words: slot({}),
    detail: slot({ attrs: (state) => ({ hidden: state.detail && state.max !== null ? undefined : "" }) }),
  }),
  // Its ui-sdk Meter, named by the label, is what an agent reads.
  agent: { actions: [], shown: () => false },
});
