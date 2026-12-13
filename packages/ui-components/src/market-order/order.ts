import { announce, createChange, definePrimitive, dispatch, type ChangeSource } from "@ui-sdk/core";
import { formatCount, formatMoney, marketFormat, type MarketFormat, toNumber } from "../market.ts";

export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit";

/** What the ticket holds while it's filled in. */
export type OrderDraft = {
  side: OrderSide;
  type: OrderType;
  quantity: number | null;
  /** The limit price. Kept while the type is market, so switching back finds it. */
  price: number | null;
};

/** What `ordersubmit` reports: the order to place. */
export type Order = {
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  /** The limit price, or null at market. */
  price: number | null;
};

/** Every word `<market-order>` shows or says. Override any of them through `strings`. */
export type OrderStrings = {
  /** Its name, for screen readers and agents: "Order TCS". */
  label: (symbol: string) => string;
  side: string;
  buy: string;
  sell: string;
  type: string;
  market: string;
  limit: string;
  quantity: string;
  price: string;
  /** The line under the fields, like "Approx. ₹29,451.00". */
  estimate: (value: string) => string;
  /** Shown in place of the estimate when it can't be worked out. */
  noEstimate: string;
  /** The submit button: "Buy 10 TCS". */
  submit: (order: { side: OrderSide; quantity: string; symbol: string }) => string;
  /** What an AI agent's press is asked of the person as, on the submit button. */
  confirm: (order: Order, format: MarketFormat) => string;
  /** Why the order can't go yet. */
  errors: {
    quantity: string;
    lot: (lotSize: number) => string;
    max: (maxQuantity: number) => string;
    price: string;
    tick: (tickSize: number) => string;
  };
};

export const defaultOrderStrings: OrderStrings = {
  label: (symbol) => (symbol ? `Order ${symbol}` : "Order"),
  side: "Side",
  buy: "Buy",
  sell: "Sell",
  type: "Order type",
  market: "Market",
  limit: "Limit",
  quantity: "Quantity",
  price: "Limit price",
  estimate: (value) => `Approx. ${value}`,
  noEstimate: "",
  submit: ({ side, quantity, symbol }) => [side === "buy" ? "Buy" : "Sell", quantity, symbol].filter(Boolean).join(" "),
  confirm: (order, format) =>
    `Places an order to ${order.side} ${formatCount(order.quantity, format)} ${order.symbol} ${order.price === null ? "at the market price" : `at ${formatMoney(order.price, format)} or better`}`,
  errors: {
    quantity: "Enter a quantity.",
    lot: (lotSize) => `Quantity must be a multiple of ${lotSize}.`,
    max: (maxQuantity) => `Quantity can't be more than ${maxQuantity}.`,
    price: "Enter a limit price.",
    tick: (tickSize) => `Price must be a multiple of ${tickSize}.`,
  },
};

const sides: OrderSide[] = ["buy", "sell"];
const types: OrderType[] = ["market", "limit"];

/** A draft from what was set, with anything missing or wrong filled from `base`. */
export function toDraft(value: unknown, base: OrderDraft): OrderDraft {
  if (!value || typeof value !== "object") return base;
  const draft = value as Partial<Record<keyof OrderDraft, unknown>>;
  return {
    side: sides.includes(draft.side as OrderSide) ? (draft.side as OrderSide) : base.side,
    type: types.includes(draft.type as OrderType) ? (draft.type as OrderType) : base.type,
    quantity: "quantity" in draft ? toNumber(draft.quantity) : base.quantity,
    price: "price" in draft ? toNumber(draft.price) : base.price,
  };
}

/** Whether `value` is a whole number of `step`s, allowing for floating point. */
const onStep = (value: number, step: number) => {
  const steps = value / step;
  return Math.abs(steps - Math.round(steps)) < 1e-6;
};

/** Why a draft can't be placed, or null when it can. */
export function orderError(draft: OrderDraft, rules: { lotSize: number; tickSize: number; maxQuantity: number | null }, strings: OrderStrings): string | null {
  const { quantity, price, type } = draft;
  if (quantity === null || quantity <= 0) return strings.errors.quantity;
  if (!onStep(quantity, rules.lotSize)) return strings.errors.lot(rules.lotSize);
  if (rules.maxQuantity !== null && quantity > rules.maxQuantity) return strings.errors.max(rules.maxQuantity);
  if (type === "limit") {
    if (price === null || price <= 0) return strings.errors.price;
    if (!onStep(price, rules.tickSize)) return strings.errors.tick(rules.tickSize);
  }
  return null;
}

export type OrderOptions = {
  /** The ticker the order is for, like `TCS`. */
  symbol?: string;
  /** The latest price, for the estimate at market. */
  lastPrice?: number | string | null;
  /** The quantity must be a multiple of this: 1 for shares, the lot size for futures. */
  lotSize?: number;
  /** A limit price must be a multiple of this, 0.05 by default, as on Indian exchanges. */
  tickSize?: number;
  /** The most it may order, when there's a limit, like the shares held for a sell. */
  maxQuantity?: number | null;
  currency?: string;
  locale?: string;
  decimals?: number;
  disabled?: boolean;
  strings?: Partial<Omit<OrderStrings, "errors">> & { errors?: Partial<OrderStrings["errors"]> };
  /** The order being filled in. */
  value?: Partial<OrderDraft>;
  defaultValue?: Partial<OrderDraft>;
  onValueChange?: (value: OrderDraft, details: { reason: string; source: ChangeSource }) => void;
  /** The order was submitted. Cancel it to keep the ticket as it is. */
  onSubmit?: (value: Order, details: { reason: "press" | "imperative"; source: ChangeSource }) => void;
};

const positive = (value: unknown, fallback: number) => {
  const number = toNumber(value);
  return number !== null && number > 0 ? number : fallback;
};

function shown(options: OrderOptions) {
  const strings = { ...defaultOrderStrings, ...options.strings, errors: { ...defaultOrderStrings.errors, ...options.strings?.errors } } as OrderStrings;
  const maxQuantity = toNumber(options.maxQuantity);
  return {
    symbol: options.symbol ?? "",
    lastPrice: toNumber(options.lastPrice),
    lotSize: positive(options.lotSize, 1),
    tickSize: positive(options.tickSize, 0.05),
    maxQuantity: maxQuantity !== null && maxQuantity > 0 ? maxQuantity : null,
    format: marketFormat(options),
    disabled: options.disabled ?? false,
    strings,
  };
}

type Shown = ReturnType<typeof shown>;

/** What the order would cost or bring in, or null when it can't be worked out. */
export function orderEstimate(draft: OrderDraft, lastPrice: number | null): number | null {
  const price = draft.type === "limit" ? draft.price : lastPrice;
  if (draft.quantity === null || price === null) return null;
  return draft.quantity * price;
}

/** The order a draft would place. */
export const orderOf = (draft: OrderDraft, symbol: string): Order => ({
  symbol,
  side: draft.side,
  type: draft.type,
  quantity: draft.quantity ?? 0,
  price: draft.type === "limit" ? draft.price : null,
});

/** The words the ticket shows for its state, so the element and its tests agree. */
export function orderText(state: Shown & { value: OrderDraft }) {
  const { value, symbol, lastPrice, format, strings } = state;
  const estimate = orderEstimate(value, lastPrice);
  const order = orderOf(value, symbol);
  return {
    estimate: estimate === null ? strings.noEstimate : strings.estimate(formatMoney(estimate, format)),
    submit: strings.submit({ side: value.side, quantity: value.quantity === null ? "" : formatCount(value.quantity, format), symbol }),
    confirm: strings.confirm(order, format),
  };
}

export const order = definePrimitive({
  name: "order",
  options: {
    symbol: "string",
    lastPrice: (attribute: string | null) => toNumber(attribute),
    lotSize: "number",
    tickSize: "number",
    maxQuantity: "number",
    currency: "string",
    locale: "string",
    decimals: "number",
    disabled: "boolean",
    strings: "value",
    value: "value",
    defaultValue: "value",
    onValueChange: "callback",
    onSubmit: "callback",
  },
  controlled: ["value"],
  state: (options: OrderOptions) => {
    const facts = shown(options);
    const start: OrderDraft = { side: "buy", type: "market", quantity: facts.lotSize, price: null };
    return { ...facts, value: toDraft(options.value ?? options.defaultValue, start), error: null as string | null };
  },
  sync: (options) => ({ ...shown(options) }),
  api: (context) => {
    const change = createChange(context);
    const rules = () => {
      const { lotSize, tickSize, maxQuantity } = context.store.get();
      return { lotSize, tickSize, maxQuantity };
    };
    // A controlled value is filled from the current draft, so `{ side: "sell" }` is enough.
    context.onOptions((options) => {
      if (options.value === undefined) return;
      context.store.set({ value: toDraft(options.value, context.store.get().value), error: null });
    });
    const update = (patch: Partial<OrderDraft>, details: { reason?: string; event?: Event; source?: ChangeSource }) => {
      if (context.store.get().disabled) return false;
      const value = { ...context.store.get().value, ...patch };
      const done = change("value", value, { reason: (details.reason ?? "imperative") as never, event: details.event, source: details.source });
      // Once it's been shown, the message follows the fields, and goes as soon as they're right.
      if (done && context.store.get().error) context.store.set({ error: orderError(context.store.get().value, rules(), context.store.get().strings) });
      return done;
    };
    return {
      setSide: (side: OrderSide, details: { reason?: string; event?: Event; source?: ChangeSource } = {}) => {
        if (!sides.includes(side)) throw new Error(`No side "${side}". Sides: ${sides.join(", ")}.`);
        return update({ side }, details);
      },
      setType: (type: OrderType, details: { reason?: string; event?: Event; source?: ChangeSource } = {}) => {
        if (!types.includes(type)) throw new Error(`No order type "${type}". Types: ${types.join(", ")}.`);
        return update({ type }, details);
      },
      setQuantity: (quantity: number | null, details: { reason?: string; event?: Event; source?: ChangeSource } = {}) => update({ quantity: toNumber(quantity) }, details),
      setPrice: (price: number | null, details: { reason?: string; event?: Event; source?: ChangeSource } = {}) => update({ price: toNumber(price) }, details),
      /** Sets any of the fields at once. Returns false when it was cancelled. */
      setValue: (value: Partial<OrderDraft>, details: { reason?: string; event?: Event; source?: ChangeSource } = {}) => update(toDraft(value, context.store.get().value), details),
      getValue: () => context.store.get().value,
      /** Why it can't be placed yet, or null. */
      validate: () => orderError(context.store.get().value, rules(), context.store.get().strings),
      /**
       * Submits it, as the submit button does: fires `onSubmit` with the order, or shows and
       * announces why it can't go. Returns whether it went.
       */
      submit(options: { event?: Event; source?: ChangeSource } = {}) {
        const state = context.store.get();
        if (state.disabled) return false;
        const error = orderError(state.value, rules(), state.strings);
        context.store.set({ error });
        if (error) {
          announce(error);
          return false;
        }
        const reason = options.event || options.source ? "press" : "imperative";
        return !dispatch(context, "onSubmit", orderOf(state.value, state.symbol), { reason, event: options.event, source: options.source });
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state) => ({
        "aria-label": state.strings.label(state.symbol),
        side: state.value.side,
        type: state.value.type,
        invalid: state.error ? "" : undefined,
        "aria-disabled": state.disabled ? "true" : undefined,
      }),
    }),
  }),
  // Agents fill it in through its Segmented Controls and Number Inputs, and press its submit
  // button, which asks the person first. The ticket itself shows them the order so far.
  agent: { actions: [] },
});
