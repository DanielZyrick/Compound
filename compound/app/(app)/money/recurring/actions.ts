"use server";

import { refresh } from "next/cache";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { stopRecurringSchema, updateRecurringSchema } from "@/lib/validation/money";

export type RecurringActionResult = { errors: string[] };

const SOMETHING_WRONG = "Something went wrong. Please refresh and try again.";

/**
 * Changes a repeating item's amount, category, note or day. Transactions it
 * already added stay as they were: they're real money on real dates.
 */
export async function updateRecurring(input: unknown): Promise<RecurringActionResult> {
  const user = await requireOnboardedUser();
  const parsed = updateRecurringSchema.safeParse(input);
  if (!parsed.success) return { errors: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const { id, amount, categoryId, note, dayOfMonth } = parsed.data;

  const rule = await db
    .selectFrom("recurring_transactions")
    .select(["kind", "category_id"])
    .where("id", "=", id)
    .where("user_id", "=", user.id)
    .where("stopped_at", "is", null)
    .executeTakeFirst();
  if (!rule) return { errors: [SOMETHING_WRONG] };

  // The user's own category of the same kind. An archived one can stay if it's
  // the one it already has, but can't be chosen anew (as for transactions).
  const category = await db
    .selectFrom("money_categories")
    .select("archived_at")
    .where("id", "=", categoryId)
    .where("user_id", "=", user.id)
    .where("kind", "=", rule.kind)
    .executeTakeFirst();
  if (!category || (category.archived_at && categoryId !== rule.category_id)) return { errors: ["Choose a category."] };

  await db
    .updateTable("recurring_transactions")
    .set({ amount_cents: amount, category_id: categoryId, note, day_of_month: dayOfMonth })
    .where("id", "=", id)
    .where("user_id", "=", user.id)
    .execute();
  refresh();
  return { errors: [] };
}

/** Stops a repeating item. What it already added stays in Money. */
export async function stopRecurring(input: unknown): Promise<RecurringActionResult> {
  const user = await requireOnboardedUser();
  const parsed = stopRecurringSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  await db
    .updateTable("recurring_transactions")
    .set({ stopped_at: new Date() })
    .where("id", "=", parsed.data.id)
    .where("user_id", "=", user.id)
    .where("stopped_at", "is", null)
    .execute();
  refresh();
  return { errors: [] };
}
