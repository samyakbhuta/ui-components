import "../../styles/base.css";
import "./docs.css";
// The page's own controls are ui-sdk parts too, so keyboards, screen readers and agents use them
// the way they use the components.
import "@ui-sdk/web/button";
import "@ui-sdk/web/checkbox";
import "@ui-sdk/web/toggle";
import "@samyakbhuta/ui-components/ai-message";
import "@samyakbhuta/ui-components/ai-thinking";
import "@samyakbhuta/ui-components/ai-tool-call";
import "@samyakbhuta/ui-components/ai-sources";
import "@samyakbhuta/ui-components/ai-suggestions";
import "@samyakbhuta/ui-components/ai-question";
import "@samyakbhuta/ui-components/ai-questions";
import "@samyakbhuta/ui-components/ai-approval";
import "@samyakbhuta/ui-components/ai-plan";
import "@samyakbhuta/ui-components/ai-notice";
import type { NoticeAction } from "@samyakbhuta/ui-components/ai-notice";
import "@samyakbhuta/ui-components/ai-card";
import "@samyakbhuta/ui-components/ai-card-list";
import type { CardAction, CardTone } from "@samyakbhuta/ui-components/ai-card";
import type { CardListItem } from "@samyakbhuta/ui-components/ai-card-list";
import "@samyakbhuta/ui-components/ai-reminders";
import type { ReminderItem, ReminderSection } from "@samyakbhuta/ui-components/ai-reminders";
import "@samyakbhuta/ui-components/ai-artifact";
import "@samyakbhuta/ui-components/ai-artifact-list";
import "@samyakbhuta/ui-components/ai-chat";
import { describeAttachments } from "../../attachment-demo.ts";
import type { ChatModel } from "@samyakbhuta/ui-components/ai-chat";
import "@samyakbhuta/ui-components/ai-transcript";
import { connectChats, createChatStore } from "@samyakbhuta/ui-components/ai-chat-list";
import "@samyakbhuta/ui-components/uc-data-table";
import type { DataColumn, UcDataTableElement } from "@samyakbhuta/ui-components/uc-data-table";
import "@samyakbhuta/ui-components/uc-form";
import type { FormField, UcFormElement } from "@samyakbhuta/ui-components/uc-form";
import "@samyakbhuta/ui-components/uc-settings";
import type { SettingSection } from "@samyakbhuta/ui-components/uc-settings";
import "@samyakbhuta/ui-components/uc-daily-bars";
import type { DailyBar } from "@samyakbhuta/ui-components/uc-daily-bars";
import "@samyakbhuta/ui-components/uc-limit-bar";
import { highlight } from "@samyakbhuta/ui-components/highlight";
import { addCopyButtons } from "../copy-code.ts";
import { mountPlayground } from "./playground.ts";
import "@samyakbhuta/ui-components/ai-appearance";
import { setUpThemePicker, siteAppearance, themePickerMarkup } from "../../theme-picker.ts";
import {
  type AiComposerElement,
  type ComposerOption,
  defaultModels,
  defaultModes,
  defaultThinkingLevels,
} from "@samyakbhuta/ui-components/ai-composer";

/** The headings the examples are listed under, in the order the page shows them. */
const GROUPS = ["Start here", "Message box", "Replies", "Asking the person", "Whole chats", "App settings", "Data and forms"] as const;

type Demo = {
  id: string;
  /** Which heading of the page's list it goes under. */
  group: (typeof GROUPS)[number];
  title: string;
  intro: string;
  html: string;
  script?: string;
  setup?: (root: HTMLElement) => void;
  /** The example shows its own code. */
  noCode?: boolean;
};

const sampleReply = `Here's what a reply can hold:

- **Bold**, *italic*, \`inline code\` and [links](https://developer.mozilla.org/docs/Web/API/Web_components)
- Nested lists
  1. like this
  2. and this

| Part | Element |
|---|:-:|
| Input | \`<ai-composer>\` |
| Messages | \`<ai-message>\` |

\`\`\`html
<ai-message>**Markdown** goes here</ai-message>
\`\`\`

> HTML in a reply shows as text: <img src=x onerror=alert(1)> stays harmless.`;

/** Streams text into a message a few characters at a time. */
function stream(message: HTMLElementTagNameMap["ai-message"], text: string, signal?: AbortSignal) {
  message.text = "";
  message.streaming = true;
  let index = 0;
  const timer = setInterval(() => {
    if (signal?.aborted || index >= text.length) {
      clearInterval(timer);
      message.done();
      return;
    }
    message.appendText(text.slice(index, index + 5));
    index += 5;
  }, 16);
}

const files = ["README.md", "package.json", "src/main.ts", "packages/ui-components/src/ai-composer/ai-composer.ts"];

/** Logs each composer event under the demo, so people can see what their code would receive. */
function logEvents(root: HTMLElement) {
  const log = root.querySelector<HTMLElement>(".event-log")!;
  const types = [
    "promptsubmit",
    "promptstop",
    "modechange",
    "modelchange",
    "thinkingchange",
    "fileschange",
    "filereject",
    "voicestart",
    "voiceend",
    "voiceerror",
    "chatselect",
    "chatnew",
    "chatrename",
    "chatexport",
    "chatdelete",
    "suggestionselect",
    "messagefeedback",
    "messageversion",
    "erroraction",
    "attachmentopen",
    "answerchange",
    "answerschange",
    "decisionchange",
    "openchange",
    "statuschange",
    "noticeaction",
    "noticeexpire",
    "cardaction",
    "cardopen",
    "reminderaction",
    "reminderask",
    "pageshare",
    "pageunshare",
    "pagerestore",
    "pageversion",
    "pageretry",
    "pageselect",
    "settingchange",
    "settingaction",
    "sectionchange",
    "appearancechange",
    "collapsedchange",
    "messagequote",
    "quoteschange",
    "quoteopen",
    "chatchange",
    "chaterror",
    "sortchange",
    "searchchange",
    "pagechange",
    "selectedchange",
    "valuechange",
    "formsubmit",
    "formcancel",
  ];
  for (const type of types) {
    // Capture, since ui-sdk change events like `decisionchange` don't bubble.
    root.addEventListener(type, (event) => {
      // Only the components' own: a ui-sdk Tooltip's `openchange` shares its name with a notice's.
      const tag = (event.target as Element).localName;
      if (!/^(?:ai|uc)-/.test(tag)) return;
      // <ai-composer> fires a valuechange of its own as you type; only the form's is logged.
      if (type === "valuechange" && !tag.startsWith("uc-")) return;
      const detail = (event as CustomEvent).detail;
      // A whole conversation is too long to show; its size says enough.
      if (type === "chatchange") return void (log.textContent = `chatchange {"value": ${detail.value.length} messages}`);
      const shown = JSON.stringify(detail, (key, value) =>
        value instanceof File ? `File(${value.name})` : value instanceof HTMLElement ? `<${value.localName}>` : key === "value" && Array.isArray(value) && value[0]?.file ? value.map((entry: { file: File; reasons: string[] }) => `${entry.file.name}: ${entry.reasons}`) : value,
      );
      log.textContent = `${type} ${shown ?? ""}`;
    }, true);
  }
}

/**
 * A demo's "Reset demo" button, shown once something in it has been answered or decided.
 * `reset` puts the demo back and returns where focus should go, since the button then hides.
 */
function resetDemo(root: HTMLElement, settled: string, events: string[], reset: () => HTMLElement | null) {
  const button = root.querySelector<HTMLButtonElement>(".reset-demo")!;
  const sync = () => (button.hidden = !root.querySelector(settled));
  // The events come before the element shows it's settled, so check once it has.
  // Capture, since ui-sdk change events like `decisionchange` don't bubble.
  for (const type of events) root.addEventListener(type, () => queueMicrotask(sync), true);
  button.closest("ui-button")!.addEventListener("action", () => {
    const next = reset();
    sync();
    next?.focus();
  });
  sync();
}

/** This month's days up to today, with sample costs in dollars. */
function sampleDays(): DailyBar[] {
  const cents = [3, 0, 5, 8, 2, 0, 0, 6, 4, 9, 12, 3, 0, 2, 7, 5, 4, 18, 6, 0, 1, 8, 5, 3, 2, 0, 6, 14];
  const messages = [6, 2, 8, 11, 5, 0, 1, 9, 7, 10, 14, 6, 2, 4, 9, 8, 7, 17, 8, 1, 3, 10, 8, 6, 5, 2, 9, 15];
  return cents.map((cost, index) => ({
    day: `2026-12-${String(index + 1).padStart(2, "0")}`,
    value: cost / 100,
    note: messages[index] === 1 ? "1 message" : `${messages[index]} messages`,
  }));
}

const dollars: Intl.NumberFormatOptions = { style: "currency", currency: "USD" };

/** An app's settings, for the settings dialog's demo. */
function settingSections(picker: HTMLElement): SettingSection[] {
  const limit = document.createElement("uc-limit-bar");
  Object.assign(limit, { label: "December so far", value: 1.42, max: 2, mark: 1.81, format: dollars, words: "On pace for about $1.57, within your $2.00", detail: "$0.58 left, about $0.19 a day for the last 3 days." });
  const daily = document.createElement("uc-daily-bars");
  Object.assign(daily, { label: "Cost each day", days: sampleDays(), format: dollars, reference: 2 / 31, referenceLabel: "$0.06 a day fits $2.00", strings: { valueHeading: "Cost", noteHeading: "Messages" } });
  return [
    {
      id: "general",
      label: "General",
      icon: "general",
      items: [
        { id: "language", label: "Language", type: "select", description: "For menus, buttons and messages.", options: ["English", "Hindi", "Gujarati"], keywords: ["locale", "translation"] },
        { id: "start", label: "When the app opens", type: "select", options: [{ value: "new", label: "Start a new chat" }, { value: "last", label: "Open the last chat" }], keywords: ["startup", "launch"] },
        { id: "enter", label: "Send with Enter", type: "switch", description: "Shift+Enter adds a new line.", keywords: ["keyboard", "return"] },
      ],
    },
    {
      id: "usage",
      label: "Usage",
      icon: "usage",
      items: [
        { id: "limit", label: "Monthly limit", keywords: ["quota", "spend"], content: limit, layout: "bare" },
        { id: "daily", label: "Cost each day", keywords: ["spend", "money", "bill"], content: daily, layout: "bare" },
      ],
    },
    {
      id: "appearance",
      label: "Appearance",
      icon: "appearance",
      separated: true,
      items: [{ id: "theme", label: "Theme", keywords: ["dark mode", "light mode", "colour", "color", "look"], content: picker, layout: "bare" }],
    },
    {
      id: "notifications",
      label: "Notifications",
      icon: "notifications",
      items: [
        { id: "reminders", label: "Reminders", type: "switch", description: "When something you asked for is due.", group: "On this device" },
        { id: "sound", label: "Play a sound", type: "switch", group: "On this device", keywords: ["mute", "volume"] },
        { id: "digest", label: "Summary of your chats", type: "select", options: [{ value: "off", label: "Never" }, { value: "daily", label: "Every day" }, { value: "weekly", label: "Every week" }], group: "Email", keywords: ["digest", "newsletter"] },
      ],
    },
    {
      id: "guests",
      label: "Guests",
      icon: "people",
      items: [
        { id: "guests", label: "Let guests set reminders", type: "switch", description: "Only for people you invite.", keywords: ["people", "family", "sharing"] },
        { id: "invite", label: "Invite a guest", type: "button", action: "Copy link", keywords: ["people", "share"] },
      ],
    },
    {
      id: "model",
      label: "Model",
      icon: "model",
      items: [
        { id: "model", label: "Model for new chats", type: "select", options: [{ value: "fast", label: "Fast" }, { value: "balanced", label: "Balanced" }, { value: "deep", label: "Deep" }], keywords: ["AI", "default"] },
        { id: "thinking", label: "Show thinking", type: "switch", description: "The steps behind a reply, folded above it.", keywords: ["reasoning"] },
      ],
    },
    {
      id: "privacy",
      label: "Privacy",
      icon: "privacy",
      items: [
        { id: "history", label: "Save chats on this device", type: "switch", keywords: ["storage"] },
        { id: "improve", label: "Help improve the app", type: "switch", description: "Sends crash reports, never your chats.", keywords: ["telemetry", "analytics"] },
        { id: "export", label: "Export your chats", type: "button", action: "Export", keywords: ["download", "backup"] },
        { id: "delete", label: "Delete all chats", type: "button", action: "Delete…", destructive: true, confirm: "Deletes every saved chat", description: "This can't be undone.", keywords: ["clear", "erase"] },
      ],
    },
    {
      id: "about",
      label: "About",
      icon: "about",
      separated: true,
      items: [
        { id: "version", label: "Version", type: "text" },
        { id: "source", label: "Source code", type: "link", action: "GitHub", href: "https://github.com/samyakbhuta/ui-components", newTab: true },
      ],
    },
  ];
}

/** Pages an AI could have made, for the panel's demo. */
const tipPage = (heading: string, tip: number) => `<!doctype html>
<meta name="viewport" content="width=device-width">
<style>
  body { margin: 0; padding: 1.5rem; font: 1rem/1.5 system-ui, sans-serif; }
  h1 { margin: 0 0 1rem; font-size: 1.375rem; }
  label { display: block; max-width: 16rem; margin-bottom: 0.75rem; }
  input { display: block; box-sizing: border-box; width: 100%; padding: 0.5rem; border: 1px solid #767676; border-radius: 0.375rem; font: inherit; }
  output { display: block; font-size: 1.25rem; font-weight: 600; }
</style>
<h1>${heading}</h1>
<label>Bill <input id="bill" type="number" min="0" value="1200"></label>
<label>Tip, percent <input id="tip" type="number" min="0" value="${tip}"></label>
<label>People <input id="people" type="number" min="1" value="4"></label>
<output id="each"></output>
<script>
  const value = (id) => Number(document.getElementById(id).value) || 0;
  const work = () => {
    const each = (value("bill") * (1 + value("tip") / 100)) / Math.max(1, value("people"));
    document.getElementById("each").textContent = "Each pays ₹" + each.toFixed(2);
  };
  addEventListener("input", work);
  work();
</script>`;

const packingPage = `<!doctype html>
<meta name="viewport" content="width=device-width">
<h1>Packing list for Goa</h1>
<p><label><input type="checkbox"> Sunscreen</label></p>
<p><label><input type="checkbox"> Swimwear</label></p>
<p><label><input type="checkbox"> Phone charger</label></p>`;

/** The questions of the gift demos: someone to buy for, what they like, and a budget. */
const giftQuestions = [
  { question: "Who is it for?", options: ["A friend", "A parent", "A child"], other: true },
  { question: "What do they enjoy?", options: ["Books", "Cooking", "Games", "Gardening"], multiple: true, max: 2 },
  { question: "What's your budget?", options: ["Under £20", "£20 to £50", "Over £50"], skippable: true },
];

/** A reminder's buttons for each state, as the card demo and the chat demo change them. */
const reminderStates: Record<string, { status: string; tone: CardTone; actions: CardAction[] }> = {
  on: {
    status: "On",
    tone: "good",
    actions: [
      { value: "pause", label: "Pause" },
      { value: "stop", label: "Stop", confirm: "Stops this reminder" },
      { value: "change", label: "Change" },
    ],
  },
  paused: {
    status: "Paused",
    tone: "paused",
    actions: [
      { value: "resume", label: "Resume", primary: true },
      { value: "stop", label: "Stop", confirm: "Stops this reminder" },
    ],
  },
  stopped: {
    status: "Stopped",
    tone: "warning",
    actions: [
      { value: "restart", label: "Start it again", primary: true },
      { value: "delete", label: "Delete", confirm: "Deletes this reminder" },
    ],
  },
};

/** What a press moves a reminder to. */
const nextReminderState: Record<string, string> = { pause: "paused", resume: "on", restart: "on", stop: "stopped" };

const sampleReminders: CardListItem[] = [
  { value: "water", title: "Water the plants", text: "Next: today, 6:00 PM", status: "On", tone: "good" },
  { value: "pomodoro", title: "Do Pomodoro", text: "Every 25 min · next 5:44 PM", status: "On", tone: "good" },
  { value: "news", title: "Morning news", text: "Tomorrow, 12:00 PM", status: "Paused", tone: "paused" },
];

/** The usage limit's ways round it, as the docs and the chat demo offer them. */
const limitActions: NoticeAction[] = [
  { value: "upgrade", label: "Upgrade plan", href: "#notice", primary: true },
  { value: "smaller-model", label: "Switch to a smaller model" },
  { value: "extra", label: "Use extra credits" },
  { value: "notify", label: "Notify me" },
];

/** What a press on "Notify me" turns the button into. */
const notified = (actions: NoticeAction[]) =>
  actions.map((action) => (action.value === "notify" ? { ...action, label: "We'll remind you", disabled: true } : action));

/** A router-sized list of made-up models, for the Model search example. */
const manyModels: ComposerOption[] = ["Nova", "Atlas", "Orbit", "Quill", "Ember", "Tide", "Fern", "Basalt"].flatMap((family, index) =>
  ["Mini", "Small", "Medium", "Large"].map((size, step) => {
    const free = step < 2 && index % 2 === 0;
    return {
      value: `${family}-${size}`.toLowerCase(),
      label: `${family} ${size}`,
      description: free ? `${32 * 2 ** step}K context` : `$${(index + 1) * (step + 1)} / M tokens${step === 3 ? ", good at code" : ""}`,
      group: free ? "Free" : "Paid",
    };
  }),
);

/** The docs page's pretend model for <ai-chat>: it shows each kind of chunk, by what you ask. */
let model: string | undefined;
const pretendChatModel: ChatModel = async function* ({ messages, signal }) {
  // Says which model answered, for the line beside the reply's time.
  yield { type: "model", name: model === "pretend-fast" ? "Pretend Fast" : "Pretend 1.0" };
  const pause = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
    });
  const stream = async function* (text: string) {
    for (const word of text.split(/(?<= )/)) {
      await pause(30);
      yield word;
    }
  };
  const last = [...messages].reverse().find((message) => message.role === "user");
  const asked = last?.text ?? "";
  if (last?.attachments?.length) {
    yield* stream(await describeAttachments(last.attachments));
    return;
  }
  if (/trip/i.test(asked)) {
    yield* stream("Happy to help. First, a question. ");
    const city = yield { type: "question", question: "Which city should the trip start in?", options: ["Paris", "Rome", "Lisbon"], other: true, skippable: true };
    const name = city && "labels" in city ? city.labels[0] : "Lisbon";
    yield* stream(`**${name}** it is. Saturday: a long walk and lunch. Sunday: a museum, then the train home.`);
    return;
  }
  if (/\bremind me\b/i.test(asked)) {
    yield* stream("Done. I'll remind you every evening.");
    yield {
      type: "card",
      id: `water-${Date.now()}`,
      heading: "Water the plants",
      ...reminderStates.on,
      facts: [
        { label: "When", value: "Every day at 6:00 PM" },
        { label: "Next", value: "Today, 6:00 PM" },
        { label: "Until", value: "You tap Done" },
      ],
    };
    return;
  }
  if (/\breminders\b/i.test(asked)) {
    yield* stream("Here they are.");
    yield { type: "cards", id: "reminders", heading: "Your reminders", items: sampleReminders };
    return;
  }
  if (/\bslowly\b/i.test(asked) && !/fast/.test(model ?? "")) {
    // A model that thinks for a minute: after slow-after seconds the chat says so.
    for (let second = 0; second < 60; second++) {
      await pause(1000);
      yield { type: "thinking", text: second ? " Still weighing it up." : "Let me take my time over this." };
    }
    yield* stream("That took a while. A faster model would have answered at once.");
    return;
  }
  if (/\bslowly\b/i.test(asked)) {
    yield* stream("The fast model answers at once.");
    return;
  }
  if (/\blimit\b/i.test(asked)) {
    yield {
      type: "notice",
      heading: "You've reached your usage limit",
      text: "You've used this plan's messages for now. Upgrade, or carry on another way.",
      resetsAt: new Date(Date.now() + 2 * 60_000).toISOString(),
      actions: limitActions,
    };
    return;
  }
  if (/\bgift\b/i.test(asked)) {
    yield* stream("Happy to help. A few quick questions first. ");
    const reply = yield { type: "questions", label: "About the gift", questions: giftQuestions };
    const answers = reply && "answers" in reply ? reply.answers : [];
    const said = (index: number) => {
      const answer = answers[index];
      return answer && !("skipped" in answer) ? answer.labels.join(" and ").toLowerCase() : "";
    };
    yield* stream(`For ${said(0) || "them"}, who enjoys ${said(1) || "a bit of everything"}${said(2) ? `, ${said(2).replace("£", "around £")}` : ""}: a nice book on the subject, a class they can go to, or a handmade voucher for a day out together.`);
    return;
  }
  if (/\bparty\b/i.test(asked)) {
    yield* stream("Lovely idea! Here's how I'd plan it. ");
    const decision = yield {
      type: "plan",
      heading: "Surprise party for Sam's 40th",
      summary: "Five steps, about three weeks. Nothing is booked yet.",
      plan: "## Steps\n\n1. Pick a date: the Saturday after Sam's birthday.\n2. Make a guest list, and send invites by message.\n3. Book the back room at a local restaurant.\n4. Order a cake and some decorations.\n5. Keep it secret: a cover story for the evening.\n\n## Not doing\n\n- Spending more than the budget you set.\n- Telling Sam.",
      accepts: [{ value: "auto", label: "auto mode" }],
    };
    if (decision && "decision" in decision && decision.decision === "reject") {
      yield* stream("OK, no party plans for now.");
      return;
    }
    if (decision && "decision" in decision && decision.decision === "revise") {
      yield* stream(`Got it: *${decision.feedback}*. I'll rework the plan around that.`);
      return;
    }
    const mode = decision && "decision" in decision && decision.mode ? ` in ${decision.mode} mode` : "";
    yield* stream(`Starting with the guest list${mode}.`);
    return;
  }
  if (/clean|delete/i.test(asked)) {
    yield* stream("I can clear out the build folder. ");
    const decision = yield { type: "approval", name: "run_command", label: "Run a command", description: "This deletes files in your project.", input: "rm -rf dist", always: true, reason: true };
    if (decision && "decision" in decision && decision.decision === "deny") {
      yield* stream(decision.reason ? `OK, I won't run that. You suggested instead: *${decision.reason}*.` : "OK, I won't run that.");
      return;
    }
    yield { type: "tool", id: "rm", name: "run_command", label: "Running rm -rf dist…", input: "rm -rf dist" };
    await pause(500);
    yield { type: "tool-result", id: "rm", summary: "Ran rm -rf dist", output: "Removed dist/ (42 files)" };
    yield* stream("Done. The build folder is gone.");
    return;
  }
  yield { type: "thinking", text: "Looking up what custom elements are." };
  await pause(600);
  yield* stream("I'll look that up first.\n\n");
  yield { type: "tool", id: "search", name: "web_search", label: "Searching the web…", input: { query: asked } };
  await pause(500);
  yield { type: "tool-result", id: "search", summary: "Searched the web", output: "2 results" };
  yield* stream("Custom elements let you define your own HTML tags, like `<ai-chat>` [1]. They're one of the web component standards [2].");
  yield {
    type: "sources",
    sources: [
      { title: "Using custom elements", url: "https://developer.mozilla.org/docs/Web/API/Web_components/Using_custom_elements" },
      { title: "Web components", url: "https://developer.mozilla.org/docs/Web/API/Web_components" },
    ],
  };
  yield { type: "suggestions", suggestions: ["Plan a weekend trip", "Clean up my build folder"] };
};

/** The people of the data demos, made up. */
const people = [
  { id: "ada", name: "Ada Lovelace", email: "ada@example.com", team: "Research", role: "Senior", salary: 128000, joined: "2021-03-01", remote: true },
  { id: "grace", name: "Grace Hopper", email: "grace@example.com", team: "Platform", role: "Principal", salary: 142000, joined: "2019-07-15", remote: false },
  { id: "linus", name: "Linus Pauling", email: "linus@example.com", team: "Research", role: "Junior", salary: 99000, joined: "2023-01-09", remote: true },
  { id: "rene", name: "René Descartes", email: "rene@example.com", team: "Design", role: "Senior", salary: 118500, joined: "2024-11-20", remote: false },
  { id: "hedy", name: "Hedy Lamarr", email: "hedy@example.com", team: "Platform", role: "Senior", salary: 131000, joined: "2020-05-04", remote: true },
  { id: "alan", name: "Alan Turing", email: "alan@example.com", team: "Research", role: "Principal", salary: 151000, joined: "2018-09-17", remote: false },
  { id: "katherine", name: "Katherine Johnson", email: "katherine@example.com", team: "Platform", role: "Senior", salary: 126000, joined: "2022-02-28", remote: true },
  { id: "dieter", name: "Dieter Rams", email: "dieter@example.com", team: "Design", role: "Principal", salary: 137000, joined: "2017-06-12", remote: false },
  { id: "margaret", name: "Margaret Hamilton", email: "margaret@example.com", team: "Platform", role: "Principal", salary: 149000, joined: "2016-10-03", remote: true },
  { id: "susan", name: "Susan Kare", email: "susan@example.com", team: "Design", role: "Senior", salary: 121000, joined: "2023-08-21", remote: true },
  { id: "barbara", name: "Barbara Liskov", email: "barbara@example.com", team: "Research", role: "Principal", salary: 147500, joined: "2015-04-14", remote: false },
  { id: "tim", name: "Tim Berners-Lee", email: "tim@example.com", team: "Platform", role: "Junior", salary: 97000, joined: "2025-01-06", remote: true },
];

const peopleColumns: DataColumn[] = [
  { key: "name", label: "Name" },
  { key: "team", label: "Team" },
  { key: "role", label: "Role" },
  { key: "salary", label: "Salary", type: "currency", decimals: 0 },
  { key: "joined", label: "Joined", type: "date" },
];

const personFields: FormField[] = [
  { name: "name", label: "Full name", required: true, autocomplete: "off", span: "half", messages: { valueMissing: "Enter a name." } },
  { name: "email", label: "Email", type: "email", required: true, autocomplete: "off", span: "half", messages: { typeMismatch: "Enter an email like ada@example.com." } },
  { name: "team", label: "Team", type: "select", required: true, options: ["Research", "Platform", "Design"], span: "half" },
  { name: "joined", label: "Joined", type: "date", span: "half" },
  { name: "role", label: "Role", type: "radio", options: ["Junior", "Senior", "Principal"] },
  { name: "salary", label: "Salary", type: "number", min: 0, step: 500, description: "Yearly, in US dollars." },
  { name: "remote", label: "Works remotely", type: "switch" },
];

const demos: Demo[] = [
  {
    id: "playground",
    group: "Start here",
    title: "Playground",
    intro: "Switch features on and off, change the look, and copy the code for what you've built.",
    html: "",
    noCode: true,
    setup: (root) => mountPlayground(root),
  },
  {
    id: "minimal",
    group: "Start here",
    title: "Minimal",
    intro: "With no options, it's a prompt box and a Send button. Everything else is opt-in.",
    html: `<ai-composer></ai-composer>`,
    script: `composer.addEventListener("promptsubmit", (event) => {
  console.log(event.detail.value.text)
})`,
  },
  {
    id: "everything",
    group: "Start here",
    title: "Everything on",
    intro:
      "Attributes turn on attachments and voice; lists turn on Mode, Model, Thinking, / and @. The default-* attributes pick the starting choices.",
    html: `<ai-composer attachments voice
  default-mode="auto" default-model="sonnet-5.5" default-thinking="medium">
</ai-composer>`,
    script: `import { defaultModes, defaultModels, defaultThinkingLevels } from "./ai-composer"

composer.modes = defaultModes
composer.models = defaultModels
composer.thinkingLevels = defaultThinkingLevels
composer.commands = [{ value: "summarize", label: "summarize" }, { value: "explain", label: "explain" }]
composer.references = [{ type: "group", label: "Files", items: ["README.md", "package.json"] }]`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      composer.modes = defaultModes;
      composer.models = defaultModels;
      composer.thinkingLevels = defaultThinkingLevels;
      composer.commands = [
        { value: "summarize", label: "summarize" },
        { value: "explain", label: "explain" },
      ];
      composer.references = [{ type: "group", label: "Files", items: ["README.md", "package.json"] }];
    },
  },
  {
    id: "attachments",
    group: "Message box",
    title: "Attachment rules, without voice",
    intro: "Only images and PDFs, up to 3 files of 5 MB each. Try attaching something else: it's turned away with a message.",
    html: `<ai-composer attachments accept="image/*,.pdf" max-files="3" max-size="5000000"
  placeholder="Describe the image…">
</ai-composer>`,
  },
  {
    id: "drop-target",
    group: "Message box",
    title: "Where files can be dropped",
    intro:
      "drop-target picks where dropped files are taken: the box (the default), an area around it named by a CSS selector, or the whole page. Drag a file over the page: the area shows Drop files to attach. In <ai-chat>, drop-target=\"chat\" does the same for the whole chat.",
    html: `<div class="drop-area">
  <ui-segmented-control aria-label="Drop files on" default-value="box">
    <ui-segmented-control-indicator></ui-segmented-control-indicator>
    <ui-segmented-control-item value="box">The box</ui-segmented-control-item>
    <ui-segmented-control-item value=".drop-area">This area</ui-segmented-control-item>
    <ui-segmented-control-item value="page">The whole page</ui-segmented-control-item>
  </ui-segmented-control>
  <ai-composer attachments drop-target="box"></ai-composer>
</div>`,
    script: `control.addEventListener("valuechange", (event) => {
  composer.dropTarget = event.detail.value // "box", ".drop-area" or "page"
})`,
    setup: (root) => {
      const composer = root.querySelector<HTMLElementTagNameMap["ai-composer"]>("ai-composer")!;
      root.querySelector("ui-segmented-control")!.addEventListener("valuechange", (event) => {
        composer.dropTarget = String((event as CustomEvent<{ value: string }>).detail.value);
      });
    },
  },
  {
    id: "search",
    group: "Message box",
    title: "@ search and options with descriptions",
    intro: "references can be a function that searches as people type. Options can carry a description, or be disabled.",
    html: `<ai-composer default-model="haiku"></ai-composer>`,
    script: `composer.references = async (query, { signal }) => {
  const response = await fetch(\`/api/files?q=\${query}\`, { signal })
  return response.json() // ["README.md", …] or [{ value, label }]
}
composer.models = [
  { value: "opus", label: "Opus 5.5", description: "Most capable" },
  { value: "haiku", label: "Haiku 5.5", description: "Fastest" },
  { value: "legacy", label: "Legacy", description: "Retired", disabled: true },
]`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      composer.references = async (query: string) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return files.filter((file) => file.toLowerCase().includes(query.toLowerCase()));
      };
      composer.models = [
        { value: "opus", label: "Opus 5.5", description: "Most capable" },
        { value: "haiku", label: "Haiku 5.5", description: "Fastest" },
        { value: "legacy", label: "Legacy", description: "Retired", disabled: true },
      ];
    },
  },
  {
    id: "model-search",
    group: "Message box",
    title: "A long Model list with search and groups",
    intro:
      "Past 10 models, the Model menu gets a search field that matches names and descriptions; model-search turns it on or off yourself. Options with a group show under its heading. On a phone, each description sits at the end of its name’s line. On a narrow box, Options holds a Model row that opens the same search.",
    html: `<ai-composer default-model="nova-mini"></ai-composer>`,
    script: `composer.models = [
  { value: "nova-mini", label: "Nova Mini", description: "32K context", group: "Free" },
  { value: "atlas-small", label: "Atlas Small", description: "Good at code", group: "Free" },
  // …
  { value: "atlas-large", label: "Atlas Large", description: "$3 / M tokens", group: "Paid" },
]
composer.thinkingLevels = defaultThinkingLevels`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      composer.models = manyModels;
      composer.thinkingLevels = defaultThinkingLevels;
    },
  },
  {
    id: "streaming",
    group: "Message box",
    title: "A streaming reply with Stop",
    intro:
      "Set busy while the answer streams: Send becomes Stop and fires promptstop. <ai-thinking> shows the model working, then stays as a summary.",
    html: `<ol class="mini-transcript" aria-label="Replies"></ol>
<ai-composer default-thinking="medium"></ai-composer>`,
    script: `composer.addEventListener("promptsubmit", async (event) => {
  const thinking = document.createElement("ai-thinking")
  thinking.timer = true
  transcript.append(thinking)
  composer.busy = true
  const controller = new AbortController()
  composer.addEventListener("promptstop", () => controller.abort(), { once: true })
  try {
    for await (const part of streamReply(event.detail.value, controller.signal)) {
      thinking.api.done() // on the first token
      // …append the text
    }
  } finally {
    composer.busy = false
  }
})`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      const transcript = root.querySelector(".mini-transcript")!;
      composer.thinkingLevels = defaultThinkingLevels;
      let stop: (() => void) | undefined;
      composer.addEventListener("promptstop", () => stop?.());
      composer.addEventListener("promptsubmit", (event) => {
        const item = document.createElement("li");
        const thinking = document.createElement("ai-thinking");
        thinking.timer = true;
        item.append(thinking);
        transcript.append(item);
        composer.busy = true;
        const seconds = { off: 0, low: 1, medium: 2, high: 4 }[event.detail.value.thinking ?? "off"] ?? 0;
        const timers: ReturnType<typeof setTimeout>[] = [];
        const finish = (text: string) => {
          const p = document.createElement("p");
          p.textContent = text;
          item.append(p);
          composer.busy = false;
          stop = undefined;
        };
        stop = () => {
          timers.forEach(clearTimeout);
          thinking.remove();
          finish("Stopped");
        };
        timers.push(
          setTimeout(() => {
            thinking.api.done();
            finish(`You said “${event.detail.value.text}”. A real model would answer here.`);
          }, seconds * 1000 + 300),
        );
      });
    },
  },
  {
    id: "extras",
    group: "Message box",
    title: "History, drafts, long pastes and a counter",
    intro:
      "history: press ↑ on the first line for earlier prompts, and ↓ to come back. persist: the draft and choices survive a reload. paste-as-file: a paste of 500 characters or more becomes an attachment. max-length: a counter appears near the limit.",
    html: `<ai-composer history persist="docs-example" attachments paste-as-file="500" max-length="280"></ai-composer>`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      if (composer.api.getHistory().length === 0) composer.api.setHistory(["What's a custom element?", "/explain @README.md"]);
    },
  },
  {
    id: "messages",
    group: "Replies",
    title: "<ai-message>",
    intro:
      "One message. Assistant messages render Markdown safely and offer Copy and Retry; yours show as typed and offer Copy and Edit. Text streams in with appendText(). Point at a message, or focus its buttons, to see when it was sent and the model that wrote it.",
    html: `<ai-message from="user" class="sample-question">Show me what a reply can look like</ai-message>
<ai-message class="sample-reply" model="Sonnet 5.5"></ai-message>
<ui-button><button type="button" class="replay">Stream it again</button></ui-button>`,
    script: `const reply = document.createElement("ai-message")
reply.time = new Date() // shows as "just now", then "2 minutes ago"
reply.model = "Sonnet 5.5"
reply.streaming = true
transcript.append(reply)
for await (const chunk of stream) reply.appendText(chunk)
reply.done()

reply.addEventListener("messageaction", (event) => {
  if (event.detail.value === "retry") askAgain()
})`,
    setup: (root) => {
      const reply = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".sample-reply")!;
      // Asked two days ago, answered just now.
      root.querySelector<HTMLElementTagNameMap["ai-message"]>(".sample-question")!.time = Date.now() - 2 * 86_400_000;
      reply.time = new Date();
      reply.text = sampleReply;
      root.querySelector(".replay")!.closest("ui-button")!.addEventListener("action", () => stream(reply, sampleReply));
      reply.addEventListener("messageaction", (event) => {
        if (event.detail.value === "retry") stream(reply, sampleReply);
      });
    },
  },
  {
    id: "quotes",
    group: "Replies",
    title: "Quoting",
    intro:
      "Select words in the reply, then press Quote: they go into the box, ready to ask about. Quote more than once to add several. Switch the box to Markdown to get > lines in the text instead of cards. The event shows below.",
    html: `<ai-transcript quotable for="quote-box" style="max-height: 16rem">
  <ai-message>Custom elements let you define **your own HTML tags**, like \`&lt;ai-message&gt;\`. The browser upgrades each one when its class is registered.</ai-message>
</ai-transcript>
<ai-composer id="quote-box"></ai-composer>
<label class="demo-check"><ui-checkbox class="markdown-style"><ui-checkbox-indicator aria-hidden="true">✓</ui-checkbox-indicator></ui-checkbox> Markdown quotes</label>`,
    script: `<ai-transcript quotable for="quote-box">…</ai-transcript>
<ai-composer id="quote-box"></ai-composer>

composer.quoteStyle = "markdown" // > lines in the text, instead of cards
composer.addEventListener("promptsubmit", (event) => {
  send(event.detail.value.text, event.detail.value.quotes) // quotes: [{ text, from }]
})`,
    setup: (root) => {
      const composer = root.querySelector<HTMLElementTagNameMap["ai-composer"]>("ai-composer")!;
      root.querySelector<HTMLElementTagNameMap["ui-checkbox"]>("ui-checkbox.markdown-style")!.addEventListener("checkedchange", (event) => {
        composer.quoteStyle = event.detail.value === true ? "markdown" : "card";
      });
      composer.addEventListener("promptsubmit", (event) => event.preventDefault());
    },
  },
  {
    id: "message-states",
    group: "Replies",
    title: "Attachments, errors, feedback and versions",
    intro:
      "A message can show the files sent with it (click an image to see it full size), a reply that failed part way, an error with a way out Retry can't give, Good response and Bad response, and arrows to step between versions after Retry. Press Connect AI, rate the reply or step through its versions: the event shows below.",
    html: `<ai-message from="user" class="with-files">What's in these?</ai-message>
<ai-message class="failed-reply"></ai-message>
<ai-message class="connect-reply"></ai-message>
<ai-message class="rated-reply" actions="copy retry feedback"></ai-message>`,
    script: `sent.attachments = event.detail.value.files // File objects, or { name, type, size, url }
sent.addEventListener("attachmentopen", (event) => {
  // event.detail.value: { attachment, index, kind: "image" | "file" }; preventDefault() to show it your own way
})
reply.fail("The connection dropped. Try again.")

reply.errorAction = { value: "connect", label: "Connect AI" }
reply.fail("Connect an AI service to start.")
reply.addEventListener("erroraction", () => openSettings())

reply.setAttribute("actions", "copy retry feedback")
reply.versions = answers.length
reply.addEventListener("messageversion", (event) => {
  reply.text = answers[event.detail.value - 1]
})`,
    setup: (root) => {
      const sent = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".with-files")!;
      const chart = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#e8eefc"/><rect x="14" y="52" width="14" height="30" fill="#2b5bc4"/><rect x="41" y="34" width="14" height="48" fill="#2b5bc4"/><rect x="68" y="18" width="14" height="64" fill="#2b5bc4"/></svg>');
      const pie = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#fdf0e6"/><circle cx="48" cy="48" r="30" fill="#c2571a"/><path d="M48 48V18a30 30 0 0 1 28 40Z" fill="#f2b37d"/></svg>');
      const notes = "Q1 30, Q2 48, Q3 64. Ask about the third quarter.";
      sent.attachments = [
        new File([chart], "sales-by-quarter.svg", { type: "image/svg+xml" }),
        new File([pie], "share-by-region.svg", { type: "image/svg+xml" }),
        { name: "quarterly-report.pdf", type: "application/pdf", size: 2_400_000 },
        { name: "notes.txt", type: "text/plain", size: notes.length, url: URL.createObjectURL(new Blob([notes], { type: "text/plain" })) },
      ];
      const failed = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".failed-reply")!;
      failed.text = "The chart shows sales rising each quarter, from";
      failed.fail("The connection dropped. Try again.");
      const connect = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".connect-reply")!;
      connect.errorAction = { value: "connect", label: "Connect AI" };
      connect.fail("Connect an AI service to start.");
      connect.addEventListener("erroraction", () => {
        connect.error = null;
        stream(connect, "Connected. Ask me anything.");
      });

      const answers = [
        "Sales rose in each of the three quarters.",
        "Sales grew every quarter, and the third quarter was the strongest.",
        "Sales grew steadily: each quarter beat the one before, and the third was more than double the first.",
      ];
      const rated = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".rated-reply")!;
      rated.text = answers[2];
      rated.versions = answers.length;
      rated.addEventListener("messageversion", (event) => (rated.text = answers[event.detail.value - 1]));
      for (const message of [failed, rated]) {
        message.addEventListener("messageaction", (event) => {
          if (event.detail.value !== "retry") return;
          message.error = null;
          stream(message, message === rated ? answers[rated.version - 1] : "The chart shows sales rising each quarter, from about 30 to 64.");
        });
      }
    },
  },
  {
    id: "tools",
    group: "Replies",
    title: "<ai-tool-call>",
    intro:
      "One step an agent takes. It spins while it runs, then stays as a summary that opens to show what went in and what came back. The last call fails. Press the button to run them again.",
    html: `<ai-message class="agent-reply">
  <ai-tool-call slot="header" name="search_web" label="Searching the web…"></ai-tool-call>
  <ai-tool-call slot="header" name="read_file" label="Reading src/main.ts…"></ai-tool-call>
  <ai-tool-call slot="header" name="run_tests" label="Running the tests…"></ai-tool-call>
</ai-message>
<ui-button><button type="button" class="rerun">Run them again</button></ui-button>`,
    script: `const call = document.createElement("ai-tool-call")
call.slot = "header"
call.name = "search_web"
call.label = "Searching the web…"
call.input = { query: "custom elements lifecycle" }
reply.append(call)

call.summary = "Found 3 pages"
call.api.done(results) // or call.api.fail("Timed out after 30s")`,
    setup: (root) => {
      const reply = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".agent-reply")!;
      const run = () => {
        const [search, read, tests] = root.querySelectorAll("ai-tool-call");
        for (const call of [search, read, tests]) {
          call.status = "running";
          call.removeAttribute("summary");
          call.output = undefined;
          call.error = "";
        }
        reply.text = "";
        search.input = { query: "custom elements lifecycle" };
        read.input = { path: "src/main.ts" };
        tests.input = { command: "npm test" };
        setTimeout(() => {
          search.summary = "Found 3 pages";
          search.api.done([
            { title: "Using custom elements", url: "https://developer.mozilla.org/docs/Web/API/Web_components/Using_custom_elements" },
            { title: "Custom element reactions", url: "https://html.spec.whatwg.org/multipage/custom-elements.html" },
            { title: "Lifecycle callbacks", url: "https://web.dev/articles/custom-elements-v1" },
          ]);
        }, 1200);
        setTimeout(() => {
          read.summary = "Read src/main.ts";
          read.api.done('import "./styles/base.css";\nimport { mountChatShell } from "./experiments/chat-shell/chat-shell.ts";\n\nmountChatShell(document.querySelector("#app")!);');
        }, 2000);
        setTimeout(() => {
          tests.api.fail("npm test exited with code 1: 2 of 98 tests failed.");
          stream(reply, "Custom elements get **connectedCallback** when they join the page and **disconnectedCallback** when they leave. The tests failed, so I haven't changed `src/main.ts` yet.");
        }, 3200);
      };
      run();
      root.querySelector(".rerun")!.closest("ui-button")!.addEventListener("action", run);
    },
  },
  {
    id: "sources",
    group: "Replies",
    title: "<ai-sources>",
    intro:
      "The sources a reply drew on. In a message, its [1] markers become links to them, with a preview on hover or focus. max shows the first few, and the rest open from Show more.",
    html: `<ai-message class="cited-reply">
  Custom elements are part of the HTML Standard [3], and get callbacks when they join or leave the page [2]. Shadow DOM keeps their styles apart [1]. In code, \`items[1]\` stays as written.
  <ai-sources slot="footer" max="2"></ai-sources>
</ai-message>`,
    script: `const sources = document.createElement("ai-sources")
sources.slot = "footer"
sources.max = 2
sources.sources = [
  { title: "Web components", url: "https://developer.mozilla.org/…", description: "…" },
  …
]
reply.append(sources)`,
    setup: (root) => {
      root.querySelector("ai-sources")!.sources = [
        {
          title: "Web components",
          url: "https://developer.mozilla.org/docs/Web/API/Web_components",
          description: "A suite of technologies for creating reusable custom elements.",
        },
        {
          title: "Using custom elements",
          url: "https://developer.mozilla.org/docs/Web/API/Web_components/Using_custom_elements",
          description: "How to define a custom element, and the lifecycle callbacks it gets.",
        },
        {
          title: "Custom elements",
          url: "https://html.spec.whatwg.org/multipage/custom-elements.html",
          site: "HTML Standard",
          description: "The specification for defining and upgrading custom elements.",
        },
      ];
    },
  },
  {
    id: "suggestions",
    group: "Asking the person",
    title: "<ai-suggestions>",
    intro:
      "Prompts people can send with one press. The first set sends through the composer it names with for; the second, a stacked list of follow-ups, only fills the box to edit first.",
    html: `<ai-suggestions for="suggestions-composer">
  <ul>
    <li>What's a custom element?</li>
    <li>Write a haiku about web components</li>
  </ul>
</ai-suggestions>
<ai-suggestions class="follow-up-list" for="suggestions-composer" action="fill" layout="list" label="Follow-up questions"></ai-suggestions>
<ai-composer id="suggestions-composer" label="Prompt with suggestions"></ai-composer>`,
    script: `followUps.suggestions = [
  "Show me a smaller example",
  { label: "Explain the README", value: "/explain @README.md", description: "Section by section" },
]`,
    setup: (root) => {
      root.querySelector<HTMLElementTagNameMap["ai-suggestions"]>(".follow-up-list")!.suggestions = [
        "Show me a smaller example",
        { label: "Explain the README", value: "/explain @README.md", description: "Section by section" },
      ];
    },
  },
  {
    id: "question",
    group: "Asking the person",
    title: "<ai-question>",
    intro:
      "A question the model asks, with choices. One choice uses radio buttons; multiple uses checkboxes, and max caps how many. other adds a last choice with a text box for an answer of one's own; with no choices, it's just the text box, and placeholder, label and input-mode set its words and phone keyboard. Once sent, it shows the answer and the choices stay readable.",
    html: `<ai-question class="city-question" question="Which city should the trip start in?" other skippable></ai-question>
<ai-question class="plans-question" question="What would you like to do there?" multiple max="2" other>
  <ul>
    <li>Museums</li>
    <li>Food</li>
    <li>Beaches</li>
    <li>Nightlife</li>
  </ul>
</ai-question>
<ai-question question="What's the address of your site?" other placeholder="my-site.example.com" label="site address" input-mode="url"></ai-question>
<ui-button><button type="button" class="reset-demo">Reset demo</button></ui-button>`,
    script: `question.options = ["Paris", "Rome", { value: "Lisbon", description: "The cheapest flights this month" }]
question.addEventListener("answerchange", (event) => {
  const answer = event.detail.value // { value, labels, other }, or { skipped: true }
  send("skipped" in answer ? "Skipped" : answer.labels.join(", "))
})
question.answer = savedAnswer // shows a saved answer, like when a chat opens again`,
    setup: (root) => {
      root.querySelector<HTMLElementTagNameMap["ai-question"]>(".city-question")!.options = [
        "Paris",
        "Rome",
        { value: "Lisbon", description: "The cheapest flights this month" },
      ];
      resetDemo(root, "ai-question[answered]", ["answerchange"], () => {
        for (const question of root.querySelectorAll("ai-question")) question.api.reset();
        return root.querySelector<HTMLElement>("ai-question ui-radio");
      });
    },
  },
  {
    id: "questions",
    group: "Asking the person",
    title: "<ai-questions>",
    intro:
      "Several questions at once, one at a time, with arrows to move between them. A single choice picked by tap or click moves on by itself; Continue does too. Send on the last one sends every answer together, and the card then sums them up.",
    html: `<ai-questions class="gift-questions" label="About the gift"></ai-questions>
<ui-button><button type="button" class="reset-demo">Reset demo</button></ui-button>`,
    script: `questions.questions = [
  { question: "Who is it for?", options: ["A friend", "A parent", "A child"], other: true },
  { question: "What do they enjoy?", options: ["Books", "Cooking", "Games", "Gardening"], multiple: true, max: 2 },
  { question: "What's your budget?", options: ["Under £20", "£20 to £50", "Over £50"], skippable: true },
]
questions.addEventListener("answerschange", (event) => console.log(event.detail.value))`,
    setup: (root) => {
      const set = root.querySelector<HTMLElementTagNameMap["ai-questions"]>(".gift-questions")!;
      set.questions = giftQuestions;
      resetDemo(root, "ai-questions[answered]", ["answerschange"], () => {
        set.questions = giftQuestions;
        return set.querySelector<HTMLElement>("[role='radio']");
      });
    },
  },
  {
    id: "approval",
    group: "Asking the person",
    title: "<ai-approval>",
    intro:
      "An agent asks permission before it acts. Allow once and Deny are always there; always adds Always allow, for apps that remember it, and reason adds a box to say what to do instead, sent with Deny. What the tool would get shows as text, never HTML.",
    html: `<ai-approval class="command-approval" name="run_command" label="Run a command" description="This deletes files in your project, and can't be undone." always reason></ai-approval>
<ai-approval class="email-approval" name="send_email"></ai-approval>
<ui-button><button type="button" class="reset-demo">Reset demo</button></ui-button>`,
    script: `approval.input = "rm -rf dist"
approval.addEventListener("decisionchange", (event) => {
  const { decision, reason } = event.detail.value
  if (decision === "deny") tellAgent(reason)
  else runTool()
})
approval.decision = savedDecision // shows a saved decision, like when a chat opens again`,
    setup: (root) => {
      root.querySelector<HTMLElementTagNameMap["ai-approval"]>(".command-approval")!.input = "rm -rf dist";
      root.querySelector<HTMLElementTagNameMap["ai-approval"]>(".email-approval")!.input = {
        to: "team@example.com",
        subject: "Release notes",
      };
      resetDemo(root, "ai-approval[decided]", ["decisionchange"], () => {
        for (const approval of root.querySelectorAll("ai-approval")) approval.decision = null;
        return root.querySelector<HTMLElement>("ai-approval [data-part='allow'] button");
      });
    },
  },
  {
    id: "plan",
    group: "Asking the person",
    title: "<ai-plan>",
    intro:
      "An agent proposes a plan before it starts. Open plan shows it in place, as Markdown. People Accept it, Accept and switch mode, Reject it, or Revise it by saying what to change.",
    html: `<ai-plan class="sample-plan" heading="Surprise party for Sam's 40th" summary="Five steps, about three weeks. Nothing is booked yet."></ai-plan>
<ui-button><button type="button" class="reset-demo">Reset demo</button></ui-button>`,
    script: `plan.plan = "## Steps\\n\\n1. Pick a date: the Saturday after Sam's birthday.\\n…"
plan.accepts = [{ value: "auto", label: "auto mode" }] // adds "Accept and use auto mode"
plan.addEventListener("decisionchange", (event) => {
  const { decision, mode, feedback } = event.detail.value // "accept", "reject" or "revise"
})`,
    setup: (root) => {
      const plan = root.querySelector<HTMLElementTagNameMap["ai-plan"]>(".sample-plan")!;
      plan.plan =
        "## Steps\n\n1. Pick a date: the Saturday after Sam's birthday.\n2. Make a guest list, and send invites by message.\n3. Book the back room at a local restaurant.\n4. Order a cake and some decorations.\n5. Keep it secret: a cover story for the evening.\n\n## Not doing\n\n- Spending more than the budget you set.\n- Telling Sam.";
      plan.accepts = [{ value: "auto", label: "auto mode" }];
      resetDemo(root, "ai-plan[decided]", ["decisionchange"], () => {
        plan.decision = null;
        plan.feedbackText = "";
        return plan.querySelector<HTMLElement>("[data-part='accept'] button");
      });
    },
  },
  {
    id: "notice",
    group: "Asking the person",
    title: "<ai-notice>",
    intro:
      "Something that stops the chat and needs action, like a usage limit. It says when it resets, counting down, and offers your buttons and links. Once the time comes, it says so and steps back. Press a button: the event shows below.",
    html: `<ai-notice class="sample-limit" heading="You've reached your usage limit">
  You've used this plan's messages for now. Upgrade, or carry on another way.
</ai-notice>
<ai-notice class="sample-offline" heading="You're offline" tone="info" dismissible>
  Messages will send once you're back online.
</ai-notice>`,
    script: `notice.resetsAt = new Date(Date.now() + 2 * 60 * 60 * 1000) // "Resets at 5:00 PM · in 2 hours"
notice.actions = [
  { value: "upgrade", label: "Upgrade plan", href: "/pricing", primary: true },
  { value: "smaller-model", label: "Switch to a smaller model" },
  { value: "extra", label: "Use extra credits" },
  { value: "notify", label: "Notify me" },
]
notice.addEventListener("noticeaction", (event) => {
  if (event.detail.value === "notify") notice.actions = withNotifyDone // "We'll remind you", disabled
})`,
    setup: (root) => {
      const limit = root.querySelector<HTMLElementTagNameMap["ai-notice"]>(".sample-limit")!;
      limit.resetsAt = new Date(Date.now() + 2 * 60 * 60_000);
      limit.actions = limitActions;
      limit.addEventListener("noticeaction", (event) => {
        // The link stays on this page in the demo.
        if (event.detail.value === "upgrade") event.preventDefault();
        if (event.detail.value === "notify") limit.actions = notified(limit.actions);
      });
    },
  },
  {
    id: "card",
    group: "Replies",
    title: "<ai-card> and <ai-card-list>",
    intro:
      "A status card for something the model set up, like a reminder: a heading, a status with a tone, a few facts, up to three buttons and folded details. The card doesn't change by itself: your app handles the press and sets the new status. Press Pause, then Resume. The list shows cards in short, each row opening.",
    html: `<ai-card class="sample-card" heading="Water the plants"></ai-card>
<ai-card class="sample-failed" heading="2Min reminder" status="Stopped" tone="warning"></ai-card>
<ai-card-list class="sample-cards" heading="Your reminders"></ai-card-list>`,
    script: `card.status = "On"
card.tone = "good" // neutral, good, paused, warning or error
card.facts = [{ label: "When", value: "Every day at 6:00 PM" }, { label: "Next", value: "Today, 6:00 PM" }]
card.actions = [{ value: "pause", label: "Pause" }, { value: "stop", label: "Stop", confirm: "Stops this reminder" }]
card.details = "ECONNRESET at notify() · run 7191846a" // folded under Details
card.addEventListener("cardaction", (event) => {
  if (event.detail.value === "pause") Object.assign(card, { status: "Paused", tone: "paused", actions: pausedActions })
})
list.items = [{ value: "water", title: "Water the plants", text: "Next: today, 6:00 PM", status: "On", tone: "good" }]
list.addEventListener("cardopen", (event) => open(event.detail.value))`,
    setup: (root) => {
      const card = root.querySelector<HTMLElementTagNameMap["ai-card"]>(".sample-card")!;
      Object.assign(card, reminderStates.on);
      card.facts = [
        { label: "When", value: "Every day at 6:00 PM" },
        { label: "Next", value: "Today, 6:00 PM" },
        { label: "Until", value: "You tap Done" },
      ];
      card.addEventListener("cardaction", (event) => {
        const next = nextReminderState[event.detail.value];
        if (next) Object.assign(card, reminderStates[next]);
      });
      const failed = root.querySelector<HTMLElementTagNameMap["ai-card"]>(".sample-failed")!;
      failed.facts = [
        { label: "What", value: "Every 2 minutes until you tap Done" },
        { label: "Stopped", value: "Today, 5:22 PM" },
        { label: "Why", value: "Couldn't reach your phone" },
      ];
      failed.actions = reminderStates.stopped.actions;
      failed.details = "ECONNRESET at notify(), line 15 · run 7191846a";
      failed.addEventListener("cardaction", (event) => {
        const next = nextReminderState[event.detail.value];
        if (next) Object.assign(failed, reminderStates[next], { details: "" });
      });
      root.querySelector<HTMLElementTagNameMap["ai-card-list"]>(".sample-cards")!.items = sampleReminders;
    },
  },
  {
    id: "reminders",
    group: "Replies",
    title: "<ai-reminders>",
    intro:
      "A Reminders button for an app's header, with a count of what needs the person, and the panel it opens: from the side on a wide screen, leaving the page usable, and from the bottom on a phone. Each item is a compact card. The panel changes nothing by itself: your app handles the press and sets the new data. Open it and press Pause, or Turn on in the notice at its top.",
    html: `<ai-reminders class="sample-reminders" askable></ai-reminders>`,
    script: `panel.needsYou = 1 // the bubble, and "Reminders, 1 needs you"
panel.sections = [
  { id: "needs-you", heading: "Needs you", items: [{ id: "2min", heading: "2Min reminder", status: "Didn't go out", tone: "warning", actions }] },
  { id: "coming-up", heading: "Coming up", items: [{ id: "water", heading: "Water the plants", status: "On", tone: "good", text: "Today, 6:00 PM" }] },
  { id: "done", heading: "Recently done", collapsed: true, items: [/* … */] },
]
panel.footer = { label: "Open dormouse", href: "https://example.com", newTab: true }
// A line above the sections; its button fires reminderaction with a null item
panel.notice = { text: "Reminders won't reach this device.", tone: "warning", action: { value: "turn-on", label: "Turn on" } }
panel.addEventListener("openchange", (event) => event.detail.value && refresh())
panel.addEventListener("reminderaction", (event) => act(event.detail.value.item, event.detail.value.action))
panel.addEventListener("reminderask", (event) => chat.send(\`Tell me about \${event.detail.value}\`))`,
    setup: (root) => {
      const panel = root.querySelector<HTMLElementTagNameMap["ai-reminders"]>(".sample-reminders")!;
      const items: Record<string, ReminderItem & { state: string }> = {
        "2min": { id: "2min", heading: "2Min reminder", text: "Couldn't reach your phone at 5:22 PM", details: "ECONNRESET at notify() · run 7191846a", ...reminderStates.stopped, status: "Didn't go out", state: "stopped" },
        water: { id: "water", heading: "Water the plants", text: "Every day · next today, 6:00 PM", ...reminderStates.on, state: "on" },
        pomodoro: { id: "pomodoro", heading: "Do Pomodoro", text: "Every 25 min · next 5:44 PM", ...reminderStates.on, state: "on" },
        news: { id: "news", heading: "Morning news", text: "Tomorrow, 12:00 PM", ...reminderStates.paused, state: "paused" },
        bill: { id: "bill", heading: "Pay the electricity bill", text: "Done yesterday", status: "Done", tone: "neutral", state: "done" },
      };
      const show = () => {
        const all = Object.values(items);
        const pick = (state: string) => all.filter((item) => item.state === state);
        panel.needsYou = pick("stopped").length;
        const sections: ReminderSection[] = [
          { id: "needs-you", heading: "Needs you", items: pick("stopped") },
          { id: "coming-up", heading: "Coming up", items: pick("on") },
          { id: "paused", heading: "Paused", items: pick("paused") },
          { id: "done", heading: "Recently done", collapsed: true, items: pick("done") },
        ];
        panel.sections = sections;
      };
      panel.footer = { label: "Open dormouse", href: "#reminders" };
      panel.notice = { text: "Reminders won't reach this device.", tone: "warning", action: { value: "turn-on", label: "Turn on" } };
      panel.addEventListener("reminderaction", (event) => {
        const { item, action } = event.detail.value;
        if (item === null && action === "turn-on") panel.notice = null;
        const next = item && nextReminderState[action];
        if (!item || !next) return;
        Object.assign(items[item], reminderStates[next], { state: next, details: undefined });
        show();
      });
      show();
    },
  },
  {
    id: "appearance",
    group: "App settings",
    title: "<ai-appearance>",
    intro:
      "An appearance picker for an app's own menu or settings: its looks as tiles, each drawn in that theme's colours and reading font, and Light, Dark or Device. It applies the choice to the whole page and remembers it, and a script in <head> brings it back before the first paint. On a phone the tiles sit in one row of four. Here it shares the site's appearance, so the Theme menu at the top follows it, and this whole page changes as you pick.",
    html: `<ai-appearance class="sample-appearance"></ai-appearance>`,
    script: `// Every picker shares defaultAppearance() unless given its own, made once for the app:
// picker.appearance = createAppearance({ themes: [...defaultAppearanceThemes, myTheme], storageKey: "my-app" })
picker.addEventListener("appearancechange", (event) => {
  const { theme, mode } = event.detail.value // like { theme: "paper", mode: "system" }
})
// In <head>, so a saved look shows before the first paint:
// <script>\${defaultAppearance().script()}</script>`,
    setup: (root) => {
      root.querySelector<HTMLElementTagNameMap["ai-appearance"]>(".sample-appearance")!.appearance = siteAppearance;
    },
  },
  {
    id: "settings",
    group: "App settings",
    title: "<uc-settings>",
    intro:
      "An app's settings in a modal dialog, with a sidebar of sections and a search over every setting. Press Settings, then search for \"dark\" or \"sound\": settings are found by their name, description, options and your own keywords, and they work right there in the results. Changes apply at once, with no Save. On a phone it fills the screen and shows one section at a time.",
    html: `<uc-settings class="sample-settings"></uc-settings>`,
    script: `settings.sections = [
  { id: "general", label: "General", icon: "general", items: [
    { id: "language", label: "Language", type: "select", description: "For menus, buttons and messages.", options: ["English", "Hindi", "Gujarati"], keywords: ["locale"] },
    { id: "enter", label: "Send with Enter", type: "switch", description: "Shift+Enter adds a new line." },
  ] },
  { id: "appearance", label: "Appearance", icon: "appearance", items: [
    // Your own element, found by its keywords.
    { id: "theme", label: "Theme", keywords: ["dark mode", "colour"], content: document.createElement("ai-appearance"), layout: "bare" },
  ] },
  { id: "privacy", label: "Privacy", icon: "privacy", separated: true, items: [
    { id: "delete", label: "Delete all chats", type: "button", action: "Delete…", destructive: true, confirm: "Deletes every chat" },
  ] },
]
settings.values = await load() // like { language: "English", enter: true }
settings.addEventListener("settingchange", (event) => {
  const { setting, value } = event.detail.value
  save(setting, value) // already showing; preventDefault() keeps the old value
})
settings.addEventListener("settingaction", (event) => {
  if (event.detail.value === "delete") askThenDelete()
})
settings.api.show("privacy") // opens it there, from your own menu or link`,
    setup: (root) => {
      const settings = root.querySelector("uc-settings")!;
      const picker = document.createElement("ai-appearance");
      picker.appearance = siteAppearance;
      picker.strings = { heading: "Theme" };
      settings.sections = settingSections(picker);
      settings.values = { language: "English", start: "new", enter: true, reminders: true, sound: false, digest: "weekly", model: "balanced", thinking: true, history: true, improve: false, version: "0.1.0" };
      settings.links = [{ label: "API keys", href: "https://openrouter.ai/settings/keys", newTab: true }];
    },
  },
  {
    id: "daily-bars",
    group: "App settings",
    title: "<uc-daily-bars>",
    intro:
      "One bar a day, for up to a month, like what each day cost. Point at a bar, tap it, or focus the bars and press the arrow keys to read that day in words. The dashed line is a value to compare with, and Show as a list gives the same figures as a table. A day with nothing keeps its place.",
    html: `<uc-daily-bars class="sample-daily" label="Cost each day"></uc-daily-bars>
<uc-daily-bars class="sample-free" label="A month with no cost"></uc-daily-bars>`,
    script: `bars.days = [
  { day: "2026-12-01", value: 0.03, note: "6 messages" },
  { day: "2026-12-02", value: 0, note: "2 messages" }, // keeps its place
  // …one for each day
]
bars.format = { style: "currency", currency: "USD" } // or (value) => \`\${value} credits\`
bars.reference = 2 / 31
bars.referenceLabel = "$0.06 a day fits $2.00"
bars.strings = { valueHeading: "Cost", noteHeading: "Messages" } // the list's headings`,
    setup: (root) => {
      const strings = { valueHeading: "Cost", noteHeading: "Messages" };
      Object.assign(root.querySelector(".sample-daily")!, { days: sampleDays(), format: dollars, reference: 2 / 31, referenceLabel: "$0.06 a day fits $2.00", strings });
      Object.assign(root.querySelector(".sample-free")!, { days: sampleDays().map((day) => ({ ...day, value: 0 })), format: dollars, strings });
    },
  },
  {
    id: "limit-bar",
    group: "App settings",
    title: "<uc-limit-bar>",
    intro:
      "How much of an amount is used. The mark is where an even pace would be today: past it, the bar takes its heading over look, with an icon and words as well as a colour. Without your own words it says what's left, or how far over it is.",
    html: `<uc-limit-bar label="December so far" value="1.42" max="2" mark="1.81" mark-label="An even pace today"
  words="On pace for about $1.57, within your $2.00" detail="$0.58 left, about $0.19 a day for the last 3 days."></uc-limit-bar>
<uc-limit-bar label="December so far" value="1.65" max="1.80" mark="1.63"
  words="Heading for about $1.83, over your $1.80" detail="To stay within it, keep to $0.05 a day for the last 3 days."></uc-limit-bar>
<uc-limit-bar label="December so far" value="1.20" max="1" detail="It starts again on 1 January."></uc-limit-bar>`,
    script: `bar.format = { style: "currency", currency: "USD" }
bar.value = 1.65
bar.max = 1.8
bar.mark = (1.8 * 28) / 31 // the 28th of 31 days
bar.words = "Heading for about $1.83, over your $1.80"`,
    setup: (root) => {
      for (const bar of root.querySelectorAll("uc-limit-bar")) bar.format = dollars;
    },
  },
  {
    id: "chat",
    group: "Whole chats",
    title: "<ai-chat>",
    intro:
      "A whole chat in one tag: give it a model that streams a reply, and it runs the conversation. This pretend model shows each kind of chunk: thinking, a tool call, text, sources and follow-ups; a question that waits for your answer (ask for a trip); an approval that waits for your decision (ask it to clean up); and a plan to accept, reject or revise (ask it to plan a surprise party); and several questions at once (ask for help picking a gift). Ask it to remind you to water the plants for a status card whose buttons work, or what reminders you have for a list. Ask it to show the usage limit to see the message box lock until it resets, or until you pick a way round it. Attach an image, a PDF or a text file with +, by pasting, or by dropping it anywhere on the chat (drop-target='chat'), and it reads them. Select words in a reply and press Quote to ask about them. Stop and Retry work too.",
    html: `<ai-chat class="sample-chat" floating drop-target="chat" slow-after="5" style="height: 34rem">
  <p slot="empty">Ask anything, attach a file, or try a suggestion.</p>
  <ai-composer attachments accept="image/*,application/pdf,text/*,.md,.csv,.json" max-files="5" max-size="10000000"></ai-composer>
</ai-chat>`,
    script: `chat.suggestions = ["What are custom elements?", "Plan a weekend trip", "Clean up my build folder", "Plan a surprise birthday party", "Help me pick a gift", "Remind me to water the plants", "Show me the usage limit", "Think it over slowly"]
chat.model = async function* ({ messages, prompt, signal }) {
  yield { type: "model", name: "Pretend 1.0" } // shown beside each reply's time
  const file = await readAttachment(prompt.files[0]) // { name, type, size, data (base64), url, text? }
  yield { type: "thinking", text: "Looking it up." }
  yield { type: "tool", id: "1", name: "web_search", input: { query } }
  yield { type: "tool-result", id: "1", summary: "Searched the web" }
  yield "Custom elements let you define your own tags [1]."
  yield { type: "sources", sources }
  const city = yield { type: "question", question: "Which city?", options: ["Paris", "Rome"] }
  const decision = yield { type: "approval", name: "run_command", input: "rm -rf dist" }
  const review = yield { type: "plan", heading: "Surprise party", plan, accepts: [{ value: "auto", label: "auto mode" }] }
  yield { type: "card", id: "water", heading: "Water the plants", status: "On", tone: "good", facts, actions } // doesn't wait
  yield { type: "cards", id: "reminders", heading: "Your reminders", items }
  yield { type: "notice", heading: "You've reached your usage limit", resetsAt, actions } // locks the box
}
chat.addEventListener("cardaction", (event) => {
  if (event.detail.value === "pause") chat.updateCard(event.detail.card, { status: "Paused", tone: "paused", actions: pausedActions })
})
chat.addEventListener("noticeaction", (event) => {
  if (event.detail.value === "extra") chat.unlock()
})
// Try another model on a slow reply: this page stops it, opens the Model menu, and asks again with the model picked.
chat.addEventListener("slowaction", (event) => {
  if (event.detail.value !== "model") return
  chat.stop()
  chat.composer.api.openChoice("model")
  chat.composer.addEventListener("modelchange", () => setTimeout(() => chat.retry()), { once: true })
})`,
    setup: (root) => {
      const chat = root.querySelector<HTMLElementTagNameMap["ai-chat"]>(".sample-chat")!;
      chat.suggestions = ["What are custom elements?", "Plan a weekend trip", "Clean up my build folder", "Plan a surprise birthday party", "Help me pick a gift", "Remind me to water the plants", "Show me the usage limit", "Think it over slowly"];
      chat.composer.models = [
        { value: "pretend", label: "Pretend 1.0" },
        { value: "pretend-fast", label: "Pretend Fast" },
      ];
      model = chat.composer.model;
      chat.composer.addEventListener("modelchange", (event) => (model = event.detail.value ?? undefined));
      chat.model = pretendChatModel;
      chat.addEventListener("slowaction", (event) => {
        if (event.detail.value !== "model") return;
        chat.stop();
        chat.composer.api.openChoice("model");
        chat.composer.addEventListener("modelchange", () => setTimeout(() => chat.retry()), { once: true });
      });
      chat.addEventListener("cardaction", (event) => {
        const next = nextReminderState[event.detail.value];
        if (next) chat.updateCard(event.detail.card, reminderStates[next]);
      });
      chat.addEventListener("noticeaction", (event) => {
        const notice = event.target as HTMLElementTagNameMap["ai-notice"];
        const { value } = event.detail;
        if (value === "upgrade") event.preventDefault();
        else if (value === "notify") notice.actions = notified(notice.actions);
        else chat.unlock();
      });
    },
  },
  {
    id: "syntax",
    group: "Replies",
    title: "Syntax colouring",
    intro:
      "Code blocks are coloured by a small built-in highlighter that never parses code as HTML. Each colour passes 4.5:1 contrast in light and dark. Set highlighter to your own function, or to null for plain code. Code too wide for its box, like the SQL on a phone, has a Wrap button; set wrap-code to start wrapped.",
    html: `<ai-message class="syntax-sample"></ai-message>
<ui-toggle default-pressed><button type="button" class="toggle-colouring">Colouring</button></ui-toggle>`,
    script: `message.wrapCode = true // start wide code wrapped
message.highlighter = null // plain code
message.highlighter = (code, language) => myHighlighter(code, language) // your own`,
    setup: (root) => {
      const message = root.querySelector<HTMLElementTagNameMap["ai-message"]>(".syntax-sample")!;
      message.text = [
        "```ts",
        "interface Chat { id: string; title: string }",
        "export async function load(id: string): Promise<Chat | null> {",
        "  const response = await fetch(`/api/chats/${id}`); // one request",
        "  return response.ok ? response.json() : null;",
        "}",
        "```",
        "",
        "```css",
        "@media (prefers-color-scheme: dark) {",
        "  ai-message { --ai-message-max-width: 70ch; color: #e8e8e8; }",
        "}",
        "```",
        "",
        "```bash",
        "$ npm install --save-dev vitest # tests",
        'echo "Built in $SECONDS seconds"',
        "```",
        "",
        "```python",
        "@dataclass",
        "class Chat:",
        "    title: str = \"New chat\"  # shown in the sidebar",
        "    def rename(self, title: str) -> None:",
        "        self.title = title",
        "```",
        "",
        "```sql",
        "SELECT title, updated_at FROM chats WHERE owner = 'me' ORDER BY updated_at DESC LIMIT 20;",
        "```",
        "",
        "```diff",
        "@@ -1,2 +1,2 @@",
        "-<ai-composer></ai-composer>",
        "+<ai-composer attachments voice></ai-composer>",
        "```",
      ].join("\n");
      // A ui-sdk Toggle keeps its name, "Colouring", and says whether it's pressed.
      root.querySelector(".toggle-colouring")!.closest("ui-toggle")!.addEventListener("pressedchange", (event) => {
        message.highlighter = event.detail.value ? highlight : null;
      });
    },
  },
  {
    id: "transcript",
    group: "Whole chats",
    title: "<ai-transcript>",
    intro:
      "The scrolling conversation. It follows a streaming reply while you're at the bottom, stays put if you scroll up to read, and offers Jump to latest. Screen readers hear each finished reply once.",
    html: `<ai-transcript class="short-transcript">
  <p slot="empty">No messages yet.</p>
</ai-transcript>
<ui-button><button type="button" class="add-reply">Add a long reply</button></ui-button>`,
    script: `<ai-transcript>
  <p slot="empty">What can I help with?</p>
  <!-- <ai-message> elements go here -->
</ai-transcript>`,
    setup: (root) => {
      const transcript = root.querySelector("ai-transcript")!;
      let count = 0;
      root.querySelector(".add-reply")!.closest("ui-button")!.addEventListener("action", () => {
        count += 1;
        const question = Object.assign(document.createElement("ai-message"), { from: "user" as const, text: `Question ${count}` });
        const reply = document.createElement("ai-message");
        transcript.append(question, reply);
        const paragraphs = Array.from({ length: 8 }, (_, index) => `Paragraph ${index + 1} of reply ${count}. Scroll up while this streams: the view stays where you put it.`);
        stream(reply, paragraphs.join("\n\n"));
      });
    },
  },
  {
    id: "chat-list",
    group: "Whole chats",
    title: "<ai-chat-list>",
    intro:
      "Saved chats for a sidebar: New chat, chats grouped by day, and Rename, Export and Delete in each chat's menu. Delete asks first. A chat's status shows under its title, like Needs your answer. The list shows the chats you give it; saving them is up to your page.",
    html: `<ai-chat-list class="sample-chats" actions="rename export delete" selected="today"></ai-chat-list>`,
    script: `list.chats = [{ id: "today", title: "Web components", updatedAt: Date.now() }, …]
list.chats = [{ id: "haiku", title: "A haiku", status: "Needs your answer" }] // shown under the title, like for a chat waiting on you
list.href = (chat) => \`#chat/\${chat.id}\` // optional: chats become links
list.addEventListener("chatnew", startNewChat)
list.addEventListener("chatrename", (event) => saveTitle(event.detail.value.id, event.detail.value.title))
list.addEventListener("chatdelete", (event) => removeChat(event.detail.value))`,
    setup: (root) => {
      const list = root.querySelector<HTMLElementTagNameMap["ai-chat-list"]>(".sample-chats")!;
      const now = Date.now();
      const dayLength = 24 * 60 * 60 * 1000;
      list.chats = [
        { id: "today", title: "Web components explained", updatedAt: now },
        { id: "haiku", title: "A haiku about custom elements", updatedAt: now - dayLength, status: "Needs your answer" },
        { id: "theme", title: "Dark mode colours for the composer", updatedAt: now - 3 * dayLength },
        { id: "trip", title: "Trip ideas for the team offsite", updatedAt: now - 40 * dayLength },
      ];
      let count = 0;
      list.addEventListener("chatselect", (event) => (list.selected = event.detail.value));
      list.addEventListener("chatnew", () => {
        count += 1;
        const id = `new-${count}`;
        list.chats = [{ id, title: `New chat ${count}`, updatedAt: Date.now() }, ...list.api.getChats()];
        list.selected = id;
      });
    },
  },
  {
    id: "saved-chats",
    group: "Whole chats",
    title: "Saved chats",
    intro:
      "createChatStore() keeps chats in this browser, and connectChats() keeps an <ai-chat> and an <ai-chat-list> in step with them. Send a message, press New chat and send another, then switch back: switching mid-reply stops and saves it, and the open chat comes back after a reload.",
    html: `<div class="saved-chats-demo">
  <ai-chat-list actions="rename delete"></ai-chat-list>
  <ai-chat style="height: 26rem"><p slot="empty">Send something, then start a new chat.</p></ai-chat>
</div>`,
    script: `import { connectChats, createChatStore } from "@samyakbhuta/ui-components/ai-chat-list"

const store = createChatStore({ key: "my-app-chats" })
connectChats({ chat, list, store })`,
    setup: (root) => {
      const chat = root.querySelector("ai-chat")!;
      const list = root.querySelector("ai-chat-list")!;
      chat.model = async function* ({ prompt, signal }) {
        for (const word of `You said: ${prompt.text}. This reply streams slowly, so you can switch chats while it comes in.`.split(" ")) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          if (signal.aborted) return;
          yield `${word} `;
        }
      };
      connectChats({ chat, list, store: createChatStore({ key: "components-saved-chats" }) });
    },
  },
  {
    id: "artifact",
    group: "Whole chats",
    title: "<ai-artifact> and <ai-artifact-list>",
    intro:
      "A page the AI made, like a calculator, in a panel beside the chat, with sharing and versions. Where there's no room for both, it covers everything, with Back to chat, and the browser's Back closes it too. The page runs in a locked-down frame. Press Open, then Share…, or go back to version 1. The list under it is for a sidebar, with Rename and Delete on each page.",
    html: `<div class="artifact-demo">
  <ai-chat></ai-chat>
  <ai-artifact></ai-artifact>
</div>
<ai-artifact-list actions="rename delete"></ai-artifact-list>`,
    script: `// The app fetches the page; the panel only shows it.
async function open(id, { version, focus } = {}) {
  if (panel.page?.id !== id) panel.page = null // "Opening…"
  Object.assign(panel, { loading: true, error: "" })
  panel.api.setOpen(true, { focus })
  try {
    panel.page = await getPage(id, version)
    // { id, title, version: 2, versions: [{ version: 2, savedAt }, { version: 1, savedAt }], shared: false, link, fullPage, html }
    // What sharing it means, in the dialog Share… opens:
    // shareInfo: { title, points: [{ icon: "link", label: "Anyone with the link can open it", detail: "They don't need to sign in" }], warning, note }
    // For your app's own page, never one an AI wrote: trustedSrc: "/my-page" in place of html. It gets no sandbox.
  } catch (error) {
    panel.error = error.message // shows Try again
  }
  panel.loading = false
}
chat.addEventListener("cardaction", (event) => open(event.detail.card, { focus: true }))
list.addEventListener("pageselect", (event) => open(event.detail.value, { focus: true }))
panel.addEventListener("pageversion", (event) => open(event.detail.value.id, event.detail.value))
panel.addEventListener("pageretry", (event) => open(event.detail.value))
// The button waits for the promise, then the panel says it worked, or why not.
panel.addEventListener("pageshare", (event) => event.detail.waitUntil(share(event.detail.value)))
panel.addEventListener("pageunshare", (event) => event.detail.waitUntil(stopSharing(event.detail.value)))
panel.addEventListener("pagerestore", (event) => event.detail.waitUntil(restore(event.detail.value)))`,
    setup: (root) => {
      const chat = root.querySelector("ai-chat")!;
      const panel = root.querySelector("ai-artifact")!;
      const list = root.querySelector("ai-artifact-list")!;
      const wait = () => new Promise((resolve) => setTimeout(resolve, 400));
      const minutes = 60_000;
      // What a server would keep.
      const pages: Record<string, { title: string; shared: boolean; versions: { version: number; savedAt: number; html: string }[] }> = {
        tip: {
          title: "Tip calculator",
          shared: false,
          versions: [
            { version: 1, savedAt: Date.now() - 50 * minutes, html: tipPage("Tip calculator", 10) },
            { version: 2, savedAt: Date.now() - 5 * minutes, html: tipPage("Split the bill", 15) },
          ],
        },
        packing: {
          title: "Packing list for Goa",
          shared: true,
          versions: [{ version: 1, savedAt: Date.now() - 3000 * minutes, html: packingPage }],
        },
      };
      const show = (id: string, version?: number) => {
        if (!pages[id]) {
          panel.error = "This page was deleted.";
          return;
        }
        const { title, shared, versions } = pages[id]!;
        const current = versions.find((entry) => entry.version === version) ?? versions.at(-1)!;
        panel.page = {
          id,
          title,
          shared,
          version: current.version,
          versions: versions.map(({ version, savedAt }) => ({ version, savedAt })),
          link: `https://pages.example/${id}`,
          shareInfo: {
            title: `Share “${title}”?`,
            points: [
              { icon: "link", label: "Anyone with the link can open it", detail: "They don't need to sign in" },
              { icon: "list", label: "They see changes you make later", detail: "The link always opens the newest version" },
              { icon: "hidden", label: "Your chat stays private", detail: "Only the page is shared" },
            ],
            warning: "Check the page for private details first, like your phone number or address.",
            note: "You can stop sharing at any time.",
          },
          html: current.html,
        };
        list.selected = id;
      };
      const showList = () => {
        list.pages = Object.entries(pages).map(([id, { title, versions }]) => ({ id, title, updatedAt: versions.at(-1)!.savedAt }));
      };
      const open = async (id: string, { version, focus }: { version?: number; focus?: boolean } = {}) => {
        if (panel.page?.id !== id) panel.page = null;
        Object.assign(panel, { loading: true, error: "" });
        panel.api.setOpen(true, { focus });
        await wait();
        show(id, version);
        panel.loading = false;
      };

      chat.messages = [
        { role: "user", text: "Make me a tip calculator for a group." },
        {
          role: "assistant",
          text: "Here it is. Type the bill and how many of you there are.",
          cards: [{ type: "card", id: "tip", heading: "Tip calculator", status: "Only you", actions: [{ value: "open", label: "Open", primary: true }] }],
        },
      ];
      chat.model = async function* () {
        yield "This pretend chat can't change the page. Try the panel's own buttons.";
      };
      chat.addEventListener("cardaction", (event) => void open(event.detail.card, { focus: true }));
      list.addEventListener("pageselect", (event) => void open(event.detail.value, { focus: true }));
      list.addEventListener("pagerename", (event) => {
        const { id, title } = event.detail.value;
        pages[id]!.title = title;
        if (panel.page?.id === id) panel.page = { ...panel.page, title };
        chat.updateCard(id, { heading: title });
      });
      list.addEventListener("pagedelete", (event) => {
        const id = event.detail.value;
        delete pages[id];
        if (panel.page?.id === id) panel.api.setOpen(false);
        chat.updateCard(id, { status: "Deleted", tone: "neutral", actions: [] });
      });
      panel.addEventListener("openchange", (event) => {
        if (!event.detail.value) list.selected = null;
      });
      panel.addEventListener("pageversion", (event) => event.detail.waitUntil(open(event.detail.value.id, event.detail.value)));
      const setShared = async (id: string, shared: boolean) => {
        await wait();
        pages[id]!.shared = shared;
        show(id, panel.page?.version);
        chat.updateCard(id, shared ? { status: "Shared", tone: "good" } : { status: "Only you", tone: "neutral" });
      };
      panel.addEventListener("pageshare", (event) => event.detail.waitUntil(setShared(event.detail.value, true)));
      panel.addEventListener("pageunshare", (event) => event.detail.waitUntil(setShared(event.detail.value, false)));
      panel.addEventListener("pagerestore", (event) => {
        const { id, version } = event.detail.value;
        const restore = async () => {
          await wait();
          const { versions } = pages[id]!;
          const next = versions.at(-1)!.version + 1;
          versions.push({ version: next, savedAt: Date.now(), html: versions.find((entry) => entry.version === version)!.html });
          show(id);
          showList();
          return `Brought back. It's now version ${next}.`;
        };
        event.detail.waitUntil(restore());
      });
      showList();
    },
  },
  {
    id: "slots",
    group: "Message box",
    title: "Your own buttons and footer",
    intro: 'Children with slot="start" or slot="end" go into the bar; slot="footer" replaces the hint line.',
    html: `<ai-composer>
  <ui-toggle slot="start">
    <button type="button" data-button="ghost">🌐 Web search</button>
  </ui-toggle>
  <small slot="footer">AI can make mistakes. Check important info.</small>
</ai-composer>`,
  },
  {
    id: "theme",
    group: "Message box",
    title: "Theming",
    intro: "Custom properties change the colors, corners and size. The component's CSS sits in a cascade layer, so your rules always win.",
    html: `<ai-composer class="branded" rows="3"></ai-composer>`,
    script: `.branded {
  --ai-composer-accent: #6d28d9;
  --ai-composer-accent-text: white;
  --ai-composer-radius: 0.5rem;
  --ai-composer-border: 2px solid #6d28d9;
  --ai-composer-max-height: 20rem;
}`,
  },
  {
    id: "localized",
    group: "Message box",
    title: "Translated, and Ctrl+Enter to send",
    intro: "strings replaces every built-in word. submit-on=\"mod-enter\" suits long prompts: Enter adds a line.",
    html: `<ai-composer lang="fr" voice attachments submit-on="mod-enter"
  label="Message" placeholder="Posez une question…">
</ai-composer>`,
    script: `composer.strings = {
  send: "Envoyer", stop: "Arrêter", attach: "Joindre des fichiers",
  voice: "Dictée", listening: "Écoute…", mode: "Mode",
  modEnterHint: (key) => \`\${key}+Entrée pour envoyer · Entrée pour un saut de ligne\`,
}`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      composer.strings = {
        send: "Envoyer",
        stop: "Arrêter",
        sendDisabled: "Écrivez un message pour l'envoyer",
        attach: "Joindre des fichiers",
        attachments: "Pièces jointes",
        voice: "Dictée",
        voiceUnsupported: "La dictée n'est pas disponible dans ce navigateur",
        listening: "Écoute…",
        mode: "Mode",
        modEnterHint: (key) => `${key}+Entrée pour envoyer · Entrée pour un saut de ligne`,
      };
      composer.modes = [
        { value: "auto", label: "Auto" },
        { value: "plan", label: "Plan" },
      ];
    },
  },
  {
    id: "rtl",
    group: "Message box",
    title: "Right to left",
    intro: "Layouts follow dir, so the bar mirrors for Arabic, Hebrew and Persian.",
    html: `<ai-composer dir="rtl" lang="ar" label="الرسالة" placeholder="اسأل أي شيء…" attachments></ai-composer>`,
    setup: (root) => {
      const composer = root.querySelector("ai-composer")!;
      composer.strings = { send: "إرسال", attach: "إرفاق ملفات", attachments: "المرفقات", enterHint: "Enter للإرسال · Shift+Enter لسطر جديد" };
      composer.modes = [
        { value: "auto", label: "تلقائي" },
        { value: "plan", label: "خطة" },
      ];
    },
  },
  {
    id: "two",
    group: "Message box",
    title: "Two on one page",
    intro: "Each composer has its own ids. label names the prompt and the group around it, so screen readers and agents can tell them apart.",
    html: `<ai-composer label="Prompt"></ai-composer>
<ai-composer label="Reply to review" placeholder="Leave a comment…"></ai-composer>`,
  },
  {
    id: "thinking",
    group: "Replies",
    title: "<ai-thinking>",
    intro:
      "Shimmering text while the model works, an optional timer, and optional reasoning that opens from the summary. The last one shows what people who turn on Reduce motion see.",
    html: `<ai-thinking></ai-thinking>
<ai-thinking timer label="Searching files…"></ai-thinking>
<ai-thinking timer>Reading the question. Checking the files it mentions.</ai-thinking>
<ai-thinking timer data-finishes-after="3s">Weighing two approaches. Picking the simpler one.</ai-thinking>
<ai-thinking class="reduced-motion-preview"></ai-thinking>`,
    setup: (root) => {
      // This one finishes once its own clock reaches 3 seconds, leaving "Thought for 3s". Its clock
      // starts when the element is ready, which on a slow machine can be a while after this runs.
      const finishing = root.querySelector<HTMLElementTagNameMap["ai-thinking"]>("[data-finishes-after]")!;
      const check = setInterval(() => {
        if (finishing.api.getElapsed() < 3000) return;
        clearInterval(check);
        finishing.api.done();
      }, 50);
    },
  },
  {
    id: "data-table",
    group: "Data and forms",
    title: "<uc-data-table>",
    intro:
      "Columns and rows as plain data. Headings sort, the box searches every column (\"rene\" finds René), and the pages and checkboxes are ui-sdk's own Pagination and Checkbox.",
    html: `<uc-data-table caption="People" searchable selectable="multiple" page-size="5" locale="en-US"></uc-data-table>`,
    script: `table.columns = [
  { key: "name", label: "Name" },
  { key: "team", label: "Team" },
  { key: "role", label: "Role" },
  { key: "salary", label: "Salary", type: "currency", decimals: 0 },
  { key: "joined", label: "Joined", type: "date" },
]
table.rows = [{ id: "ada", name: "Ada Lovelace", team: "Research", role: "Senior", salary: 128000, joined: "2021-03-01" }, …]
table.addEventListener("selectedchange", (event) => console.log(event.detail.value)) // ["ada", "grace"]`,
    setup: (root) => {
      const table = root.querySelector<UcDataTableElement>("uc-data-table")!;
      table.columns = peopleColumns;
      table.rows = people;
    },
  },
  {
    id: "form",
    group: "Data and forms",
    title: "<uc-form>",
    intro:
      "A whole form from a list of fields, each a ui-sdk Field around ui-sdk's own control. Press Save while it's empty: the browser's checks show under each field, in your words where you gave some. A taken email shows the server's error.",
    html: `<uc-form label="New person" resettable></uc-form>`,
    script: `form.fields = [
  { name: "name", label: "Full name", required: true, span: "half", messages: { valueMissing: "Enter a name." } },
  { name: "email", label: "Email", type: "email", required: true, span: "half" },
  { name: "team", label: "Team", type: "select", required: true, options: ["Research", "Platform", "Design"] },
  { name: "role", label: "Role", type: "radio", options: ["Junior", "Senior", "Principal"] },
  { name: "remote", label: "Works remotely", type: "switch" },
]
form.addEventListener("formsubmit", async (event) => {
  form.busy = true
  const taken = await save(event.detail.value)
  form.busy = false
  if (taken) form.api.setErrors({ email: "That email is already taken." })
})`,
    setup: (root) => {
      const form = root.querySelector<UcFormElement>("uc-form")!;
      form.fields = personFields;
      form.addEventListener("formsubmit", (event) => {
        // A pretend server: a second to save, and Ada's email is taken.
        const { email } = event.detail.value;
        form.busy = true;
        setTimeout(() => {
          form.busy = false;
          if (people.some((person) => person.email === email)) form.api.setErrors({ email: "That email is already taken." });
          else form.defaultValue = {};
        }, 600);
      });
    },
  },
  {
    id: "data-and-form",
    group: "Data and forms",
    title: "A table and a form together",
    intro: "Select one person to edit them in the form. Save writes the row back, and the table keeps its sort, search and page.",
    html: `<div class="data-editor">
  <uc-data-table caption="Team" selectable="single" searchable page-size="6" locale="en-US"></uc-data-table>
  <uc-form label="Edit person" cancelable hidden></uc-form>
  <p class="data-editor-hint">Select a row to edit it.</p>
</div>`,
    script: `table.addEventListener("selectedchange", (event) => {
  const [key] = event.detail.value
  form.hidden = !key
  if (key) form.defaultValue = { ...rows.find((row) => row.id === key) }
})
form.addEventListener("formsubmit", (event) => {
  const key = table.api.getSelected()[0]
  rows = rows.map((row) => (row.id === key ? { ...row, ...event.detail.value } : row))
  table.rows = rows
})
form.addEventListener("formcancel", () => table.api.select(table.api.getSelected()[0], false))`,
    setup: (root) => {
      const table = root.querySelector<UcDataTableElement>("uc-data-table")!;
      const form = root.querySelector<UcFormElement>("uc-form")!;
      const hint = root.querySelector<HTMLElement>(".data-editor-hint")!;
      let rows = people.map((person) => ({ ...person }));
      table.columns = [...peopleColumns.slice(0, 3), { key: "remote", label: "Remote", format: (value) => (value ? "Yes" : "No") }];
      table.rows = rows;
      form.fields = personFields;
      form.strings = { submit: "Save changes" };
      const show = (key: string | undefined) => {
        form.hidden = !key;
        hint.hidden = Boolean(key);
        if (key) form.defaultValue = { ...rows.find((row) => row.id === key) };
      };
      table.addEventListener("selectedchange", (event) => show(event.detail.value[0]));
      form.addEventListener("formsubmit", (event) => {
        const key = table.api.getSelected()[0];
        rows = rows.map((row) => (row.id === key ? { ...row, ...event.detail.value } : row));
        table.rows = rows;
        // What was saved is the new starting point for Reset.
        form.defaultValue = { ...rows.find((row) => row.id === key) };
      });
      form.addEventListener("formcancel", () => {
        const key = table.api.getSelected()[0];
        if (key) table.api.select(key, false);
        show(undefined);
      });
    },
  },
];

const escape = (text: string) => text.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]!);

const main = document.querySelector<HTMLElement>("#app")!;
// The examples, grouped, in the order of GROUPS; within a group, in the order they're written.
const shown = GROUPS.flatMap((group) => demos.filter((demo) => demo.group === group));
const examplesNav = GROUPS.map(
  (group) => `<h2>${group}</h2>
        <ul>${shown
          .filter((demo) => demo.group === group)
          .map((demo) => `<li><a href="#${demo.id}">${escape(demo.title)}</a></li>`)
          .join("")}</ul>`,
).join("");
main.innerHTML = `
  <header class="docs-header">
    <a class="back" href="/">← Home</a>
    <div class="docs-title">
      <h1>AI chat components</h1>
      ${themePickerMarkup()}
    </div>
    <p>Live examples of all twenty chat components, from <code>&lt;ai-composer&gt;</code> to <code>&lt;ai-chat-list&gt;</code>, and the first ones beyond chat, <code>&lt;uc-data-table&gt;</code>, <code>&lt;uc-form&gt;</code>, <code>&lt;uc-settings&gt;</code>, <code>&lt;uc-daily-bars&gt;</code> and <code>&lt;uc-limit-bar&gt;</code>. Each has a <a href="/guides/components/ai-chat.html">README</a> with its full API.</p>
  </header>
  <nav class="docs-nav" aria-label="Examples">
    <details open>
      <summary>Jump to an example</summary>
      ${examplesNav}
    </details>
  </nav>
  <div class="docs-examples">
  ${shown
    .map(
      (demo) => `
    <section class="demo" id="${demo.id}" aria-labelledby="${demo.id}-title">
      <h2 id="${demo.id}-title">${escape(demo.title)}</h2>
      <p>${escape(demo.intro)}</p>
      <div class="demo-stage">${demo.html}</div>
      <p class="event-log" aria-live="off"></p>
      ${
        demo.noCode
          ? ""
          : `<details class="demo-code">
        <summary>Code</summary>
        <pre><code>${escape(demo.html)}</code></pre>
        ${demo.script ? `<pre><code>${escape(demo.script)}</code></pre>` : ""}
      </details>`
      }
    </section>`,
    )
    .join("")}
  </div>
`;

// On a narrow screen the list starts closed, so the page comes first, and closes again after a jump.
// On a wide one it's a sidebar that marks the example in view.
const nav = main.querySelector<HTMLElement>(".docs-nav")!;
const list = nav.querySelector("details")!;
const wide = matchMedia("(min-width: 72rem)");
const fitList = () => (list.open = wide.matches);
fitList();
wide.addEventListener("change", fitList);
nav.addEventListener("click", (event) => {
  if ((event.target as Element).closest("a") && !wide.matches) list.open = false;
});
const links = new Map([...nav.querySelectorAll<HTMLAnchorElement>("a")].map((link) => [link.hash.slice(1), link]));
const markInView = (id: string) => {
  for (const [key, link] of links) {
    if (key === id) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
};
const inView = new IntersectionObserver(
  (entries) => {
    const top = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (top) markInView(top.target.id);
  },
  { rootMargin: "0px 0px -70% 0px" },
);
for (const section of main.querySelectorAll(".demo")) inView.observe(section);

for (const demo of demos) {
  const section = document.getElementById(demo.id)!;
  demo.setup?.(section);
  logEvents(section);
}

setUpThemePicker();

// Each example's code gets a Copy button.
addCopyButtons(document, ".demo-code pre");

// For the browser console: try composer.value = "…" or composer.busy = true.
(window as unknown as { composers: AiComposerElement[] }).composers = [...document.querySelectorAll("ai-composer")];
