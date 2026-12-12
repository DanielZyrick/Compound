"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { setHabitDoneToday } from "@/lib/habits/checkin";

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
