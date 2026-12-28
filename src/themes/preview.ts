// The theme preview page: the real <ai-chat>, with a recorded conversation and a stand-in model,
// styled by one of the package's theme presets at a time, swapped in a <style> element.
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/shantell-sans";
import "@samyakbhuta/ui-components/ai-chat";
import "@ui-sdk/web/button";
import "@ui-sdk/web/segmented-control";
import type { ChatChunk, ChatMessage, ChatModel } from "@samyakbhuta/ui-components/ai-chat";
import studio from "@samyakbhuta/ui-components/themes/studio.css?inline";
import terminal from "@samyakbhuta/ui-components/themes/terminal.css?inline";
import paper from "@samyakbhuta/ui-components/themes/paper.css?inline";
import comic from "@samyakbhuta/ui-components/themes/comic.css?inline";
import "./preview.css";

type Chat = HTMLElement & { model: ChatModel | null; messages: ChatMessage[]; composer: HTMLElement & { placeholder?: string } };

const PRESETS: Record<string, string> = { studio, terminal, paper, comic };
const THEMES = Object.keys(PRESETS);
const preset = document.head.appendChild(document.createElement("style"));
const MODES = ["light", "dark", "system"] as const;

const chat = document.querySelector<Chat>("ai-chat")!;
const themes = document.querySelector<HTMLElement & { value: string | null }>(".tp-themes")!;
const modes = document.querySelector<HTMLElement & { value: string | null }>(".tp-modes")!;

// ?theme=paper&mode=dark opens on that preset, so each one has a link of its own.
// On <html>, where the preset's tokens are: builds that rewrite light-dark() resolve it there.
const root = document.documentElement;
const params = new URLSearchParams(location.search);
function apply(theme: string | null, mode: string | null) {
  if (theme && THEMES.includes(theme)) root.dataset.theme = theme;
  preset.textContent = PRESETS[root.dataset.theme!];
  document.querySelector(".tp-import")!.textContent = `import "@samyakbhuta/ui-components/themes/${root.dataset.theme}.css"`;
  if (mode && (MODES as readonly string[]).includes(mode)) root.dataset.mode = mode;
  const url = new URL(location.href);
  url.searchParams.set("theme", root.dataset.theme!);
  url.searchParams.set("mode", root.dataset.mode!);
  history.replaceState(null, "", url);
}
apply(params.get("theme"), params.get("mode"));
requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add("tp-ready")));
themes.value = root.dataset.theme!;
modes.value = root.dataset.mode!;
themes.addEventListener("valuechange", (event) => apply(String((event as CustomEvent).detail.value), null));
modes.addEventListener("valuechange", (event) => apply(null, String((event as CustomEvent).detail.value)));

const FIX = `Let the grid decide how many columns fit, instead of always asking for three. \`auto-fit\` with \`minmax()\` wraps the cards onto new rows when the screen is narrow [1]:

\`\`\`css
.pricing {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
  gap: 1.5rem;
}
\`\`\`

The \`min(16rem, 100%)\` matters: without it, a card can't shrink below 16rem and still overflows on the smallest phones [2].`;

const SOURCES = [
  {
    title: "repeat() — CSS",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/repeat",
    description: "auto-fit and auto-fill repeat a track as many times as fit in the container.",
  },
  {
    title: "min() — CSS",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/min",
    description: "Uses the smallest of a list of values, like a fixed size or the container's width.",
  },
];

/** The conversation the page opens with: a finished answer, then an edit that waits for approval. */
function conversation(): ChatMessage[] {
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  return [
    {
      role: "user",
      text: "Our pricing table overflows on phones. The grid has three equal columns. What's the cleanest fix?",
      createdAt: at(6),
    },
    {
      role: "assistant",
      model: "Sonnet 5.5",
      createdAt: at(6),
      thinking: {
        text: "Three fixed columns can't fit a 360px screen. auto-fit with minmax() lets the browser pick the count. Check whether the minimum needs min() so a single card can still shrink.",
        seconds: 4,
        done: true,
      },
      tools: [
        {
          id: "t1",
          name: "search_docs",
          label: "Searched MDN for grid auto-fit",
          input: { query: "css grid auto-fit minmax" },
          output: { results: 2, top: "repeat() — CSS" },
        },
      ],
      text: FIX,
      sources: SOURCES,
    },
    { role: "user", text: "Perfect. Can you apply it to pricing.css?", createdAt: at(2) },
    {
      role: "assistant",
      model: "Sonnet 5.5",
      createdAt: at(2),
      text: "I'll change one rule in `src/styles/pricing.css`.",
      approval: {
        type: "approval",
        name: "edit_file",
        label: "Edit pricing.css",
        description: "Replaces the grid's column rule. Nothing else in the file changes.",
        input: {
          path: "src/styles/pricing.css",
          find: "grid-template-columns: repeat(3, 1fr);",
          replace: "grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));",
        },
        always: true,
        reason: true,
      },
    },
  ];
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/** Streams text a few characters at a time, so the reply arrives the way a model's does. */
async function* words(text: string, signal: AbortSignal): AsyncGenerator<ChatChunk> {
  for (const piece of text.match(/\S+\s*|\s+/g) ?? []) {
    if (signal.aborted) return;
    await wait(28 + Math.random() * 40, signal);
    yield piece;
  }
}

// A stand-in model: it finishes the edit once allowed, and answers anything else with a short
// streamed reply that thinks, calls a tool and cites a source, so every moving part shows.
chat.model = async function* ({ messages, signal }) {
  const last = messages.at(-1);
  yield { type: "model", name: "Sonnet 5.5" };
  if (last?.role === "assistant" && last.approval?.decision) {
    if (last.approval.decision.decision === "deny") {
      yield* words("Okay, I've left `pricing.css` as it was.", signal);
      return;
    }
    yield { type: "tool", id: "edit", name: "edit_file", label: "Editing pricing.css", input: last.approval.input };
    await wait(1400, signal);
    yield { type: "tool-result", id: "edit", output: { changed: 1 } };
    yield* words("Done. The table now shows three columns on wide screens, two on tablets, and one on phones.", signal);
    yield { type: "suggestions", suggestions: ["Add a test for the narrow layout", "Make the gap smaller on phones"] };
    return;
  }
  for (const thought of ["Reading the question. ", "Checking what the layout does under 400px. ", "One rule should cover it."]) {
    await wait(700, signal);
    yield { type: "thinking", text: thought };
  }
  await wait(600, signal);
  yield { type: "tool", id: "look", name: "search_docs", label: "Searching MDN", input: { query: "container queries" } };
  await wait(1600, signal);
  yield { type: "tool-result", id: "look", output: { results: 1 } };
  yield* words(
    "For that, a **container query** fits better than a media query: the cards respond to the space they're given, not the screen [1].\n\n```css\n.pricing { container-type: inline-size; }\n\n@container (width < 30rem) {\n  .plan { padding: 1rem; }\n}\n```\n\nIt works in every current browser.",
    signal,
  );
  yield {
    type: "sources",
    sources: [{ title: "CSS container queries", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries" }],
  };
  yield { type: "suggestions", suggestions: ["Show me the full pricing.css", "What about older browsers?"] };
};

function start() {
  chat.messages = conversation();
}
start();
chat.composer.placeholder = "Ask about your layout…";
document.querySelector(".tp-replay")!.addEventListener("action", start);
