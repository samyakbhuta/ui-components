import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import {
  type AiComposerElement,
  defaultModels,
  defaultModes,
  defaultStrings,
  defaultThinkingLevels,
  type PromptSubmitDetail,
  quotesToMarkdown,
  type SpeechRecognizer,
} from "./ai-composer.ts";

const agent = createAgent();
const speech = window as { SpeechRecognition?: unknown };

afterEach(() => {
  delete speech.SpeechRecognition;
});

async function mount(html = "<ai-composer></ai-composer>", setup?: (composer: AiComposerElement) => void) {
  document.body.insertAdjacentHTML("beforeend", html);
  const composer = document.body.lastElementChild as AiComposerElement;
  setup?.(composer);
  await settle();
  const sent: PromptSubmitDetail[] = [];
  composer.addEventListener("promptsubmit", (event) => sent.push(event.detail));
  return {
    composer,
    sent,
    prompt: within(composer).getByRole<HTMLTextAreaElement>("textbox"),
    send: () => composer.querySelector<HTMLButtonElement>("[data-part='send-button']")!,
  };
}

const everything = (composer: AiComposerElement) => {
  composer.modes = defaultModes;
  composer.models = defaultModels;
  composer.thinkingLevels = defaultThinkingLevels;
};

const disabled = (element: Element) => element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true";

/** What a button's tooltip says: as its name, or as a description beside its name. */
const tip = (button: Element) => {
  const content = button.closest("ui-tooltip")?.querySelector(":scope > ui-tooltip-content");
  const text = content?.textContent || undefined;
  const describes = Boolean(content?.id) && (button.getAttribute("aria-describedby")?.split(" ") ?? []).includes(content!.id);
  return { name: !describes && text === button.getAttribute("aria-label") ? text : undefined, description: describes ? text : undefined };
};

test("with no options it is only a prompt box and a Send button", async () => {
  const { composer, prompt, send } = await mount();

  expect(composer.getAttribute("role")).toBe("group");
  expect(composer.getAttribute("aria-label")).toBe("Prompt");
  expect(prompt.getAttribute("aria-label")).toBe("Prompt");
  expect(prompt.placeholder).toBe("Ask anything…");
  expect(within(composer).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Send message"]);
  expect(disabled(send())).toBe(true);
  expect(within(composer).queryByRole("radiogroup")).toBeNull();
  expect(within(composer).queryByRole("combobox")).toBeNull();
  expect(composer.querySelector("ui-file-input")).toBeNull();
  expect(composer.querySelector("ui-trigger-menu")!.triggers).toEqual([]);
  expect(composer.querySelector("[data-part='hint']")!.textContent).toBe("Enter to send · Shift+Enter for a new line");
});

test("attachments and voice appear only with their attributes", async () => {
  speech.SpeechRecognition = class {};
  const { composer } = await mount("<ai-composer attachments voice></ai-composer>");

  expect(within(composer).getByRole("button", { name: "Attach files" })).toBeDefined();
  expect(within(composer).getByRole("button", { name: "Voice input" })).toBeDefined();
  expect(composer.querySelector("ui-file-input-dropzone")!.getAttribute("paste-target")).toBe(`#${composer.querySelector("textarea")!.id}`);

  composer.removeAttribute("attachments");
  composer.removeAttribute("voice");
  await settle();
  expect(within(composer).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Send message"]);
});

test("voice is greyed out where speech isn't supported, or left out with voice=\"hide\"", async () => {
  const shown = await mount("<ai-composer voice></ai-composer>");
  const voice = within(shown.composer).getByRole("button", { name: "Voice input" });
  expect(disabled(voice)).toBe(true);
  // It stays in the tab order, so keyboard users reach the tooltip that says why.
  expect(voice.hasAttribute("disabled")).toBe(false);
  expect(tip(voice)).toEqual({ name: undefined, description: "Voice input isn't supported in this browser" });

  const hidden = await mount('<ai-composer voice="hide"></ai-composer>');
  expect(within(hidden.composer).queryByRole("button", { name: "Voice input" })).toBeNull();
});

test("Mode, Model and Thinking appear when given choices and start on their default-* values", async () => {
  const { composer } = await mount('<ai-composer default-mode="plan" default-model="sonnet-5.5"></ai-composer>', everything);

  expect(within(composer).getAllByRole("radio").map((radio) => [radio.textContent, radio.getAttribute("aria-checked")])).toEqual([
    ["Auto", "false"],
    ["Plan", "true"],
    ["Accept-edits", "false"],
  ]);
  expect(within(composer).getByRole("combobox", { name: "Model" }).textContent).toContain("Sonnet 5.5");
  // Without default-thinking, the first choice is selected.
  expect(within(composer).getByRole("combobox", { name: "Thinking" }).textContent).toContain("Off");
  expect([composer.mode, composer.model, composer.thinking]).toEqual(["plan", "sonnet-5.5", "off"]);

  composer.thinkingLevels = [];
  await settle();
  expect(within(composer).queryByRole("combobox", { name: "Thinking" })).toBeNull();
  expect(composer.thinking).toBeUndefined();
});

test("options can be disabled and carry descriptions", async () => {
  const { composer } = await mount('<ai-composer default-model="opus"></ai-composer>', (composer) => {
    composer.modes = [
      { value: "auto", label: "Auto", description: "Decides for itself" },
      { value: "plan", label: "Plan", disabled: true },
    ];
    composer.models = [
      { value: "opus", label: "Opus", disabled: true },
      { value: "haiku", label: "Haiku", description: "Fastest" },
    ];
  });

  expect(within(composer).getByRole("radio", { name: "Plan" }).getAttribute("aria-disabled")).toBe("true");
  expect(within(composer).getByRole("radio", { name: "Auto" }).title).toBe("Decides for itself");
  // A disabled default falls back to the first choice that can be chosen.
  expect(composer.model).toBe("haiku");
  expect(composer.querySelector("[data-part='option-description']")!.textContent).toBe("Fastest");
  expect(within(composer).getByRole("combobox", { name: "Model" }).textContent).toContain("Haiku");
  expect(within(composer).getByRole("combobox", { name: "Model" }).textContent).not.toContain("Fastest");
});

test("icon buttons show their names in tooltips, and Send's says why there's nothing to send", async () => {
  speech.SpeechRecognition = class {};
  const { composer, send } = await mount("<ai-composer attachments voice></ai-composer>");
  expect(tip(within(composer).getByRole("button", { name: "Attach files" }))).toEqual({ name: "Attach files", description: undefined });
  expect(tip(within(composer).getByRole("button", { name: "Voice input" }))).toEqual({ name: "Voice input", description: undefined });
  expect(tip(send())).toEqual({ name: undefined, description: "Type a prompt or attach a file to send" });

  composer.value = "Hello";
  await settle();
  expect(tip(send())).toEqual({ name: "Send message", description: undefined });
  composer.busy = true;
  await settle();
  expect(tip(send())).toEqual({ name: "Stop", description: undefined });

  composer.api.addQuote("Custom elements upgrade in place");
  await settle();
  expect(tip(within(composer).getByRole("button", { name: "Remove quote: Custom elements upgrade in place" }))).toEqual({
    name: "Remove quote: Custom elements upgrade in place",
    description: undefined,
  });
  // A title would show on hover only, and twice beside the tooltip.
  expect(composer.querySelector("[title]")).toBeNull();
});

test("Send fires promptsubmit with the settings and empties the box", async () => {
  const user = userEvent.setup();
  const { prompt, send, sent } = await mount("<ai-composer></ai-composer>", everything);

  await user.type(prompt, "  Explain web components ");
  expect(disabled(send())).toBe(false);
  await user.click(send());

  const prompt0 = { text: "Explain web components", mode: "auto", model: "opus-5.5", thinking: "off", files: [], command: undefined, references: [], quotes: [] };
  // The prompt is `value`, with why and how it was sent, and nothing else beside it.
  expect(sent).toEqual([{ value: prompt0, reason: "press", source: expect.any(String) }]);
  expect(prompt.value).toBe("");
  expect(document.activeElement).toBe(prompt);
  expect(disabled(send())).toBe(true);
});

test("calling preventDefault on promptsubmit keeps the prompt in the box", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount();
  composer.addEventListener("promptsubmit", (event) => event.preventDefault());

  await user.type(prompt, "Keep me{Enter}");
  expect(prompt.value).toBe("Keep me");
});

test("Enter sends by default; with submit-on=\"mod-enter\" Enter adds a line and Ctrl+Enter sends", async () => {
  const user = userEvent.setup();
  const enter = await mount();
  await user.click(enter.prompt);
  await user.keyboard("{Enter}");
  expect(enter.sent).toHaveLength(0);
  await user.keyboard("one{Shift>}{Enter}{/Shift}two{Enter}");
  expect(enter.sent.map((detail) => detail.value.text)).toEqual(["one\ntwo"]);

  const mod = await mount('<ai-composer submit-on="mod-enter"></ai-composer>');
  await user.click(mod.prompt);
  await user.keyboard("one{Enter}two");
  expect(mod.sent).toHaveLength(0);
  await user.keyboard("{Control>}{Enter}{/Control}");
  expect(mod.sent.map((detail) => detail.value.text)).toEqual(["one\ntwo"]);
  expect(mod.composer.querySelector("[data-part='hint']")!.textContent).toBe("Ctrl+Enter to send · Enter for a new line");
});

test("on a touch-only device, Return adds a line and Send sends; a keyboard's Ctrl+Enter still sends", async () => {
  const desktop = window.matchMedia;
  window.matchMedia = ((media: string) => ({ ...desktop(media), matches: false })) as typeof window.matchMedia;
  try {
    const user = userEvent.setup();
    const touch = await mount();
    await user.click(touch.prompt);
    await user.keyboard("one{Enter}two");
    expect(touch.sent).toHaveLength(0);
    expect(touch.prompt).toHaveProperty("value", "one\ntwo");
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(touch.sent.map((detail) => detail.value.text)).toEqual(["one\ntwo"]);
  } finally {
    window.matchMedia = desktop;
  }
});

test("while busy, Send becomes Stop, fires promptstop and nothing is sent", async () => {
  const user = userEvent.setup();
  const { composer, prompt, send, sent } = await mount("<ai-composer busy></ai-composer>");
  const stop = vi.fn();
  composer.addEventListener("promptstop", stop);

  expect(send().getAttribute("aria-label")).toBe("Stop");
  expect(disabled(send())).toBe(false);
  await user.type(prompt, "next question{Enter}");
  expect(sent).toHaveLength(0);
  expect(prompt.value).toBe("next question");
  await user.click(send());
  expect(stop).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(prompt);

  composer.busy = false;
  await settle();
  expect(send().getAttribute("aria-label")).toBe("Send message");
  await user.click(send());
  expect(sent.map((detail) => detail.value.text)).toEqual(["next question"]);
});

test("a composer that starts disabled locks Attach and quotes only once their tooltips have bound", async () => {
  // ui-sdk warns about a tooltip whose button is already disabled when it binds. Tests turn ui-sdk's
  // warnings into errors, which would land outside any test, so this one watches for it instead.
  globalThis.__UI_SDK_STRICT__ = false;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const { composer } = await mount("<ai-composer attachments disabled></ai-composer>", (composer) => {
      composer.quotes = [{ text: "Custom elements upgrade in place" }];
    });
    await settle();
    expect(warn.mock.calls.filter(([message]) => String(message).includes("disabled button"))).toEqual([]);
    expect(within(composer).getByRole("button", { name: "Attach files" }).hasAttribute("disabled")).toBe(true);
    expect(composer.querySelector("[data-part='quote-remove']")!.hasAttribute("disabled")).toBe(true);
  } finally {
    warn.mockRestore();
    globalThis.__UI_SDK_STRICT__ = true;
  }
});

test("disabled locks every control", async () => {
  speech.SpeechRecognition = class {};
  const { composer, prompt, send } = await mount("<ai-composer attachments voice disabled></ai-composer>", everything);
  composer.value = "text";
  await settle();

  expect(prompt.disabled).toBe(true);
  expect(disabled(send())).toBe(true);
  for (const name of ["Attach files", "Voice input"]) expect(disabled(within(composer).getByRole("button", { name }))).toBe(true);
  for (const name of ["Model", "Thinking"]) expect(disabled(within(composer).getByRole("combobox", { name }))).toBe(true);
  expect(within(composer).getAllByRole("radio").every(disabled)).toBe(true);
  expect(composer.api.submit()).toBe(false);
});

test("every word can be replaced, for labels and translation", async () => {
  speech.SpeechRecognition = class {};
  const { composer, prompt, send } = await mount(
    '<ai-composer label="Message" placeholder="Posez une question…" hint="Entrée pour envoyer" attachments voice></ai-composer>',
    (composer) => {
      everything(composer);
      composer.strings = { send: "Envoyer", attach: "Joindre des fichiers", voice: "Dictée", mode: "Mode", model: "Modèle", thinking: "Réflexion" };
    },
  );

  expect(prompt.getAttribute("aria-label")).toBe("Message");
  expect(composer.getAttribute("aria-label")).toBe("Message");
  expect(prompt.placeholder).toBe("Posez une question…");
  expect(send().getAttribute("aria-label")).toBe("Envoyer");
  for (const name of ["Joindre des fichiers", "Dictée"]) expect(within(composer).getByRole("button", { name })).toBeDefined();
  for (const name of ["Modèle", "Réflexion"]) expect(within(composer).getByRole("combobox", { name })).toBeDefined();
  expect(composer.querySelector("[data-part='hint']")!.textContent).toBe("Entrée pour envoyer");

  composer.setAttribute("label", "Réponse");
  await settle();
  expect([composer.getAttribute("aria-label"), composer.querySelector("textarea")!.getAttribute("aria-label")]).toEqual(["Réponse", "Réponse"]);
});

test("slotted children go to the start or end of the bar, or replace the hint", async () => {
  speech.SpeechRecognition = class {};
  const { composer } = await mount(`
    <ai-composer attachments voice>
      <button slot="start" type="button">Web search</button>
      <button slot="end" type="button">Tools</button>
      <small slot="footer">AI can make mistakes.</small>
    </ai-composer>`);

  const start = composer.querySelector("[data-part='start']")!;
  const end = composer.querySelector("[data-part='end']")!;
  expect(start.lastElementChild!.textContent).toBe("Web search");
  // Voice and Send sit inside their tooltips.
  const part = (child: Element) => (child.matches("[data-part]") ? child : child.querySelector("[data-part]"))?.getAttribute("data-part") ?? child.textContent!.trim();
  expect([...end.children].map(part)).toEqual(["Tools", "voice", "counter", "send"]);
  expect(composer.querySelector("[data-part='footer']")!.textContent).toContain("AI can make mistakes.");
  expect(composer.querySelector("[data-part='hint']")).toBeNull();

  // Children added later, and rebuilds, keep their place.
  composer.append(Object.assign(document.createElement("button"), { slot: "start", textContent: "Canvas" }));
  composer.removeAttribute("attachments");
  await settle();
  expect([...composer.querySelector("[data-part='start']")!.children].map((child) => child.textContent)).toEqual(["Web search", "Canvas"]);
});

test("changing options keeps the typed text, files and choices", async () => {
  const { composer, prompt } = await mount('<ai-composer attachments default-model="haiku-5.5"></ai-composer>', everything);
  composer.value = "half-written";
  composer.mode = "plan";
  composer.api.addFiles([new File(["a"], "notes.txt")]);
  await settle();

  composer.models = [...defaultModels, { value: "fable-5.2", label: "Fable 5.2" }];
  composer.setAttribute("accept", ".txt");
  await settle();

  expect(composer.querySelector("textarea")).not.toBe(prompt);
  expect(composer.value).toBe("half-written");
  expect([composer.mode, composer.model]).toEqual(["plan", "haiku-5.5"]);
  expect(composer.api.getFiles().map((file) => file.name)).toEqual(["notes.txt"]);
});

test("change events report each setting, the text and the files", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount("<ai-composer attachments></ai-composer>", everything);
  const events: string[] = [];
  for (const type of ["valuechange", "modechange", "modelchange", "thinkingchange", "fileschange"]) {
    composer.addEventListener(type, (event) => {
      if (event.target === composer) events.push(`${type}:${JSON.stringify((event as CustomEvent).detail.value)}`);
    });
  }

  await user.type(prompt, "a");
  await user.click(within(composer).getByRole("radio", { name: "Plan" }));
  // Setting a choice from code shows it without reporting it, like ui-sdk's own properties.
  composer.model = "haiku-5.5";
  composer.thinking = "high";
  composer.api.addFiles([new File(["a"], "a.txt")]);
  await settle();

  expect(events).toEqual(['valuechange:"a"', 'modechange:"plan"', "fileschange:[{}]"]);
  expect([composer.model, composer.thinking]).toEqual(["haiku-5.5", "high"]);
  expect(within(composer).getByRole("combobox", { name: "Model" }).textContent).toContain("Haiku 5.5");
});

test("files that break accept, max-size or max-files are turned away with a message", async () => {
  const { composer } = await mount('<ai-composer attachments accept=".txt" max-size="10" max-files="1"></ai-composer>');
  const rejected = vi.fn();
  composer.addEventListener("filereject", rejected);

  composer.api.addFiles([new File(["x"], "photo.png")]);
  await settle();
  expect(composer.api.getFiles()).toHaveLength(0);
  expect(rejected.mock.calls[0][0].detail.value[0].reasons).toEqual(["file-type"]);
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("photo.png wasn't attached: that type of file isn't accepted.");

  composer.api.addFiles([new File(["12345678901"], "big.txt")]);
  await settle();
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("big.txt wasn't attached: it's larger than 10 bytes.");

  composer.api.addFiles([new File(["a"], "a.txt"), new File(["b"], "b.txt")]);
  await settle();
  expect(composer.api.getFiles().map((file) => file.name)).toEqual(["a.txt"]);
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("b.txt wasn't attached: only one file can be attached.");
});

test("/ and @ turn on with commands and references, and the sent prompt names them", async () => {
  const user = userEvent.setup();
  const { composer, prompt, sent } = await mount("<ai-composer></ai-composer>", (composer) => {
    composer.commands = [{ value: "explain", label: "explain" }];
    composer.references = [{ type: "group", label: "Files", items: ["README.md", "package.json"] }];
  });
  const menu = composer.querySelector("ui-trigger-menu")!;
  expect(menu.triggers!.map((trigger) => [trigger.char, trigger.boundary])).toEqual([
    ["/", "start"],
    ["@", undefined],
  ]);

  // A reference chosen from a search is remembered by its value.
  menu.dispatchEvent(new CustomEvent("itemselect", { detail: { trigger: "@", item: { value: "doc-7", label: "Roadmap" } } }));
  await user.type(prompt, "/explain @package.json and @Roadmap{Enter}");
  // user-event keeps its own copy of text it typed, so set the next prompt through the element.
  composer.value = "/unknown";
  await user.keyboard("{Enter}");

  expect(sent.map(({ value: { command, references } }) => ({ command, references }))).toEqual([
    {
      command: "explain",
      references: [
        { value: "package.json", label: "package.json" },
        { value: "doc-7", label: "Roadmap" },
      ],
    },
    { command: undefined, references: [] },
  ]);
});

test("@ takes a search function, and commands with after: \"submit\" send at once", async () => {
  const search = vi.fn(async (query: string) => [`${query}.md`]);
  const { composer, sent } = await mount("<ai-composer></ai-composer>", (composer) => {
    composer.references = search;
    composer.commands = [{ value: "clear", label: "clear", after: "submit" }];
  });
  const menu = composer.querySelector("ui-trigger-menu")!;
  expect(menu.triggers![1].items).toBe(search);

  composer.value = "/clear";
  menu.editor!.submit!();
  expect(sent.map((detail) => detail.value.command)).toEqual(["clear"]);
});

test("voice input adds what's said, and a custom speech engine can be plugged in", async () => {
  const user = userEvent.setup();
  let handlers: Parameters<SpeechRecognizer["start"]>[0] | undefined;
  const stop = vi.fn(() => handlers!.onEnd());
  const { composer, prompt } = await mount('<ai-composer voice voice-lang="fr-FR"></ai-composer>', (composer) => {
    composer.speechRecognizer = { supported: true, start: (options) => ((handlers = options), { stop }) };
  });
  const events: string[] = [];
  composer.addEventListener("voicestart", () => events.push("start"));
  composer.addEventListener("voiceend", () => events.push("end"));
  const voice = within(composer).getByRole("button", { name: "Voice input" });

  await user.type(prompt, "Draft:");
  await user.click(voice);
  expect(handlers!.lang).toBe("fr-FR");
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("Listening…");
  handlers!.onText("bonjour");
  await user.click(voice);
  await settle();

  expect(prompt.value).toBe("Draft: bonjour");
  expect(stop).toHaveBeenCalledOnce();
  expect(voice.getAttribute("aria-pressed")).toBe("false");
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("");
  expect(events).toEqual(["start", "end"]);
});

test("while listening, the button is a red Stop, the box says to speak, and words show as they're heard", async () => {
  const user = userEvent.setup();
  let handlers: Parameters<SpeechRecognizer["start"]>[0] | undefined;
  const { composer, prompt } = await mount("<ai-composer voice></ai-composer>", (composer) => {
    composer.speechRecognizer = { supported: true, start: (options) => ((handlers = options), { stop: () => handlers!.onEnd() }) };
  });
  const voice = within(composer).getByRole("button", { name: "Voice input" });
  const icon = voice.innerHTML;
  await user.click(voice);

  expect(composer.hasAttribute("listening")).toBe(true);
  expect(voice.getAttribute("aria-pressed")).toBe("true");
  expect(tip(voice)).toEqual({ name: undefined, description: "Stop voice input" });
  expect(voice.innerHTML).not.toBe(icon);
  expect(prompt.placeholder).toBe("Listening… speak now");

  // Words come in as they're heard, then settle when the phrase is recognised.
  handlers!.onInterim!("what's the");
  expect(prompt.value).toBe("what's the");
  handlers!.onInterim!("what's the weather");
  expect(prompt.value).toBe("what's the weather");
  handlers!.onText("What's the weather?");
  handlers!.onInterim!("");
  expect(prompt.value).toBe("What's the weather?");
  handlers!.onInterim!("in Pune");
  expect(prompt.value).toBe("What's the weather? in Pune");

  // Typing while listening keeps what's typed, and the next words follow it.
  await user.clear(prompt);
  await user.type(prompt, "Forecast:");
  handlers!.onInterim!("tomorrow");
  expect(prompt.value).toBe("Forecast: tomorrow");

  await user.click(voice);
  await settle();
  // Words still being heard when it stopped stay.
  expect(prompt.value).toBe("Forecast: tomorrow");
  expect(composer.hasAttribute("listening")).toBe(false);
  expect(tip(voice)).toEqual({ name: "Voice input", description: undefined });
  expect(voice.innerHTML).toBe(icon);
  expect(prompt.placeholder).toBe("Ask anything…");
});

test("when listening stops because something went wrong, it says why", async () => {
  const user = userEvent.setup();
  let handlers: Parameters<SpeechRecognizer["start"]>[0] | undefined;
  const { composer } = await mount("<ai-composer voice></ai-composer>", (composer) => {
    composer.speechRecognizer = { supported: true, start: (options) => ((handlers = options), { stop: () => handlers!.onEnd() }) };
    composer.strings = { voiceError: (error) => (error === "no-speech" ? "Rien entendu." : "Arrêté.") };
  });
  const errors: string[] = [];
  composer.addEventListener("voiceerror", (event) => errors.push(event.detail.value));
  const status = composer.querySelector("[data-part='status']")!;

  await user.click(within(composer).getByRole("button", { name: "Voice input" }));
  handlers!.onError!("not-allowed");
  handlers!.onEnd();
  await settle();
  expect(errors).toEqual(["not-allowed"]);
  expect(status.textContent).toBe("Arrêté.");

  await user.click(within(composer).getByRole("button", { name: "Voice input" }));
  handlers!.onError!("no-speech");
  handlers!.onEnd();
  await settle();
  expect(status.textContent).toBe("Rien entendu.");
  expect(composer.hasAttribute("listening")).toBe(false);
});

test("the default words for voice errors say what to do", () => {
  const { voiceError } = defaultStrings;
  expect(voiceError("not-allowed")).toMatch(/^Microphone access is blocked/);
  expect(voiceError("no-speech")).toMatch(/^Didn't hear anything/);
  expect(voiceError("audio-capture")).toBe("No microphone was found.");
  expect(voiceError("network")).toMatch(/internet connection/);
  expect(voiceError("something-new")).toBe("Voice input stopped.");
});

test("the browser's speech recognition is used by default", async () => {
  const user = userEvent.setup();
  let session: { lang: string; onresult: (event: unknown) => void; onend: () => void } | undefined;
  speech.SpeechRecognition = class {
    start() {
      session = this as never;
    }
    stop() {}
  };
  document.body.innerHTML = '<div lang="de"><ai-composer voice></ai-composer></div>';
  await settle();
  const host = document.querySelector("ai-composer")!;
  await user.click(within(host).getByRole("button", { name: "Voice input" }));
  expect(session!.lang).toBe("de");
  session!.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: " hallo " }], { isFinal: true })] });
  session!.onend();
  await settle();
  expect(host.value).toBe("hallo");
});

test("the browser's speech recognition shows words as they're heard, and reports errors but not a stop", async () => {
  const user = userEvent.setup();
  let session:
    | { interimResults: boolean; onresult: (event: unknown) => void; onerror: (event: unknown) => void; onend: () => void }
    | undefined;
  speech.SpeechRecognition = class {
    start() {
      session = this as never;
    }
    stop() {
      session!.onerror({ error: "aborted" });
      session!.onend();
    }
  };
  document.body.innerHTML = "<ai-composer voice></ai-composer>";
  await settle();
  const host = document.querySelector("ai-composer")!;
  const errors: string[] = [];
  host.addEventListener("voiceerror", (event) => errors.push(event.detail.value));
  const voice = within(host).getByRole("button", { name: "Voice input" });
  await user.click(voice);
  expect(session!.interimResults).toBe(true);
  session!.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "good mor" }], { isFinal: false })] });
  expect(host.value).toBe("good mor");
  await user.click(voice);
  await settle();
  expect(errors).toEqual([]);
  expect(host.querySelector("[data-part='status']")!.textContent).toBe("");

  await user.click(voice);
  session!.onerror({ error: "not-allowed" });
  session!.onend();
  await settle();
  expect(errors).toEqual(["not-allowed"]);
  expect(host.querySelector("[data-part='status']")!.textContent).toMatch(/^Microphone access is blocked/);
});

test("value and focus work before the inside renders, and api as soon as it's on the page", async () => {
  const composer = document.createElement("ai-composer");
  composer.setAttribute("attachments", "");
  composer.value = "Hello";
  composer.focus();
  document.body.append(composer);
  // The api is there once it's on the page, before ui-sdk has rendered it.
  composer.api.addFiles([new File(["a"], "a.txt")]);
  await settle();

  const prompt = composer.querySelector("textarea")!;
  expect(prompt.value).toBe("Hello");
  expect(composer.api.getFiles().map((file) => file.name)).toEqual(["a.txt"]);
  expect(document.activeElement).toBe(prompt);

  prompt.setSelectionRange(5, 5);
  composer.api.insert(" @README.md");
  expect(composer.value).toBe("Hello @README.md");
  composer.api.clear();
  await settle();
  expect([composer.value, composer.api.getFiles().length]).toEqual(["", 0]);
});

test("icons can be replaced", async () => {
  const { send } = await mount("<ai-composer></ai-composer>", (composer) => {
    composer.icons = { send: '<svg data-icon="paper-plane"></svg>' };
  });
  expect(send().querySelector("[data-icon='paper-plane']")).not.toBeNull();
});

test("agents can use every control, and two composers stay apart by their labels", async () => {
  await mount('<ai-composer attachments label="Prompt"></ai-composer>', everything);
  await mount('<ai-composer label="Reply"></ai-composer>');
  const [first, second] = document.querySelectorAll("ai-composer");
  const sent: string[] = [];
  for (const composer of [first, second]) {
    composer.addEventListener("promptsubmit", (event) => sent.push(`${composer.getAttribute("label")}: ${event.detail.value.text}`));
  }

  const components = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");
  for (const entry of components) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  const labels = components.map((entry) => entry.label);
  for (const label of ["Mode", "Model", "Thinking", "Attach files", "Prompt", "Reply"]) expect(labels).toContain(label);

  const sends = components.filter((entry) => entry.label === "Send message");
  expect(sends.map((entry) => entry.section)).toEqual(["Prompt", "Reply"]);

  const result = await agent.act({
    steps: [
      { ref: "Model", action: "setValue", args: ["Haiku 5.5"] },
      { ref: "Prompt", action: "setValue", args: ["Hi"] },
      { ref: sends[0].ref, action: "press" },
      { ref: "Reply", action: "setValue", args: ["Thanks"] },
      { ref: sends[1].ref, action: "press" },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(first.model).toBe("haiku-5.5");
  expect(sent).toEqual(["Prompt: Hi", "Reply: Thanks"]);
  expect([first.value, second.value]).toEqual(["", ""]);
});

test("with history, ArrowUp and ArrowDown walk through sent prompts and back to the draft", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount("<ai-composer history></ai-composer>");
  composer.api.setHistory(["first", "second"]);

  await user.click(prompt);
  await user.keyboard("{ArrowUp}");
  expect(prompt.value).toBe("second");
  expect(prompt.selectionStart).toBe(6);
  await user.keyboard("{ArrowUp}{ArrowUp}");
  expect(prompt.value).toBe("first");
  await user.keyboard("{ArrowDown}");
  expect(prompt.value).toBe("second");
  await user.keyboard("{ArrowDown}");
  expect(prompt.value).toBe("");

  // Sending adds to the history, without repeating the last entry.
  composer.value = "third";
  composer.api.submit();
  composer.value = "third";
  composer.api.submit();
  expect(composer.api.getHistory()).toEqual(["first", "second", "third"]);
});

test("without the history attribute, ArrowUp moves the caret as usual", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount();
  composer.api.setHistory(["earlier"]);
  await user.click(prompt);
  await user.keyboard("{ArrowUp}");
  expect(prompt.value).toBe("");
});

test("with persist, the draft and the choices come back after a reload, and sending clears the draft", async () => {
  localStorage.clear();
  const saved = () => new Promise((resolve) => setTimeout(resolve, 300));
  const first = await mount('<ai-composer persist="chat" history></ai-composer>', everything);
  first.composer.value = "half-written";
  first.composer.model = "haiku-5.5";
  await settle();
  await saved();
  expect(JSON.parse(localStorage.getItem("ai-composer:chat")!)).toMatchObject({ value: "half-written", model: "haiku-5.5" });
  first.composer.remove();

  const second = await mount('<ai-composer persist="chat" history></ai-composer>', everything);
  expect(second.composer.value).toBe("half-written");
  expect(second.composer.model).toBe("haiku-5.5");
  second.composer.api.submit();
  await saved();
  expect(JSON.parse(localStorage.getItem("ai-composer:chat")!)).toMatchObject({ value: "", history: ["half-written"] });
  localStorage.clear();
});

test("a long paste becomes an attachment with paste-as-file", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount('<ai-composer attachments paste-as-file="20"></ai-composer>');

  await user.click(prompt);
  await user.paste("short");
  expect(prompt.value).toBe("short");
  await user.paste("a long pasted log that goes on and on");
  await settle();
  expect(prompt.value).toBe("short");
  expect(composer.api.getFiles().map((file) => [file.name, file.type])).toEqual([["Pasted text.txt", "text/plain"]]);
  expect(await composer.api.getFiles()[0].text()).toBe("a long pasted log that goes on and on");
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("Long paste added as an attachment");
});

test("image attachments show a thumbnail that is freed when removed", async () => {
  const create = vi.fn(() => "blob:thumbnail");
  const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  try {
    const { composer } = await mount("<ai-composer attachments></ai-composer>");
    composer.api.addFiles([new File(["png"], "chart.png", { type: "image/png" }), new File(["a"], "notes.txt", { type: "text/plain" })]);
    await settle();
    const previews = [...composer.querySelectorAll<HTMLImageElement>("[data-part='attachment-preview']")];
    expect(previews.map((image) => [image.getAttribute("src"), image.hidden])).toEqual([
      ["blob:thumbnail", false],
      [null, true],
    ]);
    expect(previews[0].alt).toBe("");

    // An image the browser can't show, like a HEIC photo in most, keeps its file card.
    composer.api.addFiles([new File(["heic"], "IMG_2041.heic", { type: "image/heic" })]);
    await settle();
    const photo = composer.querySelectorAll<HTMLElement>("[data-part='attachment']")[2];
    expect(photo.dataset.kind).toBe("image");
    photo.querySelector("img")!.dispatchEvent(new Event("error"));
    expect(photo.dataset.kind).toBe("file");
    expect(photo.querySelector("img")!.hidden).toBe(true);
    expect(photo.querySelector("[data-part='attachment-type']")!.textContent).toBe("HEIC");

    composer.api.clear();
    await settle();
    expect(revoke).toHaveBeenCalledWith("blob:thumbnail");
  } finally {
    Object.assign(URL, { createObjectURL: undefined, revokeObjectURL: undefined });
  }
});

test("each attachment shows its kind, type and size, and a named remove button with a tooltip", async () => {
  const create = vi.fn(() => "blob:thumbnail");
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
  try {
    const { composer } = await mount("<ai-composer attachments></ai-composer>");
    composer.strings = { fileSize: (bytes) => `${bytes} octets`, removeFile: (name) => `Retirer ${name}` };
    composer.api.addFiles([
      new File(["png"], "chart.png", { type: "image/png" }),
      new File(["%PDF".repeat(600)], "report.pdf", { type: "application/pdf" }),
      new File(["{}"], "data", { type: "application/json" }),
    ]);
    await settle();
    const items = [...composer.querySelectorAll<HTMLElement>("[data-part='attachment']")];
    expect(items.map((item) => item.dataset.kind)).toEqual(["image", "file", "file"]);
    expect(items.map((item) => item.querySelector("[data-part='attachment-type']")!.textContent)).toEqual(["PNG", "PDF", "JSON"]);
    expect(items.map((item) => item.querySelector("[data-part='attachment-size']")!.textContent)).toEqual(["3 octets", "2400 octets", "2 octets"]);
    const remove = items[1].querySelector("[data-part='attachment-remove']")!;
    expect(remove.getAttribute("aria-label")).toBe("Retirer report.pdf");
    expect(remove.closest("ui-tooltip")!.querySelector("ui-tooltip-content")!.textContent).toBe("Retirer report.pdf");

    (remove as HTMLButtonElement).click();
    await settle();
    expect(composer.api.getFiles().map((file) => file.name)).toEqual(["chart.png", "data"]);
  } finally {
    Object.assign(URL, { createObjectURL: undefined, revokeObjectURL: undefined });
  }
});

test("the default size reads in B, KB and MB", async () => {
  const { composer } = await mount("<ai-composer attachments></ai-composer>");
  composer.api.addFiles([new File(["x".repeat(2048)], "a.txt"), new File(["x".repeat(3 * 1024 * 1024)], "b.txt"), new File(["x"], "c.txt")]);
  await settle();
  const sizes = [...composer.querySelectorAll("[data-part='attachment-size']")].map((size) => size.textContent);
  expect(sizes).toEqual(["2 KB", "3.0 MB", "1 B"]);
});

// jsdom has no DragEvent or DataTransfer, and ui-sdk's File Input only takes drops from a DragEvent.
class FakeDragEvent extends MouseEvent {}
const DragEventClass = ((globalThis as { DragEvent?: typeof MouseEvent }).DragEvent ??= FakeDragEvent);

/** A drag event with files, as the browser sends one. */
function drag(target: EventTarget, type: string, files: File[] = []) {
  const event = new DragEventClass(type, { bubbles: true, cancelable: true, composed: true });
  Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files, dropEffect: "none" } });
  target.dispatchEvent(event);
  return event;
}

/** A section with words in it, and a composer in it that takes files dropped anywhere on it. */
async function mountArea(extra = "", className = "panel") {
  document.body.insertAdjacentHTML("beforeend", `<section class="${className}"><p>Around the box</p>${extra}</section>`);
  const panel = document.body.lastElementChild as HTMLElement;
  panel.insertAdjacentHTML("beforeend", `<ai-composer attachments drop-target=".${className}"></ai-composer>`);
  await settle();
  const composer = panel.lastElementChild as AiComposerElement;
  return { panel, composer, words: panel.querySelector("p")!, zone: composer.querySelector<HTMLElement>("ui-file-input > [data-part='drop-overlay']")! };
}

const names = (composer: AiComposerElement) => composer.api.getFiles().map((file) => file.name);

test("drop-target adds a second ui-sdk drop zone, which shows over its area while files are dragged in, and takes the drop", async () => {
  const { panel, composer, words, zone } = await mountArea();
  composer.strings = { dropHere: "Déposez ici" };
  await settle();
  const overlay = composer.querySelector<HTMLElement>("ui-file-input > [data-part='drop-overlay']")!;
  expect(overlay.dataset.slot).toBe("file-input-dropzone");
  expect(overlay.getAttribute("popover")).toBe("manual");
  expect(overlay.getAttribute("aria-hidden")).toBe("true");
  expect(overlay.hasAttribute("target")).toBe(false);
  expect(overlay.textContent!.trim()).toBe("Déposez ici");
  expect(overlay).not.toBe(zone); // Built afresh with the new words.

  // Files dragged into the area bring the zone over it; the zone is where they're dropped.
  drag(words, "dragenter");
  expect(panel.hasAttribute("data-drop-active")).toBe(true);
  expect(composer.hasAttribute("data-drop-active")).toBe(true);
  drag(overlay, "dragenter");
  await settle();
  expect(overlay.hasAttribute("data-dragging")).toBe(true);
  // Leaving the zone takes it away.
  drag(overlay, "dragleave");
  await settle();
  expect(panel.hasAttribute("data-drop-active")).toBe(false);
  expect(composer.hasAttribute("data-drop-active")).toBe(false);

  // ui-sdk takes the drop, through the same checks as the Attach button.
  drag(words, "dragenter");
  drag(overlay, "dragenter");
  drag(overlay, "drop", [new File(["a"], "a.txt")]);
  await settle();
  expect(names(composer)).toEqual(["a.txt"]);
  expect(panel.hasAttribute("data-drop-active")).toBe(false);

  // Not while the composer is disabled.
  composer.disabled = true;
  await settle();
  drag(words, "dragenter");
  expect(panel.hasAttribute("data-drop-active")).toBe(false);
  panel.remove();
});

test("drop-target page is ui-sdk's page-wide zone, which steps back over another zone, and box or no attachments remove it", async () => {
  const { composer } = await mount('<ai-composer attachments drop-target="page"></ai-composer>');
  const page = composer.querySelector<HTMLElement>("ui-file-input > [data-part='drop-overlay']")!;
  expect(page.getAttribute("target")).toBe("document");
  const { panel, composer: inner, words, zone } = await mountArea();

  // Over the page, the page's zone shows, and a drop no other zone takes is its.
  drag(document.body, "dragenter");
  await settle();
  expect(composer.hasAttribute("data-drop-active")).toBe(true);
  expect(document.documentElement.hasAttribute("data-drop-active")).toBe(true);
  drag(document.body, "drop", [new File(["a"], "page.txt")]);
  await settle();
  expect(names(composer)).toEqual(["page.txt"]);
  expect(composer.hasAttribute("data-drop-active")).toBe(false);

  // Over an area's zone, the drop is that zone's, so the page's steps back.
  drag(document.body, "dragenter");
  await settle();
  drag(words, "dragenter");
  drag(zone, "dragenter");
  await settle();
  expect(composer.hasAttribute("data-drop-active")).toBe(false);
  expect(inner.hasAttribute("data-drop-active")).toBe(true);
  drag(zone, "drop", [new File(["b"], "panel.txt")]);
  await settle();
  expect(names(composer)).toEqual(["page.txt"]);
  expect(names(inner)).toEqual(["panel.txt"]);
  panel.remove();

  composer.dropTarget = "box";
  await settle();
  expect(composer.querySelector("[data-part='drop-overlay']")).toBeNull();
  composer.dropTarget = "page";
  composer.attachments = false;
  await settle();
  expect(composer.querySelector("[data-part='drop-overlay']")).toBeNull();
  expect(document.documentElement.hasAttribute("data-drop-active")).toBe(false);
});

test("an area's zone goes once files are dragged off the area, even before they reach it, or once drag events stop", async () => {
  const { panel, words, zone } = await mountArea();
  document.body.insertAdjacentHTML("beforeend", "<p>Elsewhere</p>");
  const elsewhere = document.body.lastElementChild!;

  // The dragover that follows the dragenter still finds the words under the pointer, so the zone stays.
  drag(words, "dragenter");
  drag(words, "dragover");
  expect(panel.hasAttribute("data-drop-active")).toBe(true);
  // Straight off the area again, before a dragover reached the zone.
  drag(elsewhere, "dragover");
  expect(panel.hasAttribute("data-drop-active")).toBe(false);

  // A drag cancelled without a leave.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    drag(words, "dragenter");
    drag(zone, "dragenter");
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.hasAttribute("data-dragging")).toBe(true);
    // Browsers repeat dragover while files are held over the page.
    vi.advanceTimersByTime(1000);
    drag(zone, "dragover");
    vi.advanceTimersByTime(1000);
    expect(panel.hasAttribute("data-drop-active")).toBe(true);
    vi.advanceTimersByTime(600);
    expect(panel.hasAttribute("data-drop-active")).toBe(false);
  } finally {
    vi.useRealTimers();
  }
  drag(window, "drop");
  elsewhere.remove();
  panel.remove();
});

test("an area inside another, and other drop zones in it, keep their drops; the page's own drags aren't files", async () => {
  const { panel: outer, words: outerWords } = await mountArea('<ai-composer attachments class="other"></ai-composer>', "outer");
  const { panel: inner, words: innerWords } = await mountArea();
  outer.prepend(inner);

  // The innermost area answers first, and the one around it leaves the files to it.
  drag(innerWords, "dragenter");
  expect(inner.hasAttribute("data-drop-active")).toBe(true);
  expect(outer.hasAttribute("data-drop-active")).toBe(false);
  drag(window, "drop");

  // Another composer's box takes its own drops.
  drag(outer.querySelector(".other [data-part='card']")!, "dragenter");
  expect(outer.hasAttribute("data-drop-active")).toBe(false);
  drag(outerWords, "dragenter");
  expect(outer.hasAttribute("data-drop-active")).toBe(true);
  drag(window, "drop");

  // An image or a link dragged from the page isn't files to attach, though the browser can say so.
  outerWords.dispatchEvent(new Event("dragstart", { bubbles: true }));
  drag(outerWords, "dragenter");
  expect(outer.hasAttribute("data-drop-active")).toBe(false);
  outerWords.dispatchEvent(new Event("dragend", { bubbles: true }));
  drag(outerWords, "dragenter");
  expect(outer.hasAttribute("data-drop-active")).toBe(true);
  drag(window, "drop");
  outer.remove();
});

test("a counter shows near max-length and says when the limit is reached", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount('<ai-composer max-length="10"></ai-composer>');
  const counter = composer.querySelector<HTMLElement>("[data-part='counter']")!;
  expect(prompt.maxLength).toBe(10);
  expect(prompt.getAttribute("aria-describedby")).toBe(counter.id);

  await user.type(prompt, "1234567");
  expect(counter.hidden).toBe(true);
  await user.type(prompt, "8");
  expect([counter.hidden, counter.textContent]).toEqual([false, "8 / 10"]);
  await user.type(prompt, "90");
  expect(counter.hasAttribute("data-limit")).toBe(true);
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("Character limit reached");
});

test("code can change Mode, Model and Thinking while the composer is disabled", async () => {
  const { composer } = await mount("<ai-composer disabled></ai-composer>", everything);
  composer.model = "haiku-5.5";
  composer.mode = "plan";
  composer.thinking = "high";
  await settle();
  expect([composer.model, composer.mode, composer.thinking]).toEqual(["haiku-5.5", "plan", "high"]);
  // Still disabled for people.
  expect(composer.querySelector<HTMLElement & { disabled: boolean }>("[data-part='model']")!.disabled).toBe(true);
});

test("quotes show as cards above the text, can be removed, and are sent with the prompt", async () => {
  const user = userEvent.setup();
  const { composer, sent, prompt, send } = await mount();
  const changes: number[] = [];
  composer.addEventListener("quoteschange", (event) => changes.push(event.detail.value.length));
  const list = composer.querySelector<HTMLElement>("[data-part='quotes']")!;
  expect(list.hidden).toBe(true);
  expect(send().closest("ui-button")!.hasAttribute("disabled")).toBe(true);

  expect(composer.api.addQuote({ text: "Custom tags bloom\n\n", from: "assistant", id: "1" })).toBe(true);
  expect(composer.api.addQuote("<b>shadow roots</b>")).toBe(true);
  expect(composer.api.addQuote("   ")).toBe(false);
  expect(list.hidden).toBe(false);
  expect(within(composer).getByRole("list", { name: "Quoted" })).toBe(list);
  expect(within(list).getAllByRole("listitem").map((item) => item.querySelector("[data-part='quote-text']")!.textContent)).toEqual([
    "Custom tags bloom",
    "<b>shadow roots</b>",
  ]);
  expect(list.querySelector("b")).toBeNull();
  // Focus goes to the box, ready to ask about it, and screen readers hear it was added.
  expect(document.activeElement).toBe(prompt);
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("Quote added");
  // A quote alone can be sent.
  expect(send().closest("ui-button")!.hasAttribute("disabled")).toBe(false);

  await user.click(within(list).getByRole("button", { name: "Remove quote: <b>shadow roots</b>" }));
  expect(composer.quotes).toEqual([{ text: "Custom tags bloom", from: "assistant", id: "1" }]);
  expect(document.activeElement).toBe(prompt);

  await user.type(prompt, "What does this mean?");
  await user.keyboard("{Enter}");
  expect(sent[0].value.text).toBe("What does this mean?");
  expect(sent[0].value.quotes).toEqual([{ text: "Custom tags bloom", from: "assistant", id: "1" }]);
  // Sending empties them.
  expect(composer.quotes).toEqual([]);
  expect(list.hidden).toBe(true);
  expect(changes).toEqual([1, 2, 1, 0]);

  // While disabled, nothing is added and cards can't be removed.
  composer.quotes = [{ text: "Kept" }];
  composer.disabled = true;
  await settle();
  expect(composer.api.addQuote("No")).toBe(false);
  expect(within(list).getByRole("button", { name: "Remove quote: Kept" })).toHaveProperty("disabled", true);
  composer.remove();
});

test('quote-style="markdown" puts the quote in the text, as > lines, on a line of its own', async () => {
  const { composer, sent, prompt } = await mount(`<ai-composer quote-style="markdown"></ai-composer>`);
  composer.api.addQuote("First line\nSecond line");
  expect(prompt.value).toBe("> First line\n> Second line\n\n");
  expect(composer.quotes).toEqual([]);
  composer.api.insert("Why?");
  composer.api.addQuote({ text: "Another" });
  expect(prompt.value).toBe("> First line\n> Second line\n\nWhy?\n\n> Another\n\n");
  composer.api.submit();
  expect(sent[0].value.text).toBe("> First line\n> Second line\n\nWhy?\n\n> Another");
  expect(sent[0].value.quotes).toEqual([]);
  composer.remove();
});

test("quote words can be translated", async () => {
  const { composer } = await mount("<ai-composer></ai-composer>", (c) => {
    c.strings = { quotes: "Citations", removeQuote: (text) => `Retirer ${text}`, quoteAdded: "Citation ajoutée" };
  });
  composer.api.addQuote("Bonjour");
  const list = within(composer).getByRole("list", { name: "Citations" });
  within(list).getByRole("button", { name: "Retirer Bonjour" });
  expect(composer.querySelector("[data-part='status']")!.textContent).toBe("Citation ajoutée");
  composer.remove();
});

test("writing between quotes keeps the order: text so far stays above the next quote, and the sent quotes say where they sit", async () => {
  const user = userEvent.setup();
  const { composer, sent, prompt } = await mount();
  composer.api.addQuote({ text: "First quote", id: "1" });
  await user.type(prompt, "About that.");
  composer.api.addQuote({ text: "Second quote", id: "2" });
  // What was written moved above the second card, and the main box is empty, ready for more.
  const list = composer.querySelector<HTMLElement>("[data-part='quotes']")!;
  const parts = () => [...list.children].map((item) => (item as HTMLElement).dataset.part);
  expect(parts()).toEqual(["quote", "quote-note", "quote"]);
  const note = within(composer).getByRole<HTMLTextAreaElement>("textbox", { name: "Text before quote 2" });
  expect(note.value).toBe("About that.");
  expect(prompt.value).toBe("");
  expect(document.activeElement).toBe(prompt);

  // The text between can still be changed.
  await user.clear(note);
  await user.type(note, "About the first.");
  // (user-event remembers what it typed in the main box; insert() stands in for typing there again.)
  composer.api.insert("And this one?");
  composer.api.submit();
  expect(sent[0].value.text).toBe("About the first.\n\nAnd this one?");
  expect(sent[0].value.quotes).toEqual([
    { text: "First quote", id: "1" },
    { text: "Second quote", id: "2", at: "About the first.".length },
  ]);
  expect(quotesToMarkdown(sent[0].value.text, sent[0].value.quotes)).toBe("> First quote\n\nAbout the first.\n\n> Second quote\n\nAnd this one?");

  // Setting the text and the quotes again, as Edit does, puts them back in that order.
  composer.value = sent[0].value.text;
  composer.quotes = sent[0].value.quotes!;
  expect(parts()).toEqual(["quote", "quote-note", "quote"]);
  expect(prompt.value).toBe("And this one?");

  // Removing the second card joins the text on either side of it.
  await user.click(within(list).getByRole("button", { name: "Remove quote: Second quote" }));
  expect(parts()).toEqual(["quote"]);
  expect(prompt.value).toBe("About the first.\n\nAnd this one?");
  composer.remove();
});

test("an agent can change the text between quotes and remove a quote", async () => {
  const { composer } = await mount();
  composer.api.addQuote({ text: "First quote" });
  composer.api.insert("About that.");
  composer.api.addQuote({ text: "Second quote" });
  await settle();
  const agent = createAgent();
  const labels = agent.snapshot().map((entry) => entry.label);
  expect(labels).toEqual(expect.arrayContaining(["Text before quote 2", "Remove quote: First quote", "Remove quote: Second quote"]));

  const result = await agent.act({
    steps: [
      { ref: "Text before quote 2", action: "setValue", args: ["About the first."] },
      { ref: "Remove quote: Second quote", action: "press" },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(composer.quotes).toEqual([{ text: "First quote" }]);
  expect(composer.value).toBe("About the first.");
});

/** What ui-sdk's shared live region says, where `announce` writes for screen readers, 100ms after it's asked. */
const announced = () => [...document.querySelectorAll("[aria-live]")].map((region) => region.textContent).join(" ");

test("a choice can be refused: cancelling modechange keeps the old one", async () => {
  const user = userEvent.setup();
  const { composer } = await mount("<ai-composer></ai-composer>", everything);
  const asked: string[] = [];
  composer.addEventListener("modechange", (event) => {
    asked.push(`${event.detail.value}:${event.detail.reason}`);
    event.preventDefault();
  });
  await user.click(within(composer).getByRole("radio", { name: "Plan" }));
  await settle();
  expect(asked).toEqual(["plan:item-press"]);
  expect(composer.mode).toBe("auto");
  expect(within(composer).getByRole("radio", { name: "Auto" }).getAttribute("aria-checked")).toBe("true");
});

test("Enter and Send say how the prompt was sent", async () => {
  const user = userEvent.setup();
  const { prompt, send, sent } = await mount();
  await user.type(prompt, "one{Enter}");
  await user.type(prompt, "two");
  await user.click(send());
  expect(sent.map((detail) => `${detail.value.text}:${detail.reason}`)).toEqual(["one:enter-key", "two:press"]);
});

test("rows sets its own property, so --ai-composer-rows can be set on any element around it", async () => {
  const { composer: around } = await mount('<div style="--ai-composer-rows: 4"><ai-composer></ai-composer></div>');
  const composer = around.querySelector("ai-composer")!;
  // Without the attribute, nothing is set on the element, so the page's value comes through.
  expect(composer.style.getPropertyValue("--ai-composer-rows")).toBe("");
  expect(composer.style.getPropertyValue("--_ai-composer-rows")).toBe("");
  composer.setAttribute("rows", "3");
  await settle();
  expect(composer.style.getPropertyValue("--_ai-composer-rows")).toBe("3");
  expect(composer.style.getPropertyValue("--ai-composer-rows")).toBe("");
  composer.removeAttribute("rows");
  await settle();
  expect(composer.style.getPropertyValue("--_ai-composer-rows")).toBe("");
});

test("what shows under the box is also said through ui-sdk's shared live region", async () => {
  const { composer } = await mount('<ai-composer attachments accept=".txt"></ai-composer>');
  const status = composer.querySelector("[data-part='status']")!;
  expect(status.hasAttribute("role")).toBe(false);
  composer.api.addQuote("Custom elements are your own tags.");
  await settle();
  expect(status.textContent).toBe("Quote added");
  await vi.waitFor(() => expect(announced()).toContain("Quote added"));
  composer.api.addFiles([new File(["x"], "photo.png")]);
  await vi.waitFor(() => expect(announced()).toContain("photo.png wasn't attached"));
});

test("setting strings keeps the text, the choices, the quotes and the files", async () => {
  const { composer } = await mount("<ai-composer attachments></ai-composer>", everything);
  composer.value = "half-written";
  composer.model = "haiku-5.5";
  composer.api.addQuote({ text: "Quoted words", from: "assistant" });
  composer.value = "after the quote";
  composer.api.addFiles([new File(["a"], "notes.txt")]);
  await settle();

  composer.strings = { send: "Envoyer", attach: "Joindre" };
  await settle();
  expect(within(composer).getByRole("button", { name: "Joindre" })).toBeTruthy();
  expect(composer.value).toBe("after the quote");
  expect(composer.querySelector<HTMLTextAreaElement>("[data-part='prompt'] textarea")!.value).toBe("after the quote");
  // What was written before the quote stays in its own box above it.
  expect(composer.querySelector<HTMLTextAreaElement>("[data-part='note']")!.value).toBe("half-written");
  expect(composer.model).toBe("haiku-5.5");
  expect(composer.quotes.map((quote) => quote.text)).toEqual(["Quoted words"]);
  expect(composer.api.getFiles().map((file) => file.name)).toEqual(["notes.txt"]);
});

test("a file alone can be sent, and removing a quote between words joins them", async () => {
  const user = userEvent.setup();
  const { composer, send } = await mount("<ai-composer attachments></ai-composer>");
  expect(disabled(send())).toBe(true);
  composer.api.addFiles([new File(["a"], "notes.txt")]);
  await settle();
  expect(disabled(send())).toBe(false);
  composer.api.clear();
  await settle();

  composer.value = "first words";
  composer.api.addQuote("Quote A");
  composer.value = "middle words";
  composer.api.addQuote("Quote B");
  composer.value = "last words";
  await settle();
  await user.click(within(composer).getByRole("button", { name: "Remove quote: Quote A" }));
  await settle();
  // The words either side of the removed card become one piece, above the card left.
  expect([...composer.querySelectorAll<HTMLTextAreaElement>("[data-part='note']")].map((note) => note.value)).toEqual(["first words\n\nmiddle words"]);
  expect(composer.quotes).toEqual([{ text: "Quote B", at: "first words\n\nmiddle words".length }]);
});

test("history comes back from the first line, goes forward from the last, and is reported as such", async () => {
  const user = userEvent.setup();
  const { composer, prompt } = await mount("<ai-composer history></ai-composer>");
  composer.api.setHistory(["earlier"]);
  const changes: string[] = [];
  composer.addEventListener("valuechange", (event) => changes.push(`${event.detail.value}:${event.detail.reason}`));

  await user.click(prompt);
  await user.keyboard("draft one{Shift>}{Enter}{/Shift}draft two");
  // On the second line, ArrowUp is the caret's: the draft stays.
  await user.keyboard("{ArrowUp}");
  expect(prompt.value).toBe("draft one\ndraft two");
  // On the first line, it brings back the prompt before.
  prompt.setSelectionRange(2, 2);
  await user.keyboard("{ArrowUp}");
  expect(prompt.value).toBe("earlier");
  expect(changes.at(-1)).toBe("earlier:history");
  // Past the newest, ArrowDown brings back what was being typed.
  await user.keyboard("{ArrowDown}");
  expect(prompt.value).toBe("draft one\ndraft two");
});

test("on a small touch screen, Model and Thinking open as a sheet", async () => {
  const { composer } = await mount("<ai-composer></ai-composer>", everything);
  for (const part of ["model", "thinking"]) {
    expect(composer.querySelector(`ui-select[data-part='${part}']`)!.getAttribute("presentation")).toBe("auto");
  }
});

const manyModels = Array.from({ length: 12 }, (_, index) => ({
  value: `model-${index}`,
  label: `Model ${index}`,
  description: index === 7 ? "Good at code" : undefined,
  group: index < 4 ? "Free" : "Paid",
}));

test("past 10 models, the Model menu has a search field; model-search turns it on or off", async () => {
  const { composer } = await mount("<ai-composer></ai-composer>", (composer) => (composer.models = manyModels));
  const search = () => composer.querySelector<HTMLInputElement>("ui-select[data-part='model'] ui-select-input input");
  expect(search()?.getAttribute("aria-label")).toBe("Search models");

  composer.models = manyModels.slice(0, 10);
  await settle();
  expect(search()).toBeNull();

  composer.setAttribute("model-search", "");
  await settle();
  expect(search()).not.toBeNull();

  composer.models = manyModels;
  composer.setAttribute("model-search", "false");
  await settle();
  expect(search()).toBeNull();
  // Thinking never gets one.
  composer.removeAttribute("model-search");
  composer.thinkingLevels = manyModels;
  await settle();
  expect(composer.querySelectorAll("ui-select-input")).toHaveLength(1);
});

test("models with a group show under its heading, and the search matches descriptions", async () => {
  const { composer } = await mount("<ai-composer></ai-composer>", (composer) => {
    composer.models = [{ value: "auto", label: "Auto" }, ...manyModels];
    composer.strings = { searchModels: "Find a model", noModels: "Nothing" };
  });
  const select = composer.querySelector<HTMLElementTagNameMap["ui-select"]>("ui-select[data-part='model']")!;
  expect([...select.querySelectorAll("ui-select-group-label")].map((label) => label.textContent)).toEqual(["Free", "Paid"]);
  // Ungrouped models come first, outside any group.
  expect(select.querySelector("ui-select-list > ui-select-item")!.getAttribute("value")).toBe("auto");
  expect(select.querySelectorAll("ui-select-group")[1]!.querySelectorAll("ui-select-item")).toHaveLength(8);
  expect(select.querySelector("ui-select-input input")!.getAttribute("aria-label")).toBe("Find a model");

  const filter = select.filter as (item: { value: string; label: string }, query: string) => boolean;
  expect(filter({ value: "model-7", label: "Model 7" }, "CODE")).toBe(true);
  expect(filter({ value: "model-3", label: "Model 3" }, "code")).toBe(false);
  expect(filter({ value: "model-3", label: "Model 3" }, "model 3")).toBe(true);
});

test("a description that only repeats its group's heading isn't shown, but search still matches it", async () => {
  const { composer } = await mount("<ai-composer></ai-composer>", (composer) => {
    composer.models = [
      { value: "nova", label: "Nova", description: "Free", group: "Free" },
      { value: "atlas", label: "Atlas", description: "128K context", group: "Free" },
      { value: "orbit", label: "Orbit", description: "$3 / M tokens", group: "Paid" },
    ];
  });
  const select = composer.querySelector<HTMLElementTagNameMap["ui-select"]>("ui-select[data-part='model']")!;
  const description = (value: string) =>
    select.querySelector(`ui-select-item[value='${value}'] [data-part='option-description']`)?.textContent ?? null;
  expect(description("nova")).toBeNull();
  expect(description("atlas")).toBe("128K context");
  expect(description("orbit")).toBe("$3 / M tokens");
});

test("folded into Options, a searchable Model is one row that names the choice", async () => {
  const { composer } = await mount('<ai-composer default-model="model-5"></ai-composer>', (composer) => {
    composer.models = manyModels;
    composer.thinkingLevels = defaultThinkingLevels;
  });
  const options = composer.querySelector("[data-part='options']")!;
  expect(options.querySelector("ui-menu-radio-group[data-choice='model']")).toBeNull();
  const row = options.querySelector("[data-part='options-search']")!;
  expect(row.getAttribute("aria-label")).toBe("Model: Model 5. Search models");
  expect(composer.querySelector("[data-part='options-trigger']")!.getAttribute("aria-label")).toBe("Options: Model 5, Off");

  composer.model = "model-9";
  await settle();
  expect(row.getAttribute("aria-label")).toBe("Model: Model 9. Search models");
  expect(row.querySelector("[data-part='option-label']")!.textContent).toBe("Model 9");
});

test("api.openChoice opens the Model or Thinking menu, and returns false while it's off or disabled", async () => {
  const { composer } = await mount("<ai-composer></ai-composer>");
  expect(composer.api.openChoice("model")).toBe(false);
  composer.models = defaultModels;
  await settle();
  const select = composer.querySelector<HTMLElementTagNameMap["ui-select"]>("ui-select[data-part='model']")!;
  expect(composer.api.openChoice("model")).toBe(true);
  await settle();
  expect(select.api.isOpen()).toBe(true);
  select.api.setOpen(false);
  composer.disabled = true;
  await settle();
  expect(composer.api.openChoice("model")).toBe(false);
});
