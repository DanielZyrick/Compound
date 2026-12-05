import { z } from "zod";
import { daysBetween } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import { parseAmount } from "@/lib/money/amount";
import { CATEGORY_ICONS } from "@/lib/money/categories";

/**
 * A transaction from the quick-add form or an edit. The amount arrives as
 * the text the person typed and leaves as integer cents.
 */
export const transactionSchema = z.object({
  id: z.uuid().optional(), // present when editing
  kind: z.enum(["expense", "income"]),
  amount: z
    .string()
    .transform((text) => parseAmount(text))
    .refine((cents): cents is number => cents !== null, {
      error: "Enter an amount like 185 or 1,250.50 (up to 10,000,000).",
    }),
  categoryId: z.uuid({ error: "Choose a category." }),
  note: z
    .string()
    .trim()
    .max(200, { error: "Keep the note under 200 characters." })
    .transform((note) => (note === "" ? null : note)),
  occurredOn: z.iso.date({ error: "Choose a date." }),
  // Income put toward a goal with a savings target.
  goalId: z.uuid().nullable().optional(),
  // New ones only: also repeat it every month on this date's day (lib/money/recurring.ts).
  repeats: z.boolean().optional(),
});

export type TransactionInput = z.input<typeof transactionSchema>;

/** Dates are the user's own days: no future, and not more than five years back. */
export function occurredOnError(today: CalendarDate, date: CalendarDate): string | null {
  if (date > today) return "The date can't be in the future.";
  if (daysBetween(date, today) > 5 * 366) return "Choose a date within the last five years.";
  return null;
}

export const deleteTransactionSchema = z.object({ id: z.uuid() });

export const MAX_CATEGORIES_PER_KIND = 30;

const categoryName = z
  .string()
  .trim()
  .min(1, { error: "Give the category a name." })
  .max(30, { error: "Keep category names under 30 characters." });

export const newCategorySchema = z.object({
  kind: z.enum(["expense", "income"]),
  name: categoryName,
  icon: z.enum(CATEGORY_ICONS, { error: "Choose an icon." }),
});

export const updateCategorySchema = z.object({
  id: z.uuid(),
  name: categoryName,
  icon: z.enum(CATEGORY_ICONS, { error: "Choose an icon." }),
});

export const archiveCategorySchema = z.object({ id: z.uuid(), archived: z.boolean() });

/** A category's monthly budget as typed: an amount in cents, or empty (null) to remove it. */
export const setBudgetSchema = z.object({
  id: z.uuid(),
  budget: z.string().transform((text, ctx) => {
    if (text.trim() === "") return null;
    const cents = parseAmount(text);
    if (cents === null) {
      ctx.addIssue({ code: "custom", message: "Enter a budget like 8000 or 8,000 (up to 10,000,000)." });
      return z.NEVER;
    }
    return cents;
  }),
});

/** A repeating item changed on /money/recurring. Its kind never changes. */
export const updateRecurringSchema = z.object({
  id: z.uuid(),
  amount: transactionSchema.shape.amount,
  categoryId: z.uuid({ error: "Choose a category." }),
  note: transactionSchema.shape.note,
  dayOfMonth: z.coerce
    .number({ error: "Choose a day from 1 to 31." })
    .int({ error: "Choose a day from 1 to 31." })
    .min(1, { error: "Choose a day from 1 to 31." })
    .max(31, { error: "Choose a day from 1 to 31." }),
});

export const stopRecurringSchema = z.object({ id: z.uuid() });
