// Learn's filter pills: Active (tracks with lessons left), Completed
// (finished), or All of them. Archived tracks are a separate, folded list.

export const TRACK_FILTERS = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "all", label: "All" },
] as const;

export type TrackFilter = (typeof TRACK_FILTERS)[number]["value"];

/** The filter a ?show= value asks for; anything else is Active, the default. */
export function trackFilterFrom(param: unknown): TrackFilter {
  return TRACK_FILTERS.find((f) => f.value === param)?.value ?? "active";
}

type Filterable = { status: string; finishedOn?: string | null };

/** Finished tracks, the most recently finished first (a track with no date goes last). */
function byFinishedNewest<T extends Filterable>(tracks: T[]): T[] {
  return [...tracks].sort((a, b) => (b.finishedOn ?? "").localeCompare(a.finishedOn ?? ""));
}

/**
 * The tracks a filter shows. Active keeps the order given (newest first);
 * Completed is the most recently finished first; All is the active ones,
 * then the finished ones, so what you're working on stays on top.
 */
export function filterTracks<T extends Filterable>(tracks: T[], filter: TrackFilter): T[] {
  const active = tracks.filter((track) => track.status === "active");
  const finished = byFinishedNewest(tracks.filter((track) => track.status === "completed"));
  if (filter === "active") return active;
  if (filter === "completed") return finished;
  return [...active, ...finished];
}

/** How many tracks each filter would show, for the counts on the pills. */
export function trackCounts(tracks: Filterable[]): Record<TrackFilter, number> {
  return {
    active: filterTracks(tracks, "active").length,
    completed: filterTracks(tracks, "completed").length,
    all: filterTracks(tracks, "all").length,
  };
}
