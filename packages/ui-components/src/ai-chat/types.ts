// The conversation as plain data: what the `chat` primitive shows and the runner writes.
// Types only, so the primitive and the runner can share them without importing each other.
import type { ChangeDetails, ChangeSource } from "@ui-sdk/core";
import type { ApprovalDecisionDetail, ApprovalStrings } from "../ai-approval/approval.ts";
import type { CardAction, CardFact, CardStrings, CardTone } from "../ai-card/card.ts";
import type { CardListItem, CardListStrings } from "../ai-card-list/card-list.ts";
import type { ComposerPrompt } from "../ai-composer/composer.ts";
import type { MessageAttachment, MessageErrorAction, MessageFeedback, MessageStrings } from "../ai-message/message.ts";
import type { NoticeAction, NoticeStrings, NoticeTone } from "../ai-notice/notice.ts";
import type { PlanAcceptOption, PlanDecisionDetail, PlanStrings } from "../ai-plan/plan.ts";
import type { QuestionAnswer, QuestionInputMode, QuestionOption, QuestionStrings } from "../ai-question/question.ts";
import type { QuestionsItem, QuestionsStrings } from "../ai-questions/questions.ts";
import type { Source, SourcesStrings } from "../ai-sources/sources.ts";
import type { Suggestion } from "../ai-suggestions/suggestions.ts";
import type { ThinkingStrings } from "../ai-thinking/thinking.ts";
import type { ToolCallStrings } from "../ai-tool-call/tool-call.ts";

/** A question the model asks. `yield` it, and the person's answer comes back as the value of the `yield`. */
export type ChatQuestion = {
  type: "question";
  question: string;
  /** The choices. Leave them out, with `other`, for a question answered by typing: just a text box. */
  options?: QuestionOption[];
  multiple?: boolean;
  other?: boolean;
  max?: number;
  skippable?: boolean;
  /** The text box's placeholder, like `plants-mouse.up.railway.app`. */
  placeholder?: string;
  /** The text box's accessible name, like `dormouse address`. Without one, a text-only question names it. */
  label?: string;
  /** The keyboard a phone shows for the text box: `url`, `email`, `tel`, `numeric`, `decimal`, `search` or `text`. */
  inputMode?: QuestionInputMode;
};

/** A request to act. `yield` it, and the person's decision comes back as the value of the `yield`. */
export type ChatApproval = {
  type: "approval";
  name: string;
  label?: string;
  description?: string;
  input?: unknown;
  always?: boolean;
  reason?: boolean;
};

/** A plan to review before the work starts. `yield` it, and the decision comes back as the value of the `yield`. */
export type ChatPlan = {
  type: "plan";
  /** The plan's title. Defaults to "Proposed plan". */
  heading?: string;
  summary?: string;
  /** The full plan, as Markdown, shown when the person opens it. */
  plan?: string;
  /** A link to your app's own page for the plan, instead of opening it in the card. */
  href?: string;
  /** More ways to accept, each switching the composer's Mode: `{ value: "auto", label: "auto mode" }`. */
  accepts?: PlanAcceptOption[];
};

/** Several questions at once, shown one at a time. `yield` it, and every answer comes back together. */
export type ChatQuestions = {
  type: "questions";
  /** The set's accessible name. Defaults to "Questions". */
  label?: string;
  questions: QuestionsItem[];
};

/**
 * Something that stops the conversation and needs action, like a usage limit. `yield` it, then
 * return: the reply shows the card, and with `lock` the message box locks until it resets.
 */
export type ChatNotice = {
  type: "notice";
  heading: string;
  text?: string;
  /** `warning` (the default), `error` or `info`. */
  tone?: NoticeTone;
  /** When it stops applying, as an ISO time like `"2026-11-28T15:00:00Z"`. The box unlocks then. */
  resetsAt?: string;
  actions?: NoticeAction[];
  dismissible?: boolean;
  /** Locks the message box until it resets, it's dismissed, or you call `unlock()`. Defaults to true, except for `info`. */
  lock?: boolean;
};

/**
 * A status card, like a reminder the model set: a heading, a status, a few facts and up to three
 * actions. `yield` it and carry on: it doesn't wait. A press fires `cardaction` on the chat, and
 * `updateCard(id, …)` changes the card in place, like its status from On to Paused.
 */
export type ChatStatusCard = {
  type: "card";
  /** Names the card, for `updateCard()` and in `cardaction`. Keep it unique in the chat. */
  id?: string;
  heading: string;
  /** The status word in the badge, like "On". */
  status?: string;
  /** `neutral` (the default), `good`, `paused`, `warning` or `error`. */
  tone?: CardTone;
  /** A line under the heading. */
  text?: string;
  /** The `label: value` rows. */
  facts?: CardFact[];
  /** Up to three buttons. */
  actions?: CardAction[];
  /** Technical text, like an error code, folded under Details. */
  details?: string;
};

/**
 * Status cards in short, like "Your reminders · 3", each row a title, a line and a status word.
 * `yield` it and carry on. Opening a row fires `cardopen` on the chat.
 */
export type ChatCardList = {
  type: "cards";
  /** Names the list, for `updateCard()` and in `cardopen`. Each row's `value` names it too. */
  id?: string;
  heading?: string;
  items: CardListItem[];
};

/** One piece of a reply, as the model yields it. A string is text to add. */
export type ChatChunk =
  | string
  | { type: "text"; text: string }
  | { type: "thinking"; text?: string; done?: boolean }
  | { type: "tool"; id: string; name: string; label?: string; input?: unknown }
  | { type: "tool-result"; id: string; summary?: string; output?: unknown; error?: string }
  | { type: "sources"; sources: Source[] }
  | { type: "suggestions"; suggestions: Suggestion[] }
  | { type: "model"; name: string }
  | ChatQuestion
  | ChatApproval
  | ChatPlan
  | ChatQuestions
  | ChatNotice
  | ChatStatusCard
  | ChatCardList;

/** The answer to a set of questions: one per question, in order. */
export type ChatQuestionsAnswer = { answers: QuestionAnswer[] };

/** What comes back from a question, an approval or a plan, as the value of its `yield`. */
export type ChatAnswer = QuestionAnswer | ApprovalDecisionDetail | PlanDecisionDetail | ChatQuestionsAnswer;

/** A tool the reply ran. `running` is true until its result comes in. */
export type ChatToolCall = {
  id: string;
  name: string;
  label?: string;
  summary?: string;
  input?: unknown;
  output?: unknown;
  error?: string;
  running?: boolean;
  /** How many characters of the reply's `text` came before it, so it shows there. Absent or 0: above the words. */
  at?: number;
};

/** One message of the conversation, as `messages` holds it: plain data, to save and set again. */
export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  /** When it was sent, or when the reply started, as an ISO time. */
  createdAt?: string;
  /** The model that wrote a reply, as its label: the composer's chosen model, or a `model` chunk. */
  model?: string;
  /** True while the reply streams in. A finished conversation has none. */
  streaming?: boolean;
  /** Words a message of yours quoted from earlier in the chat. `id` is the quoted message's index in `messages`. */
  quotes?: { text: string; from?: "user" | "assistant"; id?: string; source?: string; at?: number }[];
  attachments?: MessageAttachment[];
  /** Why the reply failed. */
  error?: string;
  /**
   * A button beside the error, from the `action` of what the model threw, like
   * `{ value: "connect", label: "Connect AI" }`. Pressing it fires `erroraction` on the chat.
   */
  errorAction?: MessageErrorAction;
  /** Stop was pressed while it came in. */
  stopped?: boolean;
  feedback?: MessageFeedback;
  /** The reply's reasoning. `done` is false while it's still thinking; `seconds` is how long it took. */
  thinking?: { text: string; seconds?: number; done?: boolean };
  tools?: ChatToolCall[];
  sources?: Source[];
  /** Follow-up questions offered under the reply. Only the newest message that has them shows them. */
  suggestions?: Suggestion[];
  question?: ChatQuestion & { answer?: QuestionAnswer };
  approval?: ChatApproval & { decision?: ApprovalDecisionDetail };
  plan?: ChatPlan & { decision?: PlanDecisionDetail };
  questions?: ChatQuestions & { answers?: QuestionAnswer[] };
  /** `unlocked` is true once its lock was lifted, so a saved chat doesn't lock again. */
  notice?: ChatNotice & { unlocked?: boolean };
  /** Status cards and lists of them, in the order they came. */
  cards?: (ChatStatusCard | ChatCardList)[];
};

/** What was sent: the composer's prompt. */
export type ChatPrompt = ComposerPrompt;

/** What `model` gets. `messages` ends with the newest message; `signal` aborts when Stop is pressed. */
export type ChatRequest = { messages: ChatMessage[]; prompt: ChatPrompt; signal: AbortSignal };

/**
 * Your model: given the conversation, it streams the reply. Return an async generator (or any
 * async iterable) of chunks, or a promise of the whole text.
 */
export type ChatModel = (
  request: ChatRequest,
) => AsyncIterable<ChatChunk> | AsyncGenerator<ChatChunk, unknown, ChatAnswer | undefined> | Promise<string> | string;

/** Where the conversation is: idle, a reply streaming in, or a card waiting on the person. */
export type ChatStatus = "idle" | "streaming" | "waiting";

/** The kind of card the conversation waits on. */
export type ChatCardKind = "question" | "approval" | "plan" | "questions";

/** The card the conversation waits on: which message holds it, and what kind it is. */
export type ChatWaiting = { index: number; kind: ChatCardKind };

/**
 * Why the conversation changed: a reply ended (finished, stopped or failed), a card it asked
 * started waiting, a card was answered, a reply was rated, a notice's lock was lifted, a status
 * card was updated, or it was cleared.
 */
export type ChatChangeReason = "reply" | "waiting" | "answer" | "feedback" | "unlock" | "card" | "clear";

/** Every word `<ai-chat>` shows or announces. Override any of them through `strings`. */
export type ChatStrings = {
  stopped: string;
  /** In a reply while it has nothing to show yet, before its first word, thought or tool call. */
  working: string;
  error: string;
  /** A reply that ended with nothing in it: no text, card or tool call. Shown as its error, with Retry. */
  empty: string;
  noModel: string;
  /** Under a reply that has shown no words for `slowAfter` seconds. */
  slow: string;
  /** The button beside `slow` that fires `slowaction` with `"model"`, for the app to offer another model. */
  slowModel: string;
  /** The button beside `slow` that stops the reply. */
  slowStop: string;
  starters: string;
  followUps: string;
  /** Over the message box while a message of yours is being edited. */
  editing: string;
  /** The button beside `editing` that puts the box back as it was. */
  editingCancel: string;
  /** The composer's placeholder while a question waits for an answer. */
  answerPlaceholder: string;
  /** The composer's placeholder while an approval waits for a decision. */
  approvalPlaceholder: string;
  /** The composer's placeholder while a plan waits for a decision. */
  planPlaceholder: string;
  /** While an approval waits, what an agent pressing Send would do, asked of the person first. Empty lets it. */
  approvalSendConfirm: (name: string) => string;
  /** While a plan waits, what an agent pressing Send would do, asked of the person first. Empty lets it. */
  planSendConfirm: string;
  /** Under the message box while a notice locks it, with the reset time when there is one. */
  locked: (resetsAt: Date | null) => string;
  /**
   * Words for the parts the chat makes, passed on to each one as its `strings`: the messages
   * (Copy, Retry…), thinking, tool calls, sources, questions and approvals. Leave one out and
   * that part keeps its own defaults. The composer and transcript have theirs through
   * `chat.composer.strings` and `chat.transcript.strings`.
   */
  message?: Partial<MessageStrings>;
  thinking?: Partial<ThinkingStrings>;
  toolCall?: Partial<ToolCallStrings>;
  sources?: Partial<SourcesStrings>;
  question?: Partial<QuestionStrings>;
  approval?: Partial<ApprovalStrings>;
  plan?: Partial<PlanStrings>;
  questions?: Partial<QuestionsStrings>;
  notice?: Partial<NoticeStrings>;
  card?: Partial<CardStrings>;
  cardList?: Partial<CardListStrings>;
};

/** Why a runner's conversation changed: the reasons `chatchange` reports, and the ones it doesn't. */
export type ChatRunnerReason = ChatChangeReason | "send" | "stream" | "replace" | "error";

/** What a runner tells its listeners with each change. `error` is what the model threw, with `"error"`. */
export type ChatRunnerChange = { reason: ChatRunnerReason; source: ChangeSource; error?: unknown };

/** A runner's state: the conversation, and where it is. */
export type ChatRunnerState = { messages: ChatMessage[]; status: ChatStatus };

/**
 * Runs a conversation with a model, without any DOM: it adds what's sent, streams the reply into
 * plain data, and pauses on a question, an approval or a plan until `answer()`. `createChatRunner()`
 * makes one; give it to `<ai-chat>` as `runner`, or drive your own view from `subscribe()`.
 */
export type ChatRunner = {
  /** The model it runs. */
  model: ChatModel | null;
  /** Tools chosen with Always allow, which aren't asked about again. */
  alwaysAllowed: string[];
  getState(): ChatRunnerState;
  /** Calls `listener` after every change, with the new state and why. Returns a function that stops it. */
  subscribe(listener: (state: ChatRunnerState, change: ChatRunnerChange) => void): () => void;
  /** Adds a message of yours and runs the model. Returns false while a reply comes in or a card waits. */
  send(prompt: ChatPrompt, options?: { source?: ChangeSource; model?: string }): boolean;
  /**
   * Answers the card in the message at `index`. While the model waits on it, the model carries on;
   * for a card from a saved chat, the model is asked again. Returns false when there's no card to answer.
   */
  answer(index: number, answer: ChatAnswer, options?: { source?: ChangeSource }): boolean;
  /** Stops the reply coming in. */
  stop(): void;
  /** Asks again for the reply at `index`, or the newest one. Returns false when there's nothing to retry. */
  retry(index?: number, options?: { source?: ChangeSource; model?: string }): boolean;
  /**
   * Sends your message at `index` again as `prompt`: it's replaced, everything after it goes, and
   * the model runs from there. A card waiting for an answer is dropped with the rest. `attachments`
   * are ones the message keeps, beside the prompt's files. Returns false while a reply comes in, or
   * when the message isn't yours.
   */
  edit(index: number, prompt: ChatPrompt, options?: { source?: ChangeSource; model?: string; attachments?: MessageAttachment[] }): boolean;
  /**
   * Replaces the conversation. With `"replace"` (the default) or `"clear"`, any reply coming in
   * stops; with `"feedback"`, `"unlock"` or `"card"` it carries on, since only a finished message changed.
   */
  setMessages(messages: ChatMessage[], options?: { reason?: "replace" | "clear" | "feedback" | "unlock" | "card"; source?: ChangeSource }): void;
};

/** A change the chat reports, typed by its value and reasons. */
export type ChatDetails<R extends string> = ChangeDetails<R>;
