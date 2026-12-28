import { css, definePrimitive, isRTL, pageLocale } from "@ui-sdk/core";
import { formatAmount, toAmount, type AmountFormat } from "../amount.ts";

/** One day: its date, how much, and more words about it, like "17 messages". */
export type DailyBar = {
  /** A date like `"2026-12-28"`, written in the page's language. Any other text is shown as it is. */
  day: string;
  /** How much. Nothing, or a day without a figure, keeps its place. */
  value?: number | null;
  /** Said after the figure, and a column of its own in the list. */
  note?: string;
};

/** Every word `<uc-daily-bars>` shows or says. Override any of them through `strings`. */
export type DailyBarsStrings = {
  /** The name, without a `label`. */
  label: string;
  /** The last day, when it's today. */
  today: string;
  /** One day in words. */
  reading: (day: { day: string; value: string; note: string }) => string;
  /** The line beside the name while no day is being read, with a reference line. */
  reference: (words: string) => string;
  /** The same without a reference line: the most in a day. */
  most: (value: string) => string;
  /** The same when every day is zero. */
  nothing: string;
  /** Shown in place of the bars when there are no days. */
  empty: string;
  /** The button that shows the figures as a table. */
  showList: string;
  /** The table's headings. */
  dayHeading: string;
  valueHeading: string;
  noteHeading: string;
};

export const defaultDailyBarsStrings: DailyBarsStrings = {
  label: "Each day",
  today: "Today",
  reading: ({ day, value, note }) => `${day}: ${note ? `${value}, ${note}` : value}`,
  reference: (words) => `Dashed line: ${words}`,
  most: (value) => `Most in a day: ${value}`,
  nothing: "Nothing on these days",
  empty: "No days yet.",
  showList: "Show as a list",
  dayHeading: "Day",
  valueHeading: "Amount",
  noteHeading: "Note",
};

export type DailyBarsOptions = {
  days?: DailyBar[];
  /** Its name, like "Cost each day". */
  label?: string;
  /** How a value is written: `Intl.NumberFormat` options, or a function. */
  format?: AmountFormat;
  /** The language of dates and numbers. The page's by default. */
  locale?: string;
  /** A value drawn as a dashed line across the days. */
  reference?: number | string | null;
  /** What the line means, like "$0.06 a day fits $2.00". */
  referenceLabel?: string;
  strings?: Partial<DailyBarsStrings>;
};

/** A day as it's shown. */
export type ShownDay = {
  key: string;
  /** The date in words, like "15 Dec" or "Today". */
  name: string;
  amount: number;
  /** The amount in words. */
  value: string;
  note: string;
  /** The whole day in words. */
  words: string;
  /** How tall its bar is, from 0 to 1. */
  share: number;
};

const isoDay = /^(\d{4})-(\d{2})-(\d{2})$/;

const localToday = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
};

function dayName(day: string, locale: string) {
  const date = isoDay.exec(day);
  if (!date) return day;
  // A date alone is that day wherever the reader is.
  const time = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]));
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(time);
}

function shown(options: DailyBarsOptions) {
  const strings = { ...defaultDailyBarsStrings, ...options.strings } as DailyBarsStrings;
  const locale = options.locale || pageLocale() || "en";
  const write = (value: number) => formatAmount(value, options.format, locale);
  const given = (Array.isArray(options.days) ? options.days : []).filter((item) => item && item.day);
  const amounts = given.map((item) => Math.max(0, toAmount(item.value) ?? 0));
  const line = toAmount(options.reference);
  const reference = line !== null && line > 0 ? line : null;
  const most = Math.max(0, ...amounts);
  const top = Math.max(most, reference ?? 0) || 1;
  const seen = new Map<string, number>();
  const days = given.map((item, index): ShownDay => {
    const day = String(item.day);
    const times = seen.get(day) ?? 0;
    seen.set(day, times + 1);
    const name = dayName(day, locale);
    const amount = amounts[index]!;
    const value = write(amount);
    const note = item.note ? String(item.note) : "";
    return { key: times ? `${day} (${times + 1})` : day, name, amount, value, note, words: strings.reading({ day: name, value, note }), share: amount / top };
  });
  const summary = !days.length
    ? ""
    : reference !== null
      ? strings.reference(options.referenceLabel || write(reference))
      : most > 0
        ? strings.most(write(most))
        : strings.nothing;
  return { days, label: options.label || strings.label, summary, reference: reference === null ? null : reference / top, strings };
}

export type DailyBarsState = ReturnType<typeof shown> & {
  /** Today's date, once in a browser: a server's day may not be the reader's. */
  today: string | null;
  /** The day the slider is on, by key, or null for the last. */
  day: string | null;
  /** Whether the slider has focus, which reads its day. */
  focused: boolean;
  /** The day a mouse points at, by key. It's read before the slider's. */
  pointed: string | null;
};

/** The days as they're shown: the last one says Today when it is. */
export const daysOf = ({ days, today, strings }: DailyBarsState): ShownDay[] => {
  const last = days.at(-1);
  if (!last || last.key !== today) return days;
  return [...days.slice(0, -1), { ...last, name: strings.today, words: strings.reading({ day: strings.today, value: last.value, note: last.note }) }];
};

/** The slider's day: the one it was left on, or the last. */
export const currentIndex = (state: DailyBarsState) => {
  const index = state.days.findIndex((day) => day.key === state.day);
  return index < 0 ? Math.max(0, state.days.length - 1) : index;
};

/** The day being read, or null. */
export const readingDay = (state: DailyBarsState): ShownDay | null => {
  const days = daysOf(state);
  return days.find((day) => day.key === state.pointed) ?? (state.focused ? days[currentIndex(state)] : undefined) ?? null;
};

const percent = (share: number) => `${Math.round(share * 10000) / 100}%`;

export const dailyBars = definePrimitive({
  name: "daily-bars",
  options: {
    days: "value",
    label: "string",
    format: "value",
    locale: "string",
    reference: (attribute: string | null) => toAmount(attribute),
    referenceLabel: "string",
    strings: "value",
  },
  controlled: [],
  state: (options: DailyBarsOptions): DailyBarsState => ({ ...shown(options), today: null, day: null, focused: false, pointed: null }),
  sync: (options) => shown(options),
  api: (context) => {
    let inBrowser = false;
    const checkToday = () => {
      const today = localToday();
      if (today !== context.store.get().today) context.store.set({ today });
    };
    // New figures may come after midnight.
    context.onOptions(() => {
      if (inBrowser) checkToday();
    });
    return {
      start() {
        inBrowser = true;
        checkToday();
      },
      /** Moves the slider to a day by its position, from 0. */
      moveTo(index: number) {
        const { days } = context.store.get();
        const day = days[Math.min(days.length - 1, Math.max(0, Math.round(index)))];
        if (day) context.store.set({ day: day.key });
      },
      setFocused: (focused: boolean) => context.store.set({ focused }),
      /** Reads the day at a place along the bars, from 0 at the first to 1 at the end, or none. */
      pointAt(share: number | null) {
        const { days, pointed } = context.store.get();
        const day = share === null ? undefined : days[Math.min(days.length - 1, Math.max(0, Math.floor(share * days.length)))];
        const next = day?.key ?? null;
        if (next !== pointed) context.store.set({ pointed: next });
      },
      /** Every day in words, for agents. */
      getItems: () => daysOf(context.store.get()).map((day) => ({ value: day.key, label: day.words })),
      /** The day being read, in words, or an empty string. */
      getReading: () => readingDay(context.store.get())?.words ?? "",
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state, part) => ({ "aria-labelledby": `${part.id}-label`, "data-empty": state.days.length ? undefined : "" }),
      bind: (_el, { api }) => api.start(),
    }),
    label: slot({ attrs: (_state, part) => ({ id: `${part.id}-label` }) }),
    about: slot({}),
    // It stays for screen readers while a day is read: the slider is described by it.
    summary: slot({
      attrs: (state, part) => ({ id: `${part.id}-summary`, "data-idle": readingDay(state) ? "" : undefined }),
    }),
    // The slider says the same words, so screen readers skip these.
    reading: slot({ attrs: () => ({ "aria-hidden": "true" }) }),
    plot: slot({
      attrs: (state) => ({
        hidden: state.days.length ? undefined : "",
        "data-reading": readingDay(state) ? "" : undefined,
        style: css({ "--daily-bars-count": String(Math.max(1, state.days.length)) }),
      }),
      on: {
        // A finger moves the slider itself; only a mouse or pen points without pressing.
        pointermove: (event, { api, el }) => {
          if (!el || event.pointerType === "touch") return;
          const box = el.getBoundingClientRect();
          if (!box.width) return;
          const along = (event.clientX - box.left) / box.width;
          api.pointAt(isRTL(el) ? 1 - along : along);
        },
        pointerleave: (_event, { api }) => api.pointAt(null),
        focusin: (_event, { api }) => api.setFocused(true),
        focusout: (_event, { api }) => api.setFocused(false),
      },
    }),
    bars: slot({ attrs: () => ({ "aria-hidden": "true" }) }),
    bar: slot<{ value: string }>({
      props: { value: "key" },
      attrs: (state, part) => {
        const day = state.days.find((item) => item.key === part.key);
        return {
          "data-zero": day && day.amount > 0 ? undefined : "",
          "data-reading": day && readingDay(state)?.key === day.key ? "" : undefined,
          style: css({ "--daily-bars-share": percent(day?.share ?? 0) }),
        };
      },
    }),
    reference: slot({
      attrs: (state) => ({
        "aria-hidden": "true",
        hidden: state.reference === null ? "" : undefined,
        style: css({ "--daily-bars-reference": percent(state.reference ?? 0) }),
      }),
    }),
    // The slider's first and last day, which it says itself.
    ends: slot({
      attrs: (state) => ({ "aria-hidden": "true", hidden: state.days.length ? undefined : "" }),
    }),
    empty: slot({ attrs: (state) => ({ hidden: state.days.length ? "" : undefined }) }),
    table: slot({ role: "table", attrs: (_state, part) => ({ "aria-labelledby": `${part.id}-label` }) }),
    head: slot({ role: "rowgroup" }),
    body: slot({ role: "rowgroup" }),
    "head-row": slot({ role: "row" }),
    heading: slot({ role: "columnheader" }),
    row: slot<{ value: string }>({ role: "row", props: { value: "key" } }),
    "row-heading": slot({ role: "rowheader" }),
    cell: slot({ role: "cell" }),
  }),
  // An agent reads every day's words from its items; the slider, a number to it, is hidden from it.
  agent: { actions: [], items: (api) => api.getItems() },
});
