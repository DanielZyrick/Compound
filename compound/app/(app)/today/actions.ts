"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { setHabitDoneToday, setHabitNote, setHabitRestDay } from "@/lib/habits/checkin";
import { habitNoteSchema } from "@/lib/validation/habits";

const checkinSchema = z.object({ habitId: z.uuid(), done: z.boolean() });

/**
 * Checks a habit off for today, or unchecks it. "Today" is decided on the
 * server from the user's timezone, never by the browser (lib/habits/checkin.ts).
 */
export async function setCheckin(input: unknown): Promise<{ ok: boolean }> {
  const user = await requireOnboardedUser();

  const parsed = checkinSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  if (!(await setHabitDoneToday(user, parsed.data.habitId, parsed.data.done))) return { ok: false };

  // Re-render the page with fresh streaks and counts.
  refresh();
  return { ok: true };
}

/**
 * Saves the note on today's check-in, or removes it (an empty note). The habit
 * must be ticked today (lib/habits/checkin.ts `setHabitNote`).
 */
export async function setNoteToday(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireOnboardedUser();

  const parsed = habitNoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Couldn't save that. Please try again." };
  if (!(await setHabitNote(user, parsed.data.habitId, todayIn(user.timezone), parsed.data.note))) {
    return { ok: false, error: "Tick the habit off first, then add a note." };
  }

  refresh();
  return { ok: true };
}

const restSchema = z.object({ habitId: z.uuid(), rest: z.boolean() });

/**
 * Takes today as a rest day for a habit (lib/habits/rest.ts), or gives it back.
 * Today only, from the user's timezone. Returns the reason in words when it
 * can't (no rest days left this month, already done...).
 */
export async function setRestToday(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireOnboardedUser();

  const parsed = restSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Couldn't save that. Please try again." };
  const refusal = await setHabitRestDay(user, parsed.data.habitId, todayIn(user.timezone), parsed.data.rest);
  if (refusal) return { ok: false, error: refusal };

  refresh();
  return { ok: true };
}
