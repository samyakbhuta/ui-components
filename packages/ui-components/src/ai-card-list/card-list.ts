import { definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import { defaultCardStrings, toCardTone, toneWord, type CardStrings, type CardTone } from "../ai-card/card.ts";

/** One row: a card in short. `value` names it in `cardopen`. Its words are text only. */
export type CardListItem = {
  value: string;
  title: string;
  /** One line under the title, like "Next: today, 6:00 PM". */
  text?: string;
  /** A status word, like "On" or "Paused". */
  status?: string;
  tone?: CardTone;
};

/** Every word `<ai-card-list>` shows or announces. Override any of them through `strings`. */
export type CardListStrings = {
  /** The heading as shown, from `heading` and how many rows there are: "Your reminders · 3". */
  heading: (heading: string, count: number) => string;
  /** The tone in words, read after a row's status. Empty says nothing. */
  tone: CardStrings["tone"];
};

export const defaultCardListStrings: CardListStrings = {
  heading: (heading, count) => (heading ? `${heading} · ${count}` : ""),
  tone: defaultCardStrings.tone,
};

export type CardListOptions = {
  /** What the cards are, like "Your reminders". The count is added after it. */
  heading?: string;
  items?: CardListItem[];
  strings?: Partial<CardListStrings>;
  /** A row was pressed. `details.cancel()` tells whoever passes it on that it was handled. */
  onOpen?: (value: string, details: ChangeDetails<"press" | "imperative">) => void;
};

const copyItems = (items: unknown): CardListItem[] =>
  Array.isArray(items)
    ? items
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          value: String(item.value ?? ""),
          title: String(item.title ?? ""),
          text: item.text ? String(item.text) : "",
          status: item.status ? String(item.status) : "",
          tone: toCardTone(item.tone),
        }))
    : [];

const shown = (options: CardListOptions) => ({
  heading: options.heading ?? "",
  items: copyItems(options.items) as Required<CardListItem>[],
  strings: { ...defaultCardListStrings, ...options.strings } as CardListStrings,
});

type State = ReturnType<typeof shown>;

const itemOf = (state: State, value: string) => state.items.find((item) => item.value === value);

/** A row's tone in words, unless its status already says it. */
export const itemToneWord = (state: State, value: string) => {
  const item = itemOf(state, value);
  return item ? toneWord({ tone: item.tone, status: item.status, strings: { ...defaultCardStrings, tone: state.strings.tone } }) : "";
};

export const cardList = definePrimitive({
  name: "card-list",
  options: {
    heading: "string",
    items: "value",
    strings: "value",
    onOpen: "callback",
  },
  state: (options: CardListOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => ({
    /** Opens the row with this value, as a press does. Returns false when there's none, or it was cancelled. */
    open(value: string, options: { event?: Event; source?: ChangeSource } = {}) {
      if (!itemOf(context.store.get(), value)) return false;
      return !dispatch(context, "onOpen", value, { reason: options.event || options.source ? "press" : "imperative", event: options.event, source: options.source });
    },
  }),
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state, part) => ({ "aria-labelledby": state.heading ? `${part.id}-heading` : undefined }),
    }),
    heading: slot({
      present: (state) => state.heading !== "",
      attrs: (_state, part) => ({ id: `${part.id}-heading` }),
    }),
    items: slot({ role: "list" }),
    item: slot<{ value: string }>({
      role: "listitem",
      props: { value: "key" },
      attrs: (state, part) => ({ "data-tone": itemOf(state, part.key)?.tone ?? "neutral" }),
    }),
    open: slot<{ value: string }>({
      role: "button",
      focus: "native",
      props: { value: "string" },
      attrs: () => ({ type: "button" }),
      press: ({ api, props }, event) => api.open(props.value, { event, source: event ? undefined : "virtual" }),
    }),
    "item-words": slot({}),
    "item-title": slot({}),
    "item-text": slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, part) => ({ hidden: itemOf(state, part.props.value)?.text ? undefined : "" }),
    }),
    "item-status": slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, part) => ({ hidden: itemOf(state, part.props.value)?.status ? undefined : "" }),
    }),
    "item-status-label": slot({}),
    // The tone in words, for screen readers only.
    "item-tone": slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, part) => ({ hidden: itemToneWord(state, part.props.value) ? undefined : "" }),
    }),
  }),
  agent: { actions: ["open"] },
});
