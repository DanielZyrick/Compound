import type { Month } from "@/lib/money/summary";
import type { YearReview } from "./year";

/**
 * "Share your year": what the image shows, worked out from the Year in review.
 * Only counts: no money, no names of habits, goals or people, so it's safe to
 * post anywhere. Drawn by app/api/review/year/image/route.tsx.
 */
export type ShareCard = {
  year: number;
  sentence: string;
  /** Up to three numbers, each with its word ("12" "lessons"); ones at 0 are left out. */
  stats: { value: string; label: string }[];
  /** One bar per month, January to December. */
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

export const SHARE_IMAGE = { width: 1080, height: 1350 } as const;

export function shareCard(review: YearReview, firstMonth: Month): ShareCard {
  return {
    year: review.year,
    sentence: review.sentence,
    stats: stats(review),
    months: review.months.map((m) => ({
      letter: monthName(m.month)[0],
      share: m.daysInMonth > 0 ? m.activeDays / m.daysInMonth : 0,
      state: m.month < firstMonth ? "before" : m.daysElapsed === 0 ? "future" : "counted",
    })),
    bestMonth: review.bestMonth
      ? `Best month: ${monthName(review.bestMonth.month)}, ${review.bestMonth.activeDays} ${review.bestMonth.activeDays === 1 ? "day" : "days"}`
      : null,
  };
}

/** Whether there's anything to share: at least one day showed up. */
export function canShareYear(review: YearReview): boolean {
  return review.activeDays > 0;
}

function stats({ totals }: YearReview): ShareCard["stats"] {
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

/** The image's file name: compound-2026.png. */
export function shareFileName(year: number): string {
  return `compound-${year}.png`;
}
