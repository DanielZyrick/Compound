import { addDays, daysBetween, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { weekStart } from "@/lib/habits/week";
import { checkinGrid, type GridDay } from "./grid";

// Progress's "Your year": one square per day for the last 53 weeks, a column
// per week (Monday on top, like the rest of the app). Pure, so every rule is
// unit tested; lib/progress/queries.ts loads the rows.

export const YEAR_WEEKS = 53;

/** A habit's history, archived ones too: they count while they were active. */
export type YearHabit = {
  id: string;
  schedule: readonly Weekday[];
  /** "N times a week, any days": a day without a check-in is never due. */
  weeklyTarget: number | null;
  createdOn: CalendarDate; // the user's local date
  archivedOn: CalendarDate | null; // the user's local date, or null while active
  checkins: ReadonlySet<CalendarDate>;
  rests: ReadonlySet<CalendarDate>;
  notes?: ReadonlyMap<CalendarDate, string>;
};

/**
 * One day across all habits:
 * - share: some habits were due; `level` 0 (none done) to 4 (all done)
 * - pending: today, due, nothing done yet (the day isn't over)
 * - rest: nothing due, because the habits due were resting
 * - none: nothing due (no habit yet, or none scheduled)
 * - future: later this week
 */
export type YearDay =
  | { date: CalendarDate; kind: "share"; done: number; due: number; level: 0 | 1 | 2 | 3 | 4 }
  | { date: CalendarDate; kind: "pending"; done: 0; due: number }
  | { date: CalendarDate; kind: "rest" | "none" | "future" };

/** The Monday the year view starts on: 52 weeks before this week's. */
export function yearStart(today: CalendarDate): CalendarDate {
  return addDays(weekStart(today), -7 * (YEAR_WEEKS - 1));
}

/** Whether a habit was due on a day it wasn't done (a check-in always counts, whatever the schedule says now). */
export function dueWithoutCheckin(habit: YearHabit, date: CalendarDate): boolean {
  if (date < habit.createdOn) return false;
  if (habit.archivedOn && date >= habit.archivedOn) return false;
  if (habit.weeklyTarget !== null) return false;
  if (!habit.schedule.includes(weekdayOf(date))) return false;
  return !habit.rests.has(date);
}

/** How full a day was, in five steps; all done is the only 4. */
export function shareLevel(done: number, due: number): 0 | 1 | 2 | 3 | 4 {
  if (done === 0) return 0;
  if (done >= due) return 4;
  const share = done / due;
  return share >= 2 / 3 ? 3 : share >= 1 / 3 ? 2 : 1;
}

/** Every day from yearStart to this week's Sunday, across all habits. */
export function yearDays(habits: YearHabit[], today: CalendarDate): YearDay[] {
  const start = yearStart(today);
  return Array.from({ length: YEAR_WEEKS * 7 }, (_, i): YearDay => {
    const date = addDays(start, i);
    if (date > today) return { date, kind: "future" };
    let done = 0;
    let due = 0;
    let rested = false;
    for (const habit of habits) {
      if (habit.checkins.has(date)) {
        done++;
        due++;
      } else if (dueWithoutCheckin(habit, date)) {
        due++;
      } else if (habit.rests.has(date) && date >= habit.createdOn) {
        rested = true;
      }
    }
    if (due === 0) return { date, kind: rested ? "rest" : "none" };
    if (done === 0 && date === today) return { date, kind: "pending", done: 0, due };
    return { date, kind: "share", done, due, level: shareLevel(done, due) };
  });
}

/**
 * One habit's days over the same weeks, as the 30-day grid draws them
 * (lib/progress/grid.ts), with null for the days after today.
 */
export function habitYearDays(habit: YearHabit, today: CalendarDate): (GridDay | null)[] {
  const start = yearStart(today);
  const grid = checkinGrid({
    schedule: habit.schedule,
    weeklyTarget: habit.weeklyTarget,
    checkins: habit.checkins,
    rests: habit.rests,
    notes: habit.notes,
    createdOn: habit.createdOn,
    today,
    days: daysBetween(start, today) + 1,
  });
  return [...grid, ...Array.from({ length: YEAR_WEEKS * 7 - grid.length }, () => null)];
}

/** Days in columns of seven, Monday first. */
export function toWeeks<T>(days: T[]): T[][] {
  return Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Month names over the columns: on the week holding the 1st, and on the first
 * column too when there's room before the next one (3 columns).
 */
export function monthLabels(start: CalendarDate, weeks = YEAR_WEEKS): { week: number; label: string }[] {
  const labels: { week: number; label: string }[] = [];
  for (let week = 0; week < weeks; week++) {
    const monday = addDays(start, week * 7);
    const first = Array.from({ length: 7 }, (_, d) => addDays(monday, d)).find((date) => date.endsWith("-01"));
    if (first) labels.push({ week, label: MONTHS[Number(first.slice(5, 7)) - 1] });
  }
  if (labels[0]?.week !== 0 && (labels[0]?.week ?? weeks) >= 3) {
    labels.unshift({ week: 0, label: MONTHS[Number(start.slice(5, 7)) - 1] });
  }
  return labels;
}

/**
 * The line above the grid. Check-ins are every check-in in the weeks shown.
 * Perfect days had something due and all of it done. The share counts today
 * only for what's already done, so a day in progress doesn't pull it down.
 */
export function yearSummary(days: YearDay[], today: CalendarDate) {
  let checkins = 0;
  let perfectDays = 0;
  let done = 0;
  let due = 0;
  for (const day of days) {
    if (day.kind !== "share" && day.kind !== "pending") continue;
    checkins += day.done;
    if (day.kind === "share" && day.level === 4) perfectDays++;
    done += day.done;
    due += day.date === today ? day.done : day.due;
  }
  return { checkins, perfectDays, percent: due === 0 ? null : Math.round((done / due) * 100) };
}
