// Makes the front page's share image (public/share.png) and the README's recording of its chat
// (public/front-page-chat.gif), from the built site. Build and serve it first:
//
//   npm run build && npx vite preview --port 4173
//   node scripts/capture.mjs [http://localhost:4173]
//
// Needs Playwright's Chromium and ffmpeg. The chat runs on its recorded replies, so no key is needed.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const site = process.argv[2] ?? "http://localhost:4173";
const out = resolve(import.meta.dirname, "../public");
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {});

// Shows only the chat section, as it is on the front page.
const onlyTheChat = `
  .home > :not(.home-live), .home-live > .home-note { display: none !important; }
  .home { padding-block: 1.5rem; }
  .home-live h2 { margin-top: 0; }
`;

/** Runs the demo: a question, an approval and a tool call that turns the page dark. */
async function runDemo(page, { slow }) {
  const chat = page.locator(".home-live ai-chat");
  const wait = (ms) => page.waitForTimeout(slow ? ms : 0);
  await wait(900);
  await chat.getByRole("button", { name: "Change this page's colours" }).click();
  await chat.getByRole("radio", { name: "Dark" }).waitFor();
  await wait(1200);
  await chat.getByRole("radio", { name: "Dark" }).click();
  await wait(700);
  await chat.getByRole("button", { name: "Send answer" }).click();
  await chat.getByRole("button", { name: "Allow once" }).waitFor();
  return { chat, wait };
}

// The share image: the package's name beside the chat, waiting on its question.
{
  const page = await browser.newPage({ viewport: { width: 640, height: 720 }, deviceScaleFactor: 2 });
  await page.goto(site);
  await page.addStyleTag({ content: onlyTheChat });
  const chat = page.locator(".home-live ai-chat");
  await chat.getByRole("button", { name: "Change this page's colours" }).click();
  await chat.getByRole("radio", { name: "Dark" }).click();
  const shot = await chat.screenshot({ animations: "disabled" });
  await page.close();

  const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await card.setContent(`<!doctype html>
<style>
  body { margin: 0; width: 1200px; height: 630px; display: grid; grid-template-columns: 520px 1fr; align-items: center;
    font-family: system-ui, sans-serif; background: #fff; color: #111; overflow: hidden; }
  .words { padding: 0 32px 0 72px; }
  code { font: 22px ui-monospace, monospace; color: #555; }
  h1 { margin: 12px 0 20px; font-size: 64px; line-height: 1.05; letter-spacing: -0.02em; }
  p { margin: 0; font-size: 26px; line-height: 1.4; color: #333; }
  .chat { align-self: stretch; padding: 48px 0 0; }
  img { width: 620px; border: 1px solid #d6d6d6; border-radius: 20px; box-shadow: 0 20px 60px rgb(0 0 0 / 0.12); }
</style>
<div class="words">
  <code>@samyakbhuta/ui-components</code>
  <h1>AI chat components</h1>
  <p>Web Components for AI chat apps, built on ui-sdk. Streaming, tool calls, questions and approvals, in one tag.</p>
</div>
<div class="chat"><img src="data:image/png;base64,${shot.toString("base64")}" alt=""></div>`);
  await card.screenshot({ path: join(out, "share.png") });
  await card.close();
}

// The recording: the whole demo, as a GIF.
{
  const dir = mkdtempSync(join(tmpdir(), "capture-"));
  const size = { width: 720, height: 820 };
  const context = await browser.newContext({ viewport: size, recordVideo: { dir, size } });
  const page = await context.newPage();
  const started = Date.now();
  await page.goto(site);
  await page.addStyleTag({ content: onlyTheChat });
  await page.locator(".home-live ai-chat").getByRole("button", { name: "Change this page's colours" }).waitFor();
  const from = (Date.now() - started) / 1000;
  const { chat, wait } = await runDemo(page, { slow: true });
  await wait(1400);
  await chat.getByRole("button", { name: "Allow once" }).click();
  await chat.getByText("That was a question, an approval and a tool call").waitFor();
  await wait(3500);
  const video = page.video();
  await context.close();
  const webm = await video.path();
  const gif = join(out, "front-page-chat.gif");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(from), "-i", webm, "-vf",
    "fps=12,scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", gif]);
  rmSync(dir, { recursive: true, force: true });
}

await browser.close();
console.log(`Wrote ${join(out, "share.png")} and ${join(out, "front-page-chat.gif")}`);
