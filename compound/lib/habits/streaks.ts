import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { bestWeeklyStreak, weeklyStreak } from "./weekly";

/**
 * A habit's current streak: how many of its scheduled days in a row, counting
 * back from today, have a check-in. Always calculated, never stored.
 *
 * - Only scheduled days count. A Mon/Wed/Fri habit keeps its streak through
 *   Tuesday, and a check-in on an unscheduled day neither adds nor breaks.
 * - Today not being checked yet doesn't break the streak: the day isn't over.
 *   It breaks once a scheduled day has passed without a check-in.
 * - Uses the habit's current schedule for its whole history.
 * - Rest days (lib/habits/rest.ts) are skipped like unscheduled days: they
 *   neither add nor break.
 */
export function currentStreak({
  schedule,
  checkins,
  today,
  rests = [],
}: {
  schedule: readonly Weekday[];
  checkins: readonly CalendarDate[];
  today: CalendarDate;
  rests?: readonly CalendarDate[];
}): number {
  if (schedule.length === 0 || checkins.length === 0) return 0;

  const done = new Set(checkins);
  const resting = new Set(rests);
  const scheduled = new Set(schedule);
  // Nothing before the first check-in can count, so stop there.
  const earliest = checkins.reduce((min, d) => (d < min ? d : min));

  let streak = 0;
  for (let date = today; date >= earliest; date = addDays(date, -1)) {
    if (!scheduled.has(weekdayOf(date))) continue;
    if (done.has(date)) streak++;
    else if (resting.has(date)) continue;
    else if (date !== today) break;
  }
  return streak;
}

/**
 * A habit's best streak ever: the longest run of scheduled days in a row that
 * all have a check-in. Like currentStreak, unscheduled days and rest days are
 * skipped (they neither extend nor break a run) and check-ins on unscheduled
 * days don't count.
 */
export function bestStreak({
  schedule,
  checkins,
  rests = [],
}: {
  schedule: readonly Weekday[];
  checkins: readonly CalendarDate[];
  rests?: readonly CalendarDate[];
}): number {
  const scheduled = new Set(schedule);
  const done = [...new Set(checkins)].filter((d) => scheduled.has(weekdayOf(d))).sort();
  if (done.length === 0) return 0;

  const doneSet = new Set(done);
  const resting = new Set(rests);
  let best = 0;
  let run = 0;
  // Walk every day from the first to the last check-in.
  for (let date = done[0]; date <= done[done.length - 1]; date = addDays(date, 1)) {
    if (!scheduled.has(weekdayOf(date))) continue;
    if (!doneSet.has(date) && resting.has(date)) continue;
    run = doneSet.has(date) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Days for a set-days habit; weeks for one with a weekly target (lib/habits/weekly.ts). */
export type StreakUnit = "day" | "week";

export type StreakHabit = { schedule: readonly Weekday[]; weeklyTarget: number | null };

/**
 * A habit's current and best streak, in days or (with a weekly target) weeks.
 * Every streak on the Habits, Today and Progress pages goes through here.
 * Rest days only apply to set days; a weekly target has its own slack.
 */
export function habitStreaks(
  habit: StreakHabit,
  checkins: readonly CalendarDate[],
  today: CalendarDate,
  rests: readonly CalendarDate[] = [],
): { current: number; best: number; unit: StreakUnit } {
  if (habit.weeklyTarget !== null) {
    const dates = new Set(checkins);
    return {
      current: weeklyStreak({ checkins: dates, target: habit.weeklyTarget, today }),
      best: bestWeeklyStreak({ checkins: dates, target: habit.weeklyTarget }),
      unit: "week",
    };
  }
  return {
    current: currentStreak({ schedule: habit.schedule, checkins, today, rests }),
    best: bestStreak({ schedule: habit.schedule, checkins, rests }),
    unit: "day",
  };
}

/** "4-day streak", "2-week streak": also the streak's name for screen readers. */
export function streakLabel(count: number, unit: StreakUnit): string {
  return `${count}-${unit} streak`;
}
