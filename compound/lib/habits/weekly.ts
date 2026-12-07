import { addDays } from "@/lib/dates/calendar";
import { describeSchedule } from "@/lib/dates/schedule";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { weekStart } from "./week";

// Habits with a weekly target: "3 times a week, any days" instead of set
// weekdays. Such a habit can be ticked any day and is never missed on a single
// day; what counts is the week, Monday to Sunday, reaching its target. Its
// schedule is every day (so ticking and filling in work as for any habit) and
// habits.weekly_target holds the number. Pure, never stored.

/** The schedule saved for a habit with a weekly target: it can be ticked any day. */
export const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/** A weekly target is 1 to 6 times; 7 would be "every day", a set-days habit. */
export const MIN_WEEKLY_TARGET = 1;
export const MAX_WEEKLY_TARGET = 6;

export type WeekProgress = {
  /** Check-ins this week so far. */
  done: number;
  target: number;
  met: boolean;
  /** Whether the target can still be met: enough days are left, today included if it isn't ticked yet. */
  reachable: boolean;
};

const countIn = (dates: ReadonlySet<CalendarDate>, from: CalendarDate, to: CalendarDate) =>
  [...dates].filter((d) => d >= from && d <= to).length;

/** How the week containing `today` is going. */
export function weekProgress(checkins: ReadonlySet<CalendarDate>, target: number, today: CalendarDate): WeekProgress {
  const monday = weekStart(today);
  const done = countIn(checkins, monday, today);
  const sunday = addDays(monday, 6);
  // Days still open: today (if not ticked yet) and the days after it.
  let open = 0;
  for (let date = today; date <= sunday; date = addDays(date, 1)) if (!checkins.has(date)) open++;
  return { done, target, met: done >= target, reachable: done + open >= target };
}

/**
 * Weeks in a row, counting back from this one, that met the target. This week
 * adds to the streak once it's met, and never breaks it while it's still going
 * (as today doesn't break a daily streak).
 */
export function weeklyStreak({
  checkins,
  target,
  today,
}: {
  checkins: ReadonlySet<CalendarDate>;
  target: number;
  today: CalendarDate;
}): number {
  if (checkins.size === 0) return 0;
  const earliest = [...checkins].reduce((min, d) => (d < min ? d : min));
  const thisWeek = weekStart(today);

  let streak = countIn(checkins, thisWeek, today) >= target ? 1 : 0;
  for (let monday = addDays(thisWeek, -7); addDays(monday, 6) >= earliest; monday = addDays(monday, -7)) {
    if (countIn(checkins, monday, addDays(monday, 6)) < target) break;
    streak++;
  }
  return streak;
}

/** The longest run of weeks in a row that met the target. */
export function bestWeeklyStreak({ checkins, target }: { checkins: ReadonlySet<CalendarDate>; target: number }): number {
  if (checkins.size === 0) return 0;
  const sorted = [...checkins].sort();
  const last = weekStart(sorted[sorted.length - 1]);
  let best = 0;
  let run = 0;
  for (let monday = weekStart(sorted[0]); monday <= last; monday = addDays(monday, 7)) {
    run = countIn(checkins, monday, addDays(monday, 6)) >= target ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/**
 * Whether a weekly habit counts toward Today's "N of M done": until the week's
 * target is met, yes; after that only if it was ticked today, so meeting the
 * target early doesn't leave the rest of the week looking unfinished.
 */
export function dueToday(checkins: ReadonlySet<CalendarDate>, target: number, today: CalendarDate): boolean {
  return checkins.has(today) || !weekProgress(checkins, target, today).met;
}

/** "Once a week", "Twice a week", "3 times a week". */
export function describeTarget(target: number): string {
  if (target === 1) return "Once a week";
  if (target === 2) return "Twice a week";
  return `${target} times a week`;
}

/** How often a habit is: "Mon, Wed, Fri", "Every day", or "3 times a week". */
export function describeHabitSchedule(habit: { schedule: readonly Weekday[]; weeklyTarget: number | null }): string {
  return habit.weeklyTarget === null ? describeSchedule(habit.schedule) : describeTarget(habit.weeklyTarget);
}

/** Under a weekly habit on Today and Habits: "2 of 3 this week", or "Done for the week". */
export function describeWeek(week: WeekProgress): string {
  return week.met ? "Done for the week" : `${week.done} of ${week.target} this week`;
}

/** What Today shows for a habit, as far as ticking it changes. */
export type TickState = { doneToday: boolean; streak: number; week: WeekProgress | null; dueToday: boolean };

/**
 * A habit as it looks right after ticking (or unticking) today, before the
 * server answers: Today's optimistic update. A set-days streak moves by a day;
 * a weekly streak only when the week crosses its target.
 */
export function applyTick<T extends TickState>(habit: T, done: boolean): T {
  if (habit.doneToday === done) return habit;
  if (!habit.week) return { ...habit, doneToday: done, streak: habit.streak + (done ? 1 : -1) };
  const count = habit.week.done + (done ? 1 : -1);
  const met = count >= habit.week.target;
  const streak = habit.streak + (met && !habit.week.met ? 1 : !met && habit.week.met ? -1 : 0);
  return { ...habit, doneToday: done, streak, week: { ...habit.week, done: count, met }, dueToday: done || !met };
}
