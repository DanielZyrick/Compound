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

/** The tracks a filter shows, in the order given. */
export function filterTracks<T extends { status: string }>(tracks: T[], filter: TrackFilter): T[] {
  if (filter === "all") return tracks;
  return tracks.filter((track) => track.status === filter);
}

/** How many tracks each filter would show, for the counts on the pills. */
export function trackCounts(tracks: { status: string }[]): Record<TrackFilter, number> {
  return {
    active: filterTracks(tracks, "active").length,
    completed: filterTracks(tracks, "completed").length,
    all: tracks.length,
  };
}
