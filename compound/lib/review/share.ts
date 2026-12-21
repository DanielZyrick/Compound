import { weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import { formatMonth, type Month } from "@/lib/money/summary";
import type { MonthReview } from "./month";
import type { Totals } from "./week";
import type { YearReview } from "./year";

/**
 * "Share your year" and "Share your month": what the image shows, worked out
 * from the review. Only counts and dates: no money, no names of habits, goals
 * or people, so it's safe to post anywhere. Drawn by lib/review/share-image.tsx.
 */
export type ShareCard = {
  /** "2026" or "December 2026". */
  title: string;
  sentence: string;
  /** Up to three numbers, each with its word ("12" "lessons"); ones at 0 are left out. */
  stats: { value: string; label: string }[];
  chart: ShareMonths | ShareCalendar;
};

/** The year: one bar per month, January to December. */
export type ShareMonths = {
  kind: "months";
  months: ShareMonth[];
  /** "Best month: November, 29 days", or null until two months have any. */
  bestMonth: string | null;
};

export type ShareMonth = {
  /** "J" for January. */
  letter: string;
  /** Of the month's days, the share showed up (0..1). */
  share: number;
  /** before: the user hadn't started; future: still to come; counted: drawn as a bar. */
  state: "before" | "counted" | "future";
};

/** The month: a Monday-first calendar, a row per week, null where the month hasn't started or has ended. */
export type ShareCalendar = {
  kind: "calendar";
  weeks: (ShareDay | null)[][];
};

export type ShareDay = {
  /** The day of the month, 1 to 31. */
  day: number;
  /** As the page's calendar marks it: showed up, nothing logged, today (nothing yet), still to come, before you started. */
  state: "active" | "none" | "today" | "future" | "before";
};

export const SHARE_IMAGE = { width: 1080, height: 1350 } as const;

export function yearShareCard(review: YearReview, firstMonth: Month): ShareCard {
  return {
    title: String(review.year),
    sentence: review.sentence,
    stats: stats(review.totals),
    chart: {
      kind: "months",
      months: review.months.map((m) => ({
        letter: monthName(m.month)[0],
        share: m.daysInMonth > 0 ? m.activeDays / m.daysInMonth : 0,
        state: m.month < firstMonth ? "before" : m.daysElapsed === 0 ? "future" : "counted",
      })),
      bestMonth: review.bestMonth
        ? `Best month: ${monthName(review.bestMonth.month)}, ${review.bestMonth.activeDays} ${review.bestMonth.activeDays === 1 ? "day" : "days"}`
        : null,
    },
  };
}

export function monthShareCard(review: MonthReview, today: CalendarDate): ShareCard {
  const days: ShareDay[] = review.days.map((d) => ({
    day: Number(d.date.slice(8)),
    // The same order as the page's calendar (app/(app)/review/month/month-summary.tsx).
    state: d.active ? "active" : d.date === today ? "today" : d.future ? "future" : d.before ? "before" : "none",
  }));
  const cells: (ShareDay | null)[] = [...Array<null>(mondayColumn(review.days[0].date)).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  return { title: formatMonth(review.month), sentence: review.sentence, stats: stats(review.totals), chart: { kind: "calendar", weeks } };
}

/** Whether there's anything to share: at least one day showed up. */
export function canShare(review: { activeDays: number }): boolean {
  return review.activeDays > 0;
}

/** The image's file name: compound-2026.png, compound-2026-12.png. */
export function shareFileName(period: string): string {
  return `compound-${period}.png`;
}

function stats(totals: Totals): ShareCard["stats"] {
  const list: ShareCard["stats"] = [];
  if (totals.checkinsDone > 0) {
    // "115 of 127" reads as a count of check-ins either way, so the word stays plural.
    const value = totals.checkinsDue > 0 ? `${totals.checkinsDone} of ${totals.checkinsDue}` : String(totals.checkinsDone);
    list.push({ value, label: totals.checkinsDue > 0 || totals.checkinsDone !== 1 ? "habit check-ins" : "habit check-in" });
  }
  const learned = totals.lessons + totals.readings;
  if (learned > 0) {
    const label =
      totals.readings === 0 ? word(learned, "lesson") : totals.lessons === 0 ? word(learned, "reading") : "lessons and readings";
    list.push({ value: String(learned), label });
  }
  if (totals.steps > 0) list.push({ value: String(totals.steps), label: word(totals.steps, "goal step") });
  return list;
}

/** The word for a count: "lesson" for 1, "lessons" otherwise. */
function word(count: number, one: string): string {
  return count === 1 ? one : `${one}s`;
}

/** "March", from "2026-03". */
function monthName(month: Month): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
}

/** 0 for a Monday ... 6 for a Sunday. */
function mondayColumn(date: CalendarDate): number {
  return (weekdayOf(date) + 6) % 7;
}
