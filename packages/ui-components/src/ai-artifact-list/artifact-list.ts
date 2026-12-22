import { definePrimitive, dispatch, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** One page in the list. */
export type ArtifactListPage = {
  id: string;
  title: string;
  /** When it last changed: milliseconds, an ISO time or a Date. When every page has it, the newest is first. */
  updatedAt?: number | string | Date;
};

/** Every word `<ai-artifact-list>` shows. Override any of them through `strings`. */
export type ArtifactListStrings = {
  heading: string;
  untitled: string;
  /** A page's accessible name: its title with a verb of its own. */
  open: (title: string) => string;
};

export const defaultArtifactListStrings: ArtifactListStrings = {
  heading: "Your pages",
  untitled: "Page",
  open: (title) => `Open ${title}`,
};

export type ArtifactListOptions = {
  pages?: ArtifactListPage[];
  /** The id of the page that's open. Its row is marked as current. */
  selected?: string | null;
  strings?: Partial<ArtifactListStrings>;
  /** A page was pressed. The value is its `id`. */
  onSelect?: (id: string, details: ChangeDetails<"press" | "imperative">) => void;
};

/** The pages, newest first when every one says when it changed, and otherwise as given. */
const sorted = (pages: ArtifactListPage[] | undefined) => {
  const timed = (pages ?? []).map((page) => ({ page, time: new Date(page.updatedAt ?? NaN).getTime() }));
  if (timed.every(({ time }) => !Number.isNaN(time))) timed.sort((a, b) => b.time - a.time);
  return timed.map(({ page }) => page);
};

const shown = (options: ArtifactListOptions) => ({
  pages: sorted(options.pages),
  selected: options.selected ?? null,
  strings: { ...defaultArtifactListStrings, ...options.strings } as ArtifactListStrings,
});

export const artifactList = definePrimitive({
  name: "artifact-list",
  options: {
    pages: "value",
    selected: "string",
    strings: "value",
    onSelect: "callback",
  },
  state: (options: ArtifactListOptions) => shown(options),
  sync: (options) => shown(options),
  api: (context) => ({
    /** Opens the page with this id, as a press does. Returns false when there's none, or it was cancelled. */
    select(id: string, options: { event?: Event; source?: ChangeSource } = {}) {
      if (!context.store.get().pages.some((page) => page.id === id)) return false;
      return !dispatch(context, "onSelect", id, { reason: options.event || options.source ? "press" : "imperative", event: options.event, source: options.source });
    },
  }),
  slots: (slot) => ({
    root: slot({
      role: "navigation",
      attrs: (state, part) => ({ "aria-labelledby": `${part.id}-heading`, hidden: state.pages.length ? undefined : "" }),
    }),
    heading: slot({ attrs: (_state, part) => ({ id: `${part.id}-heading` }) }),
    items: slot({ role: "list" }),
    item: slot<{ value: string }>({
      role: "listitem",
      props: { value: "key" },
      attrs: (state, part) => ({ "data-current": state.selected === part.key ? "" : undefined }),
    }),
  }),
  // Each row is a ui-sdk Button an agent can press by the page's name.
  agent: { actions: [], shown: () => false },
});
