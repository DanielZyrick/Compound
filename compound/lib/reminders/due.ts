import { todayIn } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";

// Reminders: once a day, at the hour the user picked (in their timezone), a
// notification if habits are left. Pure, so the hourly check (app/api/reminders)
// and its tests share it.

/**
 * How late a reminder may still go out. The hourly check can run late or skip
 * an hour (GitHub's scheduler is best effort), so a reminder for 8 PM is sent
 * by the first check from 8:00 to 10:59 PM, and never after that.
 */
export const REMINDER_WINDOW_HOURS = 3;

/** The hour (0-23) it is now in a timezone. */
export function localHour(timezone: string, now: Date): number {
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", hourCycle: "h23" }).format(now);
  return Number(hour);
}

/**
 * The user's local date to send today's reminder for, or null when none is due:
 * reminders off, already sent today, or outside the window after their hour.
 */
export function reminderDue(
  user: { timezone: string; reminderHour: number | null; remindedOn: CalendarDate | null },
  now: Date,
): CalendarDate | null {
  if (user.reminderHour === null) return null;
  const today = todayIn(user.timezone, now);
  if (user.remindedOn === today) return null;
  const hour = localHour(user.timezone, now);
  return hour >= user.reminderHour && hour < user.reminderHour + REMINDER_WINDOW_HOURS ? today : null;
}

export type ReminderMessage = { title: string; body: string };

/**
 * What the notification says, from Today's habits: the ones still due and not
 * done ("2 habits left today": "Read and Gym"). Null when nothing is left, so
 * nothing is sent.
 */
export function reminderMessage(habits: { name: string; dueToday: boolean; doneToday: boolean }[]): ReminderMessage | null {
  const left = habits.filter((h) => h.dueToday && !h.doneToday).map((h) => h.name);
  if (left.length === 0) return null;
  const title = left.length === 1 ? "1 habit left today" : `${left.length} habits left today`;
  return { title, body: listNames(left) };
}

/** "Read", "Read and Gym", "Read, Gym and Pray", "Read, Gym, Pray and 2 more". */
function listNames(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/** The hours offered in Settings: 5 AM to 11 PM. */
export const REMINDER_HOURS = Array.from({ length: 19 }, (_, i) => i + 5);

/** "8 PM", "12 PM", "5 AM". */
export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${suffix}`;
}
