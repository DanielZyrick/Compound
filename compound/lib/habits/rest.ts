import type { CalendarDate } from "@/lib/db/types";

// Rest days: a day a set-days habit was due but planned off (sick, travelling).
// It neither breaks nor adds to the streak (lib/habits/streaks.ts skips it),
// and isn't "left" for the day on Today or in reminders. Stored in
// habit_rest_days, apart from check-ins. Pure, so the rules are unit tested.

/** Rest days a habit can take in one calendar month. Few, so streaks stay honest. */
export const MAX_REST_DAYS_PER_MONTH = 2;

/** How many rest days the habit has left in the month of `date` ("YYYY-MM-DD"). */
export function restDaysLeft(rests: readonly CalendarDate[], date: CalendarDate): number {
  const month = date.slice(0, 7);
  const used = new Set(rests.filter((d) => d.startsWith(month))).size;
  return Math.max(0, MAX_REST_DAYS_PER_MONTH - used);
}

export type RestCheck = {
  /** "N times a week" habits have their own slack: no rest days. */
  weeklyTarget: number | null;
  /** A learning track's habit is ticked only by finishing its lesson. */
  fromLesson: boolean;
  /** Whether the habit was scheduled on that day. */
  due: boolean;
  /** Whether it was already done that day. */
  done: boolean;
  /** Whether that day is already a rest day. */
  resting: boolean;
  /** The habit's rest days so far (any month). */
  rests: readonly CalendarDate[];
  date: CalendarDate;
};

/**
 * Why a rest day can't be taken on `date`, in words for the user, or null when
 * it can. Taking one that's already taken is fine (nothing changes).
 */
export function restRefusal(check: RestCheck): string | null {
  if (check.weeklyTarget !== null) return "A times-a-week habit has no rest days: any days of the week count.";
  if (check.fromLesson) return "This habit is ticked by finishing its lesson, so it has no rest days.";
  if (!check.due) return "This habit isn't due that day.";
  if (check.done) return "It's already done that day. Untick it first.";
  if (check.resting) return null;
  if (restDaysLeft(check.rests, check.date) === 0) {
    return `No rest days left this month (${MAX_REST_DAYS_PER_MONTH} a month).`;
  }
  return null;
}
