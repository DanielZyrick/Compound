import "server-only";
import type { Transaction } from "kysely";
import type { CalendarDate, Database } from "@/lib/db/types";
import { shouldCheckHabit } from "@/lib/lessons/rules";
import { habitStillNeeded } from "./habit";

/**
 * Marks a track day as done (inside the caller's transaction): sets
 * completed_at, checks off the track's habit for today if it's active and
 * scheduled, and marks the track completed once no day is left. A finished
 * track's habit is then retired: there's nothing left to tick it with. Used
 * for finished lessons and for saved reading reflections alike.
 */
export async function completeTrackDay(
  trx: Transaction<Database>,
  { trackId, dayId, habitId, today }: { trackId: string; dayId: string; habitId: string | null; today: CalendarDate },
): Promise<void> {
  await trx
    .updateTable("track_days")
    .set({ completed_at: new Date() })
    .where("id", "=", dayId)
    .where("completed_at", "is", null)
    .execute();

  if (habitId) {
    const habit = await trx
      .selectFrom("habits")
      .select(["archived_at", "schedule"])
      .where("id", "=", habitId)
      .executeTakeFirst();
    const check = habit ? { archived: habit.archived_at !== null, schedule: habit.schedule } : null;
    if (shouldCheckHabit(check, today)) {
      await trx
        .insertInto("habit_checkins")
        .values({ habit_id: habitId, date: today })
        .onConflict((oc) => oc.columns(["habit_id", "date"]).doNothing())
        .execute();
    }
  }

  const remaining = await trx
    .selectFrom("track_days")
    .select("id")
    .where("track_id", "=", trackId)
    .where("completed_at", "is", null)
    .executeTakeFirst();
  if (!remaining) {
    await trx.updateTable("tracks").set({ status: "completed" }).where("id", "=", trackId).execute();
    // Today's tick (above) stays in its history; it just stops being due.
    if (habitId) await retireTrackHabit(trx, habitId);
  }
}

/**
 * Archives a track's habit once no active track uses it any more, because
 * finishing lessons is the only way to tick it. Its check-ins are kept, so
 * streaks and Week in review still show its history. Used when a track is
 * finished or archived (app/(app)/tracks/archive-actions.ts).
 */
export async function retireTrackHabit(trx: Transaction<Database>, habitId: string): Promise<void> {
  const tracksUsingIt = await trx.selectFrom("tracks").select("status").where("habit_id", "=", habitId).execute();
  if (habitStillNeeded(tracksUsingIt)) return;
  await trx
    .updateTable("habits")
    .set({ archived_at: new Date() })
    .where("id", "=", habitId)
    .where("archived_at", "is", null)
    .execute();
}
