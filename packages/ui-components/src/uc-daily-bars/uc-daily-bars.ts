import "@ui-sdk/web/collapsible";
import "@ui-sdk/web/slider";
import { createParts } from "@ui-sdk/web";
import type { AmountFormat } from "../amount.ts";
import { adoptStyles } from "../styles.ts";
import { currentIndex, dailyBars, daysOf, readingDay, type DailyBar, type DailyBarsStrings } from "./daily-bars.ts";
import styles from "./uc-daily-bars.css?inline";

export { dailyBars, defaultDailyBarsStrings } from "./daily-bars.ts";
export type { DailyBar, DailyBarsOptions, DailyBarsStrings } from "./daily-bars.ts";
export type { AmountFormat } from "../amount.ts";

/**
 * `<uc-daily-bars>`: one bar a day, for up to a month, with a day's figures in words as you point,
 * tap or press the arrow keys, and the same figures as a table. ui-sdk's Slider moves between the
 * days and its Collapsible holds the table. It's the `dailyBars` primitive (`daily-bars.ts`)
 * rendered as a custom element. See README.md beside this file.
 */
export interface UcDailyBarsElement extends HTMLElement {
  days: DailyBar[];
  label: string;
  format: AmountFormat | undefined;
  locale: string;
  reference: number | string | null;
  referenceLabel: string;
  strings: Partial<DailyBarsStrings> | undefined;
  api: {
    getReading(): string;
  };
}

type Instance = ReturnType<typeof dailyBars>;
type Slider = HTMLElement & { value: number; format: (value: number) => string };

const make = (name: string, attributes: Record<string, string> = {}) => {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

const write = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

/** Keeps a container's parts in line with the days, by key, so a new figure doesn't rebuild one. */
function keep(container: Element, keys: string[], build: (key: string) => HTMLElement) {
  const old = new Map([...container.children].map((child) => [child.getAttribute("value"), child]));
  const wanted = keys.map((key) => old.get(key) ?? build(key));
  if (wanted.length !== container.children.length || wanted.some((child, index) => container.children[index] !== child)) container.replaceChildren(...wanted);
  return wanted;
}

function render(el: HTMLElement, instance: Instance) {
  if (!el.querySelector(":scope > uc-daily-bars-plot")) {
    const about = make("uc-daily-bars-about");
    about.append(make("uc-daily-bars-summary"), make("uc-daily-bars-reading"));

    const plot = make("uc-daily-bars-plot");
    const slider = make("ui-slider", { "thumb-alignment": "edge", "large-step": "7", "data-agent-hidden": "" });
    slider.innerHTML = "<ui-slider-control><ui-slider-track><ui-slider-thumb></ui-slider-thumb></ui-slider-track></ui-slider-control>";
    plot.append(make("uc-daily-bars-bars"), make("uc-daily-bars-reference"), slider);
    slider.addEventListener("valuechange", (event) => instance.api.moveTo((event as CustomEvent<{ value: number }>).detail.value));

    const ends = make("uc-daily-bars-ends");
    ends.append(make("span"), make("span"));

    const list = make("ui-collapsible");
    list.innerHTML = `
      <ui-collapsible-trigger><button type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><span></span></button></ui-collapsible-trigger>
      <ui-collapsible-panel hidden>
        <uc-daily-bars-table>
          <uc-daily-bars-head><uc-daily-bars-head-row><uc-daily-bars-heading></uc-daily-bars-heading><uc-daily-bars-heading></uc-daily-bars-heading><uc-daily-bars-heading></uc-daily-bars-heading></uc-daily-bars-head-row></uc-daily-bars-head>
          <uc-daily-bars-body></uc-daily-bars-body>
        </uc-daily-bars-table>
      </ui-collapsible-panel>`;
    el.replaceChildren(make("uc-daily-bars-label"), about, make("uc-daily-bars-empty"), plot, ends, list);
  }

  const find = <T extends HTMLElement = HTMLElement>(selector: string) => el.querySelector<T>(`:scope ${selector}`)!;

  const sync = () => {
    const state = instance.get();
    const { label, summary, strings } = state;
    const days = daysOf(state);
    write(find("uc-daily-bars-label"), label);
    write(find("uc-daily-bars-summary"), summary);
    write(find("uc-daily-bars-reading"), readingDay(state)?.words ?? "");
    write(find("uc-daily-bars-empty"), strings.empty);

    const keys = days.map((day) => day.key);
    keep(find("uc-daily-bars-bars"), keys, (key) => make("uc-daily-bars-bar", { value: key }));

    const slider = find<Slider>("ui-slider");
    slider.setAttribute("max", String(Math.max(0, days.length - 1)));
    slider.format = (index) => daysOf(instance.get())[index]?.words ?? "";
    slider.value = currentIndex(state);
    const thumb = find("ui-slider-thumb");
    thumb.setAttribute("aria-label", label);
    thumb.querySelector("input")?.setAttribute("aria-describedby", find("uc-daily-bars-summary").id);

    const [first, last] = find("uc-daily-bars-ends").children;
    write(first!, days[0]?.name ?? "");
    write(last!, days.length > 1 ? days.at(-1)!.name : "");

    const list = find("ui-collapsible");
    list.hidden = !days.length;
    list.setAttribute("aria-label", `${label}: ${strings.showList}`);
    write(find("ui-collapsible-trigger span"), strings.showList);
    const noted = days.some((day) => day.note);
    const headings = el.querySelectorAll<HTMLElement>(":scope uc-daily-bars-heading");
    [strings.dayHeading, strings.valueHeading, strings.noteHeading].forEach((text, index) => write(headings[index]!, text));
    headings[2]!.hidden = !noted;
    // The latest day first, as people look for it.
    const rows = keep(find("uc-daily-bars-body"), [...keys].reverse(), (key) => {
      const row = make("uc-daily-bars-row", { value: key });
      row.append(make("uc-daily-bars-row-heading"), make("uc-daily-bars-cell"), make("uc-daily-bars-cell"));
      return row;
    });
    rows.forEach((row, index) => {
      const day = days[days.length - 1 - index]!;
      const [name, value, note] = row.children as unknown as HTMLElement[];
      write(name!, day.name);
      write(value!, day.value);
      write(note!, day.note);
      note!.hidden = !noted;
    });
  };
  sync();
  // ui-sdk's thumb makes its input after this first run.
  queueMicrotask(sync);
  return instance.subscribe(sync);
}

const parts = createParts(dailyBars, {
  root: { tag: "uc-daily-bars", display: "block", api: ["getReading"], render: (el, instance) => render(el, instance) },
  label: { tag: "uc-daily-bars-label", display: "block" },
  about: { tag: "uc-daily-bars-about", display: "block" },
  summary: { tag: "uc-daily-bars-summary", display: "block" },
  reading: { tag: "uc-daily-bars-reading", display: "block" },
  plot: { tag: "uc-daily-bars-plot", display: "block" },
  bars: { tag: "uc-daily-bars-bars", display: "block" },
  bar: { tag: "uc-daily-bars-bar", display: "block" },
  reference: { tag: "uc-daily-bars-reference", display: "block" },
  ends: { tag: "uc-daily-bars-ends", display: "block" },
  empty: { tag: "uc-daily-bars-empty", display: "block" },
  table: { tag: "uc-daily-bars-table", display: "table" },
  head: { tag: "uc-daily-bars-head", display: "table-header-group" },
  "head-row": { tag: "uc-daily-bars-head-row", display: "table-row" },
  heading: { tag: "uc-daily-bars-heading", display: "table-cell" },
  body: { tag: "uc-daily-bars-body", display: "table-row-group" },
  row: { tag: "uc-daily-bars-row", display: "table-row" },
  "row-heading": { tag: "uc-daily-bars-row-heading", display: "table-cell" },
  cell: { tag: "uc-daily-bars-cell", display: "table-cell" },
});

/** The element's class, for `instanceof` checks. Undefined on a server, where nothing is defined. */
export const UcDailyBarsElement = parts.Root as unknown as { new (): UcDailyBarsElement; prototype: UcDailyBarsElement } | undefined;

adoptStyles(styles);

declare global {
  interface HTMLElementTagNameMap {
    "uc-daily-bars": UcDailyBarsElement;
  }
}
