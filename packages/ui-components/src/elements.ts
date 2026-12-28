/**
 * The props and events of every element, for typing them in JSX and templates. `react.ts`,
 * `vue.ts` and `svelte.ts` build on this map; use it directly for another framework.
 *
 * Props are what a framework can set: each element's writable properties, with the types their
 * setters take, and the attributes that have no property, by their attribute names. React 19,
 * Vue and Svelte set a property when the element has one, and an attribute otherwise.
 */
import type { DataColumn, DataRow, DataSelectable, DataSort, DataTableEvents, DataTableStrings, UcDataTableElement } from "./uc-data-table/uc-data-table.ts";
import type { SettingLink, SettingSection, SettingsEvents, SettingsStrings, SettingValues, UcSettingsElement } from "./uc-settings/uc-settings.ts";
import type { AmountFormat, DailyBar, DailyBarsStrings, UcDailyBarsElement } from "./uc-daily-bars/uc-daily-bars.ts";
import type { LimitBarStrings, LimitStatus, UcLimitBarElement } from "./uc-limit-bar/uc-limit-bar.ts";
import type { FormEvents, FormField, FormStrings, FormValues, UcFormElement } from "./uc-form/uc-form.ts";
import type { AiChatListElement, ChatListAction, ChatListEvents, ChatListStrings, ChatSummary } from "./ai-chat-list/ai-chat-list.ts";
import type {
  AiComposerElement,
  ComposerCommands,
  ComposerEvents,
  ComposerIcons,
  ComposerOption,
  ComposerQuote,
  ComposerReferences,
  ComposerStrings,
  DropTarget,
  SpeechRecognizer,
} from "./ai-composer/ai-composer.ts";
import type {
  AiMessageElement,
  Highlighter,
  MessageActionName,
  MessageAttachment,
  MessageErrorAction,
  MessageEvents,
  MessageFeedback,
  MessageIcons,
  MessageInsert,
  MessageQuote,
  MessageStrings,
} from "./ai-message/ai-message.ts";
import type { AiSourcesElement, Source, SourcesEvents, SourcesStrings } from "./ai-sources/ai-sources.ts";
import type { AiChatElement, ChatEvents, ChatMessage, ChatModel, ChatRunner, ChatStatus, ChatStrings } from "./ai-chat/ai-chat.ts";
import type { AiApprovalElement, ApprovalDecisionDetail, ApprovalEvents, ApprovalStrings } from "./ai-approval/ai-approval.ts";
import type { AiQuestionsElement, QuestionsEvents, QuestionsItem, QuestionsStrings } from "./ai-questions/ai-questions.ts";
import type { AiNoticeElement, NoticeAction, NoticeEvents, NoticeStrings, NoticeTone } from "./ai-notice/ai-notice.ts";
import type { AiCardElement, CardAction, CardEvents, CardFact, CardStrings, CardTone } from "./ai-card/ai-card.ts";
import type { AiArtifactElement, ArtifactEvents, ArtifactPage, ArtifactStrings } from "./ai-artifact/ai-artifact.ts";
import type { AiArtifactListElement, ArtifactListAction, ArtifactListEvents, ArtifactListPage, ArtifactListStrings } from "./ai-artifact-list/ai-artifact-list.ts";
import type { AiRemindersElement, ReminderLink, ReminderMessage, ReminderNotice, ReminderSection, ReminderSide, ReminderStrings, RemindersEvents } from "./ai-reminders/ai-reminders.ts";
import type { AiAppearanceElement, Appearance, AppearanceEvents, AppearanceStrings, AppearanceTheme, AppearanceValue } from "./ai-appearance/ai-appearance.ts";
import type { AiCardListElement, CardListEvents, CardListItem, CardListStrings } from "./ai-card-list/ai-card-list.ts";
import type { AiPlanElement, PlanAcceptOption, PlanDecisionDetail, PlanEvents, PlanStrings } from "./ai-plan/ai-plan.ts";
import type { AiQuestionElement, QuestionAnswer, QuestionEvents, QuestionInputMode, QuestionOption, QuestionStrings } from "./ai-question/ai-question.ts";
import type { AiSuggestionsElement, Suggestion, SuggestionsEvents, SuggestionsStrings } from "./ai-suggestions/ai-suggestions.ts";
import type { AiThinkingElement, ThinkingEvents, ThinkingStatus, ThinkingStrings } from "./ai-thinking/ai-thinking.ts";
import type { AiToolCallElement, ToolCallEvents, ToolCallStatus, ToolCallStrings } from "./ai-tool-call/ai-tool-call.ts";
import type { AiTranscriptElement, TranscriptEvents, TranscriptStrings } from "./ai-transcript/ai-transcript.ts";
import type { MarketPriceElement, PriceStrings } from "./market-price/market-price.ts";
import type { MarketSparklineElement, SparklineStrings } from "./market-sparkline/market-sparkline.ts";
import type { MarketRangeElement, RangeStrings } from "./market-range/market-range.ts";
import type { Holding, HoldingAction, HoldingSort, HoldingsEvents, HoldingsStrings, MarketHoldingsElement } from "./market-holdings/market-holdings.ts";
import type { MarketOrderElement, OrderDraft, OrderEvents, OrderStrings } from "./market-order/market-order.ts";

/** A number written as an attribute, which frameworks may pass as a string. */
type NumberAttribute = number | `${number}`;

export interface AiComposerProps {
  // Properties
  modes?: ComposerOption[];
  models?: ComposerOption[];
  thinkingLevels?: ComposerOption[];
  commands?: ComposerCommands;
  references?: ComposerReferences;
  strings?: Partial<ComposerStrings>;
  icons?: Partial<ComposerIcons>;
  speechRecognizer?: SpeechRecognizer;
  value?: string;
  mode?: string;
  model?: string;
  thinking?: string;
  /** Whether ArrowUp brings back earlier prompts. The prompts are `api.getHistory()` and `api.setHistory()`. */
  history?: boolean;
  attachments?: boolean;
  voice?: boolean | "hide";
  pasteAsFile?: boolean | number;
  maxFiles?: NumberAttribute;
  maxSize?: NumberAttribute;
  /** Where files can be dropped: the box, the whole page, or a CSS selector for an area around the box. */
  dropTarget?: DropTarget;
  voiceLang?: string;
  submitOn?: "enter" | "mod-enter";
  maxLength?: NumberAttribute;
  /** The choice each control starts on. `mode`, `model` and `thinking` change it at any time. */
  defaultMode?: string;
  defaultModel?: string;
  defaultThinking?: string;
  /** A search field in the Model menu: `"auto"` (the default) past 10 models, true always, false never. */
  modelSearch?: boolean | "auto" | "true" | "false" | "";
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
  /** How quotes are added: cards above the text, or `> ` lines in it. */
  quoteStyle?: "card" | "markdown";
  quotes?: ComposerQuote[];
  busy?: boolean;
  disabled?: boolean;
  // Attributes
  accept?: string;
  "max-files"?: NumberAttribute;
  "max-size"?: NumberAttribute;
  "voice-lang"?: string;
  "default-mode"?: string;
  "default-model"?: string;
  "default-thinking"?: string;
  "model-search"?: boolean | "auto" | "true" | "false" | "";
  label?: string;
  placeholder?: string;
  hint?: string;
  "submit-on"?: "enter" | "mod-enter";
  rows?: NumberAttribute;
  "max-length"?: NumberAttribute;
  persist?: string;
}

export interface AiMessageProps {
  from?: "assistant" | "user";
  format?: "markdown" | "text";
  text?: string;
  streaming?: boolean;
  /** A list, or the attribute's space-separated words, like `"copy retry feedback"`. */
  actions?: MessageActionName[] | string;
  error?: string | null;
  /** A button beside the error, like `{ value: "connect", label: "Connect AI" }`. */
  errorAction?: MessageErrorAction | null;
  feedback?: MessageFeedback | null;
  versions?: NumberAttribute;
  version?: NumberAttribute;
  /** When it was sent: a `Date`, an ISO time, or milliseconds. */
  time?: Date | string | number | null;
  /** The model that wrote it, like "Sonnet 5.5". */
  model?: string | null;
  attachments?: MessageAttachment[];
  strings?: Partial<MessageStrings>;
  highlighter?: Highlighter | null;
  /** Starts code too wide for its box wrapped, instead of scrolling. */
  wrapCode?: boolean;
  icons?: Partial<MessageIcons>;
  quotes?: MessageQuote[];
  /** Elements shown between the words, like a tool call where the model ran it. */
  inserts?: MessageInsert[];
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiTranscriptProps {
  strings?: Partial<TranscriptStrings>;
  /** Selecting words in a message offers a Quote button. */
  quotable?: boolean;
  // Attributes
  /** "none" stops reading finished replies out. */
  announce?: "none";
  /** The id of the `<ai-composer>` that Quote adds to. */
  for?: string;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiThinkingProps {
  status?: ThinkingStatus;
  /** The status it starts with, read once. `status` changes it at any time. */
  defaultStatus?: ThinkingStatus;
  label?: string;
  duration?: NumberAttribute | null;
  timer?: boolean;
  reasoning?: string;
  strings?: Partial<ThinkingStrings>;
  /** Whether the reasoning is open. */
  open?: boolean;
  /** Whether the reasoning starts open, read once. */
  defaultOpen?: boolean;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiToolCallProps {
  name?: string;
  label?: string;
  summary?: string;
  status?: ToolCallStatus;
  input?: unknown;
  output?: unknown;
  error?: string;
  strings?: Partial<ToolCallStrings>;
  /** The status it starts with, read once. `status` changes it at any time. */
  defaultStatus?: ToolCallStatus;
  /** Whether the input and result are showing. */
  open?: boolean;
  /** Whether they start showing, read once. */
  defaultOpen?: boolean;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiSourcesProps {
  sources?: Source[];
  max?: NumberAttribute | null;
  strings?: Partial<SourcesStrings>;
  /** Whether the sources past `max` are showing. */
  expanded?: boolean;
  /** Whether they start showing, read once. */
  defaultExpanded?: boolean;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiSuggestionsProps {
  suggestions?: Suggestion[];
  for?: string;
  action?: "send" | "fill";
  layout?: "chips" | "list";
  disabled?: boolean;
  strings?: Partial<SuggestionsStrings>;
  label?: string;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiQuestionProps {
  options?: QuestionOption[];
  question?: string;
  multiple?: boolean;
  other?: boolean;
  max?: NumberAttribute | null;
  skippable?: boolean;
  placeholder?: string;
  label?: string;
  inputMode?: QuestionInputMode | "";
  "input-mode"?: QuestionInputMode | "";
  disabled?: boolean;
  strings?: Partial<QuestionStrings>;
  value?: string | string[] | null;
  otherText?: string;
  answer?: QuestionAnswer | null;
  /** The answer it starts with, read once. `answer` shows a saved one at any time. */
  defaultAnswer?: QuestionAnswer | null;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiApprovalProps {
  name?: string;
  label?: string;
  description?: string;
  always?: boolean;
  reason?: boolean;
  disabled?: boolean;
  input?: unknown;
  reasonText?: string;
  decision?: ApprovalDecisionDetail | null;
  /** The decision it starts with, read once. `decision` shows a saved one at any time. */
  defaultDecision?: ApprovalDecisionDetail | null;
  strings?: Partial<ApprovalStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiQuestionsProps {
  label?: string;
  disabled?: boolean;
  questions?: QuestionsItem[] | null;
  index?: number;
  answers?: QuestionAnswer[] | null;
  /** The answers it starts with, read once. `answers` shows saved ones at any time. */
  defaultAnswers?: QuestionAnswer[] | null;
  strings?: Partial<QuestionsStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiPlanProps {
  heading?: string;
  summary?: string;
  href?: string;
  open?: boolean;
  disabled?: boolean;
  plan?: string;
  accepts?: PlanAcceptOption[];
  feedbackText?: string;
  decision?: PlanDecisionDetail | null;
  /** The decision it starts with, read once. `decision` shows a saved one at any time. */
  defaultDecision?: PlanDecisionDetail | null;
  /** Whether the plan starts open, read once. */
  defaultOpen?: boolean;
  strings?: Partial<PlanStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiCardProps {
  heading?: string;
  status?: string;
  tone?: CardTone;
  text?: string;
  facts?: CardFact[];
  actions?: CardAction[];
  details?: string;
  compact?: boolean;
  strings?: Partial<CardStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiAppearanceProps {
  value?: AppearanceValue;
  appearance?: Appearance | null;
  themes?: readonly AppearanceTheme[];
  strings?: Partial<AppearanceStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiCardListProps {
  heading?: string;
  items?: CardListItem[];
  strings?: Partial<CardListStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiRemindersProps {
  sections?: ReminderSection[];
  needsYou?: number | string;
  loading?: boolean;
  setup?: ReminderMessage | null;
  empty?: ReminderMessage | null;
  notice?: ReminderNotice | null;
  footer?: ReminderLink | null;
  askable?: boolean;
  side?: ReminderSide;
  strings?: Partial<ReminderStrings>;
  open?: boolean;
  defaultOpen?: boolean;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiArtifactProps {
  page?: ArtifactPage | null;
  loading?: boolean;
  error?: string;
  /** A CSS length in `px`, `rem` or `em`. */
  coverBelow?: string;
  strings?: Partial<ArtifactStrings>;
  open?: boolean;
  defaultOpen?: boolean;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiArtifactListProps {
  pages?: ArtifactListPage[];
  selected?: string | null;
  /** A list, or the attribute's space-separated words, like `"rename delete"`. */
  actions?: ArtifactListAction[] | string;
  formatTime?: (time: Date, page: ArtifactListPage) => string;
  strings?: Partial<ArtifactListStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiNoticeProps {
  heading?: string;
  tone?: NoticeTone;
  /** An ISO time, as the attribute takes it, or a Date. */
  resetsAt?: Date | string | null;
  dismissible?: boolean;
  text?: string;
  actions?: NoticeAction[];
  /** Whether it shows. Dismiss closes it. */
  open?: boolean;
  /** Whether it starts shown, read once. */
  defaultOpen?: boolean;
  strings?: Partial<NoticeStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiChatProps {
  model?: ChatModel | null;
  /** Runs the conversation, from `createChatRunner()`. Null drives it from your own state. */
  runner?: ChatRunner | null;
  messages?: ChatMessage[];
  /** The conversation it starts with, read once. */
  defaultMessages?: ChatMessage[];
  /** Where the conversation is, when you drive it without a runner. */
  status?: ChatStatus;
  suggestions?: Suggestion[];
  alwaysAllowed?: string[];
  /** The actions each reply offers, as words, like "copy retry feedback". */
  actions?: string | string[];
  strings?: Partial<ChatStrings>;
  /** The message box floats over the conversation, which scrolls on under it. */
  floating?: boolean;
  /** Starts wide code in replies wrapped, instead of scrolling. */
  wrapCode?: boolean;
  /** Where files can be dropped, when the message box takes attachments: the box, the whole chat, or the whole page. */
  dropTarget?: "box" | "chat" | "page";
  /** Seconds a reply can show no words before the chat says it's slow. Defaults to 20; 0 turns it off. */
  slowAfter?: number;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface AiChatListProps {
  chats?: ChatSummary[];
  selected?: string | null;
  /** A list, or the attribute's space-separated words, like `"rename export delete"`. */
  actions?: ChatListAction[] | string;
  href?: (chat: ChatSummary) => string;
  strings?: Partial<ChatListStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface UcDataTableProps {
  columns?: DataColumn<any>[];
  rows?: DataRow[];
  rowKey?: string;
  caption?: string;
  locale?: string;
  currency?: string;
  searchable?: boolean;
  search?: string;
  /** The search it starts with, read once. */
  defaultSearch?: string;
  pageSize?: NumberAttribute;
  page?: NumberAttribute;
  /** The page it starts on, read once. */
  defaultPage?: NumberAttribute;
  selectable?: DataSelectable | string;
  selected?: string[];
  /** The rows selected at first, read once. */
  defaultSelected?: string[];
  /** An object, or the attribute's words, like `"name descending"`. */
  sort?: DataSort | string;
  /** The sort it starts with, read once. */
  defaultSort?: DataSort | string;
  strings?: Partial<DataTableStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

/** A number, or numeric text as an attribute gives it. */
type NumericProp = number | string | null;


export interface MarketPriceProps {
  symbol?: string;
  name?: string;
  price?: NumericProp;
  previousClose?: NumericProp;
  strings?: Partial<PriceStrings>;
  /** An ISO 4217 code, `INR` by default. Empty for plain numbers, like an index's points. */
  currency?: string;
  /** How numbers are written, `en-IN` by default, which groups in lakhs and crores. */
  locale?: string;
  /** Digits after the decimal point, 2 by default. */
  decimals?: NumberAttribute;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface UcSettingsProps {
  sections?: SettingSection[];
  /** Every setting's value, by `id`. A new object loads it without `settingchange`. */
  values?: SettingValues;
  links?: SettingLink[];
  noButton?: boolean;
  /** Keys that open it, like `mod+,`. */
  shortcut?: string;
  strings?: Partial<SettingsStrings>;
  open?: boolean;
  defaultOpen?: boolean;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface UcDailyBarsProps {
  days?: DailyBar[];
  label?: string;
  /** How a value is written: `Intl.NumberFormat` options, or a function. */
  format?: AmountFormat;
  locale?: string;
  /** A value drawn as a dashed line. */
  reference?: number | string | null;
  /** What the line means. */
  referenceLabel?: string;
  strings?: Partial<DailyBarsStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface UcLimitBarProps {
  value?: number | string | null;
  max?: number | string | null;
  /** Where an even pace would be today. */
  mark?: number | string | null;
  markLabel?: string;
  label?: string;
  noHeader?: boolean;
  status?: LimitStatus | (string & {});
  words?: string;
  detail?: string;
  /** How an amount is written: `Intl.NumberFormat` options, or a function. */
  format?: AmountFormat;
  locale?: string;
  strings?: Partial<LimitBarStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface UcFormProps {
  fields?: FormField[];
  /** Controls every field's value: set it again on each `valuechange`. */
  value?: FormValues;
  /** The values it starts with, and goes back to on Reset. Setting a new one loads it. */
  defaultValue?: FormValues;
  label?: string;
  resettable?: boolean;
  cancelable?: boolean;
  disabled?: boolean;
  busy?: boolean;
  strings?: Partial<FormStrings>;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface MarketSparklineProps {
  /** A list of prices, or the attribute's text, like `"10, 12.5, 11"`. */
  values?: number[] | string;
  previousClose?: NumericProp;
  label?: string;
  strings?: Partial<SparklineStrings>;
  /** An ISO 4217 code, `INR` by default. Empty for plain numbers, like an index's points. */
  currency?: string;
  /** How numbers are written, `en-IN` by default, which groups in lakhs and crores. */
  locale?: string;
  /** Digits after the decimal point, 2 by default. */
  decimals?: NumberAttribute;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface MarketRangeProps {
  low?: NumericProp;
  high?: NumericProp;
  value?: NumericProp;
  label?: string;
  strings?: Partial<RangeStrings>;
  /** An ISO 4217 code, `INR` by default. Empty for plain numbers, like an index's points. */
  currency?: string;
  /** How numbers are written, `en-IN` by default, which groups in lakhs and crores. */
  locale?: string;
  /** Digits after the decimal point, 2 by default. */
  decimals?: NumberAttribute;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface MarketHoldingsProps {
  holdings?: Holding[];
  actions?: HoldingAction[];
  caption?: string;
  /** An object, or the attribute's words, like `"pnl descending"`. */
  sort?: HoldingSort | string;
  /** The sort it starts with, read once. */
  defaultSort?: HoldingSort | string;
  strings?: Partial<HoldingsStrings>;
  /** An ISO 4217 code, `INR` by default. Empty for plain numbers, like an index's points. */
  currency?: string;
  /** How numbers are written, `en-IN` by default, which groups in lakhs and crores. */
  locale?: string;
  /** Digits after the decimal point, 2 by default. */
  decimals?: NumberAttribute;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

export interface MarketOrderProps {
  symbol?: string;
  lastPrice?: NumericProp;
  lotSize?: NumberAttribute;
  tickSize?: NumberAttribute;
  maxQuantity?: NumberAttribute | null;
  disabled?: boolean;
  value?: Partial<OrderDraft>;
  /** The draft it starts with, read once. */
  defaultValue?: Partial<OrderDraft>;
  strings?: Partial<Omit<OrderStrings, "errors">> & { errors?: Partial<OrderStrings["errors"]> };
  /** An ISO 4217 code, `INR` by default. Empty for plain numbers, like an index's points. */
  currency?: string;
  /** How numbers are written, `en-IN` by default, which groups in lakhs and crores. */
  locale?: string;
  /** Digits after the decimal point, 2 by default. */
  decimals?: NumberAttribute;
  /** ui-sdk's own: logs the primitive's state and changes to the console. */
  debug?: boolean;
}

/** Each tag's element class, props and events. */
export interface CustomElements {
  "ai-composer": { element: AiComposerElement; props: AiComposerProps; events: ComposerEvents };
  "ai-message": { element: AiMessageElement; props: AiMessageProps; events: MessageEvents };
  "ai-transcript": { element: AiTranscriptElement; props: AiTranscriptProps; events: TranscriptEvents };
  "ai-thinking": { element: AiThinkingElement; props: AiThinkingProps; events: ThinkingEvents };
  "ai-tool-call": { element: AiToolCallElement; props: AiToolCallProps; events: ToolCallEvents };
  "ai-sources": { element: AiSourcesElement; props: AiSourcesProps; events: SourcesEvents };
  "ai-suggestions": { element: AiSuggestionsElement; props: AiSuggestionsProps; events: SuggestionsEvents };
  "ai-question": { element: AiQuestionElement; props: AiQuestionProps; events: QuestionEvents };
  "ai-questions": { element: AiQuestionsElement; props: AiQuestionsProps; events: QuestionsEvents };
  "ai-approval": { element: AiApprovalElement; props: AiApprovalProps; events: ApprovalEvents };
  "ai-plan": { element: AiPlanElement; props: AiPlanProps; events: PlanEvents };
  "ai-notice": { element: AiNoticeElement; props: AiNoticeProps; events: NoticeEvents };
  "ai-card": { element: AiCardElement; props: AiCardProps; events: CardEvents };
  "ai-card-list": { element: AiCardListElement; props: AiCardListProps; events: CardListEvents };
  "ai-reminders": { element: AiRemindersElement; props: AiRemindersProps; events: RemindersEvents };
  "ai-artifact": { element: AiArtifactElement; props: AiArtifactProps; events: ArtifactEvents };
  "ai-artifact-list": { element: AiArtifactListElement; props: AiArtifactListProps; events: ArtifactListEvents };
  "ai-appearance": { element: AiAppearanceElement; props: AiAppearanceProps; events: AppearanceEvents };
  "ai-chat": { element: AiChatElement; props: AiChatProps; events: ChatEvents };
  "ai-chat-list": { element: AiChatListElement; props: AiChatListProps; events: ChatListEvents };
  "uc-data-table": { element: UcDataTableElement; props: UcDataTableProps; events: DataTableEvents };
  "uc-settings": { element: UcSettingsElement; props: UcSettingsProps; events: SettingsEvents };
  "uc-daily-bars": { element: UcDailyBarsElement; props: UcDailyBarsProps; events: {} };
  "uc-limit-bar": { element: UcLimitBarElement; props: UcLimitBarProps; events: {} };
  "uc-form": { element: UcFormElement; props: UcFormProps; events: FormEvents };
  "market-price": { element: MarketPriceElement; props: MarketPriceProps; events: {} };
  "market-sparkline": { element: MarketSparklineElement; props: MarketSparklineProps; events: {} };
  "market-range": { element: MarketRangeElement; props: MarketRangeProps; events: {} };
  "market-holdings": { element: MarketHoldingsElement; props: MarketHoldingsProps; events: HoldingsEvents };
  "market-order": { element: MarketOrderElement; props: MarketOrderProps; events: OrderEvents };
}

export type CustomElementTag = keyof CustomElements;
