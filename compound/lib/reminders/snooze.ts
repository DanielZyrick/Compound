import type { CalendarDate } from "@/lib/db/types";
import type { ReminderInput, ReminderMessage } from "./due";

// The reminder's "Snooze to tomorrow" button: offered when to-dos are all that's
// left today, and it moves them to tomorrow (/api/reminders/snooze). Pure, so
// the hourly check, the Settings preview and the tests share it.

/** What the button needs: the day the reminder was for, so a tap after midnight snoozes nothing. */
export type SnoozeAction = { date: CalendarDate };

/** True when to-dos are due and no habit or follow-up is left: the reminder is about to-dos only. */
export function onlyToDosLeft({ habits, followUps, dueNotes }: ReminderInput): boolean {
  const habitsLeft = habits.some((h) => h.dueToday && !h.doneToday);
  return !habitsLeft && followUps.total === 0 && dueNotes.total > 0;
}

/** The button, or null when something other than to-dos is left (Mark done covers one habit). */
export function snoozeFor(input: ReminderInput, date: CalendarDate): SnoozeAction | null {
  return onlyToDosLeft(input) ? { date } : null;
}

/** The quiet notification after a snooze: "2 to-dos snoozed to tomorrow", with nothing else left. */
export function snoozedMessage(count: number): ReminderMessage {
  if (count === 0) return { title: "Nothing left to snooze", body: "Your to-dos are already done or moved." };
  return {
    title: `${count === 1 ? "1 to-do" : `${count} to-dos`} snoozed to tomorrow`,
    body: "Nothing else left today.",
  };
}
