import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import "./ai-message.ts";
import type { AiMessageElement, SpeechSynthesizer } from "./ai-message.ts";
import { renderMarkdown } from "./markdown.ts";
import { sentencesOf, speakablePassages, webSpeechSynthesizer } from "./speech.ts";

const strings = {
  codeBlock: (language: string) => (language ? `Code block in ${language}` : "Code block"),
};

const passages = (source: string) => {
  const host = document.createElement("div");
  host.append(...renderMarkdown(source, { copyLabel: "Copy" }).map((block) => block.node));
  return speakablePassages(host, strings);
};

/** A speech engine that remembers what it was asked to say, and ends when told to. */
function fakeEngine(supported = true) {
  const sessions: {
    lang: string;
    said: string[];
    finished: boolean;
    stopped: boolean;
    end(): void;
    fail(code: string): void;
  }[] = [];
  const engine: SpeechSynthesizer = {
    supported,
    start({ lang, onEnd, onError }) {
      let ended = false;
      const end = () => {
        if (!ended) {
          ended = true;
          onEnd();
        }
      };
      const session = {
        lang,
        said: [] as string[],
        finished: false,
        stopped: false,
        end,
        fail: (code: string) => (onError?.(code), end()),
      };
      sessions.push(session);
      return {
        say: (text) => session.said.push(text),
        finish: () => (session.finished = true),
        stop: () => {
          session.stopped = true;
          end();
        },
      };
    },
  };
  return { engine, sessions };
}

async function mount(markup: string, engine?: SpeechSynthesizer) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const message = document.body.lastElementChild as AiMessageElement;
  if (engine) message.speechSynthesizer = engine;
  await settle();
  const toggle = () => within(message).getByRole("button", { name: "Read aloud" });
  return { message, toggle };
}

afterEach(() => document.body.replaceChildren());

test("what's read is the rendered text: no Markdown marks, code blocks named, table rows as pairs", () => {
  expect(passages("# Plan\n\nUse **bold** and `npm i` [here](https://example.com).\n\n- one\n- two\n  - nested")).toEqual([
    "Plan",
    "Use bold and npm i here.",
    "one",
    "two",
    "nested",
  ]);
  expect(passages("Run this:\n\n```ts\nconst a = 1;\n```\n\n```\nplain\n```")).toEqual(["Run this:", "Code block in ts", "Code block"]);
  expect(passages("| Name | Size |\n|--|--|\n| a.txt | 2 B |\n| b.txt | |")).toEqual(["Name: a.txt, Size: 2 B", "Name: b.txt"]);
  expect(passages("> quoted\n\nSee [1] and [2].\n\n---\n\nEnd")).toEqual(["quoted", "See and .", "End"]);
});

test("passages split into sentences", () => {
  expect(sentencesOf("First one. Second one? Third!", "en")).toEqual(["First one.", "Second one?", "Third!"]);
  expect(sentencesOf("No full stop", "en")).toEqual(["No full stop"]);
});

test("Read aloud is opt-in, sits after Copy, and agents don't see it", async () => {
  const { engine } = fakeEngine();
  const plain = await mount(`<ai-message>Answer</ai-message>`, engine);
  expect(within(plain.message).queryByRole("button", { name: "Read aloud" })).toBeNull();

  const { message } = await mount(`<ai-message actions="retry speak copy">Answer</ai-message>`, engine);
  const toolbar = within(message).getByRole("toolbar", {
    name: "Message actions",
  });
  expect(
    within(toolbar)
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label")),
  ).toEqual(["Copy", "Read aloud", "Retry"]);
  const snapshot = JSON.stringify(await createAgent().snapshot());
  expect(snapshot).toContain("Retry");
  expect(snapshot).not.toContain("Read aloud");
});

test("pressing Read aloud reads the message a sentence at a time, and pressing again stops", async () => {
  const user = userEvent.setup();
  const { engine, sessions } = fakeEngine();
  const { message, toggle } = await mount(
    `<ai-message actions="copy speak" lang="en-GB">Hello there. How are you?\n\n\`\`\`js\nx()\n\`\`\`</ai-message>`,
    engine,
  );
  const events: string[] = [];
  message.addEventListener("messageaction", (event) => events.push(`action:${event.detail.value}`));
  message.addEventListener("speechstart", () => events.push("start"));
  message.addEventListener("speechend", (event) => events.push(`end:${event.detail.value}`));

  await user.click(toggle());
  expect(sessions[0]).toMatchObject({
    lang: "en-GB",
    said: ["Hello there.", "How are you?", "Code block in js"],
    finished: true,
  });
  expect(message.speaking).toBe(true);
  expect(message.hasAttribute("speaking")).toBe(true);
  expect(toggle().getAttribute("aria-pressed")).toBe("true");
  const tip = document.getElementById(toggle().getAttribute("aria-describedby") ?? "")?.textContent;
  expect(tip).toBe("Stop reading");

  await user.click(toggle());
  expect(sessions[0].stopped).toBe(true);
  expect(message.speaking).toBe(false);
  expect(toggle().getAttribute("aria-pressed")).toBe("false");
  expect(events).toEqual(["action:speak", "start", "end:stopped"]);

  // Read to the end, it ends by itself.
  message.api.speak();
  sessions[1].end();
  expect(events.slice(3)).toEqual(["action:speak", "start", "end:done"]);
  expect(message.speaking).toBe(false);
});

test("only one message reads at a time", async () => {
  const { engine, sessions } = fakeEngine();
  const first = await mount(`<ai-message actions="speak">One.</ai-message>`, engine);
  const second = await mount(`<ai-message actions="speak">Two.</ai-message>`, engine);
  const ends: string[] = [];
  first.message.addEventListener("speechend", (event) => ends.push(event.detail.value));
  first.message.api.speak();
  second.message.api.speak();
  expect(sessions[0].stopped).toBe(true);
  expect(ends).toEqual(["stopped"]);
  expect(first.message.speaking).toBe(false);
  expect(second.message.speaking).toBe(true);
});

test("a new version, streaming again or leaving the page stops it", async () => {
  const { engine, sessions } = fakeEngine();
  const { message } = await mount(`<ai-message actions="speak" versions="2">First.</ai-message>`, engine);
  const ends: string[] = [];
  message.addEventListener("speechend", (event) => ends.push(event.detail.value));
  expect(message.api.speak()).toBe(true);
  expect(message.speaking).toBe(true);
  message.text = "Second.";
  await settle();
  expect(ends).toEqual(["replaced"]);
  message.api.speak();
  message.streaming = true;
  await settle();
  expect(ends).toEqual(["replaced", "replaced"]);
  message.streaming = false;
  await settle();
  message.api.speak();
  message.remove();
  await settle();
  expect(sessions.every((session) => session.stopped)).toBe(true);
  expect(message.speaking).toBe(false);
});

test("messageaction can take Read aloud over, and an engine failure is reported and said", async () => {
  const { engine, sessions } = fakeEngine();
  const { message } = await mount(`<ai-message actions="speak">Words.</ai-message>`, engine);
  const cancel = (event: Event) => event.preventDefault();
  message.addEventListener("messageaction", cancel);
  expect(message.api.speak()).toBe(false);
  expect(sessions).toHaveLength(0);
  message.removeEventListener("messageaction", cancel);

  const errors: string[] = [];
  const ends: string[] = [];
  message.addEventListener("speecherror", (event) => errors.push(event.detail.value));
  message.addEventListener("speechend", (event) => ends.push(event.detail.value));
  message.api.speak();
  sessions[0].fail("network");
  expect(errors).toEqual(["network"]);
  expect(ends).toEqual(["error"]);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect([...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ")).toContain("Couldn't read this aloud");
});

test("where speech isn't supported, the button stays focusable with a tooltip that says why", async () => {
  const { engine } = fakeEngine(false);
  const { message } = await mount(`<ai-message actions="speak">Words.</ai-message>`, engine);
  const button = within(message).getByRole("button", { name: "Read aloud" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Read aloud isn't supported in this browser");
  expect(message.api.speak()).toBe(false);
});

test("the browser engine speaks each sentence as its own utterance, and ignores the cancels it causes", () => {
  const spoken: {
    text: string;
    lang: string;
    onend: (() => void) | null;
    onerror: ((event: { error?: string }) => void) | null;
  }[] = [];
  const synth = {
    paused: false,
    speak: vi.fn((utterance) => spoken.push(utterance)),
    cancel: vi.fn(),
    resume: vi.fn(),
  };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      lang = "";
      onstart = null;
      onend = null;
      onerror = null;
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  try {
    expect(webSpeechSynthesizer.supported).toBe(true);
    const onEnd = vi.fn();
    const onError = vi.fn();
    const session = webSpeechSynthesizer.start({
      lang: "fr-FR",
      onEnd,
      onError,
    });
    session.say("Un.");
    session.say("Deux.");
    session.finish();
    expect(spoken.map((utterance) => [utterance.text, utterance.lang])).toEqual([
      ["Un.", "fr-FR"],
      ["Deux.", "fr-FR"],
    ]);
    spoken[0].onend!();
    expect(onEnd).not.toHaveBeenCalled();
    spoken[1].onend!();
    expect(onEnd).toHaveBeenCalledTimes(1);

    const again = webSpeechSynthesizer.start({ lang: "en", onEnd, onError });
    again.say("Long.");
    again.stop();
    spoken[2].onerror!({ error: "interrupted" });
    expect(onError).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
