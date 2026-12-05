import { createChange, definePrimitive, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** One source a reply drew on. */
export type Source = {
  title: string;
  url: string;
  /** A line or two about it, shown in the preview. */
  description?: string;
  /** The site's name. Defaults to the address's host, like "developer.mozilla.org". */
  site?: string;
};

/** Every word `<ai-sources>` shows or announces. Override any of them through `strings`. */
export type SourcesStrings = {
  heading: string;
  showMore: (count: number) => string;
  showFewer: string;
  citationName: (number: number, title: string) => string;
};

export const defaultSourcesStrings: SourcesStrings = {
  heading: "Sources",
  showMore: (count) => `Show ${count} more`,
  showFewer: "Show fewer",
  citationName: (number, title) => `Source ${number}: ${title}`,
};

/** What showed or hid the sources past `max`: the Show more button, or code. */
export type SourcesExpandedReason = "toggle-press" | "imperative";

export type SourcesOptions = {
  sources?: Source[];
  /** How many sources to show before "Show N more". Unset shows them all. */
  max?: number | null;
  strings?: Partial<SourcesStrings>;
  /** Whether the sources past `max` are showing. */
  expanded?: boolean;
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean, details: ChangeDetails<SourcesExpandedReason>) => void;
};

/** Only web addresses become links; anything else, like `javascript:`, shows as plain text. */
export function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

export function siteOf(source: Source): string {
  if (source.site) return source.site;
  const url = safeUrl(source.url);
  return url ? new URL(url).hostname.replace(/^www\./, "") : "";
}

/** The options it shows, copied into state so a change to any of them renders again. */
const shown = (options: SourcesOptions) => {
  const max = Number(options.max);
  return {
    sources: options.sources ?? [],
    max: options.max !== null && options.max !== undefined && Number.isFinite(max) && max > 0 ? Math.floor(max) : null,
    strings: { ...defaultSourcesStrings, ...options.strings } as SourcesStrings,
  };
};

export const sources = definePrimitive({
  name: "sources",
  options: {
    sources: "value",
    max: "number",
    strings: "value",
    expanded: "boolean",
    defaultExpanded: "boolean",
    onExpandedChange: "callback",
  },
  controlled: ["expanded"],
  state: (options: SourcesOptions) => ({ ...shown(options), expanded: options.expanded ?? options.defaultExpanded ?? false }),
  sync: (options) => ({ ...shown(options), ...(options.expanded === undefined ? {} : { expanded: options.expanded }) }),
  api: (context) => {
    const change = createChange(context);
    let id = "";

    const cardId = () => `${id}-card`;

    return {
      /** Sets the id that the preview card's id and each source's id start with. */
      useId(value: string) {
        id = value;
      },
      /** The id of the preview card that citations point at with `for`. */
      getCardId: cardId,
      /** Shows or hides the sources past `max`, as Show more does. Returns false when it was cancelled. */
      setExpanded: (expanded: boolean, options: { reason?: SourcesExpandedReason; source?: ChangeSource; event?: Event } = {}) =>
        change("expanded", expanded, { reason: options.reason ?? "imperative", source: options.source, event: options.event }),
      getExpanded: () => context.store.get().expanded,
      /**
       * A citation marker for source `number` (counting from 1), for `<ai-message>` or your own
       * renderer: a link to the source that previews it on hover or focus. Null for a number with
       * no source. Only `http:` and `https:` addresses become links.
       */
      citation(number: number): HTMLElement | null {
        const { sources: list, strings } = context.store.get();
        const source = list[number - 1];
        if (!source) return null;
        const url = safeUrl(source.url);
        const name = strings.citationName(number, source.title);
        if (!url) {
          const plain = document.createElement("sup");
          plain.dataset.part = "citation";
          plain.textContent = String(number);
          plain.title = name;
          return plain;
        }
        const trigger = document.createElement("ui-hover-card-trigger") as HTMLElement & { payload?: unknown };
        trigger.payload = { number, source };
        trigger.setAttribute("for", cardId());
        trigger.dataset.part = "citation-trigger";
        const link = document.createElement("a");
        link.dataset.part = "citation";
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = String(number);
        link.setAttribute("aria-label", name);
        trigger.append(link);
        return trigger;
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-empty": state.sources.length === 0 ? "" : undefined,
        "data-expanded": state.expanded && state.max !== null && state.sources.length > state.max ? "" : undefined,
      }),
    }),
  }),
  // Its Show more is a ui-sdk Button, and its links are links. The list itself has nothing to do.
  agent: { actions: [], shown: () => false },
});
