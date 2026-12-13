import type { CalendarDate, Weekday } from "@/lib/db/types";
import { habitStillNeeded } from "@/lib/tracks/habit";
import { habitStreaks, type StreakUnit } from "./streaks";

// An archived habit's record on the Habits page: the streak it had when it
// was archived, its best streak, and how many days it was done. And whether a
// finished track retired it: then there's nothing left to tick it with, so it
// can't be restored (lib/tracks/complete.ts). All calculated, never stored.

export type ArchivedRecord = {
  /** The streak it had on the day it was archived. */
  streak: number;
  best: number;
  /** Days, or weeks for a habit with a weekly target. */
  unit: StreakUnit;
  /** Days it was done, in all. */
  total: number;
};

export function archivedRecord({
  schedule,
  weeklyTarget = null,
  checkins,
  rests = [],
  archivedOn,
}: {
  schedule: readonly Weekday[];
  weeklyTarget?: number | null;
  checkins: readonly CalendarDate[];
  /** Its rest days (lib/habits/rest.ts): they hold the streak. */
  rests?: readonly CalendarDate[];
  archivedOn: CalendarDate;
}): ArchivedRecord {
  const upToArchiving = checkins.filter((date) => date <= archivedOn);
  const restsUpToArchiving = rests.filter((date) => date <= archivedOn);
  const { current, best, unit } = habitStreaks({ schedule, weeklyTarget }, upToArchiving, archivedOn, restsUpToArchiving);
  return { streak: current, best, unit, total: new Set(upToArchiving).size };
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
