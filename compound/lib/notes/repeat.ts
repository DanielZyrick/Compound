import { addDays } from "@/lib/dates/calendar";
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

/** The day of the month a monthly to-do keeps (notes.repeat_day), so a 31st stays a 31st after February. */
export function repeatDayFor(repeat: NoteRepeat | null, dueOn: CalendarDate | null): number | null {
  return repeat === "monthly" && dueOn ? Number(dueOn.slice(8)) : null;
}

/** One step on: the next day, the same weekday next week, or `repeatDay` next month (the last day if it's shorter). */
function step(repeat: NoteRepeat, repeatDay: number | null, from: CalendarDate): CalendarDate {
  if (repeat === "daily") return addDays(from, 1);
  if (repeat === "weekly") return addDays(from, 7);
  return dueDateIn(repeatDay ?? Number(from.slice(8)), shiftMonth(monthOf(from), 1));
}

/**
 * When the copy made by ticking a repeating to-do off is due: one step on from
 * its due date (not from the day it was ticked, so rent paid early is still due
 * on the 1st), and then on until it's after today, so a to-do weeks behind
 * comes back once, next time, not as a pile of overdue copies.
 */
export function nextDue(
  rule: { repeat: NoteRepeat; repeatDay: number | null; dueOn: CalendarDate },
  today: CalendarDate,
): CalendarDate {
  let next = step(rule.repeat, rule.repeatDay, rule.dueOn);
  while (next <= today) next = step(rule.repeat, rule.repeatDay, next);
  return next;
}
