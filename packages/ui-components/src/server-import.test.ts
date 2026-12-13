// @vitest-environment node
import { expect, test } from "vitest";

test("importing the package on a server, with no DOM, does nothing and doesn't throw", async () => {
  expect(globalThis.HTMLElement).toBeUndefined();
  expect(globalThis.customElements).toBeUndefined();
  const all = await import("./index.ts");
  expect(Object.keys(all)).toEqual(expect.arrayContaining(["AiComposerElement", "AiMessageElement", "renderMarkdown"]));
  for (const entry of ["./ai-composer.ts", "./ai-message.ts", "./ai-transcript.ts", "./ai-thinking.ts", "./ai-tool-call.ts", "./ai-sources.ts", "./ai-suggestions.ts", "./ai-question.ts", "./ai-questions.ts", "./ai-approval.ts", "./ai-plan.ts", "./ai-notice.ts", "./ai-chat.ts", "./ai-chat-list.ts", "./uc-data-table.ts", "./uc-form.ts", "./market-price.ts", "./market-sparkline.ts", "./market-range.ts", "./market-holdings.ts", "./market-order.ts", "./highlight.ts"]) {
    await expect(import(entry)).resolves.toBeDefined();
  }
});
