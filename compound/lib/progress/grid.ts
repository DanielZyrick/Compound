import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate, Weekday } from "@/lib/db/types";

/**
 * What one day looks like on a habit's check-in grid:
 * - done: checked in
 * - missed: scheduled, past, no check-in
 * - pending: today, scheduled, not checked in yet (not a miss: the day isn't over)
 * - rest: scheduled, but a rest day (lib/habits/rest.ts): neither done nor missed
 * - off: not scheduled that weekday
 * - before: the habit didn't exist yet
 */
export type DayStatus = "done" | "missed" | "pending" | "rest" | "off" | "before";

/** note: the note on a done day's check-in ("ran 5 km"), if it has one. */
export type GridDay = { date: CalendarDate; status: DayStatus; note?: string };

/** The last `days` days, oldest first and ending today, for one habit. */
export function checkinGrid({
  schedule,
  weeklyTarget = null,
  checkins,
  rests = new Set(),
  notes = new Map(),
  createdOn,
  today,
  days = 30,
}: {
  schedule: readonly Weekday[];
  /** "N times a week" (lib/habits/weekly.ts): a day without it is off, never missed. */
  weeklyTarget?: number | null;
  checkins: ReadonlySet<CalendarDate>;
  rests?: ReadonlySet<CalendarDate>;
  /** Notes on check-ins, by date. */
  notes?: ReadonlyMap<CalendarDate, string>;
  createdOn: CalendarDate;
  today: CalendarDate;
  days?: number;
}): GridDay[] {
  const scheduled = new Set(schedule);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    let status: DayStatus;
    if (checkins.has(date)) status = "done";
    else if (date < createdOn) status = "before";
    else if (weeklyTarget !== null || !scheduled.has(weekdayOf(date))) status = "off";
    else if (rests.has(date)) status = "rest";
    else if (date === today) status = "pending";
    else status = "missed";
    const note = status === "done" ? notes.get(date) : undefined;
    return note ? { date, status, note } : { date, status };
  });
}

/** How many scheduled, finished days were done, for the grid's text summary. */
export function gridSummary(grid: GridDay[]) {
  const done = grid.filter((d) => d.status === "done").length;
  const missed = grid.filter((d) => d.status === "missed").length;
  return { done, missed, scheduled: done + missed };
}
