import "server-only";
import { addDays, todayIn } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import type { CalendarDate } from "@/lib/db/types";
import { getGoals } from "@/lib/goals/queries";
import { weekStart } from "@/lib/habits/week";
import { checkBackIds, getMistakeCounts } from "@/lib/mistakes/queries";
import { monthRange, shiftMonth } from "@/lib/money/summary";
import { firstMonth, reviewMonth, reviewMonthFor } from "./month";
import { firstWeek, reviewWeek, reviewWeekFor, upcoming, type ReviewRows, type UpcomingItem } from "./week";
import { firstYear, reviewYear, reviewYearFor } from "./year";

type User = { id: string; timezone: string; created_at: Date };

/**
 * Timestamps can't be compared with calendar dates directly: a lesson
 * finished late on Sunday in Manila is Sunday afternoon in UTC. So timestamp
 * columns are loaded with a day to spare on each side and turned into the
 * user's local date here.
 */
function padded(from: CalendarDate, to: CalendarDate) {
  return { after: new Date(`${addDays(from, -1)}T00:00:00Z`), before: new Date(`${addDays(to, 2)}T00:00:00Z`) };
}

/**
 * Everything the Week in review page shows for the week a ?week= value
 * opens: that week and the one before it (to compare), in the same few
 * queries however much there is, plus what's coming up when it's a recent week.
 */
export async function getWeekReview(user: User, weekParam: unknown, { withUpcoming = true } = {}) {
  const today = todayIn(user.timezone);
  const habitRows = await loadHabits(user.id);
  const firstDay = firstDayOf(user, habitRows);
  const monday = reviewWeekFor(weekParam, today, firstDay);
  // "Coming up" belongs on this week and last week (which opens on Mondays), not on old weeks.
  const recent = withUpcoming && monday >= addDays(weekStart(today), -7);

  const [rows, upcomingItems, mistakeCounts] = await Promise.all([
    loadReviewRows(user, habitRows, addDays(monday, -7), addDays(monday, 6)),
    recent ? getUpcoming(user.id, today) : Promise.resolve([]),
    recent ? getMistakeCounts(user) : Promise.resolve([]),
  ]);
  const review = reviewWeek({ ...rows, firstDay, monday });

  return {
    review,
    today,
    earliest: firstWeek(today, firstDay),
    upcoming: upcoming(upcomingItems, today),
    /** Mistakes left to review per track, on this week and last (like Coming up). */
    mistakeCounts,
  };
}

/**
 * Month in review for the month a ?month= value opens: that month and the one
 * before it (to compare), plus each expense category's monthly budget, the
 * goals (getGoals: the goal page's own schedule, for today's status) and income.
 */
export async function getMonthReview(user: User, monthParam: unknown) {
  const today = todayIn(user.timezone);
  const habitRows = await loadHabits(user.id);
  const firstDay = firstDayOf(user, habitRows);
  const month = reviewMonthFor(monthParam, today, firstDay);

  const from = `${shiftMonth(month, -1)}-01`;
  const to = monthRange(month).end;
  const [rows, budgets, goals, income] = await Promise.all([
    loadReviewRows(user, habitRows, from, to),
    db
      .selectFrom("money_categories")
      .select(["id", "name", "monthly_budget_cents"])
      .where("user_id", "=", user.id)
      .where("kind", "=", "expense")
      .where("archived_at", "is", null)
      .where("monthly_budget_cents", "is not", null)
      .execute(),
    getGoals(user.id, today),
    loadIncome(user.id, from, to),
  ]);
  const review = reviewMonth({
    ...rows,
    firstDay,
    month,
    budgets: budgets.map((b) => ({ categoryId: b.id, name: b.name, budgetCents: b.monthly_budget_cents! })),
    goals: goals.map((g) => ({ ...g, status: g.schedule.status })),
    income,
  });
  return { review, today, earliest: firstMonth(today, firstDay) };
}

/**
 * Year in review for the year a ?year= value opens: that year and the one
 * before it (to compare), with the goals and income, in the same few queries
 * as the month.
 */
export async function getYearReview(user: User, yearParam: unknown) {
  const today = todayIn(user.timezone);
  const habitRows = await loadHabits(user.id);
  const firstDay = firstDayOf(user, habitRows);
  const year = reviewYearFor(yearParam, today, firstDay);

  const from = `${year - 1}-01-01`;
  const to = `${year}-12-31`;
  const [rows, goals, income] = await Promise.all([
    loadReviewRows(user, habitRows, from, to),
    getGoals(user.id, today),
    loadIncome(user.id, from, to),
  ]);
  const review = reviewYear({ ...rows, firstDay, year, goals: goals.map((g) => ({ ...g, status: g.schedule.status })), income });
  // The first month there is: months before it show as "Before you started".
  return { review, today, earliest: firstYear(today, firstDay), firstMonth: firstMonth(today, firstDay) };
}

/** Income between two days, by the day it came in. */
async function loadIncome(userId: string, from: CalendarDate, to: CalendarDate) {
  const rows = await db
    .selectFrom("transactions")
    .select(["occurred_on", "amount_cents"])
    .where("user_id", "=", userId)
    .where("kind", "=", "income")
    .where("occurred_on", ">=", from)
    .where("occurred_on", "<=", to)
    .execute();
  return rows.map((i) => ({ occurredOn: i.occurred_on, amountCents: i.amount_cents }));
}

type HabitRow = Awaited<ReturnType<typeof loadHabits>>[number];

/** Every habit, archived ones too: a habit archived last week still belongs in last week. */
function loadHabits(userId: string) {
  return db
    .selectFrom("habits")
    .select(["id", "name", "schedule", "weekly_target", "created_at", "archived_at"])
    .where("user_id", "=", userId)
    .orderBy("created_at")
    .execute();
}

/**
 * The user's first day, the earliest there is to review. Demo accounts are made
 * today with weeks of history, so it also looks at the oldest habit, not just
 * the sign-up date.
 */
function firstDayOf(user: User, habitRows: HabitRow[]): CalendarDate {
  const local = (date: Date) => todayIn(user.timezone, date);
  return habitRows.reduce((first, h) => (local(h.created_at) < first ? local(h.created_at) : first), local(user.created_at));
}

/**
 * Everything a review is worked out from, between two dates (the period and the
 * one before it), in the same few queries however much there is.
 */
async function loadReviewRows(user: User, habitRows: HabitRow[], from: CalendarDate, to: CalendarDate): Promise<ReviewRows> {
  const today = todayIn(user.timezone);
  const local = (date: Date) => todayIn(user.timezone, date);
  const { after, before } = padded(from, to);

  const [checkins, lessons, steps, todos, touchpoints, practice, expenses] = await Promise.all([
    habitRows.length
      ? db
          .selectFrom("habit_checkins")
          .select(["habit_id", "date", "note"])
          .where("habit_id", "in", habitRows.map((h) => h.id))
          .where("date", ">=", from)
          .where("date", "<=", to)
          .execute()
      : [],
    db
      .selectFrom("track_days")
      .innerJoin("tracks", "tracks.id", "track_days.track_id")
      .select(["tracks.id as trackId", "tracks.title as trackTitle", "tracks.type as trackType", "track_days.day_number", "track_days.title", "track_days.completed_at"])
      .where("tracks.user_id", "=", user.id)
      .where("track_days.completed_at", ">", after)
      .where("track_days.completed_at", "<", before)
      .execute(),
    db
      .selectFrom("goal_steps")
      .innerJoin("goal_milestones", "goal_milestones.id", "goal_steps.milestone_id")
      .innerJoin("goals", "goals.id", "goal_milestones.goal_id")
      .select(["goals.id as goalId", "goals.title as goalTitle", "goal_steps.title", "goal_steps.done_on"])
      .where("goals.user_id", "=", user.id)
      .where("goals.status", "!=", "archived")
      .where("goal_steps.done_on", ">=", from)
      .where("goal_steps.done_on", "<=", to)
      .execute(),
    db
      .selectFrom("notes")
      .select(["id", "title", "done_at"])
      .where("user_id", "=", user.id)
      .where("done_at", ">", after)
      .where("done_at", "<", before)
      .execute(),
    db
      .selectFrom("contact_touchpoints")
      .innerJoin("contacts", "contacts.id", "contact_touchpoints.contact_id")
      .select(["contacts.id as contactId", "contacts.name", "contact_touchpoints.happened_on"])
      .where("contacts.user_id", "=", user.id)
      .where("contact_touchpoints.happened_on", ">=", from)
      .where("contact_touchpoints.happened_on", "<=", to)
      .execute(),
    db
      .selectFrom("practice_exercises")
      .innerJoin("lessons", "lessons.id", "practice_exercises.lesson_id")
      .innerJoin("track_days", "track_days.id", "lessons.track_day_id")
      .innerJoin("tracks", "tracks.id", "track_days.track_id")
      .select([
        "tracks.id as trackId",
        "tracks.title as trackTitle",
        "track_days.day_number",
        "track_days.title",
        "practice_exercises.id",
        "practice_exercises.lesson_id",
        "practice_exercises.is_correct",
        "practice_exercises.answered_at",
      ])
      .where("practice_exercises.user_id", "=", user.id)
      .where("practice_exercises.answered_at", ">", after)
      .where("practice_exercises.answered_at", "<", before)
      .execute(),
    db
      .selectFrom("transactions")
      .innerJoin("money_categories", "money_categories.id", "transactions.category_id")
      .select(["transactions.category_id", "money_categories.name", "transactions.amount_cents", "transactions.occurred_on"])
      .where("transactions.user_id", "=", user.id)
      .where("transactions.kind", "=", "expense")
      .where("transactions.occurred_on", ">=", from)
      .where("transactions.occurred_on", "<=", to)
      .execute(),
  ]);

  // Right check-backs are "learned", not "fixed in practice": that takes each mistake's history.
  const [checks, rests] = await Promise.all([
    checkBackIds(user.id, [...new Set(practice.map((p) => p.lesson_id))]),
    habitRows.length
      ? db
          .selectFrom("habit_rest_days")
          .select(["habit_id", "date"])
          .where("habit_id", "in", habitRows.map((h) => h.id))
          .where("date", ">=", from)
          .where("date", "<=", to)
          .execute()
      : [],
  ]);

  return {
    today,
    habits: habitRows.map((h) => ({
      id: h.id,
      name: h.name,
      schedule: h.schedule,
      weeklyTarget: h.weekly_target,
      createdOn: local(h.created_at),
      archivedOn: h.archived_at ? local(h.archived_at) : null,
      checkins: new Set(checkins.filter((c) => c.habit_id === h.id).map((c) => c.date)),
      rests: new Set(rests.filter((r) => r.habit_id === h.id).map((r) => r.date)),
      notes: new Map(checkins.flatMap((c) => (c.habit_id === h.id && c.note ? [[c.date, c.note] as const] : []))),
    })),
    lessons: lessons.map((l) => ({
      trackId: l.trackId,
      trackTitle: l.trackTitle,
      trackType: l.trackType,
      dayNumber: l.day_number,
      dayTitle: l.title,
      doneOn: local(l.completed_at!),
    })),
    steps: steps.map((s) => ({ goalId: s.goalId, goalTitle: s.goalTitle, title: s.title, doneOn: s.done_on! })),
    todos: todos.map((t) => ({ id: t.id, title: t.title, doneOn: local(t.done_at!) })),
    touchpoints: touchpoints.map((t) => ({ contactId: t.contactId, name: t.name, happenedOn: t.happened_on })),
    practice: practice.map((p) => ({
      trackId: p.trackId,
      trackTitle: p.trackTitle,
      dayNumber: p.day_number,
      dayTitle: p.title,
      isCorrect: p.is_correct,
      isCheck: checks.has(p.id),
      answeredOn: local(p.answered_at!),
    })),
    expenses: expenses.map((e) => ({
      categoryId: e.category_id,
      categoryName: e.name,
      amountCents: e.amount_cents,
      occurredOn: e.occurred_on,
    })),
  };
}

/** Milestones, to-dos and follow-ups due in the next 7 days. */
async function getUpcoming(userId: string, today: CalendarDate): Promise<UpcomingItem[]> {
  const last = addDays(today, 7);
  const [goals, notes, contacts] = await Promise.all([
    getGoals(userId, today),
    db
      .selectFrom("notes")
      .select(["id", "title", "due_on"])
      .where("user_id", "=", userId)
      .where("done_at", "is", null)
      .where("due_on", ">", today)
      .where("due_on", "<=", last)
      .execute(),
    db
      .selectFrom("contacts")
      .select(["id", "name", "follow_up_on"])
      .where("user_id", "=", userId)
      .where("follow_up_on", ">", today)
      .where("follow_up_on", "<=", last)
      .execute(),
  ]);

  const milestones = goals
    .filter((g) => g.status === "active")
    .flatMap((goal) =>
      goal.milestones.flatMap((m) => {
        const due = goal.schedule.milestones.find((s) => s.id === m.id)?.adjustedDue;
        return due ? [{ kind: "milestone" as const, title: m.title, detail: goal.title, href: `/goals/${goal.id}`, due }] : [];
      }),
    );
  return [
    ...milestones,
    ...notes.map((n) => ({ kind: "todo" as const, title: n.title, detail: null, href: "/notes", due: n.due_on! })),
    ...contacts.map((c) => ({ kind: "follow-up" as const, title: c.name, detail: null, href: `/contacts/${c.id}`, due: c.follow_up_on! })),
  ];
}
