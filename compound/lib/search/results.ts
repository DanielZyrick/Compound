// Search (Ctrl+K): what a result looks like and where it opens. Pure, so it can
// be tested without a database. The queries are in ./queries.ts, the pages and
// actions in ./pages.ts, and the box itself in components/app-shell/search.tsx.

import type { CalendarDate } from "@/lib/db/types";

/** Longest search the server accepts; anything longer is cut. */
export const MAX_QUERY = 100;
/** The database is searched from this many characters (pages from one). */
export const MIN_DB_QUERY = 2;
/** Results per kind, so one busy kind can't push the others off the list. */
export const PER_KIND = 5;

export type ResultKind = "page" | "habit" | "habitNote" | "goal" | "track" | "lesson" | "note" | "contact";

export interface SearchResult {
  kind: ResultKind;
  /** Unique within its kind. */
  id: string;
  title: string;
  /** A short second line ("Day 3 · Python basics", "Done"), or null. */
  detail: string | null;
  href: string;
}

/** Trims, joins runs of spaces and cuts to MAX_QUERY. */
export function normalizeQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
}

/** The headings, in the order they're shown (pages may move first: see `orderGroups`). */
export const GROUP_LABELS: Record<ResultKind, string> = {
  habit: "Habits",
  habitNote: "Habit notes",
  goal: "Goals",
  track: "Learn",
  lesson: "Lessons",
  note: "Notes",
  contact: "Contacts",
  page: "Pages",
};

export interface ResultGroup {
  kind: ResultKind;
  label: string;
  results: SearchResult[];
}

/**
 * Groups results by kind in GROUP_LABELS order, skipping empty kinds. Pages come
 * last, unless one of them starts with what was typed ("mon" → Money first).
 */
export function orderGroups(query: string, results: SearchResult[]): ResultGroup[] {
  const q = query.toLowerCase();
  const kinds = Object.keys(GROUP_LABELS) as ResultKind[];
  const pagesFirst = results.some((r) => r.kind === "page" && r.title.toLowerCase().startsWith(q));
  const order = pagesFirst ? ["page" as const, ...kinds.filter((k) => k !== "page")] : kinds;
  return order
    .map((kind) => ({ kind, label: GROUP_LABELS[kind], results: results.filter((r) => r.kind === kind) }))
    .filter((group) => group.results.length > 0);
}

type Status = "active" | "completed" | "archived";

export interface SearchRows {
  habits: { id: string; name: string; archived: boolean }[];
  /** A note on a check-in, with its habit. */
  habitNotes: { habit_id: string; habit_name: string; archived: boolean; date: CalendarDate; note: string }[];
  goals: { id: string; title: string; status: Status }[];
  tracks: { id: string; title: string; status: Status }[];
  lessons: { track_id: string; track_title: string; day_number: number; title: string }[];
  notes: { id: string; title: string; done: boolean }[];
  contacts: { id: string; name: string; role: string | null; company: string | null }[];
}

/**
 * Turns database rows into results with their links and second lines. `today`
 * is the user's date, so a habit note from another year shows its year.
 */
export function toResults(rows: SearchRows, today: CalendarDate): SearchResult[] {
  return [
    ...rows.habits.map((h) => ({
      kind: "habit" as const,
      id: h.id,
      title: h.name,
      detail: h.archived ? "Archived" : null,
      href: "/habits",
    })),
    // An active habit's note opens that habit's year on Progress (the note shows on hover);
    // an archived one's opens Habits, where archived habits show their record.
    ...rows.habitNotes.map((n) => ({
      kind: "habitNote" as const,
      id: `${n.habit_id}/${n.date}`,
      title: n.note,
      detail: [n.habit_name, noteDay(n.date, today), n.archived && "Archived"].filter(Boolean).join(" · "),
      href: n.archived ? "/habits" : `/progress?habit=${n.habit_id}`,
    })),
    ...rows.goals.map((g) => ({
      kind: "goal" as const,
      id: g.id,
      title: g.title,
      detail: statusDetail(g.status, "Done"),
      href: `/goals/${g.id}`,
    })),
    ...rows.tracks.map((t) => ({
      kind: "track" as const,
      id: t.id,
      title: t.title,
      detail: statusDetail(t.status, "Finished"),
      href: `/tracks/${t.id}`,
    })),
    ...rows.lessons.map((l) => ({
      kind: "lesson" as const,
      id: `${l.track_id}/${l.day_number}`,
      title: l.title,
      detail: `Day ${l.day_number} · ${l.track_title}`,
      href: `/tracks/${l.track_id}/day/${l.day_number}`,
    })),
    ...rows.notes.map((n) => ({
      kind: "note" as const,
      id: n.id,
      title: n.title,
      detail: n.done ? "Done" : null,
      href: n.done ? "/notes?filter=done" : "/notes",
    })),
    ...rows.contacts.map((c) => ({
      kind: "contact" as const,
      id: c.id,
      title: c.name,
      detail: [c.role, c.company].filter(Boolean).join(" · ") || null,
      href: `/contacts/${c.id}`,
    })),
  ];
}

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const DAY_AND_YEAR = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "Tue, Dec 9", or "Tue, Dec 9, 2025" when it isn't this year. */
export function noteDay(date: CalendarDate, today: CalendarDate): string {
  const format = date.slice(0, 4) === today.slice(0, 4) ? DAY : DAY_AND_YEAR;
  return format.format(new Date(`${date}T00:00:00Z`));
}

function statusDetail(status: Status, completed: string): string | null {
  if (status === "completed") return completed;
  if (status === "archived") return "Archived";
  return null;
}
