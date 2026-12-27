import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import { dueDateIn } from "@/lib/money/recurring";
import { monthOf, shiftMonth } from "@/lib/money/summary";

// Repeating to-dos ("Pay rent" every month, "Water the plants" every week).
// Ticking one off marks it done and adds a fresh copy with the next due date
// (app/(app)/notes/actions.ts setNoteDone). Pure, so it's easy to test.

export const NOTE_REPEATS = ["daily", "weekly", "monthly"] as const;
export type NoteRepeat = (typeof NOTE_REPEATS)[number];

/** What the sticky note and the Repeat choice say. */
export const REPEAT_LABELS: Record<NoteRepeat, string> = {
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

/** Monday 1 ... Sunday 7 (ISO), the way notes.repeat_day stores a weekly to-do's day. */
function isoWeekday(date: CalendarDate): number {
  return weekdayOf(date) || 7;
}

/**
 * The day a repeating to-do keeps (notes.repeat_day), taken from its due date:
 * the weekday for weekly (1-7, Monday first), the day of the month for monthly
 * (so a 31st stays a 31st after February), none for daily. Saving a new due
 * date in the editor moves it; snoozing doesn't, so the next copy keeps the day.
 */
export function repeatDayFor(repeat: NoteRepeat | null, dueOn: CalendarDate | null): number | null {
  if (!dueOn) return null;
  if (repeat === "weekly") return isoWeekday(dueOn);
  if (repeat === "monthly") return Number(dueOn.slice(8));
  return null;
}

/** The first day after `from` the rule falls on: the next day, the next of its weekday, or its day of the month. */
function nextAfter(repeat: NoteRepeat, repeatDay: number | null, from: CalendarDate): CalendarDate {
  if (repeat === "daily") return addDays(from, 1);
  if (repeat === "weekly") {
    const day = repeatDay ?? isoWeekday(from);
    return addDays(from, (day - isoWeekday(from) + 7) % 7 || 7);
  }
  const day = repeatDay ?? Number(from.slice(8));
  const thisMonth = dueDateIn(day, monthOf(from)); // the last day if the month is shorter
  return thisMonth > from ? thisMonth : dueDateIn(day, shiftMonth(monthOf(from), 1));
}

/**
 * When the copy made by ticking a repeating to-do off is due: the first day
 * its rule falls on after its due date (not after the day it was ticked, so
 * rent paid early is still due on the 1st), and then on until it's after
 * today, so a to-do weeks behind comes back once, next time, not as a pile of
 * overdue copies. A snoozed one (due later than its day) still comes back on
 * its day: Saturday's chore snoozed to Sunday is next due the Saturday after.
 */
export function nextDue(
  rule: { repeat: NoteRepeat; repeatDay: number | null; dueOn: CalendarDate },
  today: CalendarDate,
): CalendarDate {
  let next = nextAfter(rule.repeat, rule.repeatDay, rule.dueOn);
  while (next <= today) next = nextAfter(rule.repeat, rule.repeatDay, next);
  return next;
}

/** Snooze choices on a due to-do: how many days from today it moves to. */
export const SNOOZE_DAYS = { tomorrow: 1, week: 7 } as const;
export type SnoozeUntil = keyof typeof SNOOZE_DAYS;
