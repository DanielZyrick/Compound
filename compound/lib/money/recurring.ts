import type { CalendarDate } from "@/lib/db/types";
import { monthOf, monthRange, type Month } from "./summary";

// Repeating expenses and income (rent, bills, subscriptions, salary). A rule
// says "every month on this day"; each month Money lists it, and the user adds
// it with one tap. Nothing is added on its own. Pure functions, no database.

/** How many repeating items one person can have going at once. */
export const MAX_RECURRING = 50;

/** The day a rule falls on in a month: day 29 to 31 is the last day in shorter months. */
export function dueDateIn(dayOfMonth: number, month: Month): CalendarDate {
  const last = Number(monthRange(month).end.slice(8));
  return `${month}-${String(Math.min(dayOfMonth, last)).padStart(2, "0")}`;
}

export type RecurringState = "added" | "due" | "upcoming";

/**
 * Where a rule stands in a month: already added, due (its day has come), or
 * coming up later. Null before the month it started in, which never shows it.
 */
export function recurringState(
  rule: { dayOfMonth: number; startsOn: CalendarDate },
  month: Month,
  today: CalendarDate,
  added: boolean,
): RecurringState | null {
  if (month < monthOf(rule.startsOn)) return null;
  if (added) return "added";
  return dueDateIn(rule.dayOfMonth, month) <= today ? "due" : "upcoming";
}

/** "1st", "2nd", "3rd", "11th", "22nd", "31st". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
}

/** "Every month on the 5th", or "…on the 31st (or the last day)" for days not every month has. */
export function describeSchedule(dayOfMonth: number): string {
  return `Every month on the ${ordinal(dayOfMonth)}${dayOfMonth > 28 ? " (or the last day)" : ""}`;
}

/** A repeating item in this month's list on Money. */
export type MonthItem<T> = T & { state: RecurringState; dueOn: CalendarDate };

const ORDER: Record<RecurringState, number> = { due: 0, upcoming: 1, added: 2 };

/**
 * This month's list: what's due to add first, then what's coming up, then
 * what's added, each by its day. Items that started after this month are left out.
 */
export function monthList<T extends { id: string; dayOfMonth: number; startsOn: CalendarDate }>(
  rules: T[],
  addedIds: ReadonlySet<string>,
  month: Month,
  today: CalendarDate,
): MonthItem<T>[] {
  return rules
    .flatMap((rule) => {
      const state = recurringState(rule, month, today, addedIds.has(rule.id));
      return state ? [{ ...rule, state, dueOn: dueDateIn(rule.dayOfMonth, month) }] : [];
    })
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.dueOn.localeCompare(b.dueOn));
}

/** The date an item is added on: its due date, or today when added early. */
export function addedOn(dueOn: CalendarDate, today: CalendarDate): CalendarDate {
  return dueOn <= today ? dueOn : today;
}

/** How many due items Today's card lists before "See all". */
export const TODAY_CARD_LIMIT = 3;

/**
 * Today's "Money to add" card: what's due (most overdue first, up to the
 * limit), then what was added today, shown as done until tomorrow. Null
 * when there's neither, so the card stays hidden.
 */
export function todayMoneyCard<T extends { id: string; state: RecurringState }>(
  list: T[],
  addedToday: ReadonlySet<string>,
): { items: T[]; due: number } | null {
  const due = list.filter((i) => i.state === "due");
  const done = list.filter((i) => i.state === "added" && addedToday.has(i.id));
  if (due.length === 0 && done.length === 0) return null;
  return { items: [...due.slice(0, TODAY_CARD_LIMIT), ...done], due: due.length };
}
