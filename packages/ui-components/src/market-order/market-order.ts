import "@ui-sdk/web/button";
import "@ui-sdk/web/field";
import "@ui-sdk/web/number-input";
import "@ui-sdk/web/segmented-control";
import type { ChangeSource } from "@ui-sdk/core";
import { createParts, type UiActionDetail } from "@ui-sdk/web";
import { needsPerson } from "../agent.ts";
import { adoptStyles } from "../styles.ts";
import { order, orderText, type Order, type OrderDraft, type OrderSide, type OrderStrings, type OrderType } from "./order.ts";
import styles from "./market-order.css?inline";

export { defaultOrderStrings, order, orderError, orderEstimate, orderOf, toDraft } from "./order.ts";
export type { Order, OrderDraft, OrderOptions, OrderSide, OrderStrings, OrderType } from "./order.ts";

/** What `valuechange` carries in `event.detail`: the whole draft, and what changed it. */
export type OrderValueChangeDetail = { value: OrderDraft; reason: string; source: ChangeSource; event?: Event };

/** What `ordersubmit` carries in `event.detail`: the order to place. */
export type OrderSubmitDetail = { value: Order; reason: "press" | "imperative"; source: ChangeSource; event?: Event };

/** The events this element fires, by name. */
export type OrderEvents = {
  valuechange: CustomEvent<OrderValueChangeDetail>;
  ordersubmit: CustomEvent<OrderSubmitDetail>;
};

/** Every event `<market-order>` takes listeners for: its own and the usual HTML ones. */
export interface OrderElementEventMap extends HTMLElementEventMap, OrderEvents {}

/**
 * `<market-order>`: an order ticket: Buy or Sell, Market or Limit, a quantity and a limit price,
 * with an estimate and a submit button that says what it'll do. It checks the lot and tick sizes,
 * and an AI agent must ask the person before it submits. It's the `order` primitive (`order.ts`)
 * rendered with ui-sdk's Segmented Control, Number Input and Button. See README.md beside this file.
 */
export interface MarketOrderElement extends HTMLElement {
  symbol: string;
  lastPrice: number | string | null;
  lotSize: number;
  tickSize: number;
  maxQuantity: number | null;
  currency: string;
  locale: string;
  decimals: number;
  disabled: boolean;
  strings: (Partial<Omit<OrderStrings, "errors">> & { errors?: Partial<OrderStrings["errors"]> }) | undefined;
  /** Controls the draft: what was set. `api.getValue()` reads the draft in use. Setting it doesn't fire `valuechange`. */
  value: Partial<OrderDraft> | undefined;
  defaultValue: Partial<OrderDraft> | undefined;
  api: {
    setSide(side: OrderSide): boolean;
    setType(type: OrderType): boolean;
    setQuantity(quantity: number | null): boolean;
    setPrice(price: number | null): boolean;
    setValue(value: Partial<OrderDraft>): boolean;
    getValue(): OrderDraft;
    validate(): string | null;
    submit(): boolean;
  };
  addEventListener<K extends keyof OrderElementEventMap>(
    type: K,
    listener: (this: MarketOrderElement, event: OrderElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof OrderElementEventMap>(
    type: K,
    listener: (this: MarketOrderElement, event: OrderElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

type Instance = ReturnType<typeof order>;

let errors = 0;

type Detail<T> = { value: T; reason: string; source: ChangeSource };

type Control<T> = HTMLElement & { value: T; format?: Intl.NumberFormatOptions };

const tag = (name: string, part?: string) => {
  const element = document.createElement(name);
  if (part) element.dataset.part = part;
  return element;
};

/** A labelled Segmented Control with one item per choice. */
function segmented(part: string, values: string[]) {
  const field = tag("ui-field", `${part}-field`);
  const label = tag("ui-field-label", `${part}-label`);
  const control = tag("ui-segmented-control", part);
  control.append(tag("ui-segmented-control-indicator"));
  for (const value of values) {
    const item = tag("ui-segmented-control-item");
    item.setAttribute("value", value);
    item.dataset.value = value;
    control.append(item);
  }
  field.append(label, control);
  return field;
}

/** A labelled Number Input. */
function numberField(part: string) {
  const field = tag("ui-field", `${part}-field`);
  const label = tag("ui-field-label", `${part}-label`);
  const input = tag("ui-number-input", part);
  const control = tag("ui-number-input-control");
  control.append(document.createElement("input"));
  input.append(control);
  field.append(label, input);
  return field;
}

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > [data-part='fields']")) {
    const fields = tag("div", "fields");
    fields.append(segmented("side", ["buy", "sell"]), segmented("type", ["market", "limit"]), numberField("quantity"), numberField("price"));
    const footer = tag("div", "footer");
    const estimate = tag("p", "estimate");
    const error = tag("p", "error");
    const submit = tag("ui-button", "submit");
    const button = document.createElement("button");
    button.type = "button";
    submit.append(button);
    footer.append(estimate, error, submit);
    el.replaceChildren(fields, footer);

    // Each control reports its own reason and source, and the ticket passes them on.
    const listen = <T>(part: string, apply: (value: T, detail: Detail<T>) => boolean) =>
      el.querySelector(`[data-part='${part}']`)!.addEventListener("valuechange", (event) => {
        const detail = (event as CustomEvent<Detail<T>>).detail;
        if (!apply(detail.value, detail)) event.preventDefault();
      });
    listen<OrderSide | null>("side", (value, { reason, source }) => value !== null && instance.api.setSide(value, { reason, source }));
    listen<OrderType | null>("type", (value, { reason, source }) => value !== null && instance.api.setType(value, { reason, source }));
    listen<number | null>("quantity", (value, { reason, source }) => instance.api.setQuantity(value, { reason, source }));
    listen<number | null>("price", (value, { reason, source }) => instance.api.setPrice(value, { reason, source }));
    submit.addEventListener("action", (event) => instance.api.submit({ source: (event as CustomEvent<UiActionDetail>).detail.source }));
  }

  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`:scope [data-part='${name}']`)!;

  const sync = () => {
    const state = instance.get();
    const { value, lotSize, tickSize, maxQuantity, format, disabled, error, strings: s } = state;
    const text = orderText(state);

    part("side-label").textContent = s.side;
    part("type-label").textContent = s.type;
    part("quantity-label").textContent = s.quantity;
    part("price-label").textContent = s.price;
    for (const item of el.querySelectorAll<HTMLElement>("[data-part='side'] > [data-value], [data-part='type'] > [data-value]")) {
      item.textContent = s[item.dataset.value as "buy" | "sell" | "market" | "limit"];
    }

    const side = part<Control<string | null>>("side");
    const type = part<Control<string | null>>("type");
    const quantity = part<Control<number | null>>("quantity");
    const price = part<Control<number | null>>("price");
    for (const control of [side, type, quantity, price]) control.toggleAttribute("disabled", disabled);
    if (side.value !== value.side) side.value = value.side;
    if (type.value !== value.type) type.value = value.type;

    quantity.setAttribute("min", String(lotSize));
    quantity.setAttribute("step", String(lotSize));
    if (maxQuantity === null) quantity.removeAttribute("max");
    else quantity.setAttribute("max", String(maxQuantity));
    if (quantity.value !== value.quantity) quantity.value = value.quantity;

    price.setAttribute("min", String(tickSize));
    price.setAttribute("step", String(tickSize));
    price.setAttribute("locale", format.locale);
    quantity.setAttribute("locale", format.locale);
    const priceFormat: Intl.NumberFormatOptions = format.currency
      ? { style: "currency", currency: format.currency, minimumFractionDigits: format.decimals, maximumFractionDigits: format.decimals }
      : { minimumFractionDigits: format.decimals, maximumFractionDigits: format.decimals };
    if (JSON.stringify(price.format) !== JSON.stringify(priceFormat)) price.format = priceFormat;
    if (price.value !== value.price) price.value = value.price;
    // At market there's no price to enter.
    part("price-field").hidden = value.type !== "limit";

    part("estimate").textContent = text.estimate;
    const message = part("error");
    message.textContent = error ?? "";
    message.hidden = !error;

    const submit = part("submit");
    const button = submit.querySelector("button")!;
    button.textContent = text.submit;
    submit.toggleAttribute("disabled", disabled);
    needsPerson(submit, text.confirm);
    if (error) button.setAttribute("aria-describedby", message.id || (message.id = `market-order-error-${++errors}`));
    else button.removeAttribute("aria-describedby");
  };
  sync();
  return instance.subscribe(sync);
}

const parts = createParts(order, {
  root: {
    tag: "market-order",
    display: "block",
    events: { onSubmit: "ordersubmit" },
    api: ["setSide", "setType", "setQuantity", "setPrice", "setValue", "getValue", "validate", "submit"],
    render: (el, instance) => render(el, instance),
  },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const MarketOrderElement = parts.Root as unknown as { new (): MarketOrderElement; prototype: MarketOrderElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "market-order": MarketOrderElement;
  }
}
