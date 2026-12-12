import "server-only";
import { todayIn, weekdayOf } from "@/lib/dates/calendar";
import { db } from "@/lib/db";

/**
 * Ticks a habit off for today, or unticks it, by hand: Today's checkbox
 * (setCheckin) and a reminder's "Mark done" button (/api/reminders/done).
 * "Today" comes from the user's timezone, never from the browser. False when
 * the habit can't be ticked by hand: not the user's, archived, not due today,
 * or a learning track's habit (only finishing its lesson ticks that).
 */
export async function setHabitDoneToday(
  user: { id: string; timezone: string },
  habitId: string,
  done: boolean,
): Promise<boolean> {
  const today = todayIn(user.timezone);

  const habit = await db
    .selectFrom("habits")
    .select("schedule")
    .where("id", "=", habitId)
    .where("user_id", "=", user.id)
    .where("archived_at", "is", null)
    .executeTakeFirst();
  if (!habit || !habit.schedule.includes(weekdayOf(today))) return false;
  // A learning track's habit is ticked only by finishing its lesson
  // (lib/tracks/complete.ts), never by hand, as on /habits.
  const fromLesson = await db.selectFrom("tracks").select("id").where("habit_id", "=", habitId).executeTakeFirst();
  if (fromLesson) return false;

  if (done) {
    // Ticking twice (two tabs, or the app and a notification) is harmless: the unique (habit_id, date) wins.
    await db
      .insertInto("habit_checkins")
      .values({ habit_id: habitId, date: today })
      .onConflict((oc) => oc.columns(["habit_id", "date"]).doNothing())
      .execute();
  } else {
    await db.deleteFrom("habit_checkins").where("habit_id", "=", habitId).where("date", "=", today).execute();
  }
  return true;
}
