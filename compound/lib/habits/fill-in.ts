import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { restDaysLeft } from "./rest";

// Filling in a missed day: a habit can be checked off (or unchecked) for any
// of the last few days it was due. Pure, so the page and the server action
// share one rule.

/** How many days back can be filled in, not counting today. */
export const FILL_IN_DAYS = 7;

export type FillInHabit = { schedule: Weekday[]; createdOn: CalendarDate };

/**
 * One of the last days on the Habits page. rested: a rest day (lib/habits/rest.ts).
 * canRest: it can be made (or stay) a rest day: open, a set-days habit, and a
 * rest day left in that month. note: the note on that day's check-in, if any.
 */
export type PastDay = {
  date: CalendarDate;
  done: boolean;
  rested: boolean;
  open: boolean;
  canRest: boolean;
  note: string | null;
};

/** What a day can be set to: tapping cycles none → done → rest (when allowed) → none. */
export type DayState = "none" | "done" | "rest";

export function nextState(day: Pick<PastDay, "done" | "rested" | "canRest">): DayState {
  if (day.done) return day.canRest ? "rest" : "none";
  if (day.rested) return "none";
  return "done";
}

/**
 * True when `date` is one of the last FILL_IN_DAYS days before today, the
 * habit already existed, and it was scheduled that day. Today itself is
 * checked off on Today, not here.
 */
export function canFillIn(habit: FillInHabit, date: CalendarDate, today: CalendarDate): boolean {
  return (
    date < today &&
    date >= addDays(today, -FILL_IN_DAYS) &&
    date >= habit.createdOn &&
    habit.schedule.includes(weekdayOf(date))
  );
}

/**
 * True when a note can be written on `date`: today, or one of the last
 * FILL_IN_DAYS days. The note goes on that day's check-in, so the day must
 * also be done (the server checks that by finding the check-in).
 */
export function canNoteOn(date: CalendarDate, today: CalendarDate): boolean {
  return date <= today && date >= addDays(today, -FILL_IN_DAYS);
}

/**
 * The last FILL_IN_DAYS days before today, oldest first, with whether each was
 * done or rested (with its note) and what can be changed. `rests` must hold every rest day in
 * the months those days fall in, so the monthly limit is counted right.
 */
export function pastDays(
  habit: FillInHabit & {
    checkins: Set<CalendarDate>;
    rests?: Set<CalendarDate>;
    notes?: ReadonlyMap<CalendarDate, string>;
    weeklyTarget?: number | null;
  },
  today: CalendarDate,
): PastDay[] {
  const rests = [...(habit.rests ?? [])];
  return Array.from({ length: FILL_IN_DAYS }, (_, i) => {
    const date = addDays(today, i - FILL_IN_DAYS);
    const done = habit.checkins.has(date);
    const rested = !done && rests.includes(date);
    const open = canFillIn(habit, date, today);
    const canRest = open && !habit.weeklyTarget && (rested || restDaysLeft(rests, date) > 0);
    const note = done ? (habit.notes?.get(date) ?? null) : null;
    return { date, done, rested, open, canRest, note };
  });
}
