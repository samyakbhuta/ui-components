import { formatNumber } from "@ui-sdk/core/number";

/**
 * What the market components share: how they read numbers, and how they show money, percents and
 * changes. They default to Indian rupees in `en-IN`, which groups digits in lakhs and crores
 * (₹1,23,45,678.90); `currency` and `locale` change that.
 */

/** Which way a value moved. */
export type Direction = "up" | "down" | "flat";

/** How a component shows numbers, from its `currency`, `locale` and `decimals`. */
export type MarketFormat = {
  /** An ISO 4217 code, like `INR` or `USD`. Empty for plain numbers, like an index's points. */
  currency: string;
  locale: string;
  /** Digits after the decimal point, for prices and money. */
  decimals: number;
};

export const defaultCurrency = "INR";
export const defaultLocale = "en-IN";

/** The format from a component's options, with the defaults filled in. */
export function marketFormat(options: { currency?: string | null; locale?: string | null; decimals?: number | null }): MarketFormat {
  const decimals = Number(options.decimals);
  return {
    currency: (options.currency ?? defaultCurrency).trim().toUpperCase(),
    locale: options.locale?.trim() || defaultLocale,
    decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 6 ? decimals : 2,
  };
}

/** A finite number from a number or numeric text, or null. */
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(number) ? number : null;
}

/** Numbers from a list or from text like `"10, 12.5 11"`, skipping what isn't one. */
export function toNumbers(value: unknown): number[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\s,]+/) : [];
  return items.map(toNumber).filter((item): item is number => item !== null);
}

/** Money, like "₹2,945.10", or a plain number without a currency. `sign` adds + to a rise. */
export function formatMoney(value: number | null, format: MarketFormat, options: { sign?: boolean; compact?: boolean } = {}): string {
  if (value === null || !Number.isFinite(value)) return "";
  const intl: Intl.NumberFormatOptions = {
    minimumFractionDigits: options.compact ? 0 : format.decimals,
    maximumFractionDigits: options.compact ? 2 : format.decimals,
    signDisplay: options.sign ? "exceptZero" : "auto",
    ...(options.compact ? { notation: "compact" } : {}),
  };
  if (format.currency) {
    try {
      return formatNumber(value, format.locale, { ...intl, style: "currency", currency: format.currency });
    } catch {
      // An unknown currency code shows the number with the code beside it.
      return `${format.currency} ${formatNumber(value, format.locale, intl)}`;
    }
  }
  return formatNumber(value, format.locale, intl);
}

/** A fraction as a percent, like 0.008 as "0.80%". `sign` adds + to a rise. */
export function formatPercent(fraction: number | null, format: MarketFormat, options: { sign?: boolean } = {}): string {
  if (fraction === null || !Number.isFinite(fraction)) return "";
  return formatNumber(fraction, format.locale, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: options.sign ? "exceptZero" : "auto",
  });
}

/** A count, like a quantity of shares, grouped for the locale. */
export function formatCount(value: number | null, format: MarketFormat): string {
  if (value === null || !Number.isFinite(value)) return "";
  return formatNumber(value, format.locale, { maximumFractionDigits: 4 });
}

/** Which way a change goes. A change that rounds to zero at the shown decimals is flat. */
export function directionOf(change: number | null, decimals = 2): Direction {
  if (change === null || !Number.isFinite(change)) return "flat";
  const rounded = Math.round(change * 10 ** decimals);
  return rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
}

/** The change from `from` to `to`, in money and as a fraction of `from`. */
export function changeOf(to: number | null, from: number | null): { change: number | null; percent: number | null } {
  if (to === null || from === null) return { change: null, percent: null };
  const change = to - from;
  return { change, percent: from === 0 ? null : change / from };
}

/** The text an `▲` or `▼` stands for, which screen readers skip: the sign in the text says it. */
export const arrows: Record<Direction, string> = { up: "▲", down: "▼", flat: "" };
