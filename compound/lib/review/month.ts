import { addDays } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import type { GoalStatusLevel } from "@/lib/goals/schedule";
import { weekStart } from "@/lib/habits/week";
import { budgetStatus, monthElapsed, type BudgetStatus } from "@/lib/money/budget";
import { monthOf, monthRange, shiftMonth, type Month } from "@/lib/money/summary";
import {
  habitCounts,
  habitDayStatus,
  habitNotes,
  periodSentence,
  reviewPeriod,
  type HabitDayStatus,
  type PeriodReview,
  type ReviewHabit,
  type ReviewRows,
} from "./week";

// Month in review: one calendar month across the whole app, compared with the
// month before (the same days of it while this month is going). Built on the
// week's reviewPeriod, so both count the same things the same way. Pure and
// unit tested; lib/review/queries.ts loads the rows.

/** A category's monthly budget (money_categories.monthly_budget_cents). */
export type ReviewBudget = { categoryId: string; name: string; budgetCents: number };

/**
 * A goal as the month needs it: its milestones' weights and step dates, and
 * where it stands today (the goal page's schedule status).
 */
export type ReviewGoal = {
  id: string;
  title: string;
  startDate: CalendarDate;
  status: GoalStatusLevel;
  milestones: { title: string; weight: number; steps: { doneOn: CalendarDate | null }[] }[];
};

export type MonthGoal = {
  id: string;
  title: string;
  /** Progress by effort (0..1) when the month began, and at its end (or today). */
  progressStart: number;
  progressEnd: number;
  /** Steps done this month. */
  stepsDone: number;
  /** Milestones whose last step was done this month. */
  milestonesFinished: string[];
  /** The day its last step was done, when that was this month. */
  finishedOn: CalendarDate | null;
  /** Where it stands today: this month only, and not once finished. */
  status: Exclude<GoalStatusLevel, "completed"> | null;
};

/** An income transaction, by the day it came in. */
export type ReviewIncome = { occurredOn: CalendarDate; amountCents: number };

/** Money in, money out and what was left, for a stretch of days. All in whole cents. */
export type MoneyPeriod = {
  earnedCents: number;
  spentCents: number;
  /** Earned minus spent: below zero when more went out than came in. */
  savedCents: number;
  /** Saved as a share of what was earned (0.28 = 28%), or null with nothing earned. */
  savedShare: number | null;
};

export type MonthInput = ReviewRows & { month: Month; budgets: ReviewBudget[]; goals?: ReviewGoal[]; income?: ReviewIncome[] };

export type MonthHabit = {
  id: string;
  name: string;
  weeklyTarget: number | null;
  days: { date: CalendarDate; status: HabitDayStatus }[];
  /** Check-ins this month, and the due days they count against (set days; a weekly target's are its check-ins). */
  done: number;
  due: number;
  /** A weekly target's whole weeks (Monday to Sunday) that ended this month, and how many met it. Null for set days. */
  weeks: { met: number; of: number } | null;
  notes: { date: CalendarDate; text: string }[];
};

export type MonthCategory = { categoryId: string; name: string; cents: number; budget: BudgetStatus | null };

export type MonthReview = Omit<PeriodReview, "habits" | "categories"> & {
  month: Month;
  isCurrentMonth: boolean;
  /** Days of the month that have started: all of them for a past month. */
  daysElapsed: number;
  daysInMonth: number;
  /** The last day of last month the totals are compared up to. */
  previousEnd: CalendarDate;
  habits: MonthHabit[];
  goals: MonthGoal[];
  /** This month (up to today while it's going) and the same stretch of last month, as the tiles compare them. */
  money: { current: MoneyPeriod; previous: MoneyPeriod };
  /** Spending by category, biggest first, with each budget; budgeted categories with nothing spent too. */
  categories: MonthCategory[];
  sentence: string;
};

export function reviewMonth(input: MonthInput): MonthReview {
  const { month, today } = input;
  const { start, end: last } = monthRange(month);
  const daysInMonth = Number(last.slice(8));
  const isCurrentMonth = monthOf(today) === month;
  const daysElapsed = today > last ? daysInMonth : today < start ? 0 : Number(today.slice(8));
  const end = addDays(start, Math.max(daysElapsed, 1) - 1);
  // A finished month against the whole month before; one still going against the same days of it.
  const previousEnd = daysElapsed >= daysInMonth ? addDays(start, -1) : sameDayLastMonth(end);

  const period = reviewPeriod(input, { from: start, to: last, end, previousFrom: `${shiftMonth(month, -1)}-01`, previousEnd });

  const habits = period.habits.map((h) => {
    const weekly = h.weeklyTarget ?? null;
    return {
      id: h.id,
      name: h.name,
      weeklyTarget: weekly,
      days: period.days.map((d) => ({ date: d.date, status: habitDayStatus(h, d.date, today) })),
      ...habitCounts(h, start, last, today),
      weeks: weekly ? weeksMet(h, weekly, start, last, today) : null,
      notes: habitNotes(h, start, last),
    };
  });

  const elapsed = monthElapsed(month, today);
  const spent = new Map(period.categories.map((c) => [c.categoryId, c]));
  const budgeted = new Map(input.budgets.map((b) => [b.categoryId, b]));
  const categories: MonthCategory[] = [
    ...period.categories,
    ...input.budgets.filter((b) => !spent.has(b.categoryId)).map((b) => ({ categoryId: b.categoryId, name: b.name, cents: 0 })),
  ]
    .map((c) => {
      const b = budgeted.get(c.categoryId);
      return { ...c, budget: b ? budgetStatus(c.cents, b.budgetCents, elapsed) : null };
    })
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const goals = monthGoals(input.goals ?? [], month, today);
  const income = input.income ?? [];
  const money = {
    current: moneyPeriod(input.expenses, income, start, end),
    previous: moneyPeriod(input.expenses, income, `${shiftMonth(month, -1)}-01`, previousEnd),
  };
  const review = { ...period, month, isCurrentMonth, daysElapsed, daysInMonth, previousEnd, habits, goals, money, categories };
  const sentence = periodSentence({ ...review, unit: "month", isCurrent: isCurrentMonth, length: daysInMonth });
  return { ...review, sentence };
}

/**
 * What came in, what went out and what was left between two days (both
 * counted). Income put toward a goal's savings still counts: it came in.
 */
export function moneyPeriod(
  expenses: { occurredOn: CalendarDate; amountCents: number }[],
  income: ReviewIncome[],
  from: CalendarDate,
  to: CalendarDate,
): MoneyPeriod {
  const sum = (rows: { occurredOn: CalendarDate; amountCents: number }[]) =>
    rows.filter((r) => r.occurredOn >= from && r.occurredOn <= to).reduce((total, r) => total + r.amountCents, 0);
  const earnedCents = sum(income);
  const spentCents = sum(expenses);
  const savedCents = earnedCents - spentCents;
  return { earnedCents, spentCents, savedCents, savedShare: earnedCents > 0 ? savedCents / earnedCents : null };
}

/**
 * The goals that were going during the month: started by its end, and not
 * already finished before it began. Progress is measured like the goal page
 * (each milestone's weight times the share of its steps done), counting only
 * steps done by that day. Steps added later count toward an old month's total
 * (they aren't kept by date), so its percentages can come out a little low.
 * Today's status shows only on this month: a past month's can't be worked out
 * fairly, as deadline changes aren't kept by date either.
 */
export function monthGoals(goals: ReviewGoal[], month: Month, today: CalendarDate): MonthGoal[] {
  const { start, end } = monthRange(month);
  return goalsBetween(goals, start, end, monthOf(today) === month);
}

/**
 * The goals going between two days (a month or a year), as monthGoals
 * describes. `withStatus`: show today's status, for the period that's going now.
 */
export function goalsBetween(goals: ReviewGoal[], start: CalendarDate, end: CalendarDate, withStatus: boolean): MonthGoal[] {
  const inPeriod = (date: CalendarDate | null) => date !== null && date >= start && date <= end;
  return goals
    .filter((goal) => {
      const finished = finishDate(goal.milestones);
      return goal.startDate <= end && !(finished && finished < start);
    })
    .map((goal) => {
      const finished = finishDate(goal.milestones);
      const finishedOn = inPeriod(finished) ? finished : null;
      return {
        id: goal.id,
        title: goal.title,
        progressStart: progressBy(goal.milestones, addDays(start, -1)),
        progressEnd: progressBy(goal.milestones, end),
        stepsDone: goal.milestones.flatMap((m) => m.steps).filter((s) => inPeriod(s.doneOn)).length,
        milestonesFinished: goal.milestones.filter((m) => inPeriod(finishDate([m]))).map((m) => m.title),
        finishedOn,
        status: withStatus && !finishedOn && goal.status !== "completed" ? goal.status : null,
      };
    });
}

/** Progress by effort (as lib/goals/schedule.ts), counting steps done on or before `date`. */
function progressBy(milestones: ReviewGoal["milestones"], date: CalendarDate): number {
  const total = milestones.reduce((sum, m) => sum + m.weight, 0);
  if (total === 0) return 0;
  const done = milestones.reduce((sum, m) => {
    if (m.steps.length === 0) return sum;
    const doneBy = m.steps.filter((s) => s.doneOn !== null && s.doneOn <= date).length;
    return sum + (m.weight * doneBy) / m.steps.length;
  }, 0);
  return done / total;
}

/**
 * The day the last step was done, once every step is; null while any is left.
 * A milestone with no steps counts as not started (as on the goal page), so
 * it's never finished.
 */
function finishDate(milestones: ReviewGoal["milestones"]): CalendarDate | null {
  if (milestones.length === 0 || milestones.some((m) => m.steps.length === 0)) return null;
  const steps = milestones.flatMap((m) => m.steps);
  if (steps.some((s) => s.doneOn === null)) return null;
  return steps.reduce((last, s) => (s.doneOn! > last ? s.doneOn! : last), steps[0].doneOn!);
}

/** The same day of the month before, or that month's last day when it's shorter (March 31 → February 28). */
export function sameDayLastMonth(date: CalendarDate): CalendarDate {
  const { end } = monthRange(shiftMonth(monthOf(date), -1));
  return Number(date.slice(8)) >= Number(end.slice(8)) ? end : `${end.slice(0, 8)}${date.slice(8)}`;
}

/**
 * For a weekly target: the whole weeks (Monday to Sunday) that ended within the
 * month, after the habit was made and before it was archived, and how many met
 * the target. A week that ends in the month counts there, Monday and all; a
 * week still going doesn't count yet.
 */
export function weeksMet(
  habit: ReviewHabit,
  target: number,
  from: CalendarDate,
  to: CalendarDate,
  today: CalendarDate,
): { met: number; of: number } {
  let met = 0;
  let of = 0;
  for (let monday = weekStart(from); monday <= to; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    if (sunday < from || sunday > to || sunday >= today) continue;
    if (monday < habit.createdOn || (habit.archivedOn !== null && habit.archivedOn <= sunday)) continue;
    of += 1;
    let count = 0;
    for (let date = monday; date <= sunday; date = addDays(date, 1)) if (habit.checkins.has(date)) count += 1;
    if (count >= target) met += 1;
  }
  return { met, of };
}

/** The month of the user's first day: the earliest month there is to review. */
export function firstMonth(today: CalendarDate, firstDay: CalendarDate): Month {
  return monthOf(firstDay < today ? firstDay : today);
}

/**
 * Which month a ?month= value opens, kept between the user's first month and
 * this one. With no value it opens this month, except on the 1st, when this
 * month has barely started and last month is the one worth looking back on.
 */
export function reviewMonthFor(param: unknown, today: CalendarDate, firstDay: CalendarDate): Month {
  const current = monthOf(today);
  const earliest = firstMonth(today, firstDay);
  const valid = typeof param === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(param);
  const wanted = valid ? param : today.slice(8) === "01" ? shiftMonth(current, -1) : current;
  if (wanted > current) return current;
  if (wanted < earliest) return earliest;
  return wanted;
}

/**
 * The Month in review card on Today: on the 1st it looks back on last month.
 * It takes the week card's place when the 1st is a Sunday or a Monday.
 */
export function monthCardFor(today: CalendarDate): { month: Month; title: string } | null {
  return today.slice(8) === "01" ? { month: shiftMonth(monthOf(today), -1), title: "Last month, looking back" } : null;
}
