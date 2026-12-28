// The Notes page's filter pills: Open (not ticked off), Due (open and due today
// or overdue), Done (ticked off) or All. Pure, so the page and its links agree.

export const NOTE_FILTERS = [
  { value: "open", label: "Open" },
  { value: "due", label: "Due" },
  { value: "done", label: "Done" },
  { value: "all", label: "All" },
] as const;

export type NoteFilter = (typeof NOTE_FILTERS)[number]["value"];

/** The filter a ?filter= value asks for; anything else is Open, the default. */
export function noteFilterFrom(param: unknown): NoteFilter {
  return NOTE_FILTERS.find((f) => f.value === param)?.value ?? "open";
}

/** The number on the Due pill: none at 0, and "99+" past 99 so the pill stays small. */
export function dueBadge(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

/** The link to a filter: Open is plain /notes. */
export function notesHref(filter: NoteFilter): `/notes${string}` {
  return filter === "open" ? "/notes" : `/notes?filter=${filter}`;
}
