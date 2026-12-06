"use server";

import { refresh } from "next/cache";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db/errors";
import { describeBudgetLeft } from "@/lib/money/budget";
import { categorySpent } from "@/lib/money/queries";
import { addedOn, dueDateIn, MAX_RECURRING } from "@/lib/money/recurring";
import { formatMonth, monthOf } from "@/lib/money/summary";
import { deleteTransactionSchema, occurredOnError, recurringIdSchema, transactionSchema } from "@/lib/validation/money";

export type MoneyActionResult = {
  errors: string[];
  /** After adding an expense in a budgeted category: what's left (or over) that month. */
  budget?: { text: string; over: boolean };
};

const SOMETHING_WRONG = "Something went wrong. Please refresh and try again.";
const ALREADY_THAT_MONTH = "This repeating item is already added for that month. Change that one instead.";

/** Adds a transaction, or edits one when `id` is given. */
export async function saveTransaction(input: unknown): Promise<MoneyActionResult> {
  const user = await requireOnboardedUser();
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) return { errors: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const { id, kind, amount, categoryId, note, occurredOn, goalId, repeats } = parsed.data;

  const dateProblem = occurredOnError(todayIn(user.timezone), occurredOn);
  if (dateProblem) return { errors: [dateProblem] };

  // The category must be the user's own and match the kind (no "Salary" expense).
  const category = await db
    .selectFrom("money_categories")
    .select(["id", "name", "archived_at", "monthly_budget_cents"])
    .where("id", "=", categoryId)
    .where("user_id", "=", user.id)
    .where("kind", "=", kind)
    .executeTakeFirst();
  // An archived category can stay on an old transaction being edited, but
  // isn't offered for new ones.
  if (!category || (category.archived_at && !id)) return { errors: ["Choose a category."] };

  // Only income can go toward a goal, and only the user's own goal with a
  // savings target. Completed goals are allowed so old entries stay
  // editable; archived ones aren't. Expenses never carry a goal.
  if (goalId && kind === "income") {
    const goal = await db
      .selectFrom("goals")
      .select("id")
      .where("id", "=", goalId)
      .where("user_id", "=", user.id)
      .where("status", "!=", "archived")
      .where("target_cents", "is not", null)
      .executeTakeFirst();
    if (!goal) return { errors: ["Choose one of your goals with a savings target."] };
  }

  const values = {
    kind,
    amount_cents: amount,
    category_id: categoryId,
    note,
    occurred_on: occurredOn,
    goal_id: kind === "income" ? (goalId ?? null) : null,
  };
  if (id) {
    try {
      const updated = await db
        .updateTable("transactions")
        .set(values)
        .where("id", "=", id)
        .where("user_id", "=", user.id)
        .executeTakeFirst();
      if (updated.numUpdatedRows === BigInt(0)) return { errors: [SOMETHING_WRONG] };
    } catch (error) {
      // One per repeating item per month: moving one into a month that has it.
      if (isUniqueViolation(error)) return { errors: [ALREADY_THAT_MONTH] };
      throw error;
    }
  } else if (repeats) {
    const going = await db
      .selectFrom("recurring_transactions")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("user_id", "=", user.id)
      .where("stopped_at", "is", null)
      .executeTakeFirstOrThrow();
    if (Number(going.count) >= MAX_RECURRING) {
      return { errors: [`You can have up to ${MAX_RECURRING} repeating items. Stop one you no longer need first.`] };
    }
    // The rule and its first month's transaction, together.
    await db.transaction().execute(async (trx) => {
      const rule = await trx
        .insertInto("recurring_transactions")
        .values({
          user_id: user.id,
          kind,
          amount_cents: amount,
          category_id: categoryId,
          note,
          day_of_month: Number(occurredOn.slice(8)),
          starts_on: occurredOn,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("transactions")
        .values({ ...values, user_id: user.id, recurring_id: rule.id })
        .execute();
    });
  } else {
    await db.insertInto("transactions").values({ ...values, user_id: user.id }).execute();
  }

  refresh();
  if (id || kind !== "expense" || category.monthly_budget_cents === null) return { errors: [] };

  const budgeted = { id: categoryId, name: category.name, monthly_budget_cents: category.monthly_budget_cents };
  return { errors: [], budget: await budgetNote(user, budgeted, occurredOn) };
}

/** After an expense in a budgeted category: what's left (or over) in it that month. */
async function budgetNote(
  user: { id: string; timezone: string; currency: string },
  category: { id: string; name: string; monthly_budget_cents: number },
  occurredOn: string,
) {
  const month = monthOf(occurredOn);
  const left = category.monthly_budget_cents - (await categorySpent(user.id, category.id, month));
  const when = month === monthOf(todayIn(user.timezone)) ? "this month" : formatMonth(month);
  return { text: describeBudgetLeft(left, category.name, when, user.currency), over: left < 0 };
}

/**
 * Adds this month's transaction for a repeating item: on its due date, or
 * today if added early. Adding twice (a double tap, two tabs) is harmless:
 * the unique index keeps one per item per month.
 */
export async function addRecurring(input: unknown): Promise<MoneyActionResult> {
  const user = await requireOnboardedUser();
  const parsed = recurringIdSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  const rule = await db
    .selectFrom("recurring_transactions")
    .innerJoin("money_categories", "money_categories.id", "recurring_transactions.category_id")
    .select([
      "recurring_transactions.id",
      "recurring_transactions.kind",
      "recurring_transactions.amount_cents",
      "recurring_transactions.category_id",
      "recurring_transactions.note",
      "recurring_transactions.day_of_month",
      "recurring_transactions.starts_on",
      "money_categories.name",
      "money_categories.monthly_budget_cents",
    ])
    .where("recurring_transactions.id", "=", parsed.data.id)
    .where("recurring_transactions.user_id", "=", user.id)
    .where("recurring_transactions.stopped_at", "is", null)
    .executeTakeFirst();
  if (!rule) return { errors: [SOMETHING_WRONG] };

  const today = todayIn(user.timezone);
  const month = monthOf(today);
  if (month < monthOf(rule.starts_on)) return { errors: [SOMETHING_WRONG] };
  const occurredOn = addedOn(dueDateIn(rule.day_of_month, month), today);

  try {
    await db
      .insertInto("transactions")
      .values({
        user_id: user.id,
        kind: rule.kind,
        amount_cents: rule.amount_cents,
        category_id: rule.category_id,
        note: rule.note,
        occurred_on: occurredOn,
        recurring_id: rule.id,
      })
      .execute();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    refresh(); // already added: show it as added
    return { errors: [] };
  }

  refresh();
  if (rule.kind !== "expense" || rule.monthly_budget_cents === null) return { errors: [] };
  return {
    errors: [],
    budget: await budgetNote(
      user,
      { id: rule.category_id, name: rule.name, monthly_budget_cents: rule.monthly_budget_cents },
      occurredOn,
    ),
  };
}

export async function deleteTransaction(input: unknown): Promise<MoneyActionResult> {
  const user = await requireOnboardedUser();
  const parsed = deleteTransactionSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  await db
    .deleteFrom("transactions")
    .where("id", "=", parsed.data.id)
    .where("user_id", "=", user.id)
    .execute();
  refresh();
  return { errors: [] };
}
