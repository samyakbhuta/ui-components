// The conversation runner: runs a model and writes its reply into plain data. No DOM, so it runs
// anywhere, and the `chat` primitive (or your own view) shows what it writes.
import type { ChangeSource } from "@ui-sdk/core";
import type { ApprovalDecisionDetail } from "../ai-approval/approval.ts";
import type { MessageAttachment, MessageErrorAction } from "../ai-message/message.ts";
import type { PlanDecisionDetail } from "../ai-plan/plan.ts";
import type { QuestionAnswer } from "../ai-question/question.ts";
import type {
  ChatAnswer,
  ChatCardKind,
  ChatCardList,
  ChatChunk,
  ChatMessage,
  ChatModel,
  ChatPrompt,
  ChatQuestionsAnswer,
  ChatRunner,
  ChatRunnerChange,
  ChatRunnerReason,
  ChatRunnerState,
  ChatStatus,
  ChatStatusCard,
  ChatStrings,
  ChatWaiting,
} from "./types.ts";

/** The index of the last item that passes, or -1. */
export function lastIndex<T>(items: T[], test: (item: T) => unknown): number {
  for (let index = items.length - 1; index >= 0; index--) if (test(items[index])) return index;
  return -1;
}

type RunnerStrings = Pick<ChatStrings, "stopped" | "error" | "empty" | "noModel">;

const defaultRunnerStrings: RunnerStrings = {
  stopped: "Stopped",
  error: "Something went wrong. Press Retry to try again.",
  empty: "The model ended without a reply. Press Retry to try again.",
  noModel: "No model is connected. Set the chat's model property.",
};

export type ChatRunnerOptions = {
  model?: ChatModel | null;
  /** The conversation to start from. */
  messages?: ChatMessage[];
  /** Tools already chosen with Always allow. */
  alwaysAllowed?: string[];
  /** The words it writes into messages: `stopped`, `error`, `empty` and `noModel`. A function is read each time. */
  strings?: Partial<RunnerStrings> | (() => Partial<RunnerStrings>);
};

/** Whether a reply has nothing to show: no words, card, tool call, sources or suggestions. Its thinking doesn't count. */
export const emptyReply = (message: ChatMessage): boolean =>
  message.role === "assistant" &&
  !message.text.trim() &&
  message.error === undefined &&
  !message.tools?.length &&
  !message.sources?.length &&
  !message.suggestions?.length &&
  !message.attachments?.length &&
  !message.cards?.length &&
  !message.question &&
  !message.approval &&
  !message.plan &&
  !message.questions &&
  !message.notice;

/** A deep enough copy of a message that changing it can't change the conversation. */
export const copyMessage = (message: ChatMessage): ChatMessage => ({
  ...message,
  attachments: message.attachments ? [...message.attachments] : undefined,
  tools: message.tools?.map((tool) => ({ ...tool })),
  sources: message.sources ? [...message.sources] : undefined,
  suggestions: message.suggestions ? [...message.suggestions] : undefined,
  thinking: message.thinking ? { ...message.thinking } : undefined,
  question: message.question ? { ...message.question } : undefined,
  approval: message.approval ? { ...message.approval } : undefined,
  plan: message.plan ? { ...message.plan } : undefined,
  questions: message.questions ? { ...message.questions } : undefined,
  notice: message.notice ? { ...message.notice, actions: message.notice.actions?.map((action) => ({ ...action })) } : undefined,
  cards: message.cards?.map(copyCard),
  errorAction: message.errorAction ? { ...message.errorAction } : undefined,
});

/**
 * The way out a thrown error offers, from its `action`, like
 * `Object.assign(new Error("Connect an AI service to start"), { action: { value: "connect", label: "Connect AI" } })`.
 */
export function errorActionOf(error: unknown): MessageErrorAction | null {
  const action = (error as { action?: { value?: unknown; label?: unknown } } | null)?.action;
  if (!action || typeof action !== "object" || !action.value || !action.label) return null;
  return { value: String(action.value), label: String(action.label) };
}

/** A deep enough copy of a status card or list. */
export function copyCard<T extends ChatStatusCard | ChatCardList>(card: T): T {
  if (card.type === "cards") return { ...card, items: ((card as ChatCardList).items ?? []).map((item) => ({ ...item })) };
  const copy = { ...card } as ChatStatusCard;
  if (copy.facts) copy.facts = copy.facts.map((fact) => ({ ...fact }));
  if (copy.actions) copy.actions = copy.actions.map((action) => ({ ...action }));
  return copy as T;
}

/** Drops the keys left undefined, so a copy compares equal to what was saved. */
const clean = (message: ChatMessage): ChatMessage => {
  const result = copyMessage(message) as Record<string, unknown>;
  for (const key of Object.keys(result)) if (result[key] === undefined) delete result[key];
  return result as ChatMessage;
};

/** The card in a message that hasn't been answered yet, if any. */
export function openCard(message: ChatMessage | undefined): ChatCardKind | null {
  if (!message) return null;
  if (message.question && !message.question.answer) return "question";
  if (message.approval && !message.approval.decision) return "approval";
  if (message.plan && !message.plan.decision) return "plan";
  if (message.questions && !message.questions.answers) return "questions";
  return null;
}

/** The message with its open card answered. */
export function withAnswer(message: ChatMessage, answer: ChatAnswer): ChatMessage {
  switch (openCard(message)) {
    case "question":
      return { ...message, question: { ...message.question!, answer: answer as QuestionAnswer } };
    case "approval":
      return { ...message, approval: { ...message.approval!, decision: answer as ApprovalDecisionDetail } };
    case "plan":
      return { ...message, plan: { ...message.plan!, decision: answer as PlanDecisionDetail } };
    case "questions":
      return { ...message, questions: { ...message.questions!, answers: (answer as ChatQuestionsAnswer).answers } };
    default:
      return message;
  }
}

/** The card the conversation waits on, while its status is `"waiting"` (live, or restored from a saved chat). */
export function waitingOn(messages: ChatMessage[], status: ChatStatus): ChatWaiting | null {
  if (status !== "waiting") return null;
  for (let index = messages.length - 1; index >= 0; index--) {
    const kind = openCard(messages[index]);
    if (kind) return { index, kind };
  }
  return null;
}

/**
 * Where a conversation rests with nothing running: `"waiting"` when its last message is a reply
 * with a question, approval or plan not yet answered, as in a saved chat restored mid-question;
 * otherwise `"idle"`.
 */
export function restingStatus(messages: ChatMessage[]): ChatStatus {
  const last = messages.at(-1);
  return last?.role === "assistant" && !last.stopped && openCard(last) ? "waiting" : "idle";
}

/**
 * Makes a runner: it runs `model` for each message sent, writing the reply into `messages` as it
 * streams, and pauses on a yielded question, approval or plan until `answer()`. It touches no DOM.
 */
export function createChatRunner(options: ChatRunnerOptions = {}): ChatRunner {
  let model: ChatModel | null = options.model ?? null;
  let messages: ChatMessage[] = (options.messages ?? []).map(clean);
  let status: ChatStatus = restingStatus(messages);
  let allowed = new Set(options.alwaysAllowed ?? []);
  const listeners = new Set<(state: ChatRunnerState, change: ChatRunnerChange) => void>();
  /** The run going on, so a stale one's writes are dropped once it's replaced. */
  let run: { controller: AbortController; settle: ((answer: ChatAnswer) => void) | null; waiting: number | null } | null = null;

  const words = (): RunnerStrings => ({ ...defaultRunnerStrings, ...(typeof options.strings === "function" ? options.strings() : options.strings) });

  const emit = (reason: ChatRunnerReason, source: ChangeSource = "programmatic", error?: unknown) => {
    const state = { messages, status };
    const change: ChatRunnerChange = error === undefined ? { reason, source } : { reason, source, error };
    for (const listener of [...listeners]) listener(state, change);
  };

  const cancel = () => {
    run?.controller.abort();
    run = null;
    status = restingStatus(messages);
  };

  async function start(prompt: ChatPrompt, label: string | undefined, source: ChangeSource) {
    const controller = new AbortController();
    const current: NonNullable<typeof run> = { controller, settle: null, waiting: null };
    run = current;
    status = "streaming";
    const live = () => run === current;

    /** Writes into one message, as a new object, while this run is still the current one. */
    const write = (index: number, change: (message: ChatMessage) => ChatMessage) => {
      if (!live()) return;
      messages = messages.slice();
      messages[index] = change(messages[index]);
    };

    let chosenModel = label;
    let reply: number | null = null;
    /** The message whose card the model is paused on, so Stop then marks that one stopped. */
    let paused: number | null = null;
    let thinkingStarted = 0;
    const ensureReply = () => {
      if (reply !== null) return reply;
      const message: ChatMessage = { role: "assistant", text: "", createdAt: new Date().toISOString(), streaming: true };
      if (chosenModel) message.model = chosenModel;
      messages = [...messages, message];
      reply = messages.length - 1;
      return reply;
    };
    const endThinking = () => {
      if (reply === null) return;
      write(reply, (message) =>
        message.thinking && message.thinking.done === false
          ? { ...message, thinking: { text: message.thinking.text, seconds: Math.round((Date.now() - thinkingStarted) / 1000) } }
          : message,
      );
    };
    const finish = () => {
      if (reply === null) return;
      endThinking();
      write(reply, ({ streaming: _streaming, ...message }) => message);
    };

    emit("send", source);

    try {
      if (!model) throw new Error(words().noModel);
      const request = { messages: messages.map(clean), prompt, signal: controller.signal };
      const result = model(request);
      if (typeof result === "string" || result instanceof Promise) {
        const text = await result;
        if (controller.signal.aborted) throw controller.signal.reason;
        const index = ensureReply();
        write(index, (message) => ({ ...message, text: message.text + String(text ?? "") }));
        emit("stream");
      } else {
        const iterator = result[Symbol.asyncIterator]() as AsyncIterator<ChatChunk, unknown, ChatAnswer | undefined>;
        controller.signal.addEventListener("abort", () => void iterator.return?.(undefined)?.catch(() => {}), { once: true });
        let answer: ChatAnswer | undefined;
        while (true) {
          const step = await iterator.next(answer);
          answer = undefined;
          if (controller.signal.aborted) throw controller.signal.reason;
          if (step.done) break;
          const chunk = typeof step.value === "string" ? { type: "text" as const, text: step.value } : step.value;
          switch (chunk.type) {
            case "model": {
              // Before the reply shows, only remember it, so the reply doesn't appear early.
              chosenModel = chunk.name || undefined;
              if (reply !== null) {
                write(reply, ({ model: _model, ...message }) => (chosenModel ? { ...message, model: chosenModel } : message));
              }
              break;
            }
            case "text": {
              endThinking();
              write(ensureReply(), (message) => ({ ...message, text: message.text + chunk.text }));
              break;
            }
            case "thinking": {
              const index = ensureReply();
              write(index, (message) => {
                if (!message.thinking) thinkingStarted = Date.now();
                const text = (message.thinking?.text ?? "") + (chunk.text ?? "");
                return { ...message, thinking: { ...message.thinking, text, done: false } };
              });
              if (chunk.done) endThinking();
              break;
            }
            case "tool": {
              endThinking();
              write(ensureReply(), (message) => ({
                ...message,
                tools: [...(message.tools ?? []), { id: chunk.id, name: chunk.name, label: chunk.label, input: chunk.input, running: true, ...(message.text.trim() ? { at: message.text.length } : {}) }],
              }));
              break;
            }
            case "tool-result": {
              const at = lastIndex(messages, (message) => message.tools?.some((tool) => tool.id === chunk.id));
              if (at < 0) break;
              write(at, (message) => ({
                ...message,
                tools: message.tools!.map((tool) => {
                  if (tool.id !== chunk.id) return tool;
                  const { running: _running, ...done } = tool;
                  if (chunk.summary) done.summary = chunk.summary;
                  if (chunk.error !== undefined) done.error = chunk.error;
                  else done.output = chunk.output;
                  return done;
                }),
              }));
              break;
            }
            case "sources": {
              write(ensureReply(), (message) => ({ ...message, sources: [...chunk.sources] }));
              break;
            }
            case "suggestions": {
              write(ensureReply(), (message) => ({ ...message, suggestions: [...chunk.suggestions] }));
              break;
            }
            case "card":
            case "cards": {
              write(ensureReply(), (message) => ({ ...message, cards: [...(message.cards ?? []), copyCard(chunk)] }));
              break;
            }
            case "notice": {
              write(ensureReply(), (message) => ({ ...message, notice: { ...chunk, actions: chunk.actions?.map((action) => ({ ...action })) } }));
              break;
            }
            case "question":
            case "approval":
            case "plan":
            case "questions": {
              // The card goes with the reply so far; anything after it starts a new message.
              const index = ensureReply();
              write(index, (message) => {
                if (chunk.type === "question") return { ...message, question: { ...chunk } };
                if (chunk.type === "approval") return { ...message, approval: { ...chunk } };
                if (chunk.type === "plan") return { ...message, plan: { ...chunk } };
                return { ...message, questions: { ...chunk, questions: [...chunk.questions] } };
              });
              finish();
              reply = null;
              if (chunk.type === "approval" && allowed.has(chunk.name)) {
                // Always allowed: decided at once, without waiting.
                answer = { decision: "always", reason: null };
                write(index, (message) => withAnswer(message, answer!));
                emit("waiting");
                break;
              }
              paused = index;
              answer = await new Promise<ChatAnswer>((resolve, reject) => {
                current.settle = resolve;
                current.waiting = index;
                status = "waiting";
                emit("waiting");
                controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
              }).finally(() => {
                current.settle = null;
                current.waiting = null;
                if (live()) status = "streaming";
              });
              paused = null;
              continue;
            }
          }
          emit("stream");
        }
      }
      // A reply that ended with nothing in it shows as an error, with Retry, not as an empty bubble.
      const last = messages.at(-1);
      const index = !live() || controller.signal.aborted ? null : (reply ?? (last?.role === "user" ? ensureReply() : null));
      if (index !== null && emptyReply(messages[index])) {
        const text = words().empty;
        write(index, (message) => ({ ...message, error: text }));
        finish();
        emit("error", "programmatic", Object.assign(new Error(text), { name: "EmptyReplyError" }));
      }
    } catch (error) {
      if (!live()) return;
      if (controller.signal.aborted) {
        const last = messages.at(-1);
        const index = reply ?? paused ?? (last?.role === "user" ? ensureReply() : null);
        if (index !== null) {
          const stopped = words().stopped;
          write(index, (message) => ({
            ...message,
            stopped: true,
            ...(message.tools
              ? { tools: message.tools.map(({ running, ...tool }) => (running ? { ...tool, error: stopped } : tool)) }
              : {}),
          }));
        }
      } else {
        const text = error instanceof Error && error.message ? error.message : words().error;
        const action = errorActionOf(error);
        write(ensureReply(), (message) => ({ ...message, error: text, ...(action ? { errorAction: action } : {}) }));
        finish();
        emit("error", "programmatic", error);
      }
    } finally {
      if (live()) {
        finish();
        run = null;
        status = restingStatus(messages);
        emit("reply");
      }
    }
  }

  const lastUser = () => lastIndex(messages, (message) => message.role === "user");

  /** Adds a message of yours to what's there and runs the model on it. */
  const ask = (prompt: ChatPrompt, attachments: MessageAttachment[], label: string | undefined, source: ChangeSource) => {
    const message: ChatMessage = { role: "user", text: prompt.text, createdAt: new Date().toISOString() };
    if (prompt.quotes?.length) message.quotes = prompt.quotes.map((quote) => ({ ...quote }));
    if (attachments.length) message.attachments = attachments;
    messages = [...messages, message];
    void start(prompt, label, source);
  };

  const runner: ChatRunner = {
    get model() {
      return model;
    },
    set model(value) {
      model = value ?? null;
    },
    get alwaysAllowed() {
      return [...allowed];
    },
    set alwaysAllowed(value) {
      allowed = new Set(value ?? []);
    },
    getState: () => ({ messages, status }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send(prompt, { source = "programmatic", model: label } = {}) {
      if (run) return false;
      ask(prompt, [...prompt.files], label, source);
      return true;
    },
    edit(index, prompt, { source = "programmatic", model: label, attachments = [] } = {}) {
      if (messages[index]?.role !== "user" || status === "streaming") return false;
      // A model paused on a card stops: the card goes with everything else after the message.
      cancel();
      messages = messages.slice(0, index);
      ask(prompt, [...attachments, ...prompt.files], label, source);
      return true;
    },
    answer(index, answer, { source = "programmatic" } = {}) {
      const message = messages[index];
      const kind = openCard(message);
      if (!kind) return false;
      if (kind === "approval" && (answer as ApprovalDecisionDetail).decision === "always") allowed.add(message.approval!.name);
      if (run) {
        // Only the card the model waits on can be answered while it runs.
        if (run.waiting !== index || !run.settle) return false;
        messages = messages.slice();
        messages[index] = withAnswer(message, answer);
        emit("answer", source);
        run.settle(answer);
        return true;
      }
      // A card from a saved chat: answering it asks the model again, with the answer in the message.
      messages = messages.slice();
      messages[index] = withAnswer(message, answer);
      emit("answer", source);
      const user = messages[lastUser()];
      void start({ text: user?.text ?? "", files: [], references: [] }, undefined, source);
      return true;
    },
    stop() {
      run?.controller.abort();
    },
    retry(index, { source = "programmatic", model: label } = {}) {
      if (run) return false;
      const at = index ?? lastIndex(messages, (message) => message.role === "assistant");
      if (at < 0 || messages[at]?.role !== "assistant") return false;
      // The message of yours this reply answers, and everything after it, is asked again.
      let start_ = at;
      while (start_ >= 0 && messages[start_].role !== "user") start_--;
      if (start_ < 0) return false;
      messages = messages.slice(0, start_ + 1);
      const user = messages[start_];
      const files = (user.attachments ?? []).filter((file): file is File => typeof File !== "undefined" && file instanceof File);
      void start({ text: user.text, files, references: [] }, label, source);
      return true;
    },
    setMessages(next, { reason = "replace", source = "programmatic" } = {}) {
      if (reason === "replace" || reason === "clear") cancel();
      messages = (next ?? []).map(clean);
      if (!run) status = restingStatus(messages);
      emit(reason, source);
    },
  };
  return runner;
}
