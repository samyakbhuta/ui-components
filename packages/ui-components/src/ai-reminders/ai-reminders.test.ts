import { within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { checkServer, settle } from "@ui-sdk/core/testing";
import { createAgent } from "@ui-sdk/web/agent";
import { afterEach, expect, test, vi } from "vitest";
import "./ai-reminders.ts";
import type { AiRemindersElement, ReminderSection } from "./ai-reminders.ts";
import { defaultReminderStrings, reminders as remindersPrimitive } from "./reminders.ts";

afterEach(() => document.body.replaceChildren());

const sections = (): ReminderSection[] => [
  {
    id: "needs-you",
    heading: "Needs you",
    items: [{ id: "2min", heading: "2Min reminder", status: "Didn't go out", tone: "warning", actions: [{ value: "restart", label: "Start it again", primary: true }] }],
  },
  {
    id: "coming-up",
    heading: "Coming up",
    items: [
      {
        id: "water",
        heading: "Water the plants",
        status: "On",
        tone: "good",
        text: "Every day at 6:00 PM",
        actions: [
          { value: "pause", label: "Pause" },
          { value: "stop", label: "Stop", confirm: "Stops this reminder" },
        ],
      },
    ],
  },
  { id: "paused", heading: "Paused", items: [] },
  { id: "done", heading: "Recently done", collapsed: true, items: [{ id: "bill", heading: "Pay the bill", status: "Done" }] },
];

async function mount(markup = `<ai-reminders askable needs-you="1"></ai-reminders>`, setup?: (panel: AiRemindersElement) => void) {
  document.body.insertAdjacentHTML("beforeend", markup);
  const panel = document.querySelector("ai-reminders") as AiRemindersElement;
  panel.sections = sections();
  setup?.(panel);
  await settle();
  const events: { type: string; value: unknown; reason: string }[] = [];
  for (const type of ["openchange", "reminderaction", "reminderask", "collapsedchange"]) {
    panel.addEventListener(type, (event) => {
      const { value, reason } = (event as CustomEvent).detail;
      events.push({ type, value, reason });
    });
  }
  return { panel, events, page: within(document.body) };
}

async function open(panel: AiRemindersElement) {
  const user = userEvent.setup();
  await user.click(panel.querySelector<HTMLElement>("button[data-slot='drawer-trigger']")!);
  await settle();
  return user;
}

test("the button says how many things need the person, and shows no bubble when nothing does", async () => {
  const { panel, page } = await mount();
  const button = page.getByRole("button", { name: "Reminders, 1 needs you" });
  expect(button.getAttribute("aria-haspopup")).toBe("dialog");
  const count = panel.querySelector("ai-reminders-count")!;
  expect(count.textContent).toBe("1");
  expect(count.getAttribute("aria-hidden")).toBe("true");
  expect(panel.hasAttribute("data-needs-you")).toBe(true);

  panel.needsYou = 3;
  await settle();
  page.getByRole("button", { name: "Reminders, 3 need you" });

  panel.needsYou = 0;
  await settle();
  expect(page.getByRole("button", { name: "Reminders" })).toBe(button);
  expect(count.hasAttribute("hidden")).toBe(true);
  expect(panel.hasAttribute("data-needs-you")).toBe(false);
});

test("the button opens the panel, a dialog named Reminders, and Close takes focus back", async () => {
  const { panel, events, page } = await mount();
  const user = await open(panel);
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  expect(panel.open).toBe(true);
  expect(events).toContainEqual({ type: "openchange", value: true, reason: "trigger-press" });

  await user.click(within(dialog).getByRole("button", { name: "Close" }));
  await settle();
  expect(panel.open).toBe(false);
  expect(events.at(-1)).toMatchObject({ type: "openchange", value: false });
  expect(document.activeElement).toBe(page.getByRole("button", { name: /^Reminders/ }));
});

test("side auto opens beside the page, or as a bottom sheet where ui-sdk's auto popups show one", async () => {
  const { panel } = await mount();
  const drawer = panel.querySelector("ui-drawer")!;
  const user = await open(panel);
  expect(drawer.getAttribute("side")).toBe("end");
  expect(drawer.getAttribute("modal-above")).toBe("content");
  await user.keyboard("{Escape}");
  await settle();

  // A small touch screen, where every query ui-sdk asks matches. The app keeps the panel shut, so
  // jsdom never runs the sheet, but its side is picked as it tries to open.
  const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((media) => ({ matches: true, media, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as MediaQueryList);
  panel.addEventListener("openchange", (event) => event.preventDefault());
  try {
    await open(panel);
    expect(drawer.getAttribute("side")).toBe("bottom");
    expect(drawer.hasAttribute("modal-above")).toBe(false);
  } finally {
    matchMedia.mockRestore();
  }
});

test("sections show in order with their counts, and an empty one is left out", async () => {
  const { panel, page } = await open2();
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  const headings = within(dialog).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
  expect(headings).toEqual(["Needs you1", "Coming up1", "Recently done1"]);
  expect(panel.querySelector("ai-reminders-section[value='paused']")).toBeNull();
});

test("a section folds from its heading, and one marked collapsed starts folded", async () => {
  const { panel, events, page } = await open2();
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  const done = within(dialog).getByRole("button", { name: /Recently done/ });
  expect(done.getAttribute("aria-expanded")).toBe("false");
  expect(panel.api.getCollapsed()).toEqual(["done"]);

  const user = userEvent.setup();
  await user.click(within(dialog).getByRole("button", { name: /Coming up/ }));
  await settle();
  expect(panel.api.getCollapsed()).toEqual(["done", "coming-up"]);
  expect(events.at(-1)).toMatchObject({ type: "collapsedchange", value: ["done", "coming-up"], reason: "press" });
  expect(panel.querySelector("ai-reminders-section[value='coming-up']")!.hasAttribute("data-collapsed")).toBe(true);

  // New data keeps the person's folds.
  panel.sections = sections();
  await settle();
  expect(panel.api.getCollapsed()).toEqual(["done", "coming-up"]);
});

test("items are compact cards, each a group named by its heading, and a card's press is the panel's reminderaction", async () => {
  const { panel, events, page } = await open2();
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  const card = within(dialog).getByRole("group", { name: "Water the plants" });
  expect(card.tagName).toBe("AI-CARD");
  expect(card.hasAttribute("compact")).toBe(true);

  const user = userEvent.setup();
  await user.click(within(card).getByRole("button", { name: "Pause" }));
  expect(events.at(-1)).toMatchObject({ type: "reminderaction", value: { item: "water", action: "pause" }, reason: "press" });
  expect(panel.api.act("water", "missing")).toBe(false);
});

test("new data changes an item in place, even when it moves to another section, and focus stays on it", async () => {
  const { panel, page } = await open2();
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  const card = within(dialog).getByRole("group", { name: "Water the plants" });
  const pause = within(card).getByRole("button", { name: "Pause" });
  pause.focus();

  const next = sections();
  next[1].items = [];
  next[2].items = [{ id: "water", heading: "Water the plants", status: "Paused", tone: "paused", actions: [{ value: "resume", label: "Resume", primary: true }] }];
  panel.sections = next;
  await settle();

  expect(within(dialog).getByRole("group", { name: "Water the plants" })).toBe(card);
  expect(card.closest("ai-reminders-section")!.getAttribute("value")).toBe("paused");
  expect(document.activeElement).toBe(within(card).getByRole("button", { name: "Resume" }));
});

test("Ask about this fires reminderask, and an item can leave it out", async () => {
  const { panel, events, page } = await open2((p) => {
    const data = sections();
    data[0].items[0].noAsk = true;
    p.sections = data;
  });
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  // The folded section's is hidden; the item without one has none.
  expect(within(dialog).getAllByRole("button", { name: /^Ask about this/ })).toHaveLength(1);
  expect(panel.querySelector("ai-reminders-item[value='2min'] ai-reminders-item-ask")!.hasAttribute("hidden")).toBe(true);
  const user = userEvent.setup();
  await user.click(within(panel.querySelector<HTMLElement>("ai-reminders-item[value='water']")!).getByRole("button", { name: "Ask about this: Water the plants" }));
  expect(events.at(-1)).toMatchObject({ type: "reminderask", value: "water", reason: "press" });
  expect(panel.api.ask("2min")).toBe(false);

  panel.askable = false;
  await settle();
  expect(within(dialog).queryAllByRole("button", { name: /^Ask about this/ })).toHaveLength(0);
});

test("loading says Checking… until there's something to show, then keeps the items and marks itself busy", async () => {
  const { panel, page } = await open2((p) => {
    p.sections = [];
    p.loading = true;
  });
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  expect(within(dialog).getByRole("status").textContent).toBe("Checking…");
  panel.sections = sections();
  await settle();
  expect(panel.querySelector("ai-reminders-status")!.hasAttribute("hidden")).toBe(true);
  expect(panel.querySelector("ai-reminders-body")!.getAttribute("aria-busy")).toBe("true");
  panel.loading = false;
  await settle();
  expect(panel.querySelector("ai-reminders-body")!.hasAttribute("aria-busy")).toBe(false);
});

test("the empty and setup messages show in place of the sections, and their buttons fire with no item", async () => {
  const { panel, events, page } = await open2((p) => (p.sections = []));
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  expect(within(dialog).getByText(defaultReminderStrings.empty)).toBeTruthy();

  panel.empty = { heading: "No reminders", text: "Ask in the chat to set one." };
  await settle();
  within(dialog).getByRole("heading", { name: "No reminders" });

  panel.setup = { heading: "Get reminders on your phone", text: "Connect dormouse to start.", actions: [{ value: "setup", label: "Set up", primary: true }] };
  panel.sections = sections();
  await settle();
  within(dialog).getByRole("heading", { name: "Get reminders on your phone" });
  expect(panel.querySelector("ai-reminders-section")!.hasAttribute("hidden")).toBe(true);
  const user = userEvent.setup();
  await user.click(within(dialog).getByRole("button", { name: "Set up" }));
  expect(events.at(-1)).toMatchObject({ type: "reminderaction", value: { item: null, action: "setup" } });
});

test("the notice shows above the sections, keeps them, and its button fires with no item", async () => {
  const { panel, events, page } = await open2();
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  const notice = panel.querySelector<HTMLElement>("ai-reminders-notice")!;
  expect(notice.hidden).toBe(true);

  panel.notice = { text: "Reminders won't reach this device.", action: { value: "turn-on", label: "Turn on", primary: true } };
  await settle();
  expect(notice.hidden).toBe(false);
  expect(notice.dataset.slot).toBe("reminders-notice");
  expect(notice.dataset.tone).toBe("warning");
  // Its own row, outside the scrolling body.
  expect(notice.nextElementSibling!.localName).toBe("ai-reminders-body");
  const status = notice.querySelector("ai-reminders-notice-text")!;
  expect(status.getAttribute("role")).toBe("status");
  expect(status.textContent).toBe("Reminders won't reach this device.");
  expect(panel.querySelector("ai-reminders-section")!.hasAttribute("hidden")).toBe(false);
  // Never solid, even when asked.
  expect(notice.querySelector("ui-button")!.hasAttribute("data-primary")).toBe(false);

  const user = userEvent.setup();
  await user.click(within(dialog).getByRole("button", { name: "Turn on" }));
  expect(events.at(-1)).toMatchObject({ type: "reminderaction", value: { item: null, action: "turn-on" } });
  expect(panel.api.act(null, "turn-on")).toBe(true);

  panel.notice = { text: "Synced a minute ago.", tone: "neutral" };
  await settle();
  expect(notice.dataset.tone).toBe("neutral");
  expect(notice.querySelector("ai-reminders-notice-action")!.hasAttribute("hidden")).toBe(true);
  expect(panel.api.act(null, "turn-on")).toBe(false);

  panel.notice = null;
  await settle();
  expect(notice.hidden).toBe(true);
});

test("the footer is a link, keeps only safe addresses and says when it opens a new tab", async () => {
  const { panel, page } = await open2((p) => (p.footer = { label: "Open dormouse", href: "https://dormouse.example", newTab: true }));
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  const link = within(dialog).getByRole("link", { name: "Open dormouse (opens in a new tab)" }) as HTMLAnchorElement;
  expect(link.href).toBe("https://dormouse.example/");
  expect(link.rel).toBe("noopener noreferrer");
  panel.footer = { label: "Open dormouse", href: "javascript:alert(1)" };
  await settle();
  expect(link.hasAttribute("href")).toBe(false);
});

test("text is text, never HTML", async () => {
  const { panel } = await open2((p) => (p.sections = [{ id: "x", heading: "<img src=x>", items: [{ id: "a", heading: "<b>bold</b>" }] }]));
  expect(panel.querySelector("img, b")).toBeNull();
  expect(panel.querySelector("ai-reminders-section-label")!.textContent).toBe("<img src=x>");
});

test("strings replace every word", async () => {
  const { panel, page } = await mount(`<ai-reminders lang="fr" needs-you="2" askable></ai-reminders>`, (p) => {
    p.strings = { label: "Rappels", needsYou: (n) => `${n} en attente`, close: "Fermer", ask: "En parler" };
  });
  page.getByRole("button", { name: "Rappels, 2 en attente" });
  await open(panel);
  const dialog = page.getByRole("dialog", { name: "Rappels" });
  within(dialog).getByRole("button", { name: "Fermer" });
  expect(within(dialog).getAllByRole("button", { name: /^En parler/ }).length).toBeGreaterThan(0);
});

test("agents open the panel, fold sections and press buttons, and ask the person first for one with `confirm`", async () => {
  const { events } = await mount();
  const asked: string[] = [];
  const agent = createAgent({
    allow: (step) => {
      if (step.confirm) asked.push(step.confirm);
      return !step.confirm;
    },
  });
  expect((await agent.act({ steps: [{ ref: "Reminders, 1 needs you", action: "press" }] })).ok).toBe(true);
  await settle();
  expect((await agent.act({ steps: [{ ref: "Water the plants > Stop", action: "press" }] })).ok).toBe(false);
  const paused = await agent.act({ steps: [{ ref: "Water the plants > Pause", action: "press" }] });
  expect(paused.ok).toBe(true);
  expect((await agent.act({ steps: [{ ref: "Ask about this: Water the plants", action: "press" }] })).ok).toBe(true);
  expect(asked).toEqual(["Stops this reminder"]);
  expect(events.filter((event) => event.type === "reminderaction").map((event) => event.value)).toEqual([{ item: "water", action: "pause" }]);
  expect(events.filter((event) => event.type === "reminderask").map((event) => event.value)).toEqual(["water"]);
});

test("the primitive renders on a server", () => {
  checkServer(remindersPrimitive, { needsYou: 2, sections: sections() }, "<root><count></count><body><status></status><message></message></body><footer></footer></root>");
});

async function open2(setup?: (panel: AiRemindersElement) => void) {
  const mounted = await mount(undefined, setup);
  await open(mounted.panel);
  return mounted;
}
