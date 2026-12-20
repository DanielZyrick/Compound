import { addDays } from "@/lib/dates/calendar";
import type { CalendarDate, TrackType } from "@/lib/db/types";
import { monthRange, type Month } from "@/lib/money/summary";
import { goalsBetween, moneyPeriod, weeksMet, type MoneyPeriod, type MonthGoal, type ReviewGoal, type ReviewIncome } from "./month";
import { habitCounts, periodSentence, reviewPeriod, type NoComparison, type ReviewRows, type Totals } from "./week";

// Year in review: one calendar year across the whole app, compared with the
// year before (the same days of it while this year is going). Built on the
// week's reviewPeriod like the month, but summed up: a year has too much to
// list item by item. Pure and unit tested; lib/review/queries.ts loads the rows.

export type YearInput = ReviewRows & { year: number; goals?: ReviewGoal[]; income?: ReviewIncome[] };

export type YearMonth = {
  month: Month;
  /** Days the user did something. */
  activeDays: number;
  /** Days of the month that have started: 0 for a month still to come. */
  daysElapsed: number;
  /** Of those, the days on or after the user's first day: what "X of Y days" counts. */
  daysCounted: number;
  daysInMonth: number;
};

export type YearHabit = {
  id: string;
  name: string;
  weeklyTarget: number | null;
  /** Check-ins this year, and the due days they count against (set days; a weekly target's are its check-ins). */
  done: number;
  due: number;
  /** A weekly target's whole weeks that ended this year, and how many met it. Null for set days. */
  weeks: { met: number; of: number } | null;
  archived: boolean;
};

/** What got done, counted: steps per goal and lessons per track, most first. */
export type YearDone = {
  goals: { goalId: string; title: string; count: number }[];
  tracks: { trackId: string; title: string; type: TrackType; count: number }[];
  todos: number;
  /** Touchpoints logged, and how many different people they were with. */
  touchpoints: number;
  people: number;
  fixes: number;
  learned: number;
};

export type YearCategory = { categoryId: string; name: string; cents: number; /** Of all spending this year (0..1). */ share: number };

/** How many categories the year names; the rest are counted. */
export const YEAR_TOP_CATEGORIES = 5;

export type YearReview = {
  year: number;
  isCurrentYear: boolean;
  /** Days of the year that have started: all of them for a past year. */
  daysElapsed: number;
  /** Of those, the days on or after the user's first day. */
  daysCounted: number;
  daysInYear: number;
  /** The last day of last year the totals are compared up to. */
  previousEnd: CalendarDate;
  activeDays: number;
  totals: Totals;
  previous: Totals;
  /** Why there's nothing to compare with last year, or null (see the week's). */
  noComparison: NoComparison;
  months: YearMonth[];
  /** The month with the most days showed up (the earlier on a tie), once two months have any. */
  bestMonth: YearMonth | null;
  habits: YearHabit[];
  goals: MonthGoal[];
  done: YearDone;
  money: { current: MoneyPeriod; previous: MoneyPeriod };
  /** The biggest spending categories, and how many more there were. */
  categories: YearCategory[];
  otherCategories: number;
  sentence: string;
};

export function reviewYear(input: YearInput): YearReview {
  const { year, today } = input;
  const start = `${year}-01-01`;
  const last = `${year}-12-31`;
  const previousFrom = `${year - 1}-01-01`;
  const isCurrentYear = today.slice(0, 4) === String(year);
  const daysInYear = isLeapYear(year) ? 366 : 365;

  // Days of the year up to today: all of them once it's over.
  const elapsedDays = (() => {
    let n = 0;
    for (let date = start; date <= last && date <= today; date = addDays(date, 1)) n += 1;
    return n;
  })();
  const end = addDays(start, Math.max(elapsedDays, 1) - 1);
  // A finished year against the whole year before; one still going against the same days of it.
  const previousEnd = elapsedDays >= daysInYear ? `${year - 1}-12-31` : sameDayLastYear(end);

  const period = reviewPeriod(input, { from: start, to: last, end, previousFrom, previousEnd });

  const months: YearMonth[] = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    const { start: from, end: to } = monthRange(month);
    const days = period.days.filter((d) => d.date >= from && d.date <= to);
    return {
      month,
      activeDays: days.filter((d) => d.active).length,
      daysElapsed: days.filter((d) => !d.future).length,
      daysCounted: days.filter((d) => !d.future && !d.before).length,
      daysInMonth: days.length,
    };
  });
  const withActivity = months.filter((m) => m.activeDays > 0);
  const bestMonth = withActivity.length >= 2 ? withActivity.reduce((best, m) => (m.activeDays > best.activeDays ? m : best)) : null;

  const habits: YearHabit[] = period.habits.map((h) => {
    const weekly = h.weeklyTarget ?? null;
    return {
      id: h.id,
      name: h.name,
      weeklyTarget: weekly,
      ...habitCounts(h, start, last, today),
      weeks: weekly ? weeksMet(h, weekly, start, last, today) : null,
      archived: h.archivedOn !== null,
    };
  });

  const spentAll = period.categories.reduce((sum, c) => sum + c.cents, 0);
  const categories = period.categories
    .slice(0, YEAR_TOP_CATEGORIES)
    .map((c) => ({ ...c, share: spentAll > 0 ? c.cents / spentAll : 0 }));

  const income = input.income ?? [];
  const review = {
    year,
    isCurrentYear,
    daysElapsed: elapsedDays,
    daysCounted: period.daysCounted,
    daysInYear,
    previousEnd,
    activeDays: period.activeDays,
    totals: period.totals,
    previous: period.previous,
    noComparison: period.noComparison,
    months,
    bestMonth,
    habits,
    goals: goalsBetween(input.goals ?? [], start, last, isCurrentYear),
    done: countDone(period.done),
    money: {
      current: moneyPeriod(input.expenses, income, start, end),
      previous: moneyPeriod(input.expenses, income, previousFrom, previousEnd),
    },
    categories,
    otherCategories: Math.max(period.categories.length - YEAR_TOP_CATEGORIES, 0),
  };
  const sentence = periodSentence({ ...review, unit: "year", isCurrent: isCurrentYear, length: daysInYear });
  return { ...review, sentence };
}

/** The period's done lists, counted and grouped. */
function countDone(done: ReturnType<typeof reviewPeriod>["done"]): YearDone {
  const goals = new Map<string, YearDone["goals"][number]>();
  for (const s of done.steps) {
    const entry = goals.get(s.goalId) ?? { goalId: s.goalId, title: s.goalTitle, count: 0 };
    entry.count += 1;
    goals.set(s.goalId, entry);
  }
  const tracks = new Map<string, YearDone["tracks"][number]>();
  for (const l of done.lessons) {
    const entry = tracks.get(l.trackId) ?? { trackId: l.trackId, title: l.trackTitle, type: l.trackType, count: 0 };
    entry.count += 1;
    tracks.set(l.trackId, entry);
  }
  const mostFirst = <T extends { count: number; title: string }>(a: T, b: T) => b.count - a.count || a.title.localeCompare(b.title);
  return {
    goals: [...goals.values()].sort(mostFirst),
    tracks: [...tracks.values()].sort(mostFirst),
    todos: done.todos.length,
    touchpoints: done.touchpoints.length,
    people: new Set(done.touchpoints.map((t) => t.contactId)).size,
    fixes: done.fixes.length,
    learned: done.learned.length,
  };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The same day of the year before, or February 28 for a February 29. */
export function sameDayLastYear(date: CalendarDate): CalendarDate {
  const year = Number(date.slice(0, 4)) - 1;
  const monthDay = date.slice(5) === "02-29" ? "02-28" : date.slice(5);
  return `${year}-${monthDay}`;
}

/** The year of the user's first day: the earliest year there is to review. */
export function firstYear(today: CalendarDate, firstDay: CalendarDate): number {
  return Number((firstDay < today ? firstDay : today).slice(0, 4));
}

/** The first days of January, when Year in review opens on the year just gone. */
export const LOOK_BACK_DAYS = 7;

/**
 * Which year a ?year= value opens, kept between the user's first year and this
 * one. With no value it opens this year, except in the first week of January,
 * when the new year has barely started and last year is the one worth looking back on.
 */
export function reviewYearFor(param: unknown, today: CalendarDate, firstDay: CalendarDate): number {
  const current = Number(today.slice(0, 4));
  const earliest = firstYear(today, firstDay);
  const valid = typeof param === "string" && /^\d{4}$/.test(param);
  const lookingBack = today.slice(5, 7) === "01" && Number(today.slice(8)) <= LOOK_BACK_DAYS;
  const wanted = valid ? Number(param) : lookingBack ? current - 1 : current;
  return Math.min(Math.max(wanted, earliest), current);
}

/**
 * The Year in review card on Today: in the first week of January (the days the
 * page opens on last year) it looks back on the year just gone. It takes the
 * month card's place on the 1st, and the week card's on a Sunday or Monday.
 */
export function yearCardFor(today: CalendarDate): { year: number; title: string } | null {
  if (today.slice(5, 7) !== "01" || Number(today.slice(8)) > LOOK_BACK_DAYS) return null;
  const year = Number(today.slice(0, 4)) - 1;
  return { year, title: `${year}, looking back` };
}
