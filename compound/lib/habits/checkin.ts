import "server-only";
import { todayIn, weekdayOf } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import type { CalendarDate } from "@/lib/db/types";
import { canFillIn, FILL_IN_DAYS, type DayState } from "./fill-in";
import { restRefusal } from "./rest";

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
    // Done after all: it's no longer a rest day (lib/habits/rest.ts).
    await db.deleteFrom("habit_rest_days").where("habit_id", "=", habitId).where("date", "=", today).execute();
  } else {
    await db.deleteFrom("habit_checkins").where("habit_id", "=", habitId).where("date", "=", today).execute();
  }
  return true;
}

/**
 * Sets the note on a day's check-in ("ran 5 km"), or removes it (null). Only on
 * the user's own active habit, and only once that day is ticked: the note lives
 * on the check-in, so there's nothing to write on otherwise. The caller decides
 * which dates are allowed (Today: today; Habits: `canNoteOn`). False when
 * there's no such check-in.
 */
export async function setHabitNote(
  user: { id: string },
  habitId: string,
  date: CalendarDate,
  note: string | null,
): Promise<boolean> {
  const result = await db
    .updateTable("habit_checkins")
    .set({ note })
    .where("habit_id", "=", habitId)
    .where("date", "=", date)
    .where("habit_id", "in", (eb) =>
      eb.selectFrom("habits").select("id").where("user_id", "=", user.id).where("archived_at", "is", null),
    )
    .executeTakeFirst();
  return Number(result.numUpdatedRows) > 0;
}

/**
 * Takes a rest day for a habit on `date` (rest: true), or gives it back. The
 * caller decides which dates are allowed (Today: today only). Returns why it
 * can't, in words for the user, or null when done (lib/habits/rest.ts has the
 * rules). The habit's row is locked while the month's rest days are counted,
 * so two taps at once can't take a third.
 */
export async function setHabitRestDay(
  user: { id: string },
  habitId: string,
  date: CalendarDate,
  rest: boolean,
): Promise<string | null> {
  return db.transaction().execute(async (trx) => {
    const habit = await trx
      .selectFrom("habits")
      .select(["schedule", "weekly_target"])
      .where("id", "=", habitId)
      .where("user_id", "=", user.id)
      .where("archived_at", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!habit) return "That habit isn't there any more.";

    if (!rest) {
      await trx.deleteFrom("habit_rest_days").where("habit_id", "=", habitId).where("date", "=", date).execute();
      return null;
    }

    const fromLesson = await trx.selectFrom("tracks").select("id").where("habit_id", "=", habitId).executeTakeFirst();
    const done = await trx
      .selectFrom("habit_checkins")
      .select("id")
      .where("habit_id", "=", habitId)
      .where("date", "=", date)
      .executeTakeFirst();
    const rests = await trx
      .selectFrom("habit_rest_days")
      .select("date")
      .where("habit_id", "=", habitId)
      .where("date", ">=", `${date.slice(0, 7)}-01`)
      .execute();
    const restDates = rests.map((r) => r.date);

    const refusal = restRefusal({
      weeklyTarget: habit.weekly_target,
      fromLesson: Boolean(fromLesson),
      due: habit.schedule.includes(weekdayOf(date)),
      done: Boolean(done),
      resting: restDates.includes(date),
      rests: restDates,
      date,
    });
    if (refusal) return refusal;

    await trx
      .insertInto("habit_rest_days")
      .values({ habit_id: habitId, date })
      .onConflict((oc) => oc.columns(["habit_id", "date"]).doNothing())
      .execute();
    return null;
  });
}

/**
 * Fills in a past day on the Habits page: done, a rest day, or neither. Only
 * the owner's active habits, only days in the last week the habit was due
 * (lib/habits/fill-in.ts), never a habit that finishing a lesson checks off,
 * and a rest day only within the month's limit. The habit's row is locked, as
 * in setHabitRestDay. Returns why it can't, in words for the user, or null.
 */
export async function setPastHabitDay(
  user: { id: string; timezone: string },
  habitId: string,
  date: CalendarDate,
  state: DayState,
): Promise<string | null> {
  return db.transaction().execute(async (trx) => {
    const habit = await trx
      .selectFrom("habits")
      .select(["schedule", "weekly_target", "created_at"])
      .where("id", "=", habitId)
      .where("user_id", "=", user.id)
      .where("archived_at", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!habit) return "That habit no longer exists.";

    const fromLesson = await trx.selectFrom("tracks").select("id").where("habit_id", "=", habitId).executeTakeFirst();
    if (fromLesson) return "This habit is checked off by finishing a lesson.";

    const today = todayIn(user.timezone);
    const createdOn = todayIn(user.timezone, habit.created_at);
    if (!canFillIn({ schedule: habit.schedule, createdOn }, date, today)) {
      return `You can only fill in days from the last ${FILL_IN_DAYS} days when the habit was due.`;
    }

    if (state === "rest") {
      const rests = await trx
        .selectFrom("habit_rest_days")
        .select("date")
        .where("habit_id", "=", habitId)
        .where("date", ">=", `${date.slice(0, 7)}-01`)
        .execute();
      const restDates = rests.map((r) => r.date);
      const refusal = restRefusal({
        weeklyTarget: habit.weekly_target,
        fromLesson: false,
        due: true,
        done: false, // a check-in that day is replaced by the rest
        resting: restDates.includes(date),
        rests: restDates,
        date,
      });
      if (refusal) return refusal;
    }

    if (state === "done") {
      await trx
        .insertInto("habit_checkins")
        .values({ habit_id: habitId, date })
        .onConflict((oc) => oc.columns(["habit_id", "date"]).doNothing())
        .execute();
    } else {
      await trx.deleteFrom("habit_checkins").where("habit_id", "=", habitId).where("date", "=", date).execute();
    }
    if (state === "rest") {
      await trx
        .insertInto("habit_rest_days")
        .values({ habit_id: habitId, date })
        .onConflict((oc) => oc.columns(["habit_id", "date"]).doNothing())
        .execute();
    } else {
      await trx.deleteFrom("habit_rest_days").where("habit_id", "=", habitId).where("date", "=", date).execute();
    }
    return null;
  });
}
