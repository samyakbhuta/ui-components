import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import "./ai-artifact.ts";
import type { AiArtifactElement } from "./ai-artifact.ts";
import { artifact as artifactPrimitive, type ArtifactPage } from "./artifact.ts";
import { lockedDown, SANDBOX } from "./frame.ts";

// Buttons come and go with `hidden`, which jsdom doesn't lay out.
beforeEach(() => {
  vi.spyOn(Element.prototype, "checkVisibility").mockImplementation(function (this: Element) {
    return !this.closest("[hidden]");
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const privatePage = (): ArtifactPage => ({ id: "resume", title: "My resume", version: 1, shared: false, html: "<h1>Resume</h1>" });
const sharedPage = (): ArtifactPage => ({ ...privatePage(), shared: true, link: "https://pages.example/resume" });
const secondVersion = (): ArtifactPage => ({
  ...privatePage(),
  version: 2,
  versions: [{ version: 1, savedAt: "2026-12-20T10:00:00Z" }, { version: 2 }],
});

type Press = { type: string; value: unknown; reason: string; waitUntil: (work: Promise<unknown>) => void };

/** `answer` runs in each event's listener, as an app's own work would start there. */
async function mount(page: ArtifactPage | null = privatePage(), { attributes = "open", answer }: { attributes?: string; answer?: (press: Press) => void } = {}) {
  document.body.insertAdjacentHTML("beforeend", `<button id="opener">Open it</button><ai-artifact ${attributes}></ai-artifact>`);
  const panel = document.querySelector("ai-artifact") as AiArtifactElement;
  panel.page = page;
  await settle();
  const events: { type: string; value: unknown; reason: string }[] = [];
  for (const type of ["openchange", "pageshare", "pageunshare", "pagerestore", "pageversion", "pageretry"]) {
    panel.addEventListener(type, (event) => {
      const { value, reason, waitUntil } = (event as CustomEvent).detail;
      events.push({ type, value, reason });
      answer?.({ type, value, reason, waitUntil });
    });
  }
  const text = (part: string) => panel.querySelector(`[data-slot="artifact-${part}"]`)!.textContent;
  return { panel, events, text, view: within(panel), user: userEvent.setup(), frame: () => panel.querySelector("iframe") };
}

/** Work that a test finishes itself. */
function deferred() {
  let resolve!: (value?: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise((yes, no) => ([resolve, reject] = [yes, no]));
  return { promise, resolve, reject };
}

test("the panel is a region named by the page's title, and is hidden while closed", async () => {
  const { panel, view } = await mount(privatePage(), { attributes: "" });
  expect(panel.hidden).toBe(true);
  panel.open = true;
  await settle();
  expect(panel.hidden).toBe(false);
  const heading = view.getByRole("heading", { level: 2, name: "My resume" });
  expect(panel.getAttribute("role")).toBe("region");
  expect(panel.getAttribute("aria-labelledby")).toBe(heading.id);
});

test("the frame's sandbox is fixed and never lets the page act as the app", async () => {
  const { panel, frame } = await mount();
  expect(frame()!.getAttribute("sandbox")).toBe(SANDBOX);
  expect(SANDBOX.split(" ").sort()).toEqual(["allow-downloads", "allow-forms", "allow-modals", "allow-popups", "allow-popups-to-escape-sandbox", "allow-scripts"]);
  expect(frame()!.title).toBe("My resume");
  // Nothing an app sets reaches it.
  (panel as unknown as { sandbox: string }).sandbox = "allow-same-origin";
  panel.setAttribute("sandbox", "allow-same-origin");
  panel.page = { ...privatePage(), id: "other", sandbox: "allow-same-origin" } as ArtifactPage;
  await settle();
  expect(frame()!.getAttribute("sandbox")).toBe(SANDBOX);
});

test("the policy goes before everything in the page's HTML", async () => {
  // A browser ends this comment at `<!-->`, so a script in it would run.
  const tricky = "<!--><script>window.early = true</script>--><!doctype html><p>Hello";
  expect(lockedDown(tricky)).toMatch(/^<base href="about:srcdoc"><meta http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*"><!--><script>/);
  const { frame } = await mount({ ...privatePage(), html: tricky });
  expect(frame()!.getAttribute("srcdoc")).toBe(lockedDown(tricky));
});

test("src wins over html, and only web addresses are used", async () => {
  const { panel, view, frame } = await mount({ ...privatePage(), src: "/pages/resume", fullPage: "https://pages.example/full" });
  expect(frame()!.getAttribute("src")).toBe("/pages/resume");
  expect(frame()!.hasAttribute("srcdoc")).toBe(false);
  const link = view.getByRole("link", { name: "Open full page (opens in a new tab)" });
  expect(link.getAttribute("href")).toBe("https://pages.example/full");
  expect(link.getAttribute("rel")).toContain("noopener");

  panel.page = { ...privatePage(), src: "javascript:alert(1)", fullPage: "javascript:alert(1)" };
  await settle();
  expect(frame()!.hasAttribute("src")).toBe(false);
  expect(view.queryByRole("link")).toBeNull();
});

test("trustedSrc shows the app's own page with no sandbox, in place of src and html", async () => {
  const { panel, view, text, frame } = await mount({ ...privatePage(), shared: undefined, access: "Only on this network.", fullPage: "/full", trustedSrc: "/pages/walks" });
  const own = frame()!;
  expect(own.src).toBe(new URL("/pages/walks", location.href).href);
  expect(own.hasAttribute("sandbox")).toBe(false);
  expect(own.hasAttribute("srcdoc")).toBe(false);
  expect(own.title).toBe("My resume");
  expect(text("access")).toBe("Only on this network.");
  expect(view.queryByRole("button", { name: "Share…" })).toBeNull();
  view.getByRole("link", { name: /^Open full page/ });

  // The same address as src is another frame, locked down again.
  panel.page = { ...privatePage(), src: own.src };
  await settle();
  expect(frame()).not.toBe(own);
  expect(frame()!.src).toBe(own.src);
  expect(frame()!.getAttribute("sandbox")).toBe(SANDBOX);
});

test.each([
  "https://elsewhere.example/page",
  "//elsewhere.example/page",
  "/\\elsewhere.example/page",
  "javascript:alert(1)",
  "data:text/html,<p>Hello",
  `blob:${location.origin}/0f8d`,
  "about:blank",
  `http://${location.hostname}:1/page`,
  " ",
])("trustedSrc refuses %s, and what's shown instead stays locked", async (trustedSrc) => {
  const { panel, frame } = await mount({ id: "walks", title: "Walks", trustedSrc });
  expect(frame()).toBeNull();
  expect(panel.dataset.view).toBe("loading");
  panel.page = { ...privatePage(), trustedSrc };
  await settle();
  expect(frame()!.getAttribute("srcdoc")).toBe(lockedDown("<h1>Resume</h1>"));
  expect(frame()!.getAttribute("sandbox")).toBe(SANDBOX);
});

test("a changed page gets a new frame, the same page keeps its own, and closing takes it away", async () => {
  const { panel, frame } = await mount();
  const first = frame();
  panel.page = { ...privatePage(), title: "Resume for Asha", shared: true };
  await settle();
  expect(frame()).toBe(first);
  expect(first!.title).toBe("Resume for Asha");

  panel.page = { ...privatePage(), html: "<h1>Newer</h1>" };
  await settle();
  expect(frame()).not.toBe(first);
  expect(first!.isConnected).toBe(false);

  panel.open = false;
  await settle();
  expect(frame()).toBeNull();
});

test("a private page offers Share, a shared one its link, and a page that can't be shared neither", async () => {
  const { panel, view, text } = await mount();
  const buttons = () =>
    view
      .queryAllByRole("button")
      .map((button) => button.textContent)
      .filter((label) => /shar|link/i.test(label ?? ""));
  expect(buttons()).toEqual(["Share…"]);
  expect(text("access")).toBe("Only you can open it.");

  panel.page = sharedPage();
  await settle();
  expect(buttons()).toEqual(["Copy link", "Stop sharing"]);
  expect(text("access")).toBe("Anyone with the link can open it.");

  panel.page = { ...sharedPage(), access: "Shared, but only on this network." };
  await settle();
  expect(text("access")).toBe("Shared, but only on this network.");

  panel.page = { ...privatePage(), shared: undefined };
  await settle();
  expect(buttons()).toEqual([]);
  expect(text("access")).toBe("");
});

test("Share asks first, waits for the app, then says it worked", async () => {
  const work = deferred();
  const { panel, events, view, user, text } = await mount(privatePage(), { answer: ({ type, waitUntil }) => type === "pageshare" && waitUntil(work.promise) });
  await user.click(view.getByRole("button", { name: "Share…" }));
  await settle();
  const dialog = view.getByRole("alertdialog", { name: "Share this page?" });
  expect(dialog.textContent).toContain("Anyone who has it can open the page, and sees changes you make later.");
  expect(events).toEqual([]);

  const confirm = within(dialog).getByRole("button", { name: "Get a link" });
  await user.click(confirm);
  await user.click(confirm);
  expect(events).toEqual([{ type: "pageshare", value: "resume", reason: "press" }]);
  expect(dialog.isConnected && !dialog.hidden).toBe(true);

  panel.page = sharedPage();
  work.resolve();
  await settle();
  expect(view.queryByRole("alertdialog")).toBeNull();
  expect(text("said")).toBe("Shared. Send the link to anyone you like.");
  // Share… is gone, so focus is on what took its place.
  expect(document.activeElement).toBe(view.getByRole("button", { name: "Copy link" }));
});

test("Cancel shares nothing", async () => {
  const { events, view, user } = await mount();
  await user.click(view.getByRole("button", { name: "Share…" }));
  await settle();
  await user.click(view.getByRole("button", { name: "Cancel" }));
  await settle();
  expect(view.queryByRole("alertdialog")).toBeNull();
  expect(events).toEqual([]);
});

const dinner = (): ArtifactPage => ({
  ...privatePage(),
  shareInfo: {
    title: "Share “Saturday dinner”?",
    points: [
      { icon: "link", label: "Anyone with the link can answer", detail: "They don't need to sign in" },
      { label: "Answers go in <b>your</b> list" },
    ],
    warning: "Check it for private details first.",
    note: "You can stop sharing at any time.",
  },
});

test("shareInfo shows its points as a list, and the dialog's description covers every word", async () => {
  const { events, view, user } = await mount(dinner());
  await user.click(view.getByRole("button", { name: "Share…" }));
  await settle();
  const dialog = view.getByRole("alertdialog", { name: "Share “Saturday dinner”?" });
  const points = within(within(dialog).getByRole("list")).getAllByRole("listitem");
  expect(points.map((point) => point.textContent!.trim())).toEqual(["Anyone with the link can answer They don't need to sign in", "Answers go in <b>your</b> list"]);
  expect(points.map((point) => point.querySelectorAll("[aria-hidden='true'] > svg").length)).toEqual([1, 0]);
  view.getByRole("alertdialog", {
    description: "Anyone with the link can answer They don't need to sign in Answers go in <b>your</b> list Check it for private details first. You can stop sharing at any time.",
  });
  await user.click(within(dialog).getByRole("button", { name: "Get a link" }));
  expect(events).toMatchObject([{ type: "pageshare", value: "resume" }]);
});

test("shareInfo takes a copy of the app's own icon, and follows the page", async () => {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.id = "mine";
  const { panel } = await mount({ ...privatePage(), shareInfo: { points: [{ icon, label: "One" }] } });
  const description = panel.querySelector("[data-slot='alert-dialog-description']")!;
  const copy = description.querySelector("svg")!;
  expect(copy).not.toBe(icon);
  expect(copy.id).toBe("");
  // The same words again leave the dialog alone.
  panel.page = { ...privatePage(), shareInfo: { points: [{ icon, label: "One" }] } };
  await settle();
  expect(description.querySelector("svg")).toBe(copy);

  panel.page = { ...privatePage(), shareInfo: { title: "Share it?" } };
  await settle();
  expect(panel.querySelector("[data-slot='alert-dialog-title']")!.textContent).toBe("Share it?");
  expect(description.textContent).toMatch(/^You get a link\./);
  panel.page = privatePage();
  await settle();
  expect(panel.querySelector("[data-slot='alert-dialog-title']")!.textContent).toBe("Share this page?");
  expect(description.children).toHaveLength(0);
});

test("when sharing fails, the dialog stays open and says why", async () => {
  const { view, user, text } = await mount(privatePage(), { answer: ({ type, waitUntil }) => type === "pageshare" && waitUntil(Promise.reject(new Error("You're offline."))) });
  await user.click(view.getByRole("button", { name: "Share…" }));
  await settle();
  await user.click(view.getByRole("button", { name: "Get a link" }));
  await settle();
  const dialog = view.getByRole("alertdialog");
  expect(within(dialog).getByRole("alert").textContent).toBe("That didn't work: You're offline.");
  expect(text("said")).toBe("That didn't work: You're offline.");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await user.click(view.getByRole("button", { name: "Share…" }));
  await settle();
  expect(view.getByRole("alertdialog").querySelector("[data-slot='artifact-share-problem']")!.textContent).toBe("");
});

test("Copy link copies it, and gives the link when the browser won't", async () => {
  const { view, user, text } = await mount(sharedPage());
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValueOnce();
  await user.click(view.getByRole("button", { name: "Copy link" }));
  await settle();
  expect(write).toHaveBeenCalledWith("https://pages.example/resume");
  expect(text("said")).toBe("Link copied.");

  write.mockRejectedValueOnce(new Error("blocked"));
  await user.click(view.getByRole("button", { name: "Copy link" }));
  await settle();
  expect(text("said")).toBe("Couldn't copy it here. The link is https://pages.example/resume");
});

test("Share opens the browser's own share sheet where there is one, and closing it says nothing", async () => {
  const share = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new DOMException("closed", "AbortError"));
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  try {
    const { view, user, text } = await mount(sharedPage());
    const button = view.getByRole("button", { name: "Share" });
    await user.click(button);
    await settle();
    expect(share).toHaveBeenCalledWith({ title: "My resume", url: "https://pages.example/resume" });
    expect(text("said")).toBe("Shared.");
    await user.click(button);
    await settle();
    expect(text("said")).toBe("");
  } finally {
    delete (navigator as { share?: unknown }).share;
  }
});

test("Stop sharing says what the app's promise gave, and a new page clears it", async () => {
  const { panel, events, view, user, text } = await mount(sharedPage(), { answer: ({ waitUntil }) => waitUntil(Promise.resolve("The link is off.")) });
  await user.click(view.getByRole("button", { name: "Stop sharing" }));
  await settle();
  expect(events).toEqual([{ type: "pageunshare", value: "resume", reason: "press" }]);
  expect(text("said")).toBe("The link is off.");
  panel.page = { ...privatePage(), id: "quiz", title: "Quiz" };
  await settle();
  expect(text("said")).toBe("");
});

test("work for a page that's no longer showing says nothing", async () => {
  const work = deferred();
  const { panel, view, user, text } = await mount(sharedPage(), { answer: ({ waitUntil }) => waitUntil(work.promise) });
  await user.click(view.getByRole("button", { name: "Stop sharing" }));
  panel.page = { ...privatePage(), id: "quiz", title: "Quiz" };
  await settle();
  work.reject(new Error("too late"));
  await settle();
  expect(text("said")).toBe("");
});

test("the version menu lists the newest first, and picking one leaves the mark until the app shows it", async () => {
  const { panel, events, view, user } = await mount(secondVersion());
  const trigger = view.getByRole("button", { name: "Version 2" });
  await user.click(trigger);
  await settle();
  const items = view.getAllByRole("menuitemradio");
  expect(items[0]!.textContent).toBe("Version 2");
  expect(items[1]!.textContent).toMatch(/^Version 1 · .*2026/);
  expect(items[0]!.getAttribute("aria-checked")).toBe("true");
  await user.click(items[1]!);
  await settle();
  expect(events).toEqual([{ type: "pageversion", value: { id: "resume", version: 1 }, reason: "item-press" }]);
  expect(view.queryByRole("menu")).toBeNull();
  view.getByRole("button", { name: "Version 2" });

  panel.page = { ...secondVersion(), version: 1 };
  await settle();
  view.getByRole("button", { name: "Version 1" });
  panel.page = privatePage();
  await settle();
  expect(view.queryByRole("button", { name: /^Version/ })).toBeNull();
});

test("an earlier version says so, with Use this version", async () => {
  const { panel, events, view, user, text } = await mount({ ...secondVersion(), version: 1 });
  expect(text("earlier-text")).toBe("This is version 1, from before.");
  await user.click(view.getByRole("button", { name: "Use this version" }));
  expect(events).toEqual([{ type: "pagerestore", value: { id: "resume", version: 1 }, reason: "press" }]);

  panel.page = { ...secondVersion(), version: 1, shared: true };
  await settle();
  expect(text("earlier-text")).toBe("This is version 1, from before. People with the link see version 2.");
  panel.page = secondVersion();
  await settle();
  expect(view.queryByRole("button", { name: "Use this version" })).toBeNull();
});

test("it says it's opening, and why it couldn't, with Try again", async () => {
  const { panel, events, view, user, text, frame } = await mount(null);
  panel.loading = true;
  await settle();
  expect(panel.dataset.view).toBe("loading");
  expect(text("opening")).toBe("Opening…");
  expect(frame()).toBeNull();

  panel.loading = false;
  panel.error = "You're <b>offline</b>.";
  await settle();
  expect(panel.dataset.view).toBe("error");
  view.getByRole("heading", { name: "Couldn't open this page" });
  expect(view.getByRole("alert").textContent).toBe("You're <b>offline</b>.");
  await user.click(view.getByRole("button", { name: "Try again" }));
  expect(events).toEqual([{ type: "pageretry", value: null, reason: "press" }]);

  // With a page already showing, the page stays.
  panel.page = privatePage();
  await settle();
  expect(panel.dataset.view).toBe("page");
  expect(frame()).not.toBeNull();
  view.getByRole("button", { name: "Try again" });
});

test("opening leaves focus alone unless asked, and closing gives it back to the opener", async () => {
  const { panel, events, view, user } = await mount(privatePage(), { attributes: "" });
  const opener = document.querySelector<HTMLElement>("#opener")!;
  opener.focus();
  panel.api.setOpen(true);
  await settle();
  expect(document.activeElement).toBe(opener);
  panel.api.setOpen(false);
  await settle();

  panel.api.setOpen(true, { focus: true });
  await settle();
  const close = view.getByRole("button", { name: "Close" });
  expect(document.activeElement).toBe(close);
  await user.click(close);
  await settle();
  expect(document.activeElement).toBe(opener);
  expect(panel.open).toBe(false);
  expect(events.at(-1)).toEqual({ type: "openchange", value: false, reason: "close-press" });
});

test("cancelling openchange keeps the panel open", async () => {
  const { panel, view, user } = await mount();
  panel.addEventListener("openchange", (event) => event.preventDefault());
  await user.click(view.getByRole("button", { name: "Close" }));
  await settle();
  expect(panel.open).toBe(true);
  expect(panel.hidden).toBe(false);
});

test("the methods answer only when they apply", async () => {
  const { panel, events } = await mount(secondVersion());
  expect([panel.api.unshare(), panel.api.restore(), panel.api.copyLink(), panel.api.retry(), panel.api.showVersion(2), panel.api.showVersion(9)]).toEqual(Array(6).fill(false));
  expect(events).toEqual([]);
  expect(panel.api.share()).toBe(true);
  expect(panel.api.showVersion(1)).toBe(true);
  expect(events.map(({ type, reason }) => [type, reason])).toEqual([
    ["pageshare", "imperative"],
    ["pageversion", "imperative"],
  ]);
});

test("every word can be replaced", async () => {
  const { panel, view, text } = await mount();
  panel.strings = { close: "बंद करें", share: "शेयर करें…", onlyYou: "सिर्फ़ आप इसे खोल सकते हैं।" };
  await settle();
  view.getByRole("button", { name: "बंद करें" });
  view.getByRole("button", { name: "शेयर करें…" });
  expect(text("access")).toBe("सिर्फ़ आप इसे खोल सकते हैं।");
});

test("an agent sharing a page needs the person's yes", async () => {
  const { events, view } = await mount();
  const asked: string[] = [];
  let answer = false;
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm || answer;
    },
  });
  expect((await agent.act({ steps: [{ ref: "Share…", action: "press" }] })).ok).toBe(true);
  await settle();
  view.getByRole("alertdialog");
  expect((await agent.act({ steps: [{ ref: "Get a link", action: "press" }] })).ok).toBe(false);
  expect(asked).toEqual(["Lets anyone with the link open “My resume”"]);
  expect(events).toEqual([]);
  answer = true;
  expect((await agent.act({ steps: [{ ref: "Get a link", action: "press" }] })).ok).toBe(true);
  expect(events).toMatchObject([{ type: "pageshare", value: "resume" }]);
});

test("the primitive renders on a server", () => {
  checkServer(
    artifactPrimitive,
    { page: secondVersion(), open: true },
    "<root><header><back></back><title></title><close></close></header><tools></tools><note><access></access><said></said></note><earlier><earlier-text></earlier-text></earlier><problem><problem-text></problem-text></problem><opening></opening><frame></frame></root>",
  );
});
