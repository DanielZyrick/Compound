import { addDays, daysBetween, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { weekStart } from "@/lib/habits/week";
import { dueWithoutCheckin, type YearHabit } from "./year";

// "Your patterns" on Progress: a few sentences about the last 12 weeks,
// written by code (no AI), each shown only when there's enough data to be
// fair. Today is left out (the day isn't over); rest days are never misses.

export const PATTERN_DAYS = 84; // 12 weeks
const MIN_WEEKDAY_DUE = 4; // due check-ins behind each weekday
const MIN_WEEKDAY_GAP = 10; // points between the best and worst weekday
const MIN_HABIT_DUE = 7; // due days behind a set-days habit's share
const MIN_HABIT_WEEKS = 2; // whole weeks behind a times-a-week habit's share
const MIN_HABIT_GAP = 15; // points between the steadiest and the slipping habit
const MIN_MONTH_DUE = 7; // due check-ins in each month's days so far
const MIN_MISSES = 3; // misses followed by another due day

export type PatternHabit = YearHabit & { name: string };

export type Pattern =
  | { kind: "weekday"; best: Weekday; bestPercent: number; worst: Weekday; worstPercent: number; text: string }
  | { kind: "habits"; steadiest: string; steadiestPercent: number; slipping: string; slippingPercent: number; text: string }
  | { kind: "month"; percent: number; lastPercent: number; text: string }
  | { kind: "comeback"; percent: number; misses: number; text: string };

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONDAY_FIRST: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

const percentOf = (done: number, due: number) => Math.round((done / due) * 100);

/** A set-days habit's day: done, missed, or nothing (not due, a rest day, not made yet, archived). */
function dayOf(habit: YearHabit, date: CalendarDate): "done" | "missed" | null {
  if (habit.checkins.has(date)) return "done";
  return dueWithoutCheckin(habit, date) ? "missed" : null;
}

/** The dates from `from` to `to`, both included. */
function datesFrom(from: CalendarDate, to: CalendarDate): CalendarDate[] {
  return Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));
}

/** Done and due across set-days habits over some dates. */
function tally(habits: YearHabit[], dates: CalendarDate[]) {
  let done = 0;
  let due = 0;
  for (const habit of habits) {
    for (const date of dates) {
      const day = dayOf(habit, date);
      if (day) due++;
      if (day === "done") done++;
    }
  }
  return { done, due };
}

/** "You do best on Mondays (92%) and miss Fridays most (54%)." Set-days habits only. */
export function weekdayPattern(habits: YearHabit[], window: CalendarDate[]): Extract<Pattern, { kind: "weekday" }> | null {
  const setDays = habits.filter((h) => h.weeklyTarget === null);
  const scored = MONDAY_FIRST.flatMap((weekday) => {
    const { done, due } = tally(setDays, window.filter((d) => weekdayOf(d) === weekday));
    return due >= MIN_WEEKDAY_DUE ? [{ weekday, percent: percentOf(done, due) }] : [];
  });
  if (scored.length < 2) return null;
  // Ties go to the earlier day of the week (reduce keeps the first).
  const best = scored.reduce((a, b) => (b.percent > a.percent ? b : a));
  const worst = scored.reduce((a, b) => (b.percent < a.percent ? b : a));
  if (best.percent - worst.percent < MIN_WEEKDAY_GAP) return null;
  return {
    kind: "weekday",
    best: best.weekday,
    bestPercent: best.percent,
    worst: worst.weekday,
    worstPercent: worst.percent,
    text: `You do best on ${WEEKDAY_NAMES[best.weekday]}s (${best.percent}%) and miss ${WEEKDAY_NAMES[worst.weekday]}s most (${worst.percent}%).`,
  };
}

/**
 * One active habit's share over the window: due days done for set days, or
 * whole weeks (Monday to Sunday, after it was made) that met a weekly target.
 */
function habitShare(habit: YearHabit, window: CalendarDate[], today: CalendarDate): number | null {
  if (habit.weeklyTarget === null) {
    const { done, due } = tally([habit], window);
    return due >= MIN_HABIT_DUE ? percentOf(done, due) : null;
  }
  const target = habit.weeklyTarget;
  const mondays = Array.from({ length: PATTERN_DAYS / 7 }, (_, i) => addDays(weekStart(today), -7 * (i + 1))).filter(
    (monday) => monday >= habit.createdOn,
  );
  if (mondays.length < MIN_HABIT_WEEKS) return null;
  const met = mondays.filter((monday) => datesFrom(monday, addDays(monday, 6)).filter((d) => habit.checkins.has(d)).length >= target);
  return percentOf(met.length, mondays.length);
}

/** "Read is your steadiest habit (95%). Stretch slips most (48%)." Active habits only. */
export function habitsPattern(habits: PatternHabit[], window: CalendarDate[], today: CalendarDate): Extract<Pattern, { kind: "habits" }> | null {
  const scored = habits
    .filter((h) => h.archivedOn === null)
    .flatMap((h) => {
      const percent = habitShare(h, window, today);
      return percent === null ? [] : [{ name: h.name, percent }];
    });
  if (scored.length < 2) return null;
  const steadiest = scored.reduce((a, b) => (b.percent > a.percent ? b : a));
  const slipping = scored.reduce((a, b) => (b.percent < a.percent ? b : a));
  if (steadiest.percent - slipping.percent < MIN_HABIT_GAP) return null;
  return {
    kind: "habits",
    steadiest: steadiest.name,
    steadiestPercent: steadiest.percent,
    slipping: slipping.name,
    slippingPercent: slipping.percent,
    text: `${steadiest.name} is your steadiest habit (${steadiest.percent}%). ${slipping.name} slips most (${slipping.percent}%).`,
  };
}

/**
 * "This month: 81%, up from 74% at this point last month." The same days of
 * each month (the 1st to yesterday); not in a month's first week.
 */
export function monthPattern(habits: YearHabit[], today: CalendarDate): Extract<Pattern, { kind: "month" }> | null {
  const day = Number(today.slice(8, 10));
  if (day <= 7) return null;
  const setDays = habits.filter((h) => h.weeklyTarget === null);
  const first = `${today.slice(0, 7)}-01`;
  const lastFirst = `${addDays(first, -1).slice(0, 7)}-01`;
  const lastEnd = addDays(first, -1); // the last day of last month
  const sameDay = addDays(lastFirst, day - 2); // yesterday's day of the month, last month
  const now = tally(setDays, datesFrom(first, addDays(today, -1)));
  const then = tally(setDays, datesFrom(lastFirst, sameDay < lastEnd ? sameDay : lastEnd));
  if (now.due < MIN_MONTH_DUE || then.due < MIN_MONTH_DUE) return null;
  const percent = percentOf(now.done, now.due);
  const lastPercent = percentOf(then.done, then.due);
  const change = percent > lastPercent ? `up from ${lastPercent}%` : percent < lastPercent ? `down from ${lastPercent}%` : "the same as";
  return {
    kind: "month",
    percent,
    lastPercent,
    text: `This month: ${percent}%, ${change} at this point last month.`,
  };
}

/**
 * "After a missed day, you're back on it the next time 80% of the time." For
 * each miss of a set-days habit, whether its next due day (before today) was done.
 */
export function comebackPattern(habits: YearHabit[], window: CalendarDate[]): Extract<Pattern, { kind: "comeback" }> | null {
  let misses = 0;
  let back = 0;
  for (const habit of habits.filter((h) => h.weeklyTarget === null)) {
    const days = window.map((date) => dayOf(habit, date)).filter((d) => d !== null);
    days.forEach((day, i) => {
      if (day !== "missed" || i + 1 >= days.length) return;
      misses++;
      if (days[i + 1] === "done") back++;
    });
  }
  if (misses < MIN_MISSES) return null;
  const percent = percentOf(back, misses);
  return {
    kind: "comeback",
    percent,
    misses,
    text: `After a missed day, you're back on it the next time ${percent}% of the time.`,
  };
}

/** Every pattern there's enough data for, in this order. */
export function patterns(habits: PatternHabit[], today: CalendarDate): Pattern[] {
  const window = datesFrom(addDays(today, -PATTERN_DAYS), addDays(today, -1));
  return [
    weekdayPattern(habits, window),
    habitsPattern(habits, window, today),
    monthPattern(habits, today),
    comebackPattern(habits, window),
  ].filter((p) => p !== null);
}
