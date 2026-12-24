import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { expect, test, vi } from "vitest";
import "./ai-message.ts";
import type { AiMessageElement } from "./ai-message.ts";
import { renderMarkdown } from "./markdown.ts";

const html = (source: string) => {
  const host = document.createElement("div");
  host.append(...renderMarkdown(source).map((block) => block.node));
  return host.innerHTML;
};

/** What ui-sdk's shared live region says, where `announce` writes for screen readers, 100ms after it's asked. */
/** What a button's tooltip says, when it's the button's name rather than a description beside it. */
const tip = (button: Element) => {
  const content = button.closest("ui-tooltip")?.querySelector(":scope > ui-tooltip-content");
  const text = content?.textContent || undefined;
  const describes = Boolean(content?.id) && (button.getAttribute("aria-describedby")?.split(" ") ?? []).includes(content!.id);
  return { name: !describes && text === button.getAttribute("aria-label") ? text : undefined, description: describes ? text : undefined };
};
const tipName = (button: Element) => tip(button).name;

const announced = () => [...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ");

async function mount(markup: string, setup?: (message: AiMessageElement) => void) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const message = document.body.lastElementChild as AiMessageElement;
  setup?.(message);
  await settle();
  return { message, body: () => message.querySelector("[data-part='body']")! };
}

test("Markdown renders paragraphs, emphasis, code, links and line breaks", () => {
  expect(html("Hello **bold** and *em* and _em_ and ~~gone~~ and `a < b`.\nNext line")).toBe(
    "<p>Hello <strong>bold</strong> and <em>em</em> and <em>em</em> and <del>gone</del> and <code>a &lt; b</code>.<br>Next line</p>",
  );
  expect(html("See [the docs](https://example.com/a_(b)) or https://example.com/x.")).toBe(
    '<p>See <a href="https://example.com/a_(b)" target="_blank" rel="noopener noreferrer">the docs</a> or ' +
      '<a href="https://example.com/x" target="_blank" rel="noopener noreferrer">https://example.com/x</a>.</p>',
  );
  expect(html("snake_case_name and 2*3*4 stay as they are, \\*escaped\\*")).toBe(
    "<p>snake_case_name and 2*3*4 stay as they are, *escaped*</p>",
  );
  expect(html("**bold with *nested em***")).toBe("<p><strong>bold with <em>nested em</em></strong></p>");
});

test("Markdown renders headings, lists, quotes, rules, tables and code blocks", () => {
  expect(html("# Title\n\n## Part")).toBe("<h3>Title</h3><h4>Part</h4>");
  expect(html("- one\n- two\n  - nested\n- three")).toBe("<ul><li>one</li><li>two<ul><li>nested</li></ul></li><li>three</li></ul>");
  expect(html("3. three\n4. four")).toBe('<ol start="3"><li>three</li><li>four</li></ol>');
  expect(html("> quoted\n> **text**")).toBe("<blockquote><p>quoted<br><strong>text</strong></p></blockquote>");
  expect(html("a\n\n---\n\nb")).toBe("<p>a</p><hr><p>b</p>");
  expect(html("| Name | Size |\n|:--|--:|\n| a.txt | 2 B |")).toBe(
    '<div data-part="table" tabindex="0" role="region" aria-label="Name, Size"><table><thead><tr>' +
      '<th scope="col" style="text-align: left;">Name</th><th scope="col" style="text-align: right;">Size</th></tr></thead>' +
      '<tbody><tr><td style="text-align: left;">a.txt</td><td style="text-align: right;">2 B</td></tr></tbody></table></div>',
  );
  const code = html("```ts\nconst a = 1 < 2;\n```");
  expect(code).toContain('<span data-part="code-language">ts</span>');
  expect(code).toContain('aria-label="Copy ts code"');
  expect(code).toContain('<pre><code class="language-ts">const a = 1 &lt; 2;</code></pre>');
  // A fence that hasn't closed yet, as mid-stream, is still a code block.
  expect(html("```js\nlet x")).toContain('<code class="language-js">let x</code>');
});

test("headings start at h3 and never skip a level, whatever levels the reply wrote", () => {
  const levels = (source: string) => {
    const host = document.createElement("div");
    host.innerHTML = html(source);
    return [...host.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((heading) => `${heading.localName} ${heading.textContent}`);
  };
  expect(levels("### A\n\n#### B\n\n### C")).toEqual(["h3 A", "h4 B", "h3 C"]);
  expect(levels("# A\n\n### B\n\n### C\n\n## D\n\n###### E")).toEqual(["h3 A", "h4 B", "h4 C", "h4 D", "h5 E"]);
  // A higher heading later doesn't move the ones before it, which may have streamed in already.
  expect(levels("### A\n\n# B\n\n## C")).toEqual(["h3 A", "h3 B", "h4 C"]);
  expect(levels("# A\n## B\n### C\n#### D\n##### E")).toEqual(["h3 A", "h4 B", "h5 C", "h6 D", "h6 E"]);
  // Quoted and listed headings go under the one around them, and leave the outline as it was.
  expect(levels("## A\n\n> # Q\n> ### R\n\n- # L\n\n## B\n\n### C")).toEqual(["h3 A", "h4 Q", "h5 R", "h4 L", "h3 B", "h4 C"]);
});

test("a message's headings are one outline, across quotes and new text", async () => {
  const { message, body } = await mount("<ai-message></ai-message>", (m) => {
    m.text = "## Intro\n\n### Part";
    m.quotes = [{ text: "said before", at: 10 }];
  });
  const headings = () => [...body().querySelectorAll("h3, h4, h5, h6")].map((heading) => `${heading.localName} ${heading.textContent}`);
  expect(headings()).toEqual(["h3 Intro", "h4 Part"]);
  message.quotes = undefined;
  // The same heading, without the one above it.
  message.text = "Intro\n\n### Part";
  await settle();
  expect(headings()).toEqual(["h3 Part"]);
});

test("each code block has a Wrap toggle, kept while the reply streams on, and wrap-code sets where it starts", async () => {
  const { message, body } = await mount("<ai-message streaming></ai-message>", (m) => (m.text = "```ts\nlet a;\n```\n\n```js\nlet b"));
  const wraps = () => [...body().querySelectorAll("pre")].map((pre) => pre.hasAttribute("data-wrap"));
  const toggles = () => [...body().querySelectorAll<HTMLElement>("[data-part='code-wrap'] button")];
  const pressed = () => toggles().map((button) => button.getAttribute("aria-pressed"));
  expect(toggles().map((button) => button.getAttribute("aria-label"))).toEqual(["Wrap ts code", "Wrap js code"]);
  expect(wraps()).toEqual([false, false]);

  toggles()[1].click();
  await settle();
  expect(wraps()).toEqual([false, true]);
  message.appendText(" = 1;\n```");
  message.done();
  await settle();
  expect(body().textContent).toContain("let b = 1;");
  expect(wraps()).toEqual([false, true]);
  expect(pressed()).toEqual(["false", "true"]);

  // The setting applies to every block, and other text starts from it.
  message.wrapCode = true;
  await settle();
  expect(wraps()).toEqual([true, true]);
  expect(pressed()).toEqual(["true", "true"]);
  toggles()[0].click();
  await settle();
  expect(wraps()).toEqual([false, true]);
  message.text = "```ts\nother\n```";
  await settle();
  expect(wraps()).toEqual([true]);
});

test("Markdown never runs HTML or scripts from the text", () => {
  const attacks = [
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    "[click](javascript:alert(1))",
    "[click](JaVaScRiPt:alert(1))",
    "[click](data:text/html,<script>alert(1)</script>)",
    '`<b onclick="x">`',
    "| <img src=x onerror=1> |\n|---|\n| x |",
    "```\n</code><script>alert(1)</script>\n```",
  ];
  for (const attack of attacks) {
    const host = document.createElement("div");
    host.append(...renderMarkdown(attack).map((block) => block.node));
    expect(host.querySelector("script, img, [onerror], [onclick]"), attack).toBeNull();
    expect([...host.querySelectorAll("a")].every((a) => /^https?:|^mailto:/.test(a.getAttribute("href")!)), attack).toBe(true);
  }
  expect(html("[click](javascript:alert(1))")).toBe("<p>click</p>");
  expect(html("<b>not bold</b>")).toBe("<p>&lt;b&gt;not bold&lt;/b&gt;</p>");
});

test("deep nesting is capped, so a hostile reply can't hang the page", () => {
  const started = performance.now();
  const host = document.createElement("div");
  host.append(...renderMarkdown(">".repeat(5000) + " deep").map((block) => block.node));
  host.append(...renderMarkdown(Array.from({ length: 200 }, (_, depth) => `${"  ".repeat(depth)}- level ${depth}`).join("\n")).map((block) => block.node));
  host.append(...renderMarkdown("*".repeat(2000) + "x" + "*".repeat(2000)).map((block) => block.node));
  expect(host.querySelectorAll("blockquote").length).toBeLessThanOrEqual(10);
  expect(host.querySelectorAll("ul").length).toBeLessThanOrEqual(10);
  expect(performance.now() - started).toBeLessThan(2000);
});

test("an assistant message renders Markdown, a user message plain text", async () => {
  const assistant = await mount("<ai-message>**Hi** there</ai-message>");
  expect(assistant.body().innerHTML).toBe("<p><strong>Hi</strong> there</p>");
  // Unset reads back undefined, and means an assistant's message.
  expect(assistant.message.from).toBeUndefined();
  expect(within(assistant.message).getByRole("button", { name: "Retry" })).toBeTruthy();

  const user = await mount('<ai-message from="user"></ai-message>', (message) => (message.text = "**literally**\n\nTwo"));
  expect(user.body().innerHTML).toBe("<p>**literally**</p><p>Two</p>");

  user.message.format = "markdown";
  expect(user.body().innerHTML).toBe("<p><strong>literally</strong></p><p>Two</p>");
});

test("what's set before it's on the page is kept, and setting strings later keeps it all", async () => {
  const message = document.createElement("ai-message");
  message.text = "Kept **text**";
  message.time = new Date();
  message.versions = 2;
  message.feedback = "good";
  message.setAttribute("actions", "copy retry feedback");
  document.body.append(message);
  await settle();
  const body = message.querySelector("[data-part='body']")!;
  expect(body.textContent).toBe("Kept text");
  expect(message.versions).toBe(2);
  expect(message.version).toBe(2);
  expect(message.time).toBeInstanceOf(Date);

  const paragraph = body.firstElementChild;
  const toolbar = message.querySelector("[data-part='actions']");
  message.strings = { copy: "Copier" };
  await settle();
  expect(message.text).toBe("Kept **text**");
  expect(message.feedback).toBe("good");
  expect(within(message).getByRole("button", { name: "Good response" }).getAttribute("aria-pressed")).toBe("true");
  expect(within(message).getByRole("button", { name: "Copier" })).toBeTruthy();
  // The same toolbar, and the text isn't rebuilt by words it doesn't use.
  expect(message.querySelector("[data-part='actions']")).toBe(toolbar);
  expect(body.firstElementChild).toBe(paragraph);
  message.remove();
});

test("text written inside indented HTML is dedented before rendering", async () => {
  const { body } = await mount(`<ai-message>
      - one
      - two
    </ai-message>`);
  expect(body().innerHTML).toBe("<ul><li>one</li><li>two</li></ul>");
});

test("streamed text renders once a frame, keeps finished blocks, and fires messagecomplete", async () => {
  const { message, body } = await mount("<ai-message streaming></ai-message>");
  const complete = vi.fn();
  message.addEventListener("messagecomplete", (event) => complete(event.detail.value));
  expect(message.getAttribute("aria-busy")).toBe("true");
  expect(message.hasAttribute("data-streaming")).toBe(true);
  expect((message.querySelector("[data-part='actions']") as HTMLElement).hidden).toBe(true);

  message.appendText("First paragraph.\n\nSec");
  message.appendText("ond");
  expect(body().children).toHaveLength(0);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const first = body().firstElementChild;
  expect(body().textContent).toBe("First paragraph.Second");

  message.appendText(" paragraph.");
  message.done();
  expect(complete).not.toHaveBeenCalled();
  await settle();
  expect(body().firstElementChild).toBe(first);
  expect(body().lastElementChild!.textContent).toBe("Second paragraph.");
  expect(message.hasAttribute("aria-busy")).toBe(false);
  expect((message.querySelector("[data-part='actions']") as HTMLElement).hidden).toBe(false);
  expect(complete).toHaveBeenCalledExactlyOnceWith("First paragraph.\n\nSecond paragraph.");

  // Setting another attribute doesn't start it streaming again, though the attribute is still there.
  message.setAttribute("model", "Sonnet 5.5");
  await settle();
  expect(message.streaming).toBe(false);
  expect(message.hasAttribute("data-streaming")).toBe(false);
});

test("appendText and done stay on the element, as the starters use them, and on api", async () => {
  const { message, body } = await mount("<ai-message></ai-message>", (message) => (message.streaming = true));
  message.appendText("Hello");
  message.api.appendText(" there");
  message.done();
  expect(body().textContent).toBe("Hello there");
  expect(message.streaming).toBe(false);
  message.api.fail("Oops");
  expect(message.error).toBe("Oops");
});

test("Copy copies the source, says so, and can be taken over", async () => {
  const user = userEvent.setup();
  const { message } = await mount("<ai-message>Some **text**</ai-message>");
  const copy = within(message).getByRole("button", { name: "Copy" });
  expect(within(message).getByRole("button", { name: "Retry" })).toBeDefined();

  await user.click(copy);
  await vi.waitFor(() => expect(copy.getAttribute("aria-label")).toBe("Copied"));
  // Its tooltip says so too, and stays open after the press.
  expect(tipName(copy)).toBe("Copied");
  expect(copy.closest("ui-tooltip")!.getAttribute("close-on-press")).toBe("false");
  expect(await navigator.clipboard.readText()).toBe("Some **text**");
  await vi.waitFor(() => expect(announced()).toContain("Copied"));

  const actions: string[] = [];
  message.addEventListener("messageaction", (event) => {
    actions.push(`${event.detail.value}:${event.detail.reason}`);
    event.preventDefault();
  });
  await user.click(within(message).getByRole("button", { name: "Retry" }));
  expect(actions).toEqual(["retry:press"]);
  // Cancelled, Copy doesn't copy.
  await navigator.clipboard.writeText("before");
  await user.click(within(message).getByRole("button", { name: "Copied" }));
  expect(await navigator.clipboard.readText()).toBe("before");
});

test("the actions are one ui-sdk Toolbar named Message actions, with one tab stop", async () => {
  const user = userEvent.setup();
  const { message } = await mount(`<ai-message actions="copy retry feedback" versions="2">Answer</ai-message>`);
  const toolbar = within(message).getByRole("toolbar", { name: "Message actions" });
  const names = within(toolbar).getAllByRole("button").map((button) => button.getAttribute("aria-label"));
  expect(names).toEqual(["Previous version", "Next version", "Copy", "Retry", "Good response", "Bad response"]);
  // Each icon button's name shows in a tooltip on hover and keyboard focus, which gives the name.
  expect(within(toolbar).getAllByRole("button").map(tipName)).toEqual(names);
  expect(toolbar.querySelector("[title]")).toBeNull();
  // One tab stop: the first item that works, then the arrow keys.
  expect(within(toolbar).getAllByRole("button").filter((button) => button.tabIndex === 0)).toHaveLength(1);
  within(toolbar).getByRole("button", { name: "Previous version" }).focus();
  await user.keyboard("{ArrowRight}{ArrowRight}");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Copy");
});

test("code blocks have their own copy button", async () => {
  const user = userEvent.setup();
  const { message } = await mount("<ai-message></ai-message>", (message) => (message.text = "```sh\nnpm test\n```"));

  const copy = within(message).getByRole("button", { name: "Copy sh code" });
  expect(copy.textContent).toBe("Copy");
  await user.click(copy);
  await vi.waitFor(() => expect(copy.textContent).toBe("Copied"));
  expect(await navigator.clipboard.readText()).toBe("npm test");
});

test("user messages offer Edit, actions can be chosen, and words replaced", async () => {
  const user = await mount('<ai-message from="user">Hi</ai-message>');
  expect(within(user.message).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Copy", "Edit"]);

  const none = await mount('<ai-message actions="">Hi</ai-message>');
  expect(within(none.message).queryAllByRole("button")).toHaveLength(0);

  const french = await mount('<ai-message actions="copy retry">Salut</ai-message>', (message) => {
    message.strings = { copy: "Copier", retry: "Réessayer" };
  });
  expect(within(french.message).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
    "Copier",
    "Réessayer",
  ]);
});

test("header and footer children sit around the text, even when added later", async () => {
  const { message } = await mount(`
    <ai-message>
      <span slot="header">Thinking</span>
      Answer
      <small slot="footer">Sonnet 5.5</small>
    </ai-message>`);
  const parts = () => [...message.children].map((child) => child.getAttribute("slot") ?? child.getAttribute("data-part"));
  expect(parts()).toEqual(["header", "attachments", "body", "error", "footer", "meta", "actions"]);
  expect(message.text).toBe("Answer");

  message.append(Object.assign(document.createElement("span"), { slot: "header", textContent: "Searching" }));
  await settle();
  expect(parts()).toEqual(["header", "header", "attachments", "body", "error", "footer", "meta", "actions"]);
});

test("agents can copy, retry or edit a message", async () => {
  const { message } = await mount("<ai-message>Answer</ai-message>");
  const retried = vi.fn();
  message.addEventListener("messageaction", (event) => event.detail.value === "retry" && retried());
  const agent = createAgent();
  const result = await agent.act({ steps: [{ ref: "Retry", action: "press" }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(retried).toHaveBeenCalledOnce();
});

test("agents find the buttons, not the tooltips that share their names", async () => {
  const { message } = await mount(`<ai-message actions="retry feedback">Answer</ai-message>`);
  const ratings: unknown[] = [];
  message.addEventListener("messagefeedback", (event) => ratings.push(event.detail.value));
  const agent = createAgent();
  // A tooltip also takes toggle and open, so either would be ambiguous, or open the tooltip.
  const rated = await agent.act({ steps: [{ ref: "Good response", action: "toggle" }] });
  expect(rated.ok, rated.error?.message).toBe(true);
  expect(ratings).toEqual(["good"]);
  const opened = await agent.act({ steps: [{ ref: "Retry", action: "open" }] });
  expect(opened.ok).toBe(false);
  expect(message.querySelector("[data-slot='tooltip-content'][data-open]")).toBeNull();
});

test("fail() keeps what arrived, shows why, announces it, and ends streaming", async () => {
  const { message } = await mount("<ai-message streaming></ai-message>");
  const completed = vi.fn();
  message.addEventListener("messagecomplete", completed);
  message.appendText("Half an ans");
  message.fail("The connection dropped.");
  await settle();

  const error = message.querySelector<HTMLElement>("[data-part='error']")!;
  expect(error.hidden).toBe(false);
  expect(error.textContent).toBe("The connection dropped.");
  expect(message.hasAttribute("data-error")).toBe(true);
  await vi.waitFor(() => expect(announced()).toContain("The connection dropped."));
  expect(message.text).toBe("Half an ans");
  expect(message.streaming).toBe(false);
  expect(completed).toHaveBeenCalledOnce();
  // Retry stays, since that's what people do next.
  expect(within(message).getByRole("button", { name: "Retry" })).toBeTruthy();

  message.error = null;
  expect(error.hidden).toBe(true);
  expect(message.hasAttribute("data-error")).toBe(false);
});

test("an empty error shows a general message", async () => {
  const { message } = await mount(`<ai-message error="">Partial</ai-message>`);
  expect(message.querySelector("[data-part='error']")!.textContent).toBe("Something went wrong.");
});

test("an error can offer an action: a button beside it that fires erroraction and changes nothing", async () => {
  const { message } = await mount(`<ai-message>Partial</ai-message>`, (m) => {
    m.errorAction = { value: "connect", label: "Connect AI" };
  });
  const pressed: unknown[] = [];
  message.addEventListener("erroraction", (event) => pressed.push([event.detail.value, event.detail.reason]));
  // Without an error, there's no button.
  expect(message.querySelector("[data-slot='message-error-action']")).toBeNull();
  expect(message.api.pressErrorAction()).toBe(false);

  message.error = "Connect an AI service to start.";
  await settle();
  const error = message.querySelector<HTMLElement>("[data-part='error']")!;
  expect(error.textContent).toBe("Connect an AI service to start.Connect AI");
  const holder = error.querySelector("ai-message-error-action")!;
  expect(holder.getAttribute("data-slot")).toBe("message-error-action");
  const button = within(error).getByRole("button", { name: "Connect AI" });
  expect(button.closest("ui-button")).toBeTruthy();

  await userEvent.setup().click(button);
  expect(pressed).toEqual([["connect", "press"]]);
  expect(message.error).toBe("Connect an AI service to start.");
  // Retry stays: once connected, it's what people do next.
  expect(within(message).getByRole("button", { name: "Retry" })).toBeTruthy();

  message.addEventListener("erroraction", (event) => event.preventDefault(), { once: true });
  expect(message.api.pressErrorAction()).toBe(false);
  expect(pressed.at(-1)).toEqual(["connect", "imperative"]);

  message.errorAction = null;
  await settle();
  expect(error.querySelector("ai-message-error-action")).toBeNull();
  message.errorAction = { value: "connect", label: "Connect AI" };
  message.error = null;
  await settle();
  expect(message.querySelector("ai-message-error-action")).toBeNull();
});

test("an error's action is text only, and agents press it by its label", async () => {
  const { message } = await mount(`<ai-message error="No key">Partial</ai-message>`, (m) => {
    m.errorAction = { value: "connect", label: "<img src=x onerror=alert(1)>Connect" };
  });
  await settle();
  expect(message.querySelector("img")).toBeNull();
  const pressed = vi.fn();
  message.addEventListener("erroraction", (event) => pressed(event.detail.value));
  const result = await createAgent().act({ steps: [{ ref: "<img src=x onerror=alert(1)>Connect", action: "press" }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(pressed).toHaveBeenCalledWith("connect");
});

test("feedback toggles between Good and Bad response, and can be cleared", async () => {
  const { message } = await mount(`<ai-message actions="copy retry feedback">Answer</ai-message>`);
  const ratings: (string | null)[] = [];
  message.addEventListener("messagefeedback", (event) => ratings.push(event.detail.value));
  const ui = within(message);
  const group = ui.getByRole("group", { name: "Feedback" });
  const good = within(group).getByRole("button", { name: "Good response" });
  const bad = within(group).getByRole("button", { name: "Bad response" });
  expect(good.getAttribute("aria-pressed")).toBe("false");

  await userEvent.click(good);
  expect(message.feedback).toBe("good");
  expect(good.getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(bad);
  expect(message.feedback).toBe("bad");
  expect(good.getAttribute("aria-pressed")).toBe("false");
  expect(bad.getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(bad);
  expect(message.feedback).toBeNull();
  expect(ratings).toEqual(["good", "bad", null]);
});

test("a cancelled messagefeedback keeps the rating, and setting feedback presses the toggle", async () => {
  const { message } = await mount(`<ai-message actions="feedback" feedback="good">Answer</ai-message>`);
  const good = within(message).getByRole("button", { name: "Good response" });
  expect(good.getAttribute("aria-pressed")).toBe("true");
  message.addEventListener("messagefeedback", (event) => event.preventDefault());
  await userEvent.click(good);
  expect(message.feedback).toBe("good");
  expect(good.getAttribute("aria-pressed")).toBe("true");

  message.feedback = "bad";
  await settle();
  expect(within(message).getByRole("button", { name: "Bad response" }).getAttribute("aria-pressed")).toBe("true");
});

test("versions step with Previous and Next, and stop at either end", async () => {
  const { message } = await mount(`<ai-message versions="3">Third try</ai-message>`);
  const asked: number[] = [];
  message.addEventListener("messageversion", (event) => asked.push(event.detail.value));
  const pager = () => within(message).getByRole("group", { name: /^Version/ });
  expect(pager().getAttribute("aria-label")).toBe("Version 3 of 3");
  expect(message.querySelector("[data-part='version']")!.textContent).toBe("3 / 3");
  const next = () => within(message).getByRole("button", { name: "Next version" }) as HTMLButtonElement;
  const previous = () => within(message).getByRole("button", { name: "Previous version" }) as HTMLButtonElement;
  // At either end the arrow stays in the toolbar's arrow keys, and says it's disabled.
  expect(next().getAttribute("aria-disabled")).toBe("true");

  await userEvent.click(previous());
  expect(message.version).toBe(2);
  expect(pager().getAttribute("aria-label")).toBe("Version 2 of 3");
  expect(next().hasAttribute("aria-disabled")).toBe(false);
  await userEvent.click(previous());
  expect(message.version).toBe(1);
  expect(previous().getAttribute("aria-disabled")).toBe("true");
  // The same buttons stay, so focus stays on the one pressed.
  expect(document.activeElement).toBe(previous());
  await userEvent.click(previous());
  expect(asked).toEqual([2, 1]);

  // Setting the version shows it without asking.
  message.version = 3;
  expect(message.querySelector("[data-part='version']")!.textContent).toBe("3 / 3");
  expect(asked).toEqual([2, 1]);
});

test("a cancelled messageversion stays on the version showing", async () => {
  const { message } = await mount(`<ai-message versions="2">Second</ai-message>`);
  message.addEventListener("messageversion", (event) => event.preventDefault());
  await userEvent.click(within(message).getByRole("button", { name: "Previous version" }));
  expect(message.version).toBe(2);
  expect(message.api.showVersion(1)).toBe(false);
  expect(message.querySelector("[data-part='version']")!.textContent).toBe("2 / 2");
});

test("a single version shows no pager", async () => {
  const { message } = await mount("<ai-message>Only one</ai-message>");
  expect(message.querySelector("[data-part='versions']")).toBeNull();
});

test("attachments show images as thumbnails and other files by name and size", async () => {
  const { message } = await mount(`<ai-message from="user">Look at these</ai-message>`, (m) => {
    m.attachments = [
      { name: "chart.png", type: "image/png", url: "https://example.com/chart.png" },
      { name: "notes.pdf", type: "application/pdf", size: 2_400_000 },
      { name: "evil.png", type: "image/png", url: "javascript:alert(1)" },
    ];
  });
  const list = within(message).getByRole("list", { name: "Attachments" });
  const items = within(list).getAllByRole("listitem");
  expect(items).toHaveLength(3);
  within(items[0]).getByRole("button", { name: "View chart.png" });
  expect(items[0].querySelector("img")!.src).toBe("https://example.com/chart.png");
  expect(items[1].textContent).toBe("notes.pdf2.3 MB");
  // With no address, a file is only its name and size.
  expect(within(items[1]).queryByRole("link")).toBeNull();
  // An address that isn't an image link shows as a file, never as a source.
  expect(items[2].dataset.kind).toBe("file");
  expect(items[2].querySelector("img")).toBeNull();

  message.attachments = [];
  expect(list.hidden).toBe(true);
});

test("attachments take File objects, like the ones <ai-composer> sends", async () => {
  const created = vi.fn(() => "blob:preview");
  const revoked = vi.fn();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked }));
  const { message } = await mount(`<ai-message from="user">Hi</ai-message>`, (m) => {
    m.attachments = [new File(["x"], "photo.jpg", { type: "image/jpeg" }), new File(["abc"], "a.txt", { type: "text/plain" })];
  });
  expect(message.querySelector("img")!.getAttribute("src")).toBe("blob:preview");
  expect(message.querySelectorAll("[data-part='attachment']")[1].textContent).toBe("a.txt3 B");
  message.attachments = [];
  expect(revoked).toHaveBeenCalledWith("blob:preview");
  vi.unstubAllGlobals();
});

test("a thumbnail opens the message's images in a carousel, at the one pressed, and closes back to its thumbnail", async () => {
  const user = userEvent.setup();
  const { message } = await mount(`<ai-message from="user">Which is better?</ai-message>`, (m) => {
    m.attachments = [
      { name: "front.png", type: "image/png", url: "https://example.com/front.png" },
      { name: "notes.pdf", type: "application/pdf" },
      { name: "back.png", type: "image/png", url: "https://example.com/back.png" },
      { name: 'side"><img src=x onerror=alert(1)>.png', type: "image/png", url: "https://example.com/side.png" },
    ];
  });
  const opened = vi.fn();
  message.addEventListener("attachmentopen", (event) => opened(event.detail.value));
  const thumbnail = within(message).getByRole("button", { name: "View back.png" });
  await user.click(thumbnail);
  expect(opened).toHaveBeenCalledWith({ attachment: message.attachments![2], index: 2, kind: "image" });

  const viewer = await vi.waitFor(() => within(message).getByRole("dialog", { name: "back.png" }));
  expect(document.activeElement).toBe(within(viewer).getByRole("button", { name: "Close" }));
  // Each image is a slide of a ui-sdk Carousel named Images, labelled by where it is, with its
  // name as its alternative text. Names are text, never markup.
  const carousel = within(viewer).getByRole("region", { name: "Images" });
  const slides = within(carousel).getAllByRole("group", { hidden: true });
  expect(slides.map((slide) => slide.getAttribute("aria-label"))).toEqual(["1 of 3", "2 of 3", "3 of 3"]);
  expect(slides.map((slide) => slide.querySelector("img")!.alt)).toEqual(["front.png", "back.png", 'side"><img src=x onerror=alert(1)>.png']);
  expect(viewer.querySelector("img:not([data-part='viewer-image'])")).toBeNull();
  // It starts at the image pressed: the second of the three.
  expect(carousel.getAttribute("default-page")).toBe("2");
  expect(viewer.querySelector("[data-part='viewer-position']")!.textContent).toBe("2 of 3");
  within(viewer).getByRole("button", { name: "Previous image" });
  within(viewer).getByRole("button", { name: "Next image" });

  // Paging, which the browser tests check, names the dialog for the image showing.
  carousel.dispatchEvent(new CustomEvent("pagechange", { detail: { value: 3 } }));
  expect(within(message).getByRole("dialog", { name: 'side"><img src=x onerror=alert(1)>.png' })).toBe(viewer);
  expect(viewer.querySelector("[data-part='viewer-position']")!.textContent).toBe("3 of 3");

  // Escape closes it, and focus goes to the thumbnail of the image last shown.
  await user.keyboard("{Escape}");
  await vi.waitFor(() => expect(within(message).queryByRole("dialog")).toBeNull());
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(within(message).getByRole("button", { name: 'View side"><img src=x onerror=alert(1)>.png' })),
  );
  // Closed, it's gone, and the next opening builds it afresh.
  await vi.waitFor(() => expect(message.querySelector("[data-part='viewer']")).toBeNull());
  message.remove();
});

test("an image the browser can't show becomes a file card, and leaves the viewer", async () => {
  const user = userEvent.setup();
  const { message } = await mount(`<ai-message from="user">From my phone</ai-message>`, (m) => {
    m.attachments = [
      { name: "IMG_2041.heic", type: "image/heic", size: 8000, url: "https://example.com/IMG_2041.heic" },
      { name: "front.png", type: "image/png", url: "https://example.com/front.png" },
    ];
  });
  const [photo, front] = message.querySelectorAll<HTMLElement>("[data-part='attachment']");
  photo.querySelector("img")!.dispatchEvent(new Event("error"));
  expect(photo.dataset.kind).toBe("file");
  expect(photo.textContent).toBe("IMG_2041.heic8 KB");
  expect(within(photo).queryByRole("button")).toBeNull();
  expect(within(photo).queryByRole("link")).toBeNull();

  await user.click(within(front).getByRole("button", { name: "View front.png" }));
  const viewer = await vi.waitFor(() => within(message).getByRole("dialog", { name: "front.png" }));
  expect(viewer.querySelectorAll("[data-part='viewer-image']")).toHaveLength(1);
  message.remove();
});

test("a single image shows no arrows, and attachmentopen can be cancelled to show it your own way", async () => {
  const user = userEvent.setup();
  const { message } = await mount(`<ai-message from="user">Hi</ai-message>`, (m) => {
    m.attachments = [{ name: "cat.png", type: "image/png", url: "https://example.com/cat.png" }];
  });
  await user.click(within(message).getByRole("button", { name: "View cat.png" }));
  const viewer = await vi.waitFor(() => within(message).getByRole("dialog", { name: "cat.png" }));
  expect(within(viewer).queryByRole("button", { name: "Next image" })).toBeNull();
  expect(viewer.querySelector<HTMLElement>("[data-part='viewer-position']")!.hidden).toBe(true);
  await user.click(within(viewer).getByRole("button", { name: "Close" }));
  await vi.waitFor(() => expect(within(message).queryByRole("dialog")).toBeNull());

  message.addEventListener("attachmentopen", (event) => event.preventDefault());
  await user.click(within(message).getByRole("button", { name: "View cat.png" }));
  await settle();
  expect(within(message).queryByRole("dialog")).toBeNull();
  message.remove();
});

test("a file with an address opens in a new tab, and only from web and blob addresses", async () => {
  const { message } = await mount(`<ai-message from="user">Read this</ai-message>`, (m) => {
    m.attachments = [
      { name: "report.pdf", type: "application/pdf", size: 2048, url: "https://example.com/report.pdf" },
      { name: "evil.html", type: "text/html", url: "javascript:alert(1)" },
      { name: "page.html", type: "text/html", url: "data:text/html,<script>alert(1)</script>" },
    ];
  });
  const link = within(message).getByRole("link", { name: "Open report.pdf in a new tab" }) as HTMLAnchorElement;
  expect(link.href).toBe("https://example.com/report.pdf");
  expect(link.target).toBe("_blank");
  expect(link.rel).toBe("noopener noreferrer");
  expect(link.textContent).toBe("report.pdf2 KB");
  expect(within(message).getAllByRole("link")).toHaveLength(1);

  const opened = vi.fn((event: Event) => event.preventDefault());
  message.addEventListener("attachmentopen", opened);
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  link.dispatchEvent(click);
  expect(opened).toHaveBeenCalledTimes(1);
  expect((opened.mock.calls[0][0] as CustomEvent).detail.value).toMatchObject({ index: 0, kind: "file" });
  expect(click.defaultPrevented).toBe(true);
  message.remove();
});

test("the viewer's words can be translated", async () => {
  const user = userEvent.setup();
  const { message } = await mount(`<ai-message from="user" lang="fr">Lequel ?</ai-message>`, (m) => {
    m.strings = {
      viewImage: (name) => `Voir ${name}`,
      previousImage: "Image précédente",
      nextImage: "Image suivante",
      imagePosition: (index, count) => `${index} sur ${count}`,
      closeViewer: "Fermer",
    };
    m.attachments = [
      { name: "a.png", type: "image/png", url: "https://example.com/a.png" },
      { name: "b.png", type: "image/png", url: "https://example.com/b.png" },
    ];
  });
  await user.click(within(message).getByRole("button", { name: "Voir a.png" }));
  const viewer = await vi.waitFor(() => within(message).getByRole("dialog", { name: "a.png" }));
  within(viewer).getByRole("button", { name: "Fermer" });
  within(viewer).getByRole("button", { name: "Image suivante" });
  expect(viewer.querySelector("[data-part='viewer-position']")!.textContent).toBe("1 sur 2");
  await user.keyboard("{Escape}");
  message.remove();
});

test("agents can rate a reply and step between versions", async () => {
  const { message } = await mount(`<ai-message actions="copy feedback" versions="2">Answer</ai-message>`);
  const agent = createAgent();
  const result = await agent.act({
    steps: [
      { ref: "Good response", action: "setPressed", args: [true] },
      { ref: "Previous version", action: "press" },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(message.feedback).toBe("good");
  expect(message.version).toBe(1);
});

test("the time and model show on one line, as text, with the full date on hover", async () => {
  vi.useFakeTimers({ now: new Date(2026, 10, 28, 15, 4, 30), toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    document.body.innerHTML = `<div lang="en-GB"></div>`;
    const message = document.createElement("ai-message");
    message.text = "Hi";
    message.model = "<b>Sonnet 5.5</b>";
    message.time = new Date(2026, 10, 28, 15, 4);
    document.body.firstElementChild!.append(message);
    const line = message.querySelector<HTMLElement>("[data-part='meta']")!;
    const time = line.querySelector("time")!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe("<b>Sonnet 5.5</b> · just now");
    expect(line.querySelector("b")).toBeNull();
    expect(time.dateTime).toBe(new Date(2026, 10, 28, 15, 4).toISOString());
    expect(time.title).toMatch(/^Saturday,? 28 November 2026,? (at )?15:04$/);
    // It sits after the footer slot and before the actions.
    expect(line.nextElementSibling?.getAttribute("data-part")).toBe("actions");

    vi.advanceTimersByTime(2 * 60_000);
    expect(line.querySelector("time")!.textContent).toBe("2 minutes ago");
    vi.advanceTimersByTime(60 * 60_000);
    expect(line.querySelector("time")!.textContent).toBe("1 hour ago");
    vi.advanceTimersByTime(24 * 3_600_000);
    expect(line.querySelector("time")!.textContent).toBe("yesterday");

    // Translation.
    message.strings = { time: (at, now) => `il y a ${Math.round((now.getTime() - at.getTime()) / 3_600_000)} h`, fullTime: () => "samedi" };
    expect(line.querySelector("time")!.textContent).toBe("il y a 25 h");
    expect(line.querySelector("time")!.title).toBe("samedi");

    // Off the page, it stops keeping up; back on, it catches up. (ui-sdk lets go of an element
    // a moment after it leaves, since it may only be moving.)
    message.remove();
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(48 * 3_600_000);
    expect(vi.getTimerCount()).toBe(0);
    document.body.append(message);
    expect(line.querySelector("time")!.textContent).toBe("il y a 73 h");

    message.model = null;
    message.time = null;
    expect(line.hidden).toBe(true);
    expect(message.time).toBeNull();
  } finally {
    vi.useRealTimers();
    document.body.replaceChildren();
  }
});

test("a time in the future, or not a time at all, is handled", async () => {
  const { message } = await mount(`<ai-message time="not a time">Hi</ai-message>`);
  expect(message.time).toBeNull();
  expect(message.querySelector<HTMLElement>("[data-part='meta']")!.hidden).toBe(true);
  message.time = Date.now() + 60_000;
  expect(message.querySelector("time")!.textContent).toBe("just now");
  message.remove();
});

test("quotes show in the message as text; one with an id is a button that fires quoteopen", async () => {
  const { message } = await mount(`<ai-message from="user">Like what?</ai-message>`, (m) => {
    m.quotes = [
      { text: "<img src=x onerror=alert(1)> your own tags", from: "assistant", id: "1" },
      { text: "Pasted from elsewhere" },
    ];
  });
  const opened = vi.fn();
  message.addEventListener("quoteopen", (event) => opened(event.detail.value));
  const list = message.querySelector<HTMLElement>(":scope > [data-part='body']")!;
  // Both quotes, then the words, all in the message.
  expect([...list.children].map((child) => child.textContent)).toEqual([
    "Quoted: <img src=x onerror=alert(1)> your own tags",
    "Quoted: Pasted from elsewhere",
    "Like what?",
  ]);
  expect(list.querySelector("img")).toBeNull();
  const button = within(message).getByRole("button", { name: "Quoted: <img src=x onerror=alert(1)> your own tags" });
  expect(button.title).toBe("Show where this was said");
  expect(list.querySelector("blockquote")!.textContent).toBe("Quoted: Pasted from elsewhere");
  button.click();
  expect(opened).toHaveBeenCalledWith({ quote: { text: "<img src=x onerror=alert(1)> your own tags", from: "assistant", id: "1" }, index: 0 });

  message.strings = { quoted: "Cité :", goToQuote: "Voir" };
  expect(within(message).getByRole("button", { name: "Cité : <img src=x onerror=alert(1)> your own tags" }).title).toBe("Voir");
  message.quotes = [];
  expect(list.querySelector("[data-part='quote']")).toBeNull();
  message.remove();
});

test("a quote with `at` sits between the message's words, where it was written", async () => {
  const { message, body } = await mount(`<ai-message from="user"></ai-message>`, (m) => {
    m.text = "About the first.\n\nAnd this one?";
    m.quotes = [
      { text: "First quote", id: "1" },
      { text: "Second quote", id: "2", at: "About the first.".length },
    ];
  });
  // A quote first or between the words: all in the message, in the order written.
  expect([...body().children].map((child) => child.textContent)).toEqual([
    "Quoted: First quote",
    "About the first.",
    "Quoted: Second quote",
    "And this one?",
  ]);
  const opened = vi.fn();
  message.addEventListener("quoteopen", (event) => opened(event.detail.value.index));
  within(body() as HTMLElement).getByRole<HTMLButtonElement>("button", { name: "Quoted: Second quote" }).click();
  expect(opened).toHaveBeenCalledWith(1);
  message.remove();
});

test("an agent can open an image and page through them", async () => {
  const { message } = await mount(`<ai-message from="user">Which is better?</ai-message>`, (m) => {
    m.attachments = [
      { name: "front.png", type: "image/png", url: "https://example.com/front.png" },
      { name: "back.png", type: "image/png", url: "https://example.com/back.png" },
    ];
  });
  const agent = createAgent();
  const opened = await agent.act({ steps: [{ ref: "View front.png", action: "press" }] });
  expect(opened.ok, opened.error?.message).toBe(true);
  await vi.waitFor(() => within(message).getByRole("dialog", { name: "front.png" }));
  await settle();
  // The images are a ui-sdk Carousel, which agents page with next, previous and setPage.
  const images = agent.snapshot().find((entry) => entry.label === "Images");
  expect(images?.component).toBe("carousel");
  expect(images?.actions).toEqual(expect.arrayContaining(["next", "previous", "setPage"]));
  message.remove();
});

test("inserts sit between the words, and stay put while text streams in around them", async () => {
  const step = (name: string) => Object.assign(document.createElement("button"), { textContent: name });
  const [first, second] = [step("one"), step("two")];
  const { message, body } = await mount("<ai-message streaming></ai-message>", (m) => {
    m.text = "Checking.";
    m.inserts = [{ element: first, at: 9 }];
  });
  const words = () => [...body().children].map((child) => child.textContent);
  expect(words()).toEqual(["Checking.", "one"]);
  const paragraph = body().firstElementChild;
  first.focus();
  message.text += "That fits.";
  message.inserts = [...message.inserts!, { element: second, at: message.text.length }];
  message.text += "\n\nDone.";
  message.done();
  await settle();
  expect(words()).toEqual(["Checking.", "one", "That fits.", "two", "Done."]);
  expect(document.activeElement).toBe(first);
  expect(body().firstElementChild).toBe(paragraph);

  // New words for the parts render the text again, but not the inserts.
  message.strings = { copyCode: "Copier" };
  await settle();
  expect(document.activeElement).toBe(first);
  expect(words()).toEqual(["Checking.", "one", "That fits.", "two", "Done."]);

  message.inserts = [{ element: second }];
  await settle();
  expect(words()).toEqual(["two", "Checking.That fits.", "Done."]);
  expect(first.isConnected).toBe(false);
  expect(first.hasAttribute("data-insert")).toBe(false);
  message.inserts = undefined;
  await settle();
  expect(words()).toEqual(["Checking.That fits.", "Done."]);
  message.remove();
});
