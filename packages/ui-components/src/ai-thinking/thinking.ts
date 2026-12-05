import { announce, createChange, definePrimitive, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** Every word `<ai-thinking>` shows or announces. Override any of them through `strings`. */
export type ThinkingStrings = {
  /** Shown while thinking, unless the `label` attribute says otherwise. */
  thinking: string;
  /** Shown once done, without `timer`. */
  done: string;
  /** Shown once done, with `timer`. */
  thoughtFor: (duration: string) => string;
  /** Formats the elapsed time. */
  duration: (seconds: number) => string;
  /** What screen readers hear when thinking starts. */
  startAnnouncement: string;
};

export const defaultThinkingStrings: ThinkingStrings = {
  thinking: "Thinking…",
  done: "Thought",
  thoughtFor: (duration) => `Thought for ${duration}`,
  duration: (seconds) => (seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`),
  startAnnouncement: "Thinking",
};

export type ThinkingStatus = "thinking" | "done";

/** What changed the status: `done()` or `restart()`. Setting `status` fires nothing. */
export type ThinkingStatusReason = "imperative";

/** What opened or closed the reasoning: its summary, the browser's find in page, or code. */
export type ThinkingOpenReason = "trigger-press" | "find-in-page" | "imperative";

export type ThinkingOptions = {
  /** "thinking" (the default) or "done". */
  status?: ThinkingStatus | string;
  defaultStatus?: ThinkingStatus | string;
  onStatusChange?: (status: ThinkingStatus, details: ChangeDetails<ThinkingStatusReason>) => void;
  /** The text shown while thinking, like "Searching files…". */
  label?: string;
  /** Counts the seconds while thinking, and ends with "Thought for Ns". */
  timer?: boolean;
  /** Seconds to show in a done summary instead of the time measured, for a saved conversation. */
  duration?: number | null;
  /** The model's reasoning, as text, opened from the summary. */
  reasoning?: string;
  strings?: Partial<ThinkingStrings>;
  /** Whether the reasoning is open. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ChangeDetails<ThinkingOpenReason>) => void;
};

const statusOf = (value: unknown): ThinkingStatus => (value === "done" ? "done" : "thinking");

/** The words in use: the defaults with any from `strings` on top. */
export const thinkingStrings = (options: Pick<ThinkingOptions, "strings">): ThinkingStrings => ({ ...defaultThinkingStrings, ...options.strings });

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: ThinkingOptions) => {
  const duration = options.duration === null || options.duration === undefined || Number.isNaN(Number(options.duration)) ? null : Math.max(0, Math.round(Number(options.duration)));
  return {
    label: options.label ?? "",
    timer: options.timer ?? false,
    duration,
    reasoning: options.reasoning ?? "",
    strings: thinkingStrings(options),
  };
};

type State = ReturnType<typeof shown> & { status: ThinkingStatus; open: boolean; startedAt: number; finishedAt: number; now: number };

/** Milliseconds spent thinking: so far, or in all once done. */
export const elapsedOf = (state: Pick<State, "startedAt" | "finishedAt" | "now">) => (state.startedAt ? Math.max(0, (state.finishedAt || state.now) - state.startedAt) : 0);

/** The summary's words: the label while thinking, then "Thought" or "Thought for 12s". */
export function summaryOf(state: State) {
  const s = state.strings;
  if (state.status === "thinking") return state.label || s.thinking;
  const seconds = state.duration ?? Math.round(elapsedOf(state) / 1000);
  return state.timer ? s.thoughtFor(s.duration(seconds)) : s.done;
}

export const thinking = definePrimitive({
  name: "thinking",
  options: {
    status: (attribute: string | null) => (attribute === null ? undefined : statusOf(attribute)),
    defaultStatus: (attribute: string | null) => (attribute === null ? undefined : statusOf(attribute)),
    onStatusChange: "callback",
    label: "string",
    timer: "boolean",
    duration: "number",
    reasoning: "value",
    strings: "value",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
  },
  controlled: ["status", "open"],
  state: (options: ThinkingOptions): State => ({
    status: statusOf(options.status ?? options.defaultStatus),
    open: options.open ?? options.defaultOpen ?? false,
    // The clock starts once it's on the page, in the browser, so a server and a browser agree on the state.
    startedAt: 0,
    finishedAt: 0,
    now: 0,
    ...shown(options),
  }),
  sync: (options) => ({
    ...shown(options),
    ...(options.status === undefined ? {} : { status: statusOf(options.status) }),
    ...(options.open === undefined ? {} : { open: options.open }),
  }),
  api: (context) => {
    const change = createChange(context);
    let tick: ReturnType<typeof setInterval> | undefined;
    let watching = false;
    // Only a summary this element measured is announced: one shown again from a saved chat isn't.
    let ran = false;
    let shownStatus = context.store.get().status;
    const stop = () => clearInterval(tick);
    context.onDestroy(stop);

    /** Starts the clock, from zero when asked, and says it's thinking. */
    const begin = (fromZero: boolean) => {
      stop();
      const now = Date.now();
      const { startedAt } = context.store.get();
      context.store.set({ startedAt: fromZero || !startedAt ? now : startedAt, finishedAt: 0, now });
      ran = true;
      tick = setInterval(() => context.store.set({ now: Date.now() }), 1000);
      // ui-sdk's shared live region says it a moment later, once screen readers have seen the region.
      const { label, strings } = context.store.get();
      announce(label || strings.startAnnouncement);
    };

    /** Stops the clock, keeping the time, and says the summary. */
    const finish = () => {
      stop();
      const now = Date.now();
      const { startedAt, finishedAt } = context.store.get();
      context.store.set({ startedAt: startedAt || now, finishedAt: finishedAt || now, now });
      if (ran) announce(summaryOf(context.store.get()));
    };

    /** Follows the status, however it changed: `done()`, the property, or the attribute. */
    const follow = () => {
      const { status } = context.store.get();
      if (status === shownStatus || !watching) return;
      shownStatus = status;
      if (status === "done") finish();
      else begin(true);
    };
    context.store.subscribe(follow);

    return {
      /** Starts the clock once the element is on the page. */
      watch(el: HTMLElement) {
        watching = true;
        prepareAnnouncements(el.ownerDocument);
        shownStatus = context.store.get().status;
        if (shownStatus === "thinking") begin(false);
        else finish();
        return () => {
          watching = false;
          stop();
        };
      },
      /** Marks thinking as finished: the shimmer stops and the summary stays. Returns false when it was cancelled. */
      done: () => change("status", "done", { reason: "imperative" }),
      /** Starts thinking again, from zero. */
      restart() {
        if (context.store.get().status === "thinking") {
          if (watching) begin(true);
          else context.store.set({ startedAt: 0, finishedAt: 0 });
          return true;
        }
        // Following the change starts the clock from zero, now or once it's back on the page.
        return change("status", "thinking", { reason: "imperative" });
      },
      /** Shows a status without reporting a change, as setting `status` does. */
      setStatus: (status: ThinkingStatus) => context.store.set({ status: statusOf(status) }),
      getStatus: () => context.store.get().status,
      /** Milliseconds spent thinking: so far, or in all once done. */
      getElapsed() {
        const state = context.store.get();
        return elapsedOf({ ...state, now: state.finishedAt ? state.now : Date.now() });
      },
      /** Opens or closes the reasoning. Returns false when it was cancelled. */
      setOpen: (open: boolean, options: { reason?: ThinkingOpenReason; event?: Event; source?: ChangeSource } = {}) =>
        change("open", open, { reason: options.reason ?? "imperative", event: options.event, source: options.source }),
      getOpen: () => context.store.get().open,
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-thinking": state.status === "thinking" ? "" : undefined,
        "data-done": state.status === "done" ? "" : undefined,
        "data-open": state.open && state.reasoning ? "" : undefined,
      }),
      bind: (el, part) => part.api.watch(el),
    }),
  }),
  // The summary that opens the reasoning is ui-sdk's Collapsible, which agents can open on their
  // own. The indicator itself has nothing to do.
  agent: { actions: [], shown: () => false },
});
