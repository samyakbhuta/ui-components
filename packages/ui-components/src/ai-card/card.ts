import { definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** How the status reads: its colour, and the word screen readers hear after it. */
export type CardTone = "neutral" | "good" | "paused" | "warning" | "error";

/** One `label: value` row, like `{ label: "When", value: "Every day at 6:00 PM" }`. Both are text only. */
export type CardFact = { label: string; value: string };

/** A button on the card. Pressing it fires `cardaction` with its `value`; the card doesn't change by itself. */
export type CardAction = {
  value: string;
  label: string;
  /** The main action, shown solid. Only the first one counts. */
  primary?: boolean;
  disabled?: boolean;
  /**
   * What pressing it does, asked of the person before an AI agent may press it
   * (`data-agent-confirm`), like "Deletes this reminder". Without it, agents press freely.
   */
  confirm?: string;
};

/** Every word `<ai-card>` shows or announces. Override any of them through `strings`. */
export type CardStrings = {
  /** The button that shows the folded technical details. */
  details: string;
  /** The tone in words, read after the status by screen readers. Empty says nothing. */
  tone: (tone: CardTone) => string;
};

export const defaultCardStrings: CardStrings = {
  details: "Details",
  tone: (tone) => ({ neutral: "", good: "", paused: "", warning: "Needs attention", error: "Failed" })[tone],
};

export const cardTones: CardTone[] = ["neutral", "good", "paused", "warning", "error"];

/** A tone from any value: one of `cardTones`, or `neutral`. */
export const toCardTone = (value: unknown): CardTone => (cardTones.includes(value as CardTone) ? (value as CardTone) : "neutral");

/** The most actions a card shows. More are left out. */
export const maxCardActions = 3;

export type CardOptions = {
  /** What it's about, like "Water the plants". */
  heading?: string;
  /** The status word in the badge, like "On", "Paused" or "Stopped". No badge without it. */
  status?: string;
  /** `neutral` (the default), `good`, `paused`, `warning` or `error`. */
  tone?: CardTone | string;
  /** A line under the heading. Text only. */
  text?: string;
  /** The `label: value` rows. */
  facts?: CardFact[];
  /** Up to three buttons, in order. */
  actions?: CardAction[];
  /** Technical text, like an error code or an id, folded under Details. Text only. */
  details?: string;
  /** Tighter, for a card among others in a list or panel. */
  compact?: boolean;
  strings?: Partial<CardStrings>;
  /** A button was pressed. `details.cancel()` tells whoever passes it on that it was handled. */
  onAction?: (value: string, details: ChangeDetails<"press" | "imperative">) => void;
};

const copyFacts = (facts: unknown): CardFact[] =>
  Array.isArray(facts) ? facts.filter((fact) => fact && typeof fact === "object").map((fact) => ({ label: String(fact.label ?? ""), value: String(fact.value ?? "") })) : [];

const shown = (options: CardOptions) => ({
  heading: options.heading ?? "",
  status: options.status ?? "",
  tone: toCardTone(options.tone),
  text: options.text ?? "",
  facts: copyFacts(options.facts),
  actions: (options.actions ?? []).slice(0, maxCardActions),
  details: options.details ?? "",
  compact: options.compact ?? false,
  strings: { ...defaultCardStrings, ...options.strings } as CardStrings,
});

/** The tone's word for screen readers, unless the status already says it. */
export const toneWord = (state: { tone: CardTone; status: string; strings: CardStrings }) => {
  const word = state.strings.tone(state.tone);
  return word && word.toLowerCase() !== state.status.toLowerCase() ? word : "";
};

export const card = definePrimitive({
  name: "card",
  options: {
    heading: "string",
    status: "string",
    tone: "string",
    text: "string",
    facts: "value",
    actions: "value",
    details: "string",
    compact: "boolean",
    strings: "value",
    onAction: "callback",
  },
  state: (options: CardOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => ({
    /** Presses the action with this value, as a click does. Returns false when there's none, it's disabled, or it was cancelled. */
    act(value: string, options: { event?: Event; source?: ChangeSource } = {}) {
      const action = context.store.get().actions.find((item) => item.value === value);
      if (!action || action.disabled) return false;
      return !dispatch(context, "onAction", value, { reason: options.event || options.source ? "press" : "imperative", event: options.event, source: options.source });
    },
  }),
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state, part) => ({
        "aria-labelledby": state.heading ? `${part.id}-heading` : undefined,
        "data-tone": state.tone,
        "data-compact": state.compact ? "" : undefined,
      }),
    }),
    header: slot({}),
    heading: slot({
      present: (state) => state.heading !== "",
      attrs: (_state, part) => ({ id: `${part.id}-heading` }),
    }),
    status: slot({
      present: (state) => state.status !== "",
      attrs: (state) => ({ "data-tone": state.tone }),
    }),
    "status-label": slot({}),
    // The tone in words, for screen readers only: the colour alone tells nothing.
    tone: slot({
      present: (state) => toneWord(state) !== "",
    }),
    text: slot({
      present: (state) => state.text !== "",
    }),
    facts: slot({
      role: "list",
      present: (state) => state.facts.length > 0,
    }),
    fact: slot({ role: "listitem" }),
    "fact-label": slot({}),
    "fact-value": slot({}),
    actions: slot({
      present: (state) => state.actions.length > 0,
    }),
    details: slot({
      present: (state) => state.details !== "",
    }),
    "details-text": slot({}),
  }),
  // Its buttons are ui-sdk Buttons an agent can press, each marked for a person when it says so.
  agent: { actions: [] },
});
