import { daysBetween, todayIn, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import type { Month } from "@/lib/money/summary";
import { notesHref } from "@/lib/notes/filter";
import { MAX_PAUSE_DAYS } from "@/lib/validation/limits";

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
 * reminders off, paused today, already sent today, or outside the window after their hour.
 */
export function reminderDue(
  user: { timezone: string; reminderHour: number | null; remindedOn: CalendarDate | null; resumeOn: CalendarDate | null },
  now: Date,
): CalendarDate | null {
  if (user.reminderHour === null) return null;
  const today = todayIn(user.timezone, now);
  if (user.remindedOn === today || isPaused(user.resumeOn, today)) return null;
  const hour = localHour(user.timezone, now);
  return hour >= user.reminderHour && hour < user.reminderHour + REMINDER_WINDOW_HOURS ? today : null;
}

/**
 * Whether reminders are paused on a day: `resumeOn` is the day they start again
 * (users.reminders_resume_on), so the days before it are paused and it isn't.
 * A date that has passed is simply over: nothing clears it.
 */
export function isPaused(resumeOn: CalendarDate | null, today: CalendarDate): boolean {
  return resumeOn !== null && today < resumeOn;
}

/** Why reminders can't be paused until `resumeOn` (the user's dates), or null if they can. */
export function pauseRefusal(resumeOn: CalendarDate, today: CalendarDate): string | null {
  if (resumeOn <= today) return "Choose a day after today.";
  if (daysBetween(today, resumeOn) > MAX_PAUSE_DAYS) return `Reminders can be paused for up to ${MAX_PAUSE_DAYS} days.`;
  return null;
}

export type ReminderMessage = { title: string; body: string };

/** Up to 3 names (the first ones, as Today lists them) and how many there are in all. */
export type NamedCount = { names: string[]; total: number };

export type ReminderInput = {
  /** Today's habits (lib/habits/queries.ts getTodayHabits). */
  habits: { name: string; dueToday: boolean; doneToday: boolean }[];
  /** Contacts to follow up with today or earlier. */
  followUps: NamedCount;
  /** Open to-dos due today or overdue, by title. */
  dueNotes: NamedCount;
};

/**
 * What the notification says: habits still due and not done, follow-ups due,
 * and to-dos due. The title counts them ("2 habits left and 1 follow-up
 * today"), the body names them ("Read and Gym · Follow up with Ana"). Null when
 * nothing is left, so nothing is sent.
 */
export function reminderMessage({ habits, followUps, dueNotes }: ReminderInput): ReminderMessage | null {
  const left = habits.filter((h) => h.dueToday && !h.doneToday).map((h) => h.name);
  const counts: string[] = [];
  const details: string[] = [];
  if (left.length > 0) {
    counts.push(left.length === 1 ? "1 habit left" : `${left.length} habits left`);
    details.push(listNames(left.slice(0, 3), left.length));
  }
  if (followUps.total > 0) {
    counts.push(followUps.total === 1 ? "1 follow-up" : `${followUps.total} follow-ups`);
    details.push(`Follow up with ${listNames(followUps.names, followUps.total)}`);
  }
  if (dueNotes.total > 0) {
    counts.push(dueNotes.total === 1 ? "1 to-do due" : `${dueNotes.total} to-dos due`);
    details.push(`To-do: ${listNames(dueNotes.names, dueNotes.total)}`);
  }
  if (counts.length === 0) return null;
  return { title: `${joinAnd(counts)} today`, body: details.join(" · ") };
}

/**
 * Where tapping an ordinary day's reminder goes: when to-dos are all that's
 * left, the Notes page's Due view, which lists exactly those; otherwise Today,
 * which has habits and follow-ups too.
 */
export function reminderUrl({ habits, followUps, dueNotes }: ReminderInput): string {
  const habitsLeft = habits.some((h) => h.dueToday && !h.doneToday);
  return !habitsLeft && followUps.total === 0 && dueNotes.total > 0 ? notesHref("due") : "/today";
}

/** Sundays get a look at the week instead of the usual reminder (still one notification that day). */
export function isWeekDay(today: CalendarDate): boolean {
  return weekdayOf(today) === 0;
}

/**
 * Sunday's notification: the week's sentence from Week in review (written by
 * code, lib/review/week.ts), plus what's still left today, if anything. It's
 * sent even when nothing is left; tapping it opens the week.
 */
export function weekMessage(sentence: string, left: ReminderMessage | null): ReminderMessage & { url: string } {
  return { title: "Your week so far", body: `${sentence}${stillToday(left)}`, url: "/review" };
}

/**
 * On the 1st: last month, looking back (Month in review's sentence), with what's
 * still left today. Sent even when nothing is left; tapping it opens that month.
 */
export function monthMessage(month: Month, sentence: string, left: ReminderMessage | null): ReminderMessage & { url: string } {
  const name = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  return { title: `${name}, looking back`, body: `${sentence}${stillToday(left)}`, url: `/review/month?month=${month}` };
}

/**
 * On January 1: last year, looking back (Year in review's sentence), with
 * what's still left today. Sent even when nothing is left; tapping it opens that year.
 */
export function yearMessage(year: number, sentence: string, left: ReminderMessage | null): ReminderMessage & { url: string } {
  return { title: `${year}, looking back`, body: `${sentence}${stillToday(left)}`, url: `/review/year?year=${year}` };
}

function stillToday(left: ReminderMessage | null): string {
  return left ? ` Still today: ${left.title.replace(/ today$/, "")}.` : "";
}

/**
 * The notification's "Mark done" button (public/sw.js → /api/reminders/done).
 * `then` is what the notification says once it's ticked, and where tapping it
 * goes (`reminderUrl`), or null if nothing else is left.
 */
export type MarkDone = { habitId: string; name: string; date: CalendarDate; then: (ReminderMessage & { url: string }) | null };

/**
 * "Mark done" is offered only when exactly one habit is left and it can be
 * ticked by hand: with two, a button wouldn't say which, and a learning track's
 * habit is ticked only by finishing its lesson.
 */
export function markDoneFor(
  input: Omit<ReminderInput, "habits"> & { habits: (ReminderInput["habits"][number] & { id: string; trackId: string | null })[] },
  date: CalendarDate,
): MarkDone | null {
  const left = input.habits.filter((h) => h.dueToday && !h.doneToday);
  if (left.length !== 1 || left[0].trackId !== null) return null;
  const habit = left[0];
  const after = { ...input, habits: input.habits.map((h) => (h === habit ? { ...h, doneToday: true } : h)) };
  const then = reminderMessage(after);
  return { habitId: habit.id, name: habit.name, date, then: then && { ...then, url: reminderUrl(after) } };
}

/** "a", "a and b", "a, b and c". */
function joinAnd(parts: string[]): string {
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "Read", "Read and Gym", "Read, Gym and Pray", "Read, Gym, Pray and 2 more" (from up to 3 names and the total). */
function listNames(names: string[], total: number): string {
  const shown = names.slice(0, 3);
  return total > shown.length ? `${shown.join(", ")} and ${total - shown.length} more` : joinAnd(shown);
}

/**
 * Settings' "Last reminder" line, from reminded_on (the day the hourly check last
 * sent one; Send a test never sets it): "today", "yesterday", or the day,
 * "Tue, Dec 22" (with the year when it isn't this year's). A way to see the
 * scheduler still calls without opening its dashboard.
 */
export function lastReminderLine(remindedOn: CalendarDate | null, today: CalendarDate): string {
  if (remindedOn === null) return "No reminder sent yet.";
  const days = daysBetween(remindedOn, today);
  if (days === 0) return "Last reminder: today.";
  if (days === 1) return "Last reminder: yesterday.";
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(remindedOn.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(`${remindedOn}T00:00:00Z`));
  return `Last reminder: ${day}.`;
}

/** The hours offered in Settings: 5 AM to 11 PM. */
export const REMINDER_HOURS = Array.from({ length: 19 }, (_, i) => i + 5);

/** "8 PM", "12 PM", "5 AM". */
export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${suffix}`;
}

/** What "Send a test" sends when nothing would be sent today. */
export const TEST_REMINDER = {
  title: "Reminders are on",
  body: "This is how Compound will remind you when habits are left.",
  url: "/settings",
};

/**
 * "Send a test" (Settings): today's reminder (`todaysReminder`), so what arrives
 * is what the preview shows, Mark done included; when nothing would be sent
 * today, the fixed test message. `notice` is what Settings says once it's sent.
 */
export function testReminder<M extends ReminderMessage & { url: string }>(
  today: M | null,
): { message: M | typeof TEST_REMINDER; notice: string } {
  if (!today) {
    return { message: TEST_REMINDER, notice: "Nothing's left today, so a test was sent. It should appear in a few seconds." };
  }
  return { message: today, notice: `Sent today's reminder, “${today.title}”. It should appear in a few seconds.` };
}
