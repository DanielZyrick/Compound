import "server-only";
import { addDays, todayIn, weekdayOf } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { FILL_IN_DAYS, pastDays, type PastDay } from "./fill-in";
import { archivedRecord, finishedWith, type ArchivedRecord } from "./archived";
import { restDaysLeft } from "./rest";
import { habitStreaks, type StreakUnit } from "./streaks";
import { habitWeek, weekStart, type WeekDay } from "./week";
import { dueToday, weekProgress, type WeekProgress } from "./weekly";

export type HabitSummary = {
  id: string;
  name: string;
  schedule: Weekday[];
  /** "N times a week, any days" (lib/habits/weekly.ts), or null for set days. */
  weeklyTarget: number | null;
  doneToday: boolean;
  streak: number;
  /** The streak counts days, or weeks for a weekly target. */
  streakUnit: StreakUnit;
  /** This week so far, for a weekly target; null for set days. */
  week: WeekProgress | null;
  /** Whether it counts toward Today's "N of M done" (lib/habits/weekly.ts `dueToday`). False on a rest day. */
  dueToday: boolean;
  totalCheckins: number;
  /** Today is a rest day for it (lib/habits/rest.ts): not left, and its streak holds. */
  restingToday: boolean;
  /** Rest days it has left this month. */
  restDaysLeft: number;
};

/**
 * A habit on Today. trackId: the learning track whose lessons tick it (it
 * can't be ticked by hand), or null. note: the note on today's check-in, or null.
 */
export type TodayHabit = HabitSummary & { trackId: string | null; note: string | null };

/** An archived habit with its record (lib/habits/archived.ts), and the finished track that retired it, if one did. */
export type ArchivedHabit = ArchivedRecord & {
  id: string;
  name: string;
  archivedOn: CalendarDate;
  finishedWith: string | null;
};

/** A habit on the Habits page: its stats, plus the last week for filling in missed days. */
export type HabitOverview = HabitSummary & {
  fromLesson: boolean; // checked off by finishing a lesson, so it can't be filled in
  pastDays: PastDay[];
};

type HabitRow = { id: string; name: string; schedule: Weekday[]; weekly_target: number | null };

/** Adds today's status, current streak and check-in count to each habit. */
async function withStats(habits: HabitRow[], today: CalendarDate): Promise<HabitSummary[]> {
  if (habits.length === 0) return [];

  const checkins = await db
    .selectFrom("habit_checkins")
    .select(["habit_id", "date"])
    .where("habit_id", "in", habits.map((h) => h.id))
    .where("date", "<=", today)
    .execute();

  const datesByHabit = new Map<string, CalendarDate[]>();
  for (const { habit_id, date } of checkins) {
    datesByHabit.set(habit_id, [...(datesByHabit.get(habit_id) ?? []), date]);
  }
  // A month past today: rest days are counted per whole month, the same as
  // setHabitRestDay does. Streaks ignore anything after today.
  const restsByHabit = await restDatesFor(habits.map((h) => h.id), addDays(today, 31));

  return habits.map(({ weekly_target, ...habit }) => {
    const dates = datesByHabit.get(habit.id) ?? [];
    const rests = restsByHabit.get(habit.id) ?? [];
    const streaks = habitStreaks({ schedule: habit.schedule, weeklyTarget: weekly_target }, dates, today, rests);
    const dateSet = new Set(dates);
    const restingToday = weekly_target === null && rests.includes(today) && !dateSet.has(today);
    return {
      ...habit,
      weeklyTarget: weekly_target,
      doneToday: dateSet.has(today),
      streak: streaks.current,
      streakUnit: streaks.unit,
      week: weekly_target === null ? null : weekProgress(dateSet, weekly_target, today),
      dueToday: weekly_target === null ? !restingToday : dueToday(dateSet, weekly_target, today),
      totalCheckins: dates.length,
      restingToday,
      restDaysLeft: restDaysLeft(rests, today),
    };
  });
}

/** Each habit's rest days up to `upTo` (lib/habits/rest.ts), by habit id. */
export async function restDatesFor(habitIds: string[], upTo: CalendarDate): Promise<Map<string, CalendarDate[]>> {
  const byHabit = new Map<string, CalendarDate[]>();
  if (habitIds.length === 0) return byHabit;
  const rows = await db
    .selectFrom("habit_rest_days")
    .select(["habit_id", "date"])
    .where("habit_id", "in", habitIds)
    .where("date", "<=", upTo)
    .execute();
  for (const { habit_id, date } of rows) byHabit.set(habit_id, [...(byHabit.get(habit_id) ?? []), date]);
  return byHabit;
}

function activeHabits(userId: string) {
  return db
    .selectFrom("habits")
    .select(["id", "name", "schedule", "weekly_target"])
    .where("user_id", "=", userId)
    .where("archived_at", "is", null)
    .orderBy("created_at")
    .execute();
}

/**
 * The user's active habits scheduled for `today` (in their timezone). Also
 * returns how many active habits they have in total, to tell "nothing today"
 * from "no habits yet".
 */
export async function getTodayHabits(userId: string, today: CalendarDate) {
  const habits = await activeHabits(userId);
  const weekday = weekdayOf(today);
  const scheduled = habits.filter((h) => h.schedule.includes(weekday));
  const ids = scheduled.map((h) => h.id);
  const [stats, tracks, notes] = await Promise.all([
    withStats(scheduled, today),
    ids.length ? db.selectFrom("tracks").select(["id", "habit_id", "status"]).where("habit_id", "in", ids).execute() : [],
    ids.length
      ? db
          .selectFrom("habit_checkins")
          .select(["habit_id", "note"])
          .where("habit_id", "in", ids)
          .where("date", "=", today)
          .where("note", "is not", null)
          .execute()
      : [],
  ]);
  // Link to the active track using it, if there is one; any track otherwise.
  const trackFor = (habitId: string) => {
    const own = tracks.filter((t) => t.habit_id === habitId);
    return (own.find((t) => t.status === "active") ?? own[0])?.id ?? null;
  };
  const noteFor = (habitId: string) => notes.find((n) => n.habit_id === habitId)?.note ?? null;
  const withTracks: TodayHabit[] = stats.map((h) => ({ ...h, trackId: trackFor(h.id), note: noteFor(h.id) }));
  return { habits: withTracks, activeCount: habits.length };
}

/** This week (Monday to Sunday) for Today's week strip: how many habits were done each day. */
export async function getHabitWeek(user: { id: string; timezone: string }, today: CalendarDate): Promise<WeekDay[]> {
  const habits = await db
    .selectFrom("habits")
    .select(["id", "schedule", "weekly_target", "created_at"])
    .where("user_id", "=", user.id)
    .where("archived_at", "is", null)
    .execute();
  const inWeek = (table: "habit_checkins" | "habit_rest_days") =>
    habits.length
      ? db
          .selectFrom(table)
          .select(["habit_id", "date"])
          .where("habit_id", "in", habits.map((h) => h.id))
          .where("date", ">=", weekStart(today))
          .where("date", "<=", today)
          .execute()
      : Promise.resolve([]);
  const [checkins, rests] = await Promise.all([inWeek("habit_checkins"), inWeek("habit_rest_days")]);
  return habitWeek(
    habits.map((h) => ({
      schedule: h.schedule,
      weeklyTarget: h.weekly_target,
      createdOn: todayIn(user.timezone, h.created_at), // the user's local date
      checkins: new Set(checkins.filter((c) => c.habit_id === h.id).map((c) => c.date)),
      rests: new Set(rests.filter((r) => r.habit_id === h.id).map((r) => r.date)),
    })),
    today,
  );
}

/** Every habit for the Habits page: active ones with stats and the last week, plus the archived ones. */
export async function getHabitsOverview(user: { id: string; timezone: string }, today: CalendarDate) {
  const [active, archived] = await Promise.all([
    db
      .selectFrom("habits")
      .select(["id", "name", "schedule", "weekly_target", "created_at"])
      .where("user_id", "=", user.id)
      .where("archived_at", "is", null)
      .orderBy("created_at")
      .execute(),
    getArchivedHabits(user),
  ]);
  if (active.length === 0) return { active: [] as HabitOverview[], archived };

  const ids = active.map((h) => h.id);
  const firstDay = addDays(today, -FILL_IN_DAYS);
  const [stats, lessonHabits, recent, recentRests] = await Promise.all([
    withStats(active.map(({ id, name, schedule, weekly_target }) => ({ id, name, schedule, weekly_target })), today),
    db.selectFrom("tracks").select("habit_id").where("habit_id", "in", ids).execute(),
    db
      .selectFrom("habit_checkins")
      .select(["habit_id", "date", "note"])
      .where("habit_id", "in", ids)
      .where("date", ">=", firstDay)
      .where("date", "<", today)
      .execute(),
    // From the start of the first day's month: the monthly limit counts the whole month.
    db
      .selectFrom("habit_rest_days")
      .select(["habit_id", "date"])
      .where("habit_id", "in", ids)
      .where("date", ">=", `${firstDay.slice(0, 7)}-01`)
      .execute(),
  ]);
  const fromLesson = new Set(lessonHabits.map((t) => t.habit_id));

  const overview: HabitOverview[] = stats.map((habit, i) => {
    const checkins = recent.filter((c) => c.habit_id === habit.id);
    return {
      ...habit,
      fromLesson: fromLesson.has(habit.id),
      pastDays: pastDays(
        {
          schedule: habit.schedule,
          weeklyTarget: habit.weeklyTarget,
          createdOn: todayIn(user.timezone, active[i].created_at), // the user's local date
          checkins: new Set(checkins.map((c) => c.date)),
          rests: new Set(recentRests.filter((r) => r.habit_id === habit.id).map((r) => r.date)),
          notes: new Map(checkins.flatMap((c) => (c.note ? [[c.date, c.note] as const] : []))),
        },
        today,
      ),
    };
  });
  return { active: overview, archived };
}

/**
 * Archived habits, most recently archived first, each with its record and the
 * finished track that retired it (if one did). One query each for the
 * habits, their check-ins and their tracks, however many there are.
 */
async function getArchivedHabits(user: { id: string; timezone: string }): Promise<ArchivedHabit[]> {
  const habits = await db
    .selectFrom("habits")
    .select(["id", "name", "schedule", "weekly_target", "archived_at"])
    .where("user_id", "=", user.id)
    .where("archived_at", "is not", null)
    .orderBy("archived_at", "desc")
    .execute();
  if (habits.length === 0) return [];

  const ids = habits.map((h) => h.id);
  const [checkins, tracks, restsByHabit] = await Promise.all([
    db.selectFrom("habit_checkins").select(["habit_id", "date"]).where("habit_id", "in", ids).execute(),
    db.selectFrom("tracks").select(["habit_id", "title", "status"]).where("habit_id", "in", ids).execute(),
    restDatesFor(ids, "9999-12-31"),
  ]);

  return habits.map((habit) => {
    const archivedOn = todayIn(user.timezone, habit.archived_at!); // the user's local date
    return {
      id: habit.id,
      name: habit.name,
      archivedOn,
      ...archivedRecord({
        schedule: habit.schedule,
        weeklyTarget: habit.weekly_target,
        checkins: checkins.filter((c) => c.habit_id === habit.id).map((c) => c.date),
        rests: restsByHabit.get(habit.id) ?? [],
        archivedOn,
      }),
      finishedWith: finishedWith(tracks.filter((t) => t.habit_id === habit.id)),
    };
  });
}
