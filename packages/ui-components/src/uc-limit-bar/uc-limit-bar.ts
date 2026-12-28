import "@ui-sdk/web/meter";
import { createParts } from "@ui-sdk/web";
import type { AmountFormat } from "../amount.ts";
import { adoptStyles } from "../styles.ts";
import { limitBar, type LimitBarStrings, type LimitStatus } from "./limit-bar.ts";
import styles from "./uc-limit-bar.css?inline";

export { defaultLimitBarStrings, limitBar, limitStatus } from "./limit-bar.ts";
export type { LimitAmounts, LimitBarOptions, LimitBarStrings, LimitStatus } from "./limit-bar.ts";

/**
 * `<uc-limit-bar>`: how much of an amount is used, with an optional mark where an even pace would
 * be, and a line of words that says how it's going. The bar is ui-sdk's Meter. It's the `limitBar`
 * primitive (`limit-bar.ts`) rendered as a custom element. See README.md beside this file.
 */
export interface UcLimitBarElement extends HTMLElement {
  value: number | string | null;
  max: number | string | null;
  mark: number | string | null;
  markLabel: string;
  label: string;
  noHeader: boolean;
  status: LimitStatus | string;
  words: string;
  detail: string;
  format: AmountFormat | undefined;
  locale: string;
  strings: Partial<LimitBarStrings> | undefined;
  api: {
    getStatus(): LimitStatus;
  };
}

type Instance = ReturnType<typeof limitBar>;
type Meter = HTMLElement & { getValueLabel?: (value: number) => string };

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > ui-meter")) {
    el.innerHTML = `
      <ui-meter>
        <uc-limit-bar-header><ui-meter-label></ui-meter-label><uc-limit-bar-amount></uc-limit-bar-amount></uc-limit-bar-header>
        <ui-meter-track><ui-meter-indicator></ui-meter-indicator><uc-limit-bar-mark></uc-limit-bar-mark></ui-meter-track>
      </ui-meter>
      <uc-limit-bar-key></uc-limit-bar-key>
      <uc-limit-bar-words><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 2.8 20h18.4L12 4Z"/><path d="M12 10v4.5M12 17.2v.1"/></svg><span></span></uc-limit-bar-words>
      <uc-limit-bar-detail></uc-limit-bar-detail>`;
  }
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(`:scope ${selector}`)!;
  const sync = () => {
    const { value, max, label, amount, markWords, markLabel, words, detail } = instance.get();
    const meter = find<Meter>("ui-meter");
    meter.setAttribute("max", String(max ?? 1));
    meter.setAttribute("value", String(value));
    meter.getValueLabel = () => [amount, markWords].filter(Boolean).join(". ");
    find("ui-meter-label").textContent = label;
    find("uc-limit-bar-amount").textContent = amount;
    find("uc-limit-bar-key").textContent = markLabel;
    find("uc-limit-bar-words span").textContent = words;
    find("uc-limit-bar-detail").textContent = detail;
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(limitBar, {
  root: { tag: "uc-limit-bar", display: "block", api: ["getStatus"], render: (el, instance) => render(el, instance) },
  header: { tag: "uc-limit-bar-header", display: "block" },
  amount: { tag: "uc-limit-bar-amount", display: "block" },
  mark: { tag: "uc-limit-bar-mark", display: "block" },
  key: { tag: "uc-limit-bar-key", display: "block" },
  words: { tag: "uc-limit-bar-words", display: "block" },
  detail: { tag: "uc-limit-bar-detail", display: "block" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcLimitBarElement = parts.Root as unknown as { new (): UcLimitBarElement; prototype: UcLimitBarElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-limit-bar": UcLimitBarElement;
  }
}
