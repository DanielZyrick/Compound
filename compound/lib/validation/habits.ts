import { z } from "zod";
import type { Weekday } from "@/lib/db/types";
import { MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET } from "@/lib/habits/weekly";
import { MAX_HABIT_NOTE } from "./limits";

// Keeps the Today list short enough to actually do. Enforced by the server
// when adding or restoring a habit.
export const MAX_ACTIVE_HABITS = 12;

// Weekdays: 0 = Sunday ... 6 = Saturday. Duplicates are removed and the
// list is sorted, so [5, 1, 1] is saved as [1, 5].
export const scheduleSchema = z
  .array(z.int().min(0).max(6))
  .min(1, { error: "Pick at least one day for each habit." })
  .transform((days) => [...new Set(days)].sort((a, b) => a - b) as Weekday[]);

export const habitSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Every habit needs a name." })
    .max(60, { error: "Keep habit names under 60 characters." }),
  schedule: scheduleSchema,
  /** "N times a week, any days"; null or missing: set days. With a target, the schedule saved is every day. */
  weeklyTarget: z
    .int()
    .min(MIN_WEEKLY_TARGET, { error: `Pick between ${MIN_WEEKLY_TARGET} and ${MAX_WEEKLY_TARGET} times a week.` })
    .max(MAX_WEEKLY_TARGET, { error: `Pick between ${MIN_WEEKLY_TARGET} and ${MAX_WEEKLY_TARGET} times a week.` })
    .nullable()
    .default(null),
});

/** Adding a habit (no id) or editing one (with its id). */
export const saveHabitSchema = habitSchema.extend({ id: z.uuid().optional() });

export const setArchivedSchema = z.object({ id: z.uuid(), archived: z.boolean() });

/** Checking a habit off (or not) for a past day. */
export const setPastCheckinSchema = z.object({
  habitId: z.uuid(),
  date: z.iso.date(),
  state: z.enum(["none", "done", "rest"]),
});

/**
 * A note on a day's check-in (Today's). Spaces and line breaks collapse to single
 * spaces; an empty note (after trimming) is null, which removes it.
 */
export const habitNoteSchema = z.object({
  habitId: z.uuid(),
  note: z
    .string()
    .transform((text) => text.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(MAX_HABIT_NOTE, { error: `Keep notes to ${MAX_HABIT_NOTE} characters.` }))
    .transform((text) => text || null),
});

/** A note on one of the last few days' check-ins, from the Habits page. */
export const pastNoteSchema = habitNoteSchema.extend({ date: z.iso.date() });

export type HabitInput = z.input<typeof habitSchema>;
