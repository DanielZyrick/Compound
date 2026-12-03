import type { CalendarDate, Weekday } from "@/lib/db/types";
import { habitStillNeeded } from "@/lib/tracks/habit";
import { bestStreak, currentStreak } from "./streaks";

// An archived habit's record on the Habits page: the streak it had when it
// was archived, its best streak, and how many days it was done. And whether a
// finished track retired it: then there's nothing left to tick it with, so it
// can't be restored (lib/tracks/complete.ts). All calculated, never stored.

export type ArchivedRecord = {
  /** The streak it had on the day it was archived. */
  streak: number;
  best: number;
  /** Days it was done, in all. */
  total: number;
};

export function archivedRecord({
  schedule,
  checkins,
  archivedOn,
}: {
  schedule: readonly Weekday[];
  checkins: readonly CalendarDate[];
  archivedOn: CalendarDate;
}): ArchivedRecord {
  const upToArchiving = checkins.filter((date) => date <= archivedOn);
  return {
    streak: currentStreak({ schedule, checkins: upToArchiving, today: archivedOn }),
    best: bestStreak({ schedule, checkins: upToArchiving }),
    total: new Set(upToArchiving).size,
  };
}

/**
 * The finished track that retired a habit (its title), or null. A habit used
 * only by tracks that are finished or archived, at least one of them finished,
 * has no lessons left to tick it.
 */
export function finishedWith(tracksUsingIt: { title: string; status: string }[]): string | null {
  if (tracksUsingIt.length === 0 || habitStillNeeded(tracksUsingIt)) return null;
  return tracksUsingIt.find((track) => track.status === "completed")?.title ?? null;
}
