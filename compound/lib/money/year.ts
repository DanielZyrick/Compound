import type { CalendarDate, MoneyKind } from "@/lib/db/types";
import { monthOf, type Month } from "./summary";

// The year view on Money (/money/year): twelve months side by side, the
// year's totals and where the money went. Pure functions over rows already
// summed by month, kind and category (getYear in queries.ts); integer cents.

/** One month's total for one kind and category. */
export type YearRow = {
  month: Month;
  kind: MoneyKind;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  cents: number;
};

export type YearMonth = { month: Month; spent: number; income: number; left: number; future: boolean };

export type TopCategory = { categoryId: string; name: string; icon: string; cents: number; share: number };

/** Categories listed by name in "Where the money went"; the rest are added up as "Everything else". */
export const TOP_CATEGORIES = 5;

export type YearSummary = {
  months: YearMonth[];
  spent: number;
  income: number;
  left: number;
  /** Months gone by (the current one included): 12 for a past year. */
  monthsSoFar: number;
  /** Average spent per month so far, rounded to the cent. */
  averageSpent: number;
  top: TopCategory[];
  /** Spending outside the top categories. */
  otherCents: number;
  /** The month with the most spending, or null when nothing was spent. */
  biggest: { month: Month; spent: number } | null;
  /** The largest spent or income of any month, for scaling the bars. */
  scale: number;
};

/** The year's summary as of `today` (in the user's timezone). */
export function yearSummary(rows: YearRow[], year: number, today: CalendarDate): YearSummary {
  const thisMonth = monthOf(today);
  const months: YearMonth[] = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, spent: 0, income: 0, left: 0, future: month > thisMonth };
  });
  const byMonth = new Map(months.map((m) => [m.month, m]));
  const byCategory = new Map<string, TopCategory>();

  for (const row of rows) {
    const month = byMonth.get(row.month);
    if (!month) continue; // outside the year
    if (row.kind === "income") {
      month.income += row.cents;
    } else {
      month.spent += row.cents;
      const category = byCategory.get(row.categoryId);
      if (category) category.cents += row.cents;
      else byCategory.set(row.categoryId, { categoryId: row.categoryId, name: row.categoryName, icon: row.categoryIcon, cents: row.cents, share: 0 });
    }
  }
  for (const m of months) m.left = m.income - m.spent;

  const spent = months.reduce((sum, m) => sum + m.spent, 0);
  const income = months.reduce((sum, m) => sum + m.income, 0);
  const monthsSoFar = Math.max(1, months.filter((m) => !m.future).length);

  const ranked = [...byCategory.values()]
    .map((c) => ({ ...c, share: spent > 0 ? c.cents / spent : 0 }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const top = ranked.slice(0, TOP_CATEGORIES);

  const biggest = months.reduce<YearMonth | null>((best, m) => (m.spent > (best?.spent ?? 0) ? m : best), null);

  return {
    months,
    spent,
    income,
    left: income - spent,
    monthsSoFar,
    averageSpent: Math.round(spent / monthsSoFar),
    top,
    otherCents: spent - top.reduce((sum, c) => sum + c.cents, 0),
    biggest: biggest ? { month: biggest.month, spent: biggest.spent } : null,
    scale: Math.max(0, ...months.map((m) => Math.max(m.spent, m.income))),
  };
}

/**
 * The year asked for in ?year=, kept between the year of the first
 * transaction and this year; anything else is this year.
 */
export function pickYear(asked: unknown, firstYear: number, thisYear: number): number {
  if (typeof asked !== "string" || !/^\d{4}$/.test(asked)) return thisYear;
  const year = Number(asked);
  return year >= Math.min(firstYear, thisYear) && year <= thisYear ? year : thisYear;
}

export type Change = { now: number; then: number; diff: number };

export type YearComparison = {
  /** "2025" for a whole year, "Jan–Nov 2025" for part of one. */
  label: string;
  /** How many months, from January, are compared. */
  months: number;
  spent: Change;
  income: Change;
  left: Change;
};

/**
 * This year against the year before, over whole months only: all twelve for a
 * past year, January to last month for this one (the current month is still
 * going, so it would always look like less). Null when there's nothing to
 * compare: it's January, or the year before has nothing in those months.
 */
export function yearComparison(current: YearSummary, previous: YearSummary | null, today: CalendarDate): YearComparison | null {
  if (!previous) return null;
  const thisMonth = monthOf(today);
  const months = current.months.filter((m) => m.month < thisMonth).length;
  if (months === 0) return null;

  const sum = (summary: YearSummary, key: "spent" | "income") =>
    summary.months.slice(0, months).reduce((total, m) => total + m[key], 0);
  const change = (now: number, then: number): Change => ({ now, then, diff: now - then });
  const spent = change(sum(current, "spent"), sum(previous, "spent"));
  const income = change(sum(current, "income"), sum(previous, "income"));
  if (spent.then === 0 && income.then === 0) return null;

  const year = previous.months[0].month.slice(0, 4);
  const short = (i: number) => SHORT_MONTHS[i];
  return {
    label: months === 12 ? year : months === 1 ? `Jan ${year}` : `Jan–${short(months - 1)} ${year}`,
    months,
    spent,
    income,
    left: change(income.now - spent.now, income.then - spent.then),
  };
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
