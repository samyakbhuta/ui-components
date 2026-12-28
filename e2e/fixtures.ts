import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test as base, expect, type Locator, type Page } from "@playwright/test";

/**
 * Every test fails on an uncaught error, a console error or a dialog. A dialog would also mean
 * a reply's text ran as script, so this guards the Markdown renderer on every page.
 */
export const test = base.extend<{ pageErrors: string[]; liveRegions: void }>({
  // ui-sdk's shared live region keeps only its latest message, and other examples on a page speak
  // too, so every page records what its live regions said from the start. `announced` reads it.
  liveRegions: [
    async ({ page }, use) => {
      await page.addInitScript(() => {
        const said: string[] = [];
        (window as unknown as { announced: string[] }).announced = said;
        // Each change is read as it was made, not when the observer runs: by then the shared region
        // may already say something newer. Regions that are off, like the docs page's event logs,
        // say nothing.
        const regionOf = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest("[aria-live]:not([aria-live='off'])");
        const note = (text: string | null | undefined) => {
          const words = text?.trim();
          if (words && said.at(-1) !== words) said.push(words);
        };
        new MutationObserver((records) => {
          for (const record of records) {
            if (!regionOf(record.target)) continue;
            if (record.type === "characterData") note((record.target as CharacterData).data);
            else for (const node of record.addedNodes) note(node.textContent);
          }
        }).observe(document, { subtree: true, childList: true, characterData: true });
      });
      await use();
    },
    { auto: true },
  ],
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      page.on("dialog", (dialog) => {
        errors.push(`A dialog opened: ${dialog.message()}`);
        void dialog.dismiss();
      });
      await use(errors);
      expect(errors, "errors on the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * On the docs page, waits for the tool call and thinking demos, which play for about 4s after it
 * loads, to finish. ui-sdk's shared live region only says the last of announcements made within
 * 100ms of each other, so they could talk over the one a test waits for.
 */
export async function demosAnnounced(page: Page) {
  await expect.poll(async () => (await announced(page)).some((said) => said.startsWith("Thought for"))).toBe(true);
}

/**
 * On the docs page, waits for the examples that run as it loads (streaming replies, tool calls)
 * to finish, and for the page to stop growing, so a click lower down doesn't land where a button
 * was a moment before.
 */
export async function examplesSettled(page: Page) {
  await expect(page.locator("ai-message[data-streaming], ai-tool-call[data-running]")).toHaveCount(0, { timeout: 15_000 });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  await expect
    .poll(
      async () => {
        const before = await height();
        await page.waitForTimeout(300);
        return before === (await height());
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

/** Everything the page's live regions have said since it loaded, in order. */
export const announced = (page: Page) => page.evaluate(() => (window as unknown as { announced?: string[] }).announced ?? []);

/**
 * Stands in for the browser's speech recognition: it "hears" one phrase, then stops.
 * Pass it to `page.addInitScript` before the page loads.
 */
export function fakeSpeech() {
  type Session = { onresult?: (event: unknown) => void; onend?: () => void };
  const FakeRecognition = class {
    start(this: Session) {
      setTimeout(() => {
        const result = Object.assign([{ transcript: "hello from voice" }], { isFinal: true });
        this.onresult?.({ resultIndex: 0, results: [result] });
        setTimeout(() => this.onend?.(), 50);
      }, 50);
    }
    stop(this: Session) {
      this.onend?.();
    }
  };
  for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
    Object.defineProperty(window, name, { configurable: true, writable: true, value: FakeRecognition });
  }
}

let drags = 0;

/**
 * Drags files in from outside the browser, as from the desktop, through Chromium's DevTools
 * protocol: it hit-tests each point and fires dragenter, dragover, dragleave and drop the way a
 * real drag does, which drag events made up in the page don't. `files` are written to the test's
 * output folder, as a name and its text; a name with a `/` is in a folder, and the folder is
 * dragged. Each step goes to the middle of a locator, where the files rest until the next one.
 */
export async function dragFiles(page: Page, files: Record<string, string>) {
  const folder = base.info().outputPath(`drag-${++drags}`);
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, name)), { recursive: true });
    await writeFile(join(folder, name), text);
  }
  const dragged = [...new Set(Object.keys(files).map((name) => join(folder, name.split("/")[0])))];
  const client = await page.context().newCDPSession(page);
  const data = { items: [], files: dragged, dragOperationsMask: 1 };
  let entered = false;
  let at = { x: 0, y: 0 };
  const send = (type: "dragEnter" | "dragOver" | "drop") => client.send("Input.dispatchDragEvent", { type, ...at, data });
  // Browsers repeat dragover every few hundred milliseconds while the files rest over the page.
  let resting: ReturnType<typeof setInterval> | undefined;
  const still = () => {
    clearInterval(resting);
    resting = undefined;
  };
  page.once("close", still);
  /** Moves the files over `target`, and rests there. */
  const over = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (!entered) await send("dragEnter");
    entered = true;
    await send("dragOver");
    resting ??= setInterval(() => void send("dragOver").catch(still), 100);
  };
  /** Drops the files on `target`, after one more dragover, as a drop zone that showed under them needs. */
  const drop = async (target: Locator) => {
    await over(target);
    still();
    await send("dragOver");
    await send("drop");
    entered = false;
  };
  return { over, drop };
}

/** Waits until the composer is no longer busy with a reply. */
export async function waitForReply(page: Page) {
  await expect(page.locator("ai-composer").first()).not.toHaveAttribute("busy", { timeout: 20_000 });
}

/** Turns thinking off in the chat shell, so pretend replies come at once. */
export async function skipThinking(page: Page) {
  await page.locator("ai-composer").evaluate((composer) => ((composer as HTMLElement & { thinking: string }).thinking = "off"));
}

/** Types a prompt in the chat shell, sends it, and waits for the reply. Send, not Enter: on a
 * touch screen Return adds a line. */
export async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Prompt" }).fill(text);
  await page.locator("ai-composer [data-part='send-button']").first().click();
  await waitForReply(page);
}

/** How far the page can scroll sideways, in pixels. 0 means no sideways scrolling. */
export function sidewaysOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * The lowest contrast between each coloured code token in `scope` and its code block's
 * background, measured from the page's computed colours. Returns the token kinds seen too.
 */
export function syntaxContrast(scope: Locator) {
  return scope.evaluate((root) => {
    const channels = (color: string) => {
      const values = color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      // color-mix() and light-dark() can compute to color(srgb 0–1); rgb() is 0–255.
      return color.startsWith("color(") ? values.map((value) => value * 255) : values;
    };
    const linear = (value: number) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (color: string) => {
      const [r, g, b] = channels(color).map(linear);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let worst = { token: "", ratio: Infinity };
    const kinds = new Set<string>();
    for (const token of root.querySelectorAll<HTMLElement>("pre [data-token]")) {
      const block = token.closest("[data-part='code-block']")!;
      const [light, dark] = [luminance(getComputedStyle(token).color), luminance(getComputedStyle(block).backgroundColor)].sort(
        (a, b) => b - a,
      );
      const ratio = (light + 0.05) / (dark + 0.05);
      kinds.add(token.dataset.token!);
      if (ratio < worst.ratio) worst = { token: token.dataset.token!, ratio };
    }
    return { kinds: [...kinds], worst };
  });
}

/**
 * Paints each stack of CSS colours, bottom layer first, and gives what shows as plain "rgb(…)".
 * Every colour format and tint comes back in the one form `contrastRatio()` can compare.
 */
export function paint(page: Page, stacks: string[][]) {
  return page.evaluate((stacks) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    return stacks.map((layers) => {
      for (const layer of layers) {
        canvas.fillStyle = layer;
        canvas.fillRect(0, 0, 1, 1);
      }
      return `rgb(${[...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`;
    });
  }, stacks);
}

/** The contrast ratio between two computed CSS colours, like "rgb(0, 0, 0)" or "color(srgb 0.4 0.4 0.4)". */
export function contrastRatio(first: string, second: string) {
  const luminance = (color: string) => {
    const values = color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const [r, g, b] = (color.startsWith("color(") ? values : values.map((value) => value / 255)).map((channel) =>
      channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
