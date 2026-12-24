import { announce, definePrimitive, dispatch, prepareAnnouncements, type ChangeDetails, type ChangeSource } from "@ui-sdk/core";

/** One page in the list. */
export type ArtifactListPage = {
  id: string;
  title: string;
  /** When it last changed: milliseconds, an ISO time or a Date. It shows under the title. When every page has it, the newest is first. */
  updatedAt?: number | string | Date;
};

export type ArtifactListAction = "rename" | "delete";

/** Every word `<ai-artifact-list>` shows or announces. Override any of them through `strings`. */
export type ArtifactListStrings = {
  heading: string;
  untitled: string;
  /** A page's accessible name: its title with a verb of its own. */
  open: (title: string) => string;
  /** When a page last changed, for one changed today or yesterday. `time` is like "9:30 am". */
  today: (time: string) => string;
  yesterday: (time: string) => string;
  /** Tells pages with the same title apart, wherever a page is named. */
  sameTitle: (title: string, time: string) => string;
  options: (title: string) => string;
  rename: string;
  delete: string;
  renameLabel: string;
  deleteTitle: (title: string) => string;
  /** The dialog's name before it's opened for a page. */
  deletePage: string;
  /** Under the dialog's question, before `deleteDescription`, for a page with a time. */
  deleteChanged: (time: string) => string;
  deleteDescription: string;
  cancel: string;
  confirmDelete: string;
  /** What an agent confirming Delete would do, asked of the person first (`data-agent-confirm`). */
  deleteConfirm: (title: string) => string;
  deleted: (title: string) => string;
};

export const defaultArtifactListStrings: ArtifactListStrings = {
  heading: "Your pages",
  untitled: "Page",
  open: (title) => `Open ${title}`,
  today: (time) => `Today, ${time}`,
  yesterday: (time) => `Yesterday, ${time}`,
  sameTitle: (title, time) => `${title}, ${time}`,
  options: (title) => `Options for ${title}`,
  rename: "Rename",
  delete: "Delete",
  renameLabel: "Page name",
  deleteTitle: (title) => `Delete “${title}”?`,
  deletePage: "Delete page?",
  deleteChanged: (time) => `Last changed: ${time}.`,
  deleteDescription: "The page will be deleted. This can't be undone.",
  cancel: "Cancel",
  confirmDelete: "Delete forever",
  deleteConfirm: (title) => (title ? `Deletes the page “${title}”` : "Deletes the page"),
  deleted: (title) => `Deleted “${title}”`,
};

/** What saved a new name: Enter, leaving the field, an agent setting it, or code. */
export type ArtifactListRenameReason = "enter-key" | "blur" | "agent" | "imperative";
/** What deleted a page: Delete forever in the dialog, or code. */
export type ArtifactListDeleteReason = "confirm-press" | "imperative";

export type ArtifactListOptions = {
  pages?: ArtifactListPage[];
  /** The id of the page that's open. Its row is marked as current. */
  selected?: string | null;
  /** What each page's options menu offers, from "rename" and "delete", separated by spaces or commas. None by default. */
  actions?: ArtifactListAction[] | string;
  /** Writes when a page last changed. An empty string shows nothing. */
  formatTime?: (time: Date, page: ArtifactListPage) => string;
  strings?: Partial<ArtifactListStrings>;
  /** A page was pressed. The value is its `id`. */
  onSelect?: (id: string, details: ChangeDetails<"press" | "imperative">) => void;
  /** A new name is about to be saved. `details.cancel()` keeps the old one. */
  onRename?: (value: { id: string; title: string }, details: ChangeDetails<ArtifactListRenameReason>) => void;
  /** A page is about to be deleted, once confirmed. `details.cancel()` keeps it. */
  onDelete?: (id: string, details: ChangeDetails<ArtifactListDeleteReason>) => void;
};

const allActions: ArtifactListAction[] = ["rename", "delete"];

const actionsOf = (value: ArtifactListOptions["actions"]) => {
  const words: string[] = Array.isArray(value) ? value : String(value ?? "").split(/[\s,]+/);
  return allActions.filter((action) => words.includes(action));
};

const timeOf = (page: ArtifactListPage) => new Date(page.updatedAt ?? NaN);

/** The pages, newest first when every one says when it changed, and otherwise as given. */
const sorted = (pages: ArtifactListPage[] | undefined) => {
  const timed = (pages ?? []).map((page) => ({ page, time: timeOf(page).getTime() }));
  if (timed.every(({ time }) => !Number.isNaN(time))) timed.sort((a, b) => b.time - a.time);
  return timed.map(({ page }) => page);
};

/** "Today, 9:30 am", "Yesterday, 4:10 pm", "20 Dec" or "20 Dec 2025", in the reader's own language. `exact` adds the time to a date. */
function defaultTime(time: Date, s: ArtifactListStrings, exact: boolean) {
  const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(time);
  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toDateString() === time.toDateString();
  if (daysAgo(0)) return s.today(clock);
  if (daysAgo(1)) return s.yesterday(clock);
  const year = time.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year, ...(exact && { hour: "numeric", minute: "2-digit" }) }).format(time);
}

/** A page as its row shows it. */
export type ArtifactListRow = {
  id: string;
  title: string;
  /** When it last changed, in words, or "". */
  time: string;
  /** What names it: its title, with its time when another page has the same title. */
  name: string;
};

/** The rows' words. Pages with the same title get enough of their time to tell them apart. */
export function artifactRows(state: Pick<ReturnType<typeof shown>, "formatTime" | "strings"> & { pages: ArtifactListPage[] }): ArtifactListRow[] {
  const { pages, formatTime, strings: s } = state;
  const titles = pages.map((page) => page.title.trim() || s.untitled);
  return pages.map((page, index) => {
    const title = titles[index]!;
    const shared = titles.indexOf(title) !== titles.lastIndexOf(title);
    const date = timeOf(page);
    const time = Number.isNaN(date.getTime()) ? "" : formatTime ? formatTime(date, page) : defaultTime(date, s, shared);
    return { id: page.id, title, time, name: shared && time ? s.sameTitle(title, time) : title };
  });
}

const shown = (options: ArtifactListOptions) => ({
  selected: options.selected ?? null,
  actions: actionsOf(options.actions),
  formatTime: options.formatTime ?? null,
  strings: { ...defaultArtifactListStrings, ...options.strings } as ArtifactListStrings,
});

type ActOptions<Reason> = { source?: ChangeSource; event?: Event; why?: Reason };

export const artifactList = definePrimitive({
  name: "artifact-list",
  options: {
    pages: "value",
    selected: "string",
    actions: "string",
    formatTime: "value",
    strings: "value",
    onSelect: "callback",
    onRename: "callback",
    onDelete: "callback",
  },
  // The pages it shows: `pages`, renamed and trimmed at once as people rename and delete. Setting
  // `pages` again starts from the new list.
  state: (options: ArtifactListOptions) => ({ ...shown(options), pages: sorted(options.pages) }),
  sync: (options) => shown(options),
  api: (context) => {
    let given = (context.options() as ArtifactListOptions).pages;
    context.onOptions((options) => {
      const next = (options as ArtifactListOptions).pages;
      if (next === given) return;
      given = next;
      context.store.set({ pages: sorted(next) });
    });

    return {
      /** Prepares ui-sdk's live region, so the first deletion is heard. */
      watch(el: HTMLElement) {
        prepareAnnouncements(el.ownerDocument);
      },
      /** Opens the page with this id, as a press does. Returns false when there's none, or it was cancelled. */
      select(id: string, options: { event?: Event; source?: ChangeSource } = {}) {
        if (!context.store.get().pages.some((page) => page.id === id)) return false;
        return !dispatch(context, "onSelect", id, { reason: options.event || options.source ? "press" : "imperative", event: options.event, source: options.source });
      },
      /** Saves a page's new name. Returns false when nothing changed or a listener cancelled it. */
      rename(id: string, title: string, options: ActOptions<ArtifactListRenameReason> = {}) {
        const page = context.store.get().pages.find((other) => other.id === id);
        const name = title.trim();
        if (!page || !name || name === page.title) return false;
        if (dispatch(context, "onRename", { id, title: name }, { reason: options.why ?? "imperative", source: options.source, event: options.event })) return false;
        // Read again: a listener may have set `pages`.
        context.store.set({ pages: context.store.get().pages.map((other) => (other.id === id ? { ...other, title: name } : other)) });
        return true;
      },
      /**
       * Deletes a page without asking, as Delete forever does once confirmed, and says so. Returns
       * false when there's no such page or a listener cancelled it.
       */
      remove(id: string, options: ActOptions<ArtifactListDeleteReason> = {}) {
        const state = context.store.get();
        const page = state.pages.find((other) => other.id === id);
        if (!page) return false;
        if (dispatch(context, "onDelete", id, { reason: options.why ?? "imperative", source: options.source, event: options.event })) return false;
        context.store.set({ pages: context.store.get().pages.filter((other) => other.id !== id) });
        announce(state.strings.deleted(page.title.trim() || state.strings.untitled));
        return true;
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "navigation",
      attrs: (state, part) => ({ "aria-labelledby": `${part.id}-heading`, hidden: state.pages.length ? undefined : "" }),
      bind: (el, part) => part.api.watch(el),
    }),
    heading: slot({ attrs: (_state, part) => ({ id: `${part.id}-heading` }) }),
    items: slot({ role: "list" }),
    item: slot<{ value: string }>({
      role: "listitem",
      props: { value: "key" },
      attrs: (state, part) => ({ "data-current": state.selected === part.key ? "" : undefined }),
    }),
    title: slot({}),
    time: slot({}),
    "delete-actions": slot({}),
  }),
  // Each row's button and options are ui-sdk parts an agent uses by the page's name, and Delete
  // forever asks the person first.
  agent: { actions: [], shown: () => false },
});
