import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import type { CalendarDate, MoneyKind } from "@/lib/db/types";
import { DEFAULT_CATEGORIES } from "./categories";
import { monthElapsed, totalBudget } from "./budget";
import { monthOf, monthRange, summarize, type Month } from "./summary";
import type { YearRow } from "./year";
import type { CsvRow } from "./csv";

export type MoneyCategory = { id: string; kind: MoneyKind; name: string; icon: string; budgetCents: number | null };

/**
 * The user's active categories. The first time, it copies in the default
 * ones (doing nothing if another request already did, thanks to the unique
 * index on name).
 */
export async function getCategories(userId: string): Promise<MoneyCategory[]> {
  const load = () =>
    db
      .selectFrom("money_categories")
      .select(["id", "kind", "name", "icon", "monthly_budget_cents as budgetCents"])
      .where("user_id", "=", userId)
      .where("archived_at", "is", null)
      .orderBy("kind")
      .orderBy("position")
      .execute();

  const categories = await load();
  if (categories.length > 0) return categories;

  const defaults = (["expense", "income"] as const).flatMap((kind) =>
    DEFAULT_CATEGORIES[kind].map((c, i) => ({ user_id: userId, kind, name: c.name, icon: c.icon, position: i + 1 })),
  );
  await db
    .insertInto("money_categories")
    .values(defaults)
    .onConflict((oc) => oc.doNothing())
    .execute();
  return load();
}

export type TransactionItem = {
  id: string;
  kind: MoneyKind;
  amountCents: number;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  note: string | null;
  occurredOn: CalendarDate;
  goalId: string | null;
  goalTitle: string | null;
};

/** A month's transactions (newest first) and its totals. */
export async function getMonth(userId: string, month: Month) {
  const { start, end } = monthRange(month);
  const rows = await db
    .selectFrom("transactions")
    .innerJoin("money_categories", "money_categories.id", "transactions.category_id")
    .leftJoin("goals", "goals.id", "transactions.goal_id")
    .select([
      "transactions.id",
      "transactions.kind",
      "transactions.amount_cents",
      "transactions.category_id",
      "transactions.note",
      "transactions.occurred_on",
      "money_categories.name as category_name",
      "money_categories.icon as category_icon",
      "transactions.goal_id",
      "goals.title as goal_title",
    ])
    .where("transactions.user_id", "=", userId)
    .where("transactions.occurred_on", ">=", start)
    .where("transactions.occurred_on", "<=", end)
    .orderBy("transactions.occurred_on", "desc")
    .orderBy("transactions.created_at", "desc")
    .execute();

  const items: TransactionItem[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    amountCents: r.amount_cents,
    categoryId: r.category_id,
    categoryName: r.category_name,
    categoryIcon: r.category_icon,
    note: r.note,
    occurredOn: r.occurred_on,
    goalId: r.goal_id,
    goalTitle: r.goal_title,
  }));
  return { items, summary: summarize(items) };
}

/** Transactions between two dates (inclusive), oldest first, for "Download CSV". */
export function exportTransactions(userId: string, start: CalendarDate, end: CalendarDate): Promise<CsvRow[]> {
  return db
    .selectFrom("transactions")
    .innerJoin("money_categories", "money_categories.id", "transactions.category_id")
    .leftJoin("goals", "goals.id", "transactions.goal_id")
    .select([
      "transactions.occurred_on as occurredOn",
      "transactions.kind",
      "money_categories.name as category",
      "transactions.amount_cents as amountCents",
      "transactions.note",
      "goals.title as goal",
    ])
    .where("transactions.user_id", "=", userId)
    .where("transactions.occurred_on", ">=", start)
    .where("transactions.occurred_on", "<=", end)
    .orderBy("transactions.occurred_on")
    .orderBy("transactions.created_at")
    .execute();
}

/** What the user spent on one day (for the Today card). */
export async function spentOn(userId: string, date: CalendarDate): Promise<number> {
  const row = await db
    .selectFrom("transactions")
    .select((eb) => eb.fn.sum<string>("amount_cents").as("total"))
    .where("user_id", "=", userId)
    .where("kind", "=", "expense")
    .where("occurred_on", "=", date)
    .executeTakeFirstOrThrow();
  return Number(row.total ?? 0);
}

export type ManagedCategory = MoneyCategory & { archived: boolean; uses: number };

/** Every category (archived too) with how many transactions use it, for the categories page. */
export async function getAllCategories(userId: string): Promise<ManagedCategory[]> {
  await getCategories(userId); // makes sure the defaults exist
  const rows = await db
    .selectFrom("money_categories")
    .leftJoin("transactions", "transactions.category_id", "money_categories.id")
    .select((eb) => [
      "money_categories.id",
      "money_categories.kind",
      "money_categories.name",
      "money_categories.icon",
      "money_categories.monthly_budget_cents",
      "money_categories.archived_at",
      eb.fn.count<string>("transactions.id").as("uses"),
    ])
    .where("money_categories.user_id", "=", userId)
    .groupBy("money_categories.id")
    .orderBy("money_categories.kind")
    .orderBy("money_categories.position")
    .execute();
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    icon: r.icon,
    budgetCents: r.monthly_budget_cents,
    archived: r.archived_at !== null,
    uses: Number(r.uses),
  }));
}

/** What the user spent in one category during a month, in cents. */
export async function categorySpent(userId: string, categoryId: string, month: Month): Promise<number> {
  const { start, end } = monthRange(month);
  const row = await db
    .selectFrom("transactions")
    .select((eb) => eb.fn.sum<string>("amount_cents").as("total"))
    .where("user_id", "=", userId)
    .where("category_id", "=", categoryId)
    .where("kind", "=", "expense")
    .where("occurred_on", ">=", start)
    .where("occurred_on", "<=", end)
    .executeTakeFirstOrThrow();
  return Number(row.total ?? 0);
}

/**
 * This month's budgets for Today: what's left across all budgeted
 * categories, and which ones are already over. Null when there are no budgets.
 */
export async function getBudgetOverview(userId: string, today: CalendarDate) {
  const month = monthOf(today);
  const { start, end } = monthRange(month);
  const budgeted = await db
    .selectFrom("money_categories")
    .select(["id", "name", "monthly_budget_cents as budgetCents"])
    .where("user_id", "=", userId)
    .where("kind", "=", "expense")
    .where("archived_at", "is", null)
    .where("monthly_budget_cents", "is not", null)
    .execute();
  if (budgeted.length === 0) return null;

  const spent = await db
    .selectFrom("transactions")
    .select(["category_id", (eb) => eb.fn.sum<string>("amount_cents").as("total")])
    .where("user_id", "=", userId)
    .where("kind", "=", "expense")
    .where("category_id", "in", budgeted.map((c) => c.id))
    .where("occurred_on", ">=", start)
    .where("occurred_on", "<=", end)
    .groupBy("category_id")
    .execute();
  const spentByCategory = new Map(spent.map((s) => [s.category_id, Number(s.total)]));

  const total = totalBudget(budgeted, spentByCategory, monthElapsed(month, today))!;
  const over = budgeted
    .filter((c) => (spentByCategory.get(c.id) ?? 0) > c.budgetCents!)
    .map((c) => c.name);
  return { left: total.left, over };
}

export type RecurringItem = {
  id: string;
  kind: MoneyKind;
  amountCents: number;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  note: string | null;
  dayOfMonth: number;
  startsOn: CalendarDate;
};

/** The user's repeating items that are still going, expenses first, then by day of the month. */
export function getRecurring(userId: string): Promise<RecurringItem[]> {
  return db
    .selectFrom("recurring_transactions")
    .innerJoin("money_categories", "money_categories.id", "recurring_transactions.category_id")
    .select([
      "recurring_transactions.id",
      "recurring_transactions.kind",
      "recurring_transactions.amount_cents as amountCents",
      "recurring_transactions.category_id as categoryId",
      "money_categories.name as categoryName",
      "money_categories.icon as categoryIcon",
      "recurring_transactions.note",
      "recurring_transactions.day_of_month as dayOfMonth",
      "recurring_transactions.starts_on as startsOn",
    ])
    .where("recurring_transactions.user_id", "=", userId)
    .where("recurring_transactions.stopped_at", "is", null)
    .orderBy("recurring_transactions.kind")
    .orderBy("recurring_transactions.day_of_month")
    .orderBy("recurring_transactions.created_at")
    .execute();
}

/** Which repeating items already have a transaction in this month. */
export async function recurringAddedIn(userId: string, month: Month): Promise<Set<string>> {
  const { start, end } = monthRange(month);
  const rows = await db
    .selectFrom("transactions")
    .select("recurring_id")
    .distinct()
    .where("user_id", "=", userId)
    .where("recurring_id", "is not", null)
    .where("occurred_on", ">=", start)
    .where("occurred_on", "<=", end)
    .execute();
  return new Set(rows.map((r) => r.recurring_id!));
}

/** Which repeating items were added today (in the user's timezone), so Today can show them as done until tomorrow. */
export async function recurringAddedToday(userId: string, timezone: string, today: CalendarDate): Promise<Set<string>> {
  const rows = await db
    .selectFrom("transactions")
    .select("recurring_id")
    .where("user_id", "=", userId)
    .where("recurring_id", "is not", null)
    .where(sql<string>`(created_at at time zone ${timezone})::date`, "=", today)
    .execute();
  return new Set(rows.map((r) => r.recurring_id!));
}

/**
 * A year's money, summed in the database by month, kind and category (at most
 * 12 rows per category and kind), for the year view (lib/money/year.ts).
 */
export async function getYear(userId: string, year: number): Promise<YearRow[]> {
  const rows = await db
    .selectFrom("transactions")
    .innerJoin("money_categories", "money_categories.id", "transactions.category_id")
    .select((eb) => [
      sql<string>`to_char(transactions.occurred_on, 'YYYY-MM')`.as("month"),
      "transactions.kind",
      "transactions.category_id",
      "money_categories.name",
      "money_categories.icon",
      eb.fn.sum<string>("transactions.amount_cents").as("cents"),
    ])
    .where("transactions.user_id", "=", userId)
    .where("transactions.occurred_on", ">=", `${year}-01-01`)
    .where("transactions.occurred_on", "<=", `${year}-12-31`)
    .groupBy(["month", "transactions.kind", "transactions.category_id", "money_categories.name", "money_categories.icon"])
    .execute();
  return rows.map((r) => ({
    month: r.month,
    kind: r.kind,
    categoryId: r.category_id,
    categoryName: r.name,
    categoryIcon: r.icon,
    cents: Number(r.cents),
  }));
}

/** The year of the user's first transaction, or null when there is none. */
export async function firstMoneyYear(userId: string): Promise<number | null> {
  const row = await db
    .selectFrom("transactions")
    .select((eb) => eb.fn.min("occurred_on").as("first"))
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row?.first ? Number(String(row.first).slice(0, 4)) : null;
}
