import { announce, createChange, definePrimitive, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import { showValue } from "../format.ts";

/** Every word `<ai-tool-call>` shows or announces. Override any of them through `strings`. */
export type ToolCallStrings = {
  /** The summary while the tool runs, unless `label` says otherwise. */
  running: (name: string) => string;
  /** The summary once it's done, unless `summary` says otherwise. */
  done: (name: string) => string;
  /** The summary when it failed. */
  failed: (name: string) => string;
  input: string;
  output: string;
  error: string;
};

export const defaultToolCallStrings: ToolCallStrings = {
  running: (name) => `Running ${name || "a tool"}…`,
  done: (name) => `Ran ${name || "a tool"}`,
  failed: (name) => `${name || "The tool"} failed`,
  input: "Input",
  output: "Result",
  error: "Error",
};

export type ToolCallStatus = "running" | "done" | "error";

/** What changed the status: `done()` or `fail()`. Setting `status` fires nothing. */
export type ToolCallStatusReason = "imperative";

/** What opened or closed the details: the summary, the browser's find in page, or code. */
export type ToolCallOpenReason = "trigger-press" | "find-in-page" | "imperative";

export type ToolCallOptions = {
  /** The tool's name, like `search_web`. */
  name?: string;
  /** The summary while it runs, like "Searching the web…". */
  label?: string;
  /** The summary once it's done, like "Searched 4 sites". */
  summary?: string;
  /** "running" (the default), "done" or "error". */
  status?: ToolCallStatus | string;
  defaultStatus?: ToolCallStatus | string;
  onStatusChange?: (status: ToolCallStatus, details: ChangeDetails<ToolCallStatusReason>) => void;
  /** What the tool was called with. Objects show as JSON. */
  input?: unknown;
  strings?: Partial<ToolCallStrings>;
  /** Whether the input and result are showing. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ChangeDetails<ToolCallOpenReason>) => void;
};

const statusOf = (value: unknown): ToolCallStatus => (value === "done" || value === "error" ? value : "running");

/** The words in use: the defaults with any from `strings` on top. */
export const toolCallStrings = (options: Pick<ToolCallOptions, "strings">): ToolCallStrings => ({ ...defaultToolCallStrings, ...options.strings });

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: ToolCallOptions) => ({
  name: options.name ?? "",
  label: options.label ?? "",
  summary: options.summary ?? "",
  input: options.input,
  strings: toolCallStrings(options),
});

type State = ReturnType<typeof shown> & { status: ToolCallStatus; open: boolean; output: unknown; error: string };

/** The summary's words: what it's doing, what it did, or that it failed. */
export function summaryOf(state: State) {
  const s = state.strings;
  if (state.status === "running") return state.label || s.running(state.name);
  if (state.status === "error") return s.failed(state.name);
  return state.summary || s.done(state.name);
}

/** What the details show, in order: the input, then the error or the result once it's over. Always text. */
export function sectionsOf(state: State): { part: "input" | "output" | "error"; title: string; text: string }[] {
  const s = state.strings;
  const sections: { part: "input" | "output" | "error"; title: string; text: string }[] = [];
  const input = showValue(state.input);
  const output = showValue(state.output);
  if (input) sections.push({ part: "input", title: s.input, text: input });
  if (state.status === "error" && state.error) sections.push({ part: "error", title: s.error, text: state.error });
  else if (state.status === "done" && output) sections.push({ part: "output", title: s.output, text: output });
  return sections;
}

export const toolCall = definePrimitive({
  name: "tool-call",
  options: {
    name: "string",
    label: "string",
    summary: "string",
    status: (attribute: string | null) => (attribute === null ? undefined : statusOf(attribute)),
    defaultStatus: (attribute: string | null) => (attribute === null ? undefined : statusOf(attribute)),
    onStatusChange: "callback",
    input: "value",
    strings: "value",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
  },
  controlled: ["status", "open"],
  state: (options: ToolCallOptions): State => ({
    status: statusOf(options.status ?? options.defaultStatus),
    open: options.open ?? options.defaultOpen ?? false,
    output: undefined,
    error: "",
    ...shown(options),
  }),
  sync: (options) => ({
    ...shown(options),
    ...(options.status === undefined ? {} : { status: statusOf(options.status) }),
    ...(options.open === undefined ? {} : { open: options.open }),
  }),
  api: (context) => {
    const change = createChange(context);
    let watching = false;
    // Only a call this element saw running is announced when it ends: one shown done from the start isn't.
    let ran = false;
    let shownStatus = context.store.get().status;

    /** Says what it's doing when it starts, and the summary once it's over, however the status changed. */
    const follow = () => {
      const { status } = context.store.get();
      if (status === shownStatus || !watching) return;
      shownStatus = status;
      if (status === "running") ran = true;
      if (ran) announce(summaryOf(context.store.get()));
    };
    context.store.subscribe(follow);

    return {
      /** Says it's running once the element is on the page. */
      watch(el: HTMLElement) {
        watching = true;
        prepareAnnouncements(el.ownerDocument);
        shownStatus = context.store.get().status;
        if (shownStatus === "running") {
          ran = true;
          announce(summaryOf(context.store.get()));
        }
        return () => {
          watching = false;
        };
      },
      /** Marks the call as done, with what it returned. Returns false when it was cancelled. */
      done(output?: unknown) {
        if (output !== undefined) context.store.set({ output });
        return context.store.get().status === "done" || change("status", "done", { reason: "imperative" });
      },
      /** Marks the call as failed, with why. Returns false when it was cancelled. */
      fail(error?: string) {
        if (error !== undefined) context.store.set({ error: String(error) });
        return context.store.get().status === "error" || change("status", "error", { reason: "imperative" });
      },
      /** Shows a status without reporting a change, as setting `status` does. */
      setStatus: (status: ToolCallStatus) => context.store.set({ status: statusOf(status) }),
      getStatus: () => context.store.get().status,
      setOutput: (output: unknown) => context.store.set({ output }),
      getOutput: () => context.store.get().output,
      setError: (error: string | null | undefined) => context.store.set({ error: error ?? "" }),
      getError: () => context.store.get().error,
      /** Opens or closes the details. Returns false when it was cancelled. */
      setOpen: (open: boolean, options: { reason?: ToolCallOpenReason; event?: Event; source?: ChangeSource } = {}) =>
        change("open", open, { reason: options.reason ?? "imperative", event: options.event, source: options.source }),
      getOpen: () => context.store.get().open,
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => {
        const running = state.status === "running";
        return {
          "data-running": running ? "" : undefined,
          "data-done": state.status === "done" ? "" : undefined,
          "data-error": state.status === "error" ? "" : undefined,
          "data-open": state.open && sectionsOf(state).length ? "" : undefined,
          "aria-busy": running ? "true" : undefined,
        };
      },
      bind: (el, part) => part.api.watch(el),
    }),
  }),
  // The summary that opens the details is ui-sdk's Collapsible, which agents can open on their own.
  // The step itself has nothing to do.
  agent: { actions: [], shown: () => false },
});
