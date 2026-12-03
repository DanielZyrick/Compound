// A learning track's daily habit ("Learn: …") is ticked only by finishing the
// track's lessons, so it's needed only while a track using it still has
// lessons to do. Used by lib/tracks/complete.ts.

/** Whether a track's habit is still needed: only while some track using it is active (not finished or archived). */
export function habitStillNeeded(tracksUsingIt: { status: string }[]): boolean {
  return tracksUsingIt.some((track) => track.status === "active");
}
