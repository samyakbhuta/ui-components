import { pageLocale } from "@ui-sdk/core";
import { formatNumber } from "@ui-sdk/core/number";

/** How an amount is written: `Intl.NumberFormat` options, or your own function. The same as ui-sdk's Meter takes. */
export type AmountFormat = Intl.NumberFormatOptions | ((value: number) => string);

/** An amount as text. Without a locale it's the page's language. */
export function formatAmount(value: number, format?: AmountFormat, locale?: string): string {
  if (typeof format === "function") return String(format(value) ?? "");
  return formatNumber(value, locale || pageLocale(), format ?? {});
}

/** A finite number from a number or numeric text, or null. */
export function toAmount(value: unknown): number | null {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
