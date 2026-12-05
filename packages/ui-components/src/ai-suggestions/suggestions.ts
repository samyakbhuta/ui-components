import { definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** A suggested prompt. `value` is what's sent, if it differs from the label shown. */
export type Suggestion = string | { label: string; value?: string; description?: string };

/** Every word `<ai-suggestions>` uses. Override any of them through `strings`. */
export type SuggestionsStrings = {
  /** The list's accessible name, unless the `label` attribute gives one. */
  label: string;
};

export const defaultSuggestionsStrings: SuggestionsStrings = {
  label: "Suggestions",
};

/** What chose a suggestion: a press on it, or code calling `select`. */
export type SuggestionSelectReason = "press" | "imperative";

export type SuggestionsAction = "send" | "fill";
export type SuggestionsLayout = "chips" | "list";

export type SuggestionsOptions = {
  /** The list's accessible name, like "Follow-up questions". */
  label?: string;
  /** The id of the `<ai-composer>` a suggestion goes to. */
  for?: string;
  /** "send" (the default) sends the suggestion; "fill" puts it in the box to edit first. */
  action?: SuggestionsAction | string;
  /** "chips" (the default) wraps them side by side; "list" stacks them. */
  layout?: SuggestionsLayout | string;
  disabled?: boolean;
  suggestions?: Suggestion[];
  strings?: Partial<SuggestionsStrings>;
  /** A suggestion was chosen. `details.cancel()` keeps it from the composer. */
  onSelect?: (value: string, details: ChangeDetails<SuggestionSelectReason>) => void;
};

/** A composer as the suggestions use it. */
export type SuggestionsComposer = HTMLElement & {
  value: string;
  busy: boolean;
  disabled: boolean;
  api: { submit: (options?: { source?: ChangeSource; event?: Event }) => boolean };
  focus: () => void;
};

/** A suggestion as `{ label, value, description }`. */
export const normalize = (suggestion: Suggestion) =>
  typeof suggestion === "string"
    ? { label: suggestion, value: suggestion, description: "" }
    : { label: suggestion.label, value: suggestion.value ?? suggestion.label, description: suggestion.description ?? "" };

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: SuggestionsOptions) => ({
  label: options.label ?? "",
  for: options.for ?? "",
  action: (options.action === "fill" ? "fill" : "send") as SuggestionsAction,
  layout: (options.layout === "list" ? "list" : "chips") as SuggestionsLayout,
  disabled: options.disabled ?? false,
  suggestions: options.suggestions ?? [],
  strings: { ...defaultSuggestionsStrings, ...options.strings } as SuggestionsStrings,
});

export const suggestions = definePrimitive({
  name: "suggestions",
  options: {
    label: "string",
    for: "string",
    action: "string",
    layout: "string",
    disabled: "boolean",
    suggestions: "value",
    strings: "value",
    onSelect: "callback",
  },
  state: (options: SuggestionsOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => {
    let host: HTMLElement | null = null;

    /** The composer named by `for`, in the same document or shadow root, if it's there. */
    const composer = (): SuggestionsComposer | null => {
      const id = context.store.get().for;
      if (!id || !host) return null;
      const root = host.getRootNode() as Document | ShadowRoot;
      return (root.getElementById?.(id) as SuggestionsComposer | null) ?? null;
    };

    return {
      /** Remembers the element, to find the composer named by `for` around it. */
      attach(el: HTMLElement) {
        host = el;
        return () => {
          host = null;
        };
      },
      getComposer: composer,
      /**
       * Sends or fills a suggestion, as pressing it does. Returns false when nothing happened:
       * it's disabled, the composer is busy or disabled (for sending), or a listener cancelled it.
       */
      select(suggestion: Suggestion, options: { source?: ChangeSource; event?: Event } = {}) {
        const { disabled, action } = context.store.get();
        if (disabled) return false;
        const { value } = normalize(suggestion);
        const target = composer();
        if (target && action === "send" && (target.busy || target.disabled)) return false;
        const cancelled = dispatch(context, "onSelect", value, {
          reason: options.source || options.event ? "press" : "imperative",
          source: options.source,
          event: options.event,
        });
        if (cancelled) return false;
        if (!target) return true;
        target.value = value;
        // Sent as a press when a suggestion was pressed, so the prompt says how it was sent.
        if (action === "send") target.api.submit({ source: options.source, event: options.event });
        target.focus();
        return true;
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-empty": state.suggestions.length === 0 ? "" : undefined,
        "data-layout": state.layout,
      }),
      bind: (el, part) => part.api.attach(el),
    }),
  }),
  // Each suggestion is a ui-sdk Button, which agents press by its words. The list itself has
  // nothing more to do.
  agent: { actions: [], shown: () => false },
});
