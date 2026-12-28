// Type tests for `@samyakbhuta/ui-components/vue`: what vue-tsc checks a template against.
import type {} from "@samyakbhuta/ui-components/vue";
import type { GlobalComponents } from "vue";

type Props<Tag extends keyof GlobalComponents> = InstanceType<GlobalComponents[Tag]>["$props"];
type Emit<Tag extends keyof GlobalComponents> = InstanceType<GlobalComponents[Tag]>["$emit"];

export const composer: Props<"ai-composer"> = {
  attachments: true,
  voice: "hide",
  "max-files": "3",
  "submit-on": "enter",
  class: "composer",
  modes: [{ value: "chat", label: "Chat" }],
};
export const message: Props<"ai-message"> = { from: "user", actions: ["copy", "edit"], feedback: null };
export const suggestions: Props<"ai-suggestions"> = { for: "box", suggestions: ["Hi"], action: "fill" };
export const limit: Props<"uc-limit-bar"> = { value: 1.4, max: 2, noHeader: true };
export const settings: Props<"uc-settings"> = { shortcut: "mod+,", links: [{ label: "API keys", href: "/keys" }] };

declare const emitComposer: Emit<"ai-composer">;
const prompt = { text: "", files: [], references: [] };
emitComposer("promptsubmit", new CustomEvent("promptsubmit", { detail: { value: prompt, reason: "press", source: "mouse", ...prompt } }));
declare const emitSuggestions: Emit<"ai-suggestions">;
emitSuggestions("suggestionselect", new CustomEvent("suggestionselect", { detail: { value: "a", reason: "press", source: "mouse" } }));

// @ts-expect-error status takes running, done or error
export const badToolCall: Props<"ai-tool-call"> = { status: "finished" };
// @ts-expect-error layout is chips or list
export const badSuggestions: Props<"ai-suggestions"> = { layout: "grid" };
// @ts-expect-error ai-suggestions fires no promptsubmit
emitSuggestions("promptsubmit", new CustomEvent("promptsubmit"));
