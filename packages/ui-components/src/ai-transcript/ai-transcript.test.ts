import { checkServer, mount as mountPrimitive, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, onTestFinished, test } from "vitest";
import "../ai-message/ai-message.ts";
import "../ai-approval/ai-approval.ts";
import "../ai-notice/ai-notice.ts";
import "../ai-plan/ai-plan.ts";
import "../ai-questions/ai-questions.ts";
import "../ai-question/ai-question.ts";
import "../ai-composer/ai-composer.ts";
import "./ai-transcript.ts";
import type { AiTranscriptElement, MessageQuoteDetail } from "./ai-transcript.ts";
import { transcript as transcriptPrimitive } from "./transcript.ts";

async function mount(markup = "<ai-transcript></ai-transcript>") {
  document.body.insertAdjacentHTML("beforeend", markup);
  const transcript = document.body.lastElementChild as AiTranscriptElement;
  await settle();
  return {
    transcript,
    // ui-sdk's shared polite live region, where `announce` writes for screen readers.
    announced: () => document.querySelector("[data-ui-sdk-announcer='']")?.textContent ?? "",
    parts: () => [...transcript.children].map((child) => (child as HTMLElement).dataset.part ?? child.tagName.toLowerCase()),
  };
}

/** Lets a moment pass: ui-sdk's live region writes 100ms after it's asked. */
const frame = () => new Promise((resolve) => setTimeout(resolve, 150));

test("it's a named, focusable region that isn't a live region itself", async () => {
  const { transcript } = await mount();
  expect(transcript.getAttribute("role")).toBe("region");
  expect(transcript.getAttribute("aria-label")).toBe("Conversation");
  expect(transcript.tabIndex).toBe(0);
  expect(transcript.hasAttribute("aria-live")).toBe(false);

  transcript.strings = { label: "Chat", jump: "Latest" };
  expect(transcript.getAttribute("aria-label")).toBe("Chat");
  expect(transcript.querySelector("[data-part='jump']")!.textContent).toBe("Latest");

  const named = await mount('<ai-transcript aria-label="Support chat"></ai-transcript>');
  expect(named.transcript.getAttribute("aria-label")).toBe("Support chat");
});

test("its own parts stay after the messages", async () => {
  const { transcript, parts } = await mount('<ai-transcript><p slot="empty">Ask me anything</p></ai-transcript>');
  transcript.append(document.createElement("ai-message"), document.createElement("ai-message"));
  await settle();
  expect(parts()).toEqual(["p", "ai-message", "ai-message", "jump-bar"]);
});

test("it's busy while a message streams, and reads each finished reply out once", async () => {
  const { transcript, announced } = await mount();
  const user = Object.assign(document.createElement("ai-message"), { from: "user" as const, text: "Hi" });
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(user, reply);
  await settle();
  expect(transcript.getAttribute("aria-busy")).toBe("true");

  reply.appendText("Hello **there**.");
  reply.done();
  await frame();
  expect(transcript.hasAttribute("aria-busy")).toBe(false);
  expect(announced()).toBe("Hello there.");

  // Tool calls between the words announce themselves, so they're left out.
  const steps = document.createElement("ai-message");
  steps.streaming = true;
  transcript.append(steps);
  steps.text = "First.Then.";
  steps.inserts = [{ element: Object.assign(document.createElement("div"), { textContent: "Ran it" }), at: 6 }];
  steps.done();
  await frame();
  expect(announced()).toBe("First. Then.");

  transcript.strings = { reply: (text) => `Reply: ${text}` };
  const second = document.createElement("ai-message");
  second.streaming = true;
  transcript.append(second);
  second.text = "Again.";
  second.done();
  await frame();
  expect(announced()).toBe("Reply: Again.");
});

test("a reply that asks a question is read out with it, so people know it's waiting on them", async () => {
  const { transcript, announced } = await mount();
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(reply);
  reply.text = "First, a question.";
  const question = document.createElement("ai-question");
  question.slot = "footer";
  question.question = "Which city?";
  question.options = ["Paris", "Rome"];
  reply.append(question);
  reply.done();
  await frame();
  expect(announced()).toBe("First, a question. Which city? Waiting for your answer.");

  // An answered question isn't read out again.
  question.answer = { value: "Rome", labels: ["Rome"], other: null };
  transcript.strings = { waiting: (asked) => `Question: ${asked}` };
  reply.streaming = true;
  reply.done();
  await frame();
  expect(announced()).toBe("First, a question.");
});

test("a reply that asks for approval is read out with it", async () => {
  const { transcript, announced } = await mount();
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(reply);
  reply.text = "I'll clear the build folder.";
  const approval = document.createElement("ai-approval");
  approval.slot = "footer";
  approval.label = "Run a command";
  reply.append(approval);
  await settle();
  reply.done();
  await frame();
  expect(announced()).toBe("I'll clear the build folder. Run a command Waiting for your approval.");
});

test("a reply that proposes a plan is read out with it", async () => {
  const { transcript, announced } = await mount();
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(reply);
  reply.text = "Here's my plan.";
  const plan = document.createElement("ai-plan");
  plan.slot = "footer";
  plan.heading = "Clean up the build";
  reply.append(plan);
  await settle();
  reply.done();
  await frame();
  expect(announced()).toBe("Here's my plan. Clean up the build Waiting for your review.");
});

test("a reply that asks several questions is read out as one set", async () => {
  const { transcript, announced } = await mount();
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(reply);
  reply.text = "A few questions first.";
  const set = document.createElement("ai-questions");
  set.slot = "footer";
  set.questions = [
    { question: "Who is it for?", options: ["A friend"] },
    { question: "Budget?", options: ["Under £20"] },
  ];
  reply.append(set);
  await settle();
  reply.done();
  await frame();
  expect(announced()).toBe("A few questions first. 2 questions, starting with: Who is it for? Waiting for your answers.");
});

test('announce="none" keeps replies quiet', async () => {
  const { transcript, announced } = await mount('<ai-transcript announce="none"></ai-transcript>');
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(reply);
  reply.text = "Quiet";
  reply.done();
  await frame();
  expect(announced()).toBe("");
});

test("it follows new content until scrolled up, and a new message of yours follows again", async () => {
  const { transcript } = await mount("<ai-transcript><ai-message></ai-message></ai-transcript>");
  expect(transcript.api.isFollowing()).toBe(true);

  // jsdom has no layout, so give the element sizes to scroll with.
  let top = 0;
  Object.defineProperties(transcript, {
    scrollHeight: { get: () => 1000, configurable: true },
    clientHeight: { get: () => 300, configurable: true },
    scrollTop: { get: () => top, set: (value: number) => (top = Math.min(value, 700)), configurable: true },
  });
  transcript.api.scrollToLatest();
  // A browser fires scroll when code scrolls; jsdom doesn't.
  transcript.dispatchEvent(new Event("scroll"));
  expect(top).toBe(700);
  // The box just got its size: a scroll before the next frame would be the layout's, not the reader's.
  await frame();

  top = 400;
  transcript.dispatchEvent(new Event("scroll"));
  expect(transcript.api.isFollowing()).toBe(false);
  expect((transcript.querySelector("[data-part='jump']") as HTMLElement).hidden).toBe(false);

  transcript.append(document.createElement("ai-message"));
  await settle();
  expect(top).toBe(400);

  transcript.append(Object.assign(document.createElement("ai-message"), { from: "user" as const }));
  await settle();
  expect(transcript.api.isFollowing()).toBe(true);
  expect(top).toBe(700);
  expect((transcript.querySelector("[data-part='jump']") as HTMLElement).hidden).toBe(true);
});

test("empty, it stays at its top and still follows the first message, unless code let go", async () => {
  const { transcript } = await mount('<ai-transcript><p slot="empty">Ask me anything</p></ai-transcript>');
  const at = sized(transcript);
  at.top = 700;
  transcript.append(Object.assign(document.createElement("p"), { slot: "empty" }));
  await settle();
  expect(at.top).toBe(0);
  expect(transcript.api.isFollowing()).toBe(true);
  expect((transcript.querySelector("[data-part='jump']") as HTMLElement).hidden).toBe(true);

  transcript.append(document.createElement("ai-message"));
  await settle();
  expect(at.top).toBe(700);
  expect(transcript.api.isFollowing()).toBe(true);

  const second = await mount();
  const other = sized(second.transcript);
  second.transcript.api.release();
  expect(second.transcript.api.isFollowing()).toBe(false);
  second.transcript.append(document.createElement("ai-message"));
  await settle();
  expect(other.top).toBe(0);
});

test("it marks when it's scrolled to the top, for the fade at its top edge", async () => {
  const { transcript } = await mount();
  const at = sized(transcript);
  expect(transcript.hasAttribute("data-at-y-start")).toBe(true);

  at.top = 120;
  transcript.dispatchEvent(new Event("scroll"));
  await settle();
  expect(transcript.hasAttribute("data-at-y-start")).toBe(false);

  at.top = 0;
  transcript.dispatchEvent(new Event("scroll"));
  await settle();
  expect(transcript.hasAttribute("data-at-y-start")).toBe(true);
});

test("a reply with a notice, like a usage limit, is read out with it, and the notice doesn't announce itself too", async () => {
  const { transcript, announced } = await mount();
  // Everything the shared live region says, as it says it.
  const said: string[] = [];
  const recorder = new MutationObserver((records) => {
    for (const record of records) {
      if (!(record.target instanceof Element) || !record.target.closest("[aria-live]")) continue;
      for (const node of record.addedNodes) if (node.textContent) said.push(node.textContent);
    }
  });
  recorder.observe(document.body, { childList: true, subtree: true });
  onTestFinished(() => recorder.disconnect());
  const reply = document.createElement("ai-message");
  reply.streaming = true;
  transcript.append(reply);
  const notice = document.createElement("ai-notice");
  notice.slot = "footer";
  notice.heading = "You've reached your usage limit";
  notice.text = "Upgrade, or wait until it resets";
  reply.append(notice);
  await settle();
  reply.done();
  await frame();
  expect(announced()).toBe("You've reached your usage limit. Upgrade, or wait until it resets.");
  // The notice itself stays quiet inside a transcript: the limit is said once, with the reply.
  await frame();
  expect(said.filter((words) => words.includes("usage limit"))).toEqual(["You've reached your usage limit. Upgrade, or wait until it resets."]);
});

test("`waiting` is the newest card still waiting on the person, and the jump button says what for", async () => {
  const { transcript } = await mount(`<ai-transcript>
    <ai-message><ai-question slot="footer" question="Which city?" answered></ai-question></ai-message>
    <ai-message><ai-notice slot="footer" heading="A new model" tone="info"></ai-notice></ai-message>
    <ai-message><ai-approval slot="footer" name="run_command"></ai-approval></ai-message>
  </ai-transcript>`);
  // An answered question and an info notice don't count.
  expect(transcript.api.getWaiting()?.localName).toBe("ai-approval");

  transcript.querySelector("ai-approval")!.setAttribute("decided", "");
  expect(transcript.api.getWaiting()).toBeNull();

  // A set's own questions count as the set.
  transcript.insertAdjacentHTML("beforeend", `<ai-message><ai-questions slot="footer"></ai-questions></ai-message>`);
  const set = transcript.querySelector("ai-questions")!;
  set.append(Object.assign(document.createElement("ai-question"), { question: "Which day?" }));
  expect(transcript.api.getWaiting()).toBe(set);

  // Pretend the set is below the view: the jump button points to it, in words that can be changed.
  const jump = transcript.querySelector<HTMLButtonElement>("[data-part='jump']")!;
  set.getBoundingClientRect = () => ({ top: 900, bottom: 1000, left: 0, right: 100, width: 100, height: 100, x: 0, y: 900, toJSON() {} });
  set.getClientRects = () => [set.getBoundingClientRect()] as unknown as DOMRectList;
  transcript.strings = { jumpWaiting: (kind) => `En attente (${kind})` };
  expect(jump.hidden).toBe(false);
  expect(jump.hasAttribute("data-waiting")).toBe(true);
  expect(jump.textContent).toBe("En attente (answer)");

  set.setAttribute("answered", "");
  await settle();
  expect(jump.hasAttribute("data-waiting")).toBe(false);
  expect(jump.textContent).toBe("Jump to latest");
});

test("with `quotable`, selecting words in a message offers Quote, which fires messagequote and quotes into the composer named by `for`", async () => {
  const { transcript } = await mount(`<ai-transcript quotable for="box">
    <ai-message from="user">What are custom elements?</ai-message>
    <ai-message>Custom elements are **your own** HTML tags.</ai-message>
  </ai-transcript>`);
  document.body.insertAdjacentHTML("beforeend", `<ai-composer id="box"></ai-composer>`);
  await settle();
  const composer = document.querySelector("ai-composer")!;
  const quote = transcript.querySelector<HTMLButtonElement>("[data-part='quote-button']")!;
  const quoted: { text: string; from: string }[] = [];
  transcript.addEventListener("messagequote", (event) => quoted.push({ text: event.detail.value.text, from: event.detail.value.from }));

  const select = async (node: Node, start: number, endNode: Node, end: number) => {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(endNode, end);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    await frame();
  };
  expect(quote.hidden).toBe(true);
  const reply = transcript.querySelectorAll("ai-message")[1].querySelector("[data-part='body'] p")!;
  await select(reply.firstChild!, 0, reply.lastChild!, reply.lastChild!.textContent!.length);
  expect(quote.hidden).toBe(false);
  expect(quote.textContent).toBe("Quote");

  quote.click();
  expect(quoted).toEqual([{ text: "Custom elements are your own HTML tags.", from: "assistant" }]);
  expect(composer.quotes).toEqual([{ text: "Custom elements are your own HTML tags.", from: "assistant" }]);
  expect(quote.hidden).toBe(true);
  expect(document.getSelection()!.isCollapsed).toBe(true);

  // Cancelling the event leaves the composer to the app.
  transcript.addEventListener("messagequote", (event) => event.preventDefault(), { once: true });
  const asked = transcript.querySelector("ai-message[from='user'] [data-part='body'] p")!;
  await select(asked.firstChild!, 0, asked.firstChild!, 4);
  quote.click();
  expect(quoted.at(-1)).toEqual({ text: "What", from: "user" });
  expect(composer.quotes).toHaveLength(1);

  // Words across two messages, or outside a message's text, aren't offered.
  await select(asked.firstChild!, 0, reply.firstChild!, 3);
  expect(quote.hidden).toBe(true);

  // Without `quotable`, nothing is offered.
  transcript.quotable = false;
  await select(reply.firstChild!, 0, reply.firstChild!, 6);
  expect(quote.hidden).toBe(true);
  transcript.strings = { quote: "Citer" };
  expect(quote.textContent).toBe("Citer");
  composer.remove();
});

test("words in a card, like a plan or a tool call, can be quoted too, saying which card; buttons and the action row can't", async () => {
  const { transcript } = await mount(`<ai-transcript quotable>
    <ai-message>Here's my plan.<ai-plan slot="footer" heading="Surprise party" summary="Five steps."></ai-plan><ai-tool-call slot="header" name="run_command"></ai-tool-call></ai-message>
  </ai-transcript>`);
  await settle();
  const quote = transcript.querySelector<HTMLButtonElement>("[data-part='quote-button']")!;
  const quoted: { text: string; source?: string }[] = [];
  transcript.addEventListener("messagequote", (event) => quoted.push({ text: event.detail.value.text, source: event.detail.value.source }));
  const select = async (node: Node, start = 0, end = node.textContent!.length) => {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    await frame();
  };
  const textIn = (element: Element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, { acceptNode: (node) => (node.nodeValue!.trim() ? 1 : 3) });
    return walker.nextNode()!;
  };

  await select(textIn(transcript.querySelector("ai-plan [data-part='summary']")!));
  expect(quote.hidden).toBe(false);
  quote.click();
  expect(quoted.at(-1)).toEqual({ text: "Five steps.", source: "Plan: Surprise party" });

  // The message's own text has no source.
  await select(textIn(transcript.querySelector("ai-message > [data-part='body']")!));
  quote.click();
  expect(quoted.at(-1)).toEqual({ text: "Here's my plan.", source: undefined });

  // A button's label isn't offered.
  await select(textIn(transcript.querySelector("ai-plan button")!));
  expect(quote.hidden).toBe(true);
  transcript.strings = { quoteSource: (kind, name) => `${kind}/${name}` };
  await select(textIn(transcript.querySelector("ai-plan [data-part='summary']")!));
  quote.click();
  expect(quoted.at(-1)!.source).toBe("plan/Surprise party");
});

test("agents see Quote and the jump button while they show, and can press them", async () => {
  const { transcript } = await mount(`<ai-transcript quotable for="box">
    <ai-message>Custom elements are your own HTML tags.</ai-message>
    <ai-message><ai-approval slot="footer" name="run_command"></ai-approval></ai-message>
  </ai-transcript>`);
  document.body.insertAdjacentHTML("beforeend", `<ai-composer id="box"></ai-composer>`);
  await settle();
  const composer = document.querySelector("ai-composer")!;
  // The bridge leaves out what isn't visible; jsdom has no layout, so count `hidden` as not visible here.
  const visible = Element.prototype.checkVisibility;
  Element.prototype.checkVisibility = function (this: Element) {
    return !this.closest("[hidden]");
  };
  onTestFinished(() => {
    Element.prototype.checkVisibility = visible;
  });
  const agent = createAgent();
  const labels = () => agent.snapshot().filter((entry) => !entry.offPage).map((entry) => entry.label);
  expect(labels()).not.toContain("Quote");
  expect(labels()).not.toContain("Jump to latest");
  // The conversation itself has nothing for an agent to do: it uses the messages and buttons in it.
  expect(agent.snapshot().some((entry) => entry.component === "transcript")).toBe(false);

  const words = transcript.querySelector("ai-message [data-part='body'] p")!.firstChild!;
  const range = document.createRange();
  range.setStart(words, 0);
  range.setEnd(words, 15);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  await frame();
  expect(labels()).toContain("Quote");
  const quoted = await agent.act({ steps: [{ ref: "Quote", action: "press" }] });
  expect(quoted.ok, quoted.error?.message).toBe(true);
  expect(composer.quotes.map((quote) => quote.text)).toEqual(["Custom elements"]);

  // Pretend the approval is below the view: the jump button names it, and pressing it goes to its first button.
  const card = transcript.querySelector("ai-approval")!;
  card.getBoundingClientRect = () => ({ top: 900, bottom: 1000, left: 0, right: 100, width: 100, height: 100, x: 0, y: 900, toJSON() {} });
  card.getClientRects = () => [card.getBoundingClientRect()] as unknown as DOMRectList;
  transcript.scrollTo = () => {};
  const allow = card.querySelector<HTMLButtonElement>("[data-part='allow'] button")!;
  allow.getClientRects = () => [card.getBoundingClientRect()] as unknown as DOMRectList;
  transcript.dispatchEvent(new Event("scroll"));
  await settle();
  expect(labels()).toContain("Waiting for your approval");
  const jumped = await agent.act({ steps: [{ ref: "Waiting for your approval", action: "press" }] });
  expect(jumped.ok, jumped.error?.message).toBe(true);
  expect(document.activeElement).toBe(allow);
});

/** Gives a transcript sizes to scroll with, since jsdom has no layout, and returns where it's scrolled to. */
function sized(transcript: AiTranscriptElement) {
  const at = { top: 0 };
  Object.defineProperties(transcript, {
    scrollHeight: { get: () => 1000, configurable: true },
    clientHeight: { get: () => 300, configurable: true },
    scrollTop: { get: () => at.top, set: (value: number) => (at.top = Math.min(value, 700)), configurable: true },
  });
  return at;
}

test("a key a widget in a message uses, like a question's arrows, keeps following; the conversation's own keys let go", async () => {
  const { transcript } = await mount();
  const reply = document.createElement("ai-message");
  const question = document.createElement("ai-question");
  question.slot = "footer";
  question.question = "Which city?";
  question.options = ["Paris", "Rome"];
  reply.append(question);
  transcript.append(reply);
  await settle();
  const at = sized(transcript);
  transcript.api.scrollToLatest();
  transcript.dispatchEvent(new Event("scroll"));
  expect(at.top).toBe(700);

  const radio = question.querySelector<HTMLElement>("[role='radio']")!;
  radio.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  await settle();
  expect(transcript.api.isFollowing()).toBe(true);
  expect(transcript.hasAttribute("data-following")).toBe(true);

  // The same key on the conversation itself is the reader scrolling up.
  transcript.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
  await settle();
  expect(transcript.api.isFollowing()).toBe(false);
  expect(transcript.hasAttribute("data-following")).toBe(false);
});

test("what a quote reports, and where the Quote button is placed", async () => {
  const { transcript } = await mount(`<ai-transcript quotable><ai-message>Hello there.</ai-message></ai-transcript>`);
  const details: MessageQuoteDetail[] = [];
  transcript.addEventListener("messagequote", (event) => details.push(event.detail));
  const message = transcript.querySelector("ai-message")!;
  const body = message.querySelector("[data-part='body'] p")!.firstChild!;
  const range = document.createRange();
  range.setStart(body, 0);
  range.setEnd(body, 5);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  await frame();
  const quote = transcript.querySelector<HTMLButtonElement>("[data-part='quote-button']")!;
  expect(quote.hidden).toBe(false);
  // Placed through custom properties the stylesheet reads, not inline top and left.
  expect(quote.style.top).toBe("");
  quote.click();
  await settle();
  expect(details).toEqual([expect.objectContaining({ value: { text: "Hello", message, from: "assistant" }, reason: "press" })]);
  // Quoting is the person's: the element offers no way to quote from code.
  expect((transcript.api as { quote?: unknown }).quote).toBeUndefined();
});

test("setting strings keeps the jump bar and the Quote button it built", async () => {
  const { transcript } = await mount();
  const bar = transcript.querySelector("[data-part='jump-bar']");
  const quote = transcript.querySelector("[data-part='quote-button']");
  transcript.strings = { jump: "Latest", quote: "Cite" };
  await settle();
  expect(transcript.querySelector("[data-part='jump-bar']")).toBe(bar);
  expect(transcript.querySelectorAll("[data-part='jump-bar']")).toHaveLength(1);
  expect(transcript.querySelector("[data-part='quote-button']")).toBe(quote);
  expect(quote!.textContent).toBe("Cite");
  expect(transcript.querySelector("[data-part='jump-label']")!.textContent).toBe("Latest");
});

test("the primitive renders on a server, and reports a quote and being busy", async () => {
  checkServer(transcriptPrimitive, { quotable: true }, "<root></root>");
  const quotes: string[] = [];
  const view = mountPrimitive(transcriptPrimitive, { onQuote: (value) => quotes.push(value.text) }, "<root></root>");
  try {
    expect(view.part("root")!.hasAttribute("data-following")).toBe(true);
    view.api.setBusy(true);
    await view.settle();
    expect(view.part("root")!.getAttribute("aria-busy")).toBe("true");
    const message = document.createElement("ai-message");
    expect(view.api.quote({ text: "Hi", message, from: "user" })).toBe(true);
    expect(quotes).toEqual(["Hi"]);
    view.api.say("Done");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(view.announced).toContain("Done");
  } finally {
    view.unmount();
  }
});
