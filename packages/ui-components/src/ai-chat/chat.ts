import { createChange, definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";
import type { ApprovalDecisionDetail } from "../ai-approval/approval.ts";
import { quotesToMarkdown } from "../ai-composer/composer.ts";
import type { MessageAttachment, MessageFeedback } from "../ai-message/message.ts";
import type { PlanDecisionDetail } from "../ai-plan/plan.ts";
import type { QuestionAnswer } from "../ai-question/question.ts";
import type { Suggestion } from "../ai-suggestions/suggestions.ts";
import type { CardListItem } from "../ai-card-list/card-list.ts";
import { copyCard, copyMessage, createChatRunner, lastIndex, openCard, waitingOn, withAnswer } from "./runner.ts";
import type {
  ChatAnswer,
  ChatCardList,
  ChatChangeReason,
  ChatMessage,
  ChatModel,
  ChatPrompt,
  ChatQuestion,
  ChatRunner,
  ChatRunnerChange,
  ChatRunnerState,
  ChatStatus,
  ChatStatusCard,
  ChatStrings,
  ChatWaiting,
} from "./types.ts";

export const defaultChatStrings: ChatStrings = {
  stopped: "Stopped",
  working: "Working…",
  error: "Something went wrong. Press Retry to try again.",
  empty: "The model ended without a reply. Press Retry to try again.",
  noModel: "No model is connected. Set the chat's model property.",
  slow: "Still thinking. This model can be slow.",
  slowModel: "Try another model",
  slowStop: "Stop",
  starters: "Suggestions",
  followUps: "Follow-up questions",
  editing: "Editing your message. Later messages will be removed.",
  editingCancel: "Cancel",
  answerPlaceholder: "Answer the question above, or type your answer",
  approvalPlaceholder: "Allow or deny above, or tell it what to do instead",
  planPlaceholder: "Accept or reject the plan above, or say what to change",
  approvalSendConfirm: (name) => `Denies ${name || "this action"}, and tells it what's typed instead`,
  planSendConfirm: "Asks for changes to the plan, as typed",
  locked: (resetsAt) =>
    resetsAt
      ? `Sending is paused until ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(resetsAt)}.`
      : "Sending is paused. See the notice above.",
};

/** What `updateCard()` changes: any of a card's fields, a list's heading and items, or one row's fields. */
export type ChatCardChanges = Partial<Omit<ChatStatusCard, "type" | "id">> & Partial<Omit<ChatCardList, "type" | "id">> & Partial<Omit<CardListItem, "value">>;

/** The cards with the one named `id` changed, newest first, or null when none is. */
function updatedCards(cards: (ChatStatusCard | ChatCardList)[], id: string, changes: ChatCardChanges) {
  for (let at = cards.length - 1; at >= 0; at--) {
    const card = cards[at];
    const next = cards.slice();
    if (card.id === id) {
      const { type: _type, id: _id, ...rest } = changes as ChatCardChanges & { type?: string; id?: string };
      next[at] = copyCard({ ...card, ...rest } as typeof card);
      return next;
    }
    if (card.type === "cards") {
      const row = card.items.findIndex((item) => item.value === id);
      if (row < 0) continue;
      const items = card.items.map((item) => ({ ...item }));
      const { title, text, status, tone } = changes;
      items[row] = { ...items[row], ...Object.fromEntries(Object.entries({ title, text, status, tone }).filter(([, value]) => value !== undefined)) };
      next[at] = { ...card, items };
      return next;
    }
  }
  return null;
}

/** What sent a prompt: the composer's Send, or code. */
export type ChatSendReason = "submit" | "imperative";
/** What answered a card: a press on it, typing in the box, or code. */
export type ChatAnswerReason = "press" | "typed" | "imperative";
/** What stopped or retried a reply: a press, or code. */
export type ChatPressReason = "press" | "imperative";

/** The slow-reply line's buttons: Try another model (`"model"`), which the app handles, and Stop. */
export type ChatSlowAction = "model" | "stop";

/** What `chatanswer` carries as `value`: the message whose card was answered, and the answer. */
export type ChatAnswerValue = { index: number; answer: ChatAnswer };

/** What `chatedit` carries as `value`: which message of yours is replaced, and what replaces it. */
export type ChatEditValue = { index: number; prompt: ChatPrompt };

export type ChatOptions = {
  /**
   * Runs the conversation: a `createChatRunner()`. Left unset, the chat makes its own from
   * `model`. Set to null, nothing runs: drive `messages` and `status` yourself from the events.
   */
  runner?: ChatRunner | null;
  /** A model to run, for a runner the chat makes itself. Ignored when `runner` is set. */
  model?: ChatModel | null;
  /** The conversation, as plain data. */
  messages?: ChatMessage[];
  defaultMessages?: ChatMessage[];
  /** Where the conversation is, when you drive it without a runner. */
  status?: ChatStatus | string;
  /** Starters, shown while the chat is empty. */
  suggestions?: Suggestion[];
  /** The actions each reply offers, as for `<ai-message>`. Defaults to `copy retry`. */
  actions?: string | string[];
  strings?: Partial<ChatStrings>;
  /** Tools already chosen with Always allow, handed to the runner. */
  alwaysAllowed?: string[];
  /** The message box floats over the conversation, which scrolls on under it. */
  floating?: boolean;
  /** Starts wide code in replies wrapped, instead of scrolling. */
  wrapCode?: boolean;
  /** Where files can be dropped, when the message box takes attachments: `"box"`, `"chat"` or `"page"`. Unset leaves it to the message box. */
  dropTarget?: string;
  /**
   * Seconds a reply can show no words before the chat says it's slow, with Try another model and
   * Stop. Defaults to 20; 0 turns it off.
   */
  slowAfter?: number;
  /**
   * A button on the slow-reply line was pressed. For `"model"` the app decides what to do, like
   * opening the Model menu or retrying with a model it suggests. `details.cancel()` keeps Stop from stopping.
   */
  onSlowAction?: (value: ChatSlowAction, details: ChangeDetails<"press" | "imperative">) => void;
  /** The conversation changed and is worth saving. */
  onMessagesChange?: (value: ChatMessage[], details: ChangeDetails<ChatChangeReason>) => void;
  /** A prompt is about to be sent. `details.cancel()` keeps it from the runner. */
  onSend?: (value: ChatPrompt, details: ChangeDetails<ChatSendReason>) => void;
  /** A card is about to be answered. `details.cancel()` keeps the answer from the runner. */
  onAnswer?: (value: ChatAnswerValue, details: ChangeDetails<ChatAnswerReason>) => void;
  /** Stop was pressed. */
  onStop?: (value: null, details: ChangeDetails<ChatPressReason>) => void;
  /** Retry was pressed on the reply at this index. `details.cancel()` keeps it from the runner. */
  onRetry?: (value: number, details: ChangeDetails<ChatPressReason>) => void;
  /** An edited message is about to replace the one at `index`, and everything after it. `details.cancel()` keeps it from the runner. */
  onEdit?: (value: ChatEditValue, details: ChangeDetails<ChatSendReason>) => void;
  /** The model threw. */
  onError?: (value: unknown, details: ChangeDetails<"model">) => void;
};

/** The reasons a runner reports that are worth saving, so `chatchange` passes them on. */
const saved = new Set<string>(["reply", "waiting", "feedback", "unlock", "card", "clear"]);

const statuses: ChatStatus[] = ["idle", "streaming", "waiting"];
const statusOf = (value: unknown): ChatStatus => (statuses.includes(value as ChatStatus) ? (value as ChatStatus) : "idle");

/** The actions as words. */
export const actionsOf = (value: ChatOptions["actions"]): string[] =>
  (Array.isArray(value) ? value : String(value ?? "copy retry").split(/[\s,]+/)).filter(Boolean);

/** Whether a notice locks the box: by default unless it's `info`, and not once unlocked or past its reset time. */
export function locks(notice: ChatMessage["notice"], now = Date.now()): boolean {
  if (!notice || notice.unlocked) return false;
  if (notice.resetsAt && new Date(notice.resetsAt).getTime() <= now) return false;
  return notice.lock ?? notice.tone !== "info";
}

/** The index of the newest message whose notice locks the box, or -1. */
export const lockedBy = (messages: ChatMessage[], now = Date.now()) => lastIndex(messages, (message) => locks(message.notice, now));

/** An answer typed in the composer: the choice it names, or else an answer of one's own. */
export function typedAnswer(question: Pick<ChatQuestion, "options" | "multiple">, text: string): QuestionAnswer {
  const typed = text.trim();
  const choices = (question.options ?? []).map((option) =>
    typeof option === "string" ? { value: option, label: option } : { value: option.value, label: option.label ?? option.value },
  );
  const match = choices.find((choice) => choice.label.toLowerCase() === typed.toLowerCase());
  const answer = match ? { value: match.value, labels: [match.label], other: null } : { value: typed, labels: [typed], other: typed };
  return question.multiple ? { ...answer, value: [answer.value] } : answer;
}

/** What's typed while a card waits, as its answer. A set of questions answers through its card instead. */
export function typedCardAnswer(message: ChatMessage, prompt: ChatPrompt): ChatAnswer | null {
  // An answer has no room for quote cards, so they go into its text, as > lines, where they were.
  const text = prompt.quotes?.length ? quotesToMarkdown(prompt.text, prompt.quotes) : prompt.text;
  switch (openCard(message)) {
    case "question":
      return typedAnswer(message.question!, text);
    case "approval":
      return { decision: "deny", reason: text } satisfies ApprovalDecisionDetail;
    case "plan":
      return { decision: "revise", mode: null, feedback: text } satisfies PlanDecisionDetail;
    default:
      return null;
  }
}

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: ChatOptions) => ({
  suggestions: options.suggestions ?? [],
  actions: actionsOf(options.actions),
  strings: { ...defaultChatStrings, ...options.strings } as ChatStrings,
  floating: Boolean(options.floating),
  wrapCode: Boolean(options.wrapCode),
  dropTarget: (["box", "chat", "page"] as const).find((target) => target === options.dropTarget),
  slowAfter: options.slowAfter === undefined || options.slowAfter === null || Number.isNaN(Number(options.slowAfter)) ? 20 : Math.max(0, Number(options.slowAfter)),
});

/**
 * Whether the conversation is somewhere a slow reply could be: streaming, with no words in the
 * reply yet and no tool running. Returns what the wait is counted from, or null when it isn't.
 */
export function quietSince(messages: ChatMessage[], status: ChatStatus): string | null {
  if (status !== "streaming") return null;
  const asked = lastIndex(messages, (message) => message.role === "user");
  const reply = messages.at(-1)?.role === "assistant" && messages.length - 1 > asked ? messages.at(-1)! : null;
  if (reply?.text.trim() || reply?.tools?.some((tool) => tool.running)) return null;
  // The wait starts again after each tool call that finished.
  return `${asked}:${reply?.tools?.length ?? 0}`;
}

/**
 * The `chat` primitive: a conversation as plain data (`messages` and `status`), shown by
 * `<ai-chat>`. What people do (send, answer, stop, retry, rate) is reported as an event, and
 * passed to a runner when there is one.
 */
export const chat = definePrimitive({
  name: "chat",
  options: {
    runner: "value",
    model: "value",
    messages: "value",
    defaultMessages: "value",
    status: "string",
    suggestions: "value",
    actions: "string",
    strings: "value",
    alwaysAllowed: "value",
    floating: "boolean",
    wrapCode: "boolean",
    dropTarget: "string",
    slowAfter: "number",
    onSlowAction: "callback",
    onMessagesChange: "callback",
    onSend: "callback",
    onAnswer: "callback",
    onStop: "callback",
    onRetry: "callback",
    onEdit: "callback",
    onError: "callback",
  },
  controlled: ["messages"],
  state: (options: ChatOptions) => ({
    messages: (options.messages ?? options.defaultMessages ?? []) as ChatMessage[],
    status: statusOf(options.status),
    /** A reply has shown no words for `slowAfter` seconds. */
    slow: false,
    /** The index of the message of yours being edited in the box, or null. */
    editing: null as number | null,
    ...shown(options),
  }),
  sync: (options) => ({
    ...shown(options),
    ...(options.messages === undefined ? {} : { messages: options.messages }),
    ...(options.status === undefined || options.runner !== null ? {} : { status: statusOf(options.status) }),
  }),
  api: (context) => {
    const change = createChange(context);
    let runner: ChatRunner | null = null;
    /** The runner the chat made from `model`, kept so setting a new model reuses it. */
    let own: ChatRunner | null = null;
    let unsubscribe: (() => void) | null = null;

    /** The slow-reply clock: what it's counting from, and its timer. */
    let quiet: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watchSlow = () => {
      const { messages, status, slowAfter, slow } = context.store.get();
      // A new slowAfter counts again from now.
      const from = slowAfter > 0 ? quietSince(messages, status) : null;
      const since = from === null ? null : `${from}@${slowAfter}`;
      if (since === quiet) return;
      quiet = since;
      clearTimeout(timer);
      if (slow) context.store.set({ slow: false });
      if (since !== null) timer = setTimeout(() => context.store.set({ slow: true }), slowAfter * 1000);
    };
    context.onDestroy(() => clearTimeout(timer));

    /** The message being edited, to notice when the conversation no longer has it. */
    let edited: ChatMessage | null = null;
    context.store.subscribe(() => {
      const { editing, messages } = context.store.get();
      if (editing === null) return;
      const now = messages[editing];
      // Another chat was shown, or this one cleared: there's nothing left to edit.
      if (now?.role !== "user" || now.text !== edited?.text || now.createdAt !== edited.createdAt) context.store.set({ editing: null });
    });

    const fromRunner = (state: ChatRunnerState, { reason, source, error }: ChatRunnerChange) => {
      context.store.set({ messages: state.messages, status: state.status });
      watchSlow();
      if (reason === "error") dispatch(context, "onError", error, { reason: "model", source });
      else if (saved.has(reason)) dispatch(context, "onMessagesChange", state.messages.map(copyMessage), { reason: reason as ChatChangeReason, source });
    };

    const attach = (next: ChatRunner | null) => {
      if (next === runner) return;
      unsubscribe?.();
      unsubscribe = null;
      runner = next;
      if (!runner) return;
      const options = context.options();
      if (options.alwaysAllowed) runner.alwaysAllowed = options.alwaysAllowed;
      // A runner that's empty takes the conversation already shown; otherwise the chat shows the runner's.
      const { messages } = context.store.get();
      if (!runner.getState().messages.length && messages.length) runner.setMessages(messages);
      const state = runner.getState();
      context.store.set({ messages: state.messages, status: state.status });
      unsubscribe = runner.subscribe(fromRunner);
      watchSlow();
    };

    const choose = (options: ChatOptions) => {
      if (options.runner) return attach(options.runner);
      // `runner: null` means the app drives the conversation itself.
      if (options.runner === null) return attach(null);
      own ??= createChatRunner({ strings: () => context.store.get().strings });
      own.model = options.model ?? null;
      attach(own);
    };
    choose(context.options());
    context.onOptions((options) => {
      choose(options);
      watchSlow();
      if (runner && options.alwaysAllowed) runner.alwaysAllowed = options.alwaysAllowed;
    });
    context.onDestroy(() => unsubscribe?.());

    /** A change to the conversation people made: through the runner when there is one. */
    const commit = (messages: ChatMessage[], reason: "feedback" | "unlock" | "card" | "clear", source: ChangeSource) => {
      if (runner) runner.setMessages(messages, { reason, source });
      else change("messages", messages, { reason, source });
    };

    const api = {
      getRunner: () => runner,
      getMessages: () => context.store.get().messages.map(copyMessage),
      /** Shows this conversation, without an event. With a runner, any reply coming in stops. */
      setMessages(messages: ChatMessage[]) {
        if (runner) runner.setMessages(messages ?? []);
        else context.store.set({ messages: (messages ?? []).map(copyMessage) });
        watchSlow();
      },
      getStatus: () => context.store.get().status,
      /** Sets where the conversation is, when you drive it without a runner. */
      setStatus(status: ChatStatus) {
        if (!runner) context.store.set({ status: statusOf(status) });
        watchSlow();
      },
      isBusy: () => context.store.get().status === "streaming",
      /** True while a reply has shown no words for `slowAfter` seconds. */
      isSlow: () => context.store.get().slow,

      /**
       * Presses a button on the slow-reply line. Both fire `onSlowAction`; `"stop"` then stops the
       * reply, and `"model"` leaves the rest to the app. Returns false when a listener cancelled it
       * or no reply is slow.
       */
      slowAction(value: ChatSlowAction, options: { source?: ChangeSource } = {}) {
        if (!context.store.get().slow || (value !== "model" && value !== "stop")) return false;
        if (dispatch(context, "onSlowAction", value, { reason: options.source ? "press" : "imperative", source: options.source })) return false;
        if (value === "stop") api.stop(options);
        return true;
      },
      isWaiting: () => context.store.get().status === "waiting",
      /** The card the conversation waits on, or null. */
      getWaiting: (): ChatWaiting | null => waitingOn(context.store.get().messages, context.store.get().status),
      isLocked: () => lockedBy(context.store.get().messages) >= 0,
      getAlwaysAllowed: () => runner?.alwaysAllowed ?? context.options().alwaysAllowed ?? [],
      setAlwaysAllowed(value: string[]) {
        if (runner) runner.alwaysAllowed = value ?? [];
      },

      /**
       * Sends a prompt. While a question, an approval or a plan waits, what's typed answers it.
       * Returns false when nothing was sent.
       */
      send(prompt: ChatPrompt, options: { source?: ChangeSource; model?: string } = {}) {
        const { messages, status } = context.store.get();
        const waiting = waitingOn(messages, status);
        if (waiting) {
          const answer = typedCardAnswer(messages[waiting.index], prompt);
          return answer ? api.answer(waiting.index, answer, { source: options.source, typed: true }) : false;
        }
        if (status !== "idle" && runner) return false;
        const reason: ChatSendReason = options.source ? "submit" : "imperative";
        if (dispatch(context, "onSend", prompt, { reason, source: options.source })) return false;
        return runner ? runner.send(prompt, options) : true;
      },

      /** Answers the card in the message at `index`. Returns false when it was cancelled or there's no card. */
      answer(index: number, answer: ChatAnswer, options: { source?: ChangeSource; typed?: boolean } = {}) {
        const message = context.store.get().messages[index];
        if (!openCard(message)) return false;
        const reason: ChatAnswerReason = options.typed ? "typed" : options.source ? "press" : "imperative";
        if (dispatch(context, "onAnswer", { index, answer }, { reason, source: options.source })) return false;
        if (runner) return runner.answer(index, answer, { source: options.source });
        const next = context.store.get().messages.slice();
        next[index] = withAnswer(message, answer);
        return change("messages", next, { reason: "answer", source: options.source });
      },

      stop(options: { source?: ChangeSource } = {}) {
        dispatch(context, "onStop", null, { reason: options.source ? "press" : "imperative", source: options.source });
        runner?.stop();
      },

      /** Asks again for the reply at `index`, or the newest. Returns false when there's nothing to retry. */
      retry(index?: number, options: { source?: ChangeSource; model?: string } = {}) {
        const { messages, status } = context.store.get();
        const at = index ?? lastIndex(messages, (message) => message.role === "assistant");
        if (at < 0 || messages[at]?.role !== "assistant" || status !== "idle") return false;
        if (dispatch(context, "onRetry", at, { reason: options.source ? "press" : "imperative", source: options.source })) return false;
        return runner ? runner.retry(at, options) : true;
      },

      /**
       * Starts editing your message at `index`, as its Edit button does: it goes into the box, and
       * sending replaces it. Returns false when it isn't yours, or a notice locks the box.
       */
      startEdit(index: number) {
        const { messages } = context.store.get();
        if (messages[index]?.role !== "user" || lockedBy(messages) >= 0) return false;
        edited = messages[index];
        context.store.set({ editing: index });
        return true;
      },
      /** Stops editing, leaving the message as it was. Returns false when none was being edited. */
      cancelEdit() {
        if (context.store.get().editing === null) return false;
        context.store.set({ editing: null });
        return true;
      },
      getEditing: () => context.store.get().editing,
      /**
       * Replaces your message at `index` with `prompt`, drops everything after it and asks again.
       * Returns false when it isn't yours, a reply is coming in or a listener cancelled it.
       */
      edit(index: number, prompt: ChatPrompt, options: { source?: ChangeSource; model?: string; attachments?: MessageAttachment[] } = {}) {
        const { messages, status } = context.store.get();
        if (messages[index]?.role !== "user" || status === "streaming") return false;
        if (dispatch(context, "onEdit", { index, prompt }, { reason: options.source ? "submit" : "imperative", source: options.source })) return false;
        context.store.set({ editing: null });
        return runner ? runner.edit(index, prompt, options) : true;
      },

      /** Rates the reply at `index`. */
      rate(index: number, feedback: MessageFeedback | null, options: { source?: ChangeSource } = {}) {
        const messages = context.store.get().messages.slice();
        if (!messages[index]) return false;
        const { feedback: _old, ...message } = messages[index];
        messages[index] = feedback ? { ...message, feedback } : message;
        commit(messages, "feedback", options.source ?? "programmatic");
        return true;
      },

      /**
       * Unlocks the message box a notice locked, or the notice in the message at `index`, as when
       * its time passes. Returns false when it wasn't locked.
       */
      unlock(options: { source?: ChangeSource; index?: number } = {}) {
        const messages = context.store.get().messages.slice();
        const index = options.index ?? lockedBy(messages);
        if (index < 0 || !messages[index]?.notice || messages[index].notice!.unlocked) return false;
        messages[index] = { ...messages[index], notice: { ...messages[index].notice!, unlocked: true } };
        commit(messages, "unlock", options.source ?? "programmatic");
        return true;
      },

      /**
       * Changes a status card in place, like its status from On to Paused: the newest card or list
       * whose `id` is this, or the newest list row whose `value` is. Returns false when there's none.
       */
      updateCard(id: string, changes: ChatCardChanges, options: { source?: ChangeSource } = {}) {
        const messages = context.store.get().messages.slice();
        for (let index = messages.length - 1; index >= 0; index--) {
          const cards = messages[index].cards;
          if (!cards) continue;
          const next = updatedCards(cards, id, changes);
          if (!next) continue;
          messages[index] = { ...messages[index], cards: next };
          commit(messages, "card", options.source ?? "programmatic");
          return true;
        }
        return false;
      },

      /** Empties the conversation. */
      clear(options: { source?: ChangeSource } = {}) {
        commit([], "clear", options.source ?? "programmatic");
      },
    };
    return api;
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({ "data-status": state.status }),
    }),
    // A reply with nothing in it yet: a pulsing indicator, hidden from screen readers, and strings.working.
    pending: slot({}),
    "pending-indicator": slot({ attrs: () => ({ "aria-hidden": "true" }) }),
    "pending-label": slot({}),
    stopped: slot({}),
    // A reply that has shown no words for a while: strings.slow, with Try another model and Stop.
    slow: slot({}),
    "slow-label": slot({}),
    // Over the message box while a message is edited: strings.editing, with Cancel.
    editing: slot({}),
    "editing-label": slot({}),
  }),
  // Everything people do happens in the parts inside, which are ui-sdk parts an agent can use.
  agent: { actions: [], shown: () => false },
});
