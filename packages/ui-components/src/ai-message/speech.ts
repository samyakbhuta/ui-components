/**
 * Read aloud: the speech engine a message reads with, and the words it reads from what's shown.
 * No DOM is needed to import it, so it's safe on a server.
 */

/**
 * A text-to-speech engine for Read aloud. The default uses the browser's Web Speech API. A message
 * starts one session each time it reads, says its text a sentence at a time, then finishes.
 */
export interface SpeechSynthesizer {
  readonly supported: boolean;
  start(options: {
    /** The language to speak in, like "en-US": the message's nearest `lang`, or the browser's. */
    lang: string;
    /** Optional: call as each sentence starts, with its index from 0. */
    onPiece?(index: number): void;
    /** Optional: call when speaking stops because something went wrong, before `onEnd`. */
    onError?(error: string): void;
    /** Call once speaking stops, for any reason: every sentence was said, `stop()`, or an error. */
    onEnd(): void;
  }): SpeechSession;
}

/** One reading. `say()` queues a sentence; `finish()` says no more are coming; `stop()` ends it now. */
export interface SpeechSession {
  say(text: string): void;
  finish(): void;
  stop(): void;
}

type Utterance = {
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
};
type Synthesis = {
  speak(utterance: Utterance): void;
  cancel(): void;
  resume(): void;
  paused: boolean;
};

const synthesis = () => (globalThis as { speechSynthesis?: Synthesis }).speechSynthesis;
const Utterance = () => (globalThis as { SpeechSynthesisUtterance?: new (text: string) => Utterance }).SpeechSynthesisUtterance;

/**
 * The browser's own voices, through `speechSynthesis`. Each sentence is its own utterance: Chrome
 * cuts long ones off after about 15 seconds, and short ones never reach that.
 */
export const webSpeechSynthesizer: SpeechSynthesizer = {
  get supported() {
    return Boolean(synthesis() && Utterance());
  },
  start({ lang, onPiece, onError, onEnd }) {
    const synth = synthesis()!;
    const Speech = Utterance()!;
    let pending = 0;
    let count = 0;
    let finished = false;
    let stopped = false;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      onEnd();
    };
    const settle = () => {
      if (finished && pending === 0) end();
    };
    // Only one page voice plays at a time; whatever was queued before goes.
    synth.cancel();
    return {
      say(text) {
        if (stopped || finished || !text.trim()) return;
        const utterance = new Speech(text);
        if (lang) utterance.lang = lang;
        const index = count++;
        pending++;
        utterance.onstart = () => {
          if (!stopped) onPiece?.(index);
        };
        utterance.onend = () => {
          pending--;
          settle();
        };
        utterance.onerror = (event) => {
          pending--;
          // Cancelling fires these for every queued sentence; that's a stop, not a failure.
          if (stopped || event.error === "interrupted" || event.error === "canceled") return settle();
          stopped = true;
          synth.cancel();
          onError?.(event.error ?? "synthesis-failed");
          end();
        };
        // Chrome can get stuck paused, and then never speaks.
        if (synth.paused) synth.resume();
        synth.speak(utterance);
      },
      finish() {
        finished = true;
        settle();
      },
      stop() {
        if (stopped) return;
        stopped = true;
        synth.cancel();
        end();
      },
    };
  },
};

/** The words Read aloud says in place of what it doesn't read. */
export type SpeakableStrings = {
  /** Said in place of a code block, like "Code block in ts". */
  codeBlock: (language: string) => string;
};

/** Parts that are never read: copy buttons, citation markers and words only screen readers get. */
const unread =
  "[data-part='code-copy'], [data-part='code-header'], [data-part='citation'], [data-part='citation-trigger'], [data-part='visually-hidden'], script, style, [hidden], [aria-hidden='true']";

/** Blocks read one after another, each ending a sentence. */
const blockLike =
  "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, table, tr, ul, ol, div, hr, [data-part='code-block'], [data-part='table'], [data-part='quote']";

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** The words of an inline run, with citation markers and the parts that aren't read left out. */
function inlineText(node: Node): string {
  if (node.nodeType === 3) return (node.nodeValue ?? "").replace(/\[\d{1,3}\]/g, "");
  if (!(node instanceof Element) || node.matches(unread)) return "";
  if (node.localName === "img") return node.getAttribute("alt") ?? "";
  if (node.localName === "br") return " ";
  return [...node.childNodes].map(inlineText).join("");
}

/**
 * The rendered message as passages to read, in order: each heading, paragraph, list item and
 * table row on its own, a phrase in place of each code block, and nothing a reader wouldn't say,
 * like copy buttons and citation markers.
 */
export function speakablePassages(root: Element, strings: SpeakableStrings): string[] {
  const passages: string[] = [];
  let run = "";
  const flush = () => {
    const text = squash(run);
    if (text) passages.push(text);
    run = "";
  };
  const walk = (node: Node) => {
    if (!(node instanceof Element)) return void (run += inlineText(node));
    if (node.matches(unread)) return;
    if (node.matches("[data-part='code-block'], pre")) {
      flush();
      const language = node.querySelector("[data-part='code-language']")?.textContent?.trim() ?? "";
      passages.push(strings.codeBlock(language));
      return;
    }
    if (node.matches("table")) {
      flush();
      const header = [...node.querySelectorAll("thead th")].map((cell) => squash(inlineText(cell)));
      for (const row of node.querySelectorAll("tbody tr")) {
        const cells = [...row.children].map((cell, column) => {
          const value = squash(inlineText(cell));
          return header[column] && value ? `${header[column]}: ${value}` : value;
        });
        const text = cells.filter(Boolean).join(", ");
        if (text) passages.push(text);
      }
      return;
    }
    if (!node.matches(blockLike)) return void (run += inlineText(node));
    flush();
    for (const child of node.childNodes) walk(child);
    flush();
  };
  for (const child of root.childNodes) walk(child);
  flush();
  return passages;
}

/** Splits a passage into sentences, in its language where the browser can. */
export function sentencesOf(passage: string, lang: string): string[] {
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  let pieces: string[];
  if (Segmenter) {
    let segmenter: Intl.Segmenter;
    try {
      segmenter = new Segmenter(lang || undefined, { granularity: "sentence" });
    } catch {
      segmenter = new Segmenter(undefined, { granularity: "sentence" });
    }
    pieces = [...segmenter.segment(passage)].map((piece) => piece.segment);
  } else {
    pieces = passage.match(/[^.!?。！？]+(?:[.!?。！？]+["')\]]*\s*|$)/g) ?? [passage];
  }
  return pieces.map((piece) => piece.trim()).filter(Boolean);
}

/** What Read aloud says for a rendered message: its passages, cut into sentences. */
export const speakableSentences = (root: Element, strings: SpeakableStrings, lang: string) =>
  speakablePassages(root, strings).flatMap((passage) => sentencesOf(passage, lang));

/** The message reading now, on the whole page: starting another stops it. */
let reading: { stop(): void } | null = null;

/** Claims the page's one voice: whatever was reading stops first. */
export function claimVoice(owner: { stop(): void }) {
  if (reading && reading !== owner) {
    const previous = reading;
    reading = null;
    previous.stop();
  }
  reading = owner;
}

/** Gives the page's voice back, if `owner` still has it. */
export function releaseVoice(owner: { stop(): void }) {
  if (reading === owner) reading = null;
}
