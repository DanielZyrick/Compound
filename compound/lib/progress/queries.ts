import "server-only";
import { addDays, todayIn } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import type { CalendarDate, Weekday } from "@/lib/db/types";
import { habitStreaks, type StreakUnit } from "@/lib/habits/streaks";
import { restDatesFor } from "@/lib/habits/queries";
import { checkinGrid, type GridDay } from "./grid";
import { patterns } from "./patterns";
import { habitYearDays, yearDays, yearStart, yearSummary, type YearHabit } from "./year";

const GRID_DAYS = 30;

export type HabitProgress = {
  id: string;
  name: string;
  schedule: Weekday[];
  weeklyTarget: number | null;
  current: number;
  best: number;
  /** Days, or weeks for a weekly target. */
  unit: StreakUnit;
  grid: GridDay[];
};

/** Everything the Progress page shows, computed from the raw records. */
export async function getProgress(user: { id: string; timezone: string }) {
  const today = todayIn(user.timezone);

  const [habitRows, trackRows, attemptRows, reflectionCount, principleReflections] = await Promise.all([
    db
      .selectFrom("habits")
      .select(["id", "name", "schedule", "weekly_target", "created_at"])
      .where("user_id", "=", user.id)
      .where("archived_at", "is", null)
      .orderBy("created_at")
      .execute(),
    db
      .selectFrom("tracks")
      .leftJoin("track_days", "track_days.track_id", "tracks.id")
      .select((eb) => [
        "tracks.id",
        "tracks.title",
        "tracks.type",
        "tracks.status",
        "tracks.total_days",
        eb.fn.count<string>("track_days.completed_at").as("doneDays"),
      ])
      .where("tracks.user_id", "=", user.id)
      .where("tracks.status", "!=", "archived")
      .groupBy("tracks.id")
      .orderBy("tracks.created_at", "desc")
      .execute(),
    db
      .selectFrom("attempts")
      .select(["source", "is_correct"])
      .where("user_id", "=", user.id)
      .execute(),
    db
      .selectFrom("reflections")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("user_id", "=", user.id)
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("daily_principles")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("user_id", "=", user.id)
      .where("reflection", "is not", null)
      .executeTakeFirstOrThrow(),
  ]);

  const checkins = habitRows.length
    ? await db
        .selectFrom("habit_checkins")
        .select(["habit_id", "date", "note"])
        .where("habit_id", "in", habitRows.map((h) => h.id))
        .where("date", "<=", today)
        .execute()
    : [];
  const datesByHabit = new Map<string, CalendarDate[]>();
  const notesByHabit = new Map<string, Map<CalendarDate, string>>();
  for (const { habit_id, date, note } of checkins) {
    datesByHabit.set(habit_id, [...(datesByHabit.get(habit_id) ?? []), date]);
    if (note) notesByHabit.set(habit_id, (notesByHabit.get(habit_id) ?? new Map()).set(date, note));
  }
  const restsByHabit = await restDatesFor(habitRows.map((h) => h.id), today);

  const habits: HabitProgress[] = habitRows.map((h) => {
    const dates = datesByHabit.get(h.id) ?? [];
    const rests = restsByHabit.get(h.id) ?? [];
    const streaks = habitStreaks({ schedule: h.schedule, weeklyTarget: h.weekly_target }, dates, today, rests);
    return {
      id: h.id,
      name: h.name,
      schedule: h.schedule,
      weeklyTarget: h.weekly_target,
      current: streaks.current,
      best: streaks.best,
      unit: streaks.unit,
      grid: checkinGrid({
        schedule: h.schedule,
        weeklyTarget: h.weekly_target,
        checkins: new Set(dates),
        rests: new Set(rests),
        notes: notesByHabit.get(h.id),
        createdOn: todayIn(user.timezone, h.created_at), // the user's local date
        today,
        days: GRID_DAYS,
      }),
    };
  });

  const windowStart = addDays(today, -(GRID_DAYS - 1));
  const tracks = trackRows.map((t) => ({ ...t, doneDays: Number(t.doneDays) }));
  const multipleChoice = attemptRows.filter((a) => a.source === "auto");
  // The tile says "days", so weekly habits (streaks in weeks) are left out.
  const longest = habits
    .filter((h) => h.unit === "day")
    .reduce<HabitProgress | null>((top, h) => (!top || h.current > top.current ? h : top), null);

  return {
    habits,
    tracks,
    stats: {
      checkins30: checkins.filter((c) => c.date >= windowStart).length,
      longestCurrent: longest && longest.current > 0 ? { days: longest.current, habit: longest.name } : null,
      lessonsDone: tracks.filter((t) => t.type !== "reading").reduce((sum, t) => sum + t.doneDays, 0),
      readingsDone: tracks.filter((t) => t.type === "reading").reduce((sum, t) => sum + t.doneDays, 0),
      // Reading reflections plus reflections on the principle of the day.
      reflections: Number(reflectionCount.count) + Number(principleReflections.count),
      multipleChoice: {
        correct: multipleChoice.filter((a) => a.is_correct).length,
        total: multipleChoice.length,
      },
      openReviews: attemptRows.filter((a) => a.source === "ai").length,
    },
  };
}

export type Progress = Awaited<ReturnType<typeof getProgress>>;

/**
 * "Your year" on Progress (lib/progress/year.ts): every habit's last 53 weeks,
 * archived ones too, in three queries. habitParam (?habit=) picks one active
 * habit; anything else shows all of them.
 */
export async function getYear(user: { id: string; timezone: string }, habitParam: unknown) {
  const today = todayIn(user.timezone);
  const start = yearStart(today);
  const local = (date: Date) => todayIn(user.timezone, date);

  const habitRows = await db
    .selectFrom("habits")
    .select(["id", "name", "schedule", "weekly_target", "created_at", "archived_at"])
    .where("user_id", "=", user.id)
    .orderBy("created_at")
    .execute();
  const ids = habitRows.map((h) => h.id);
  const [checkins, rests] = ids.length
    ? await Promise.all([
        db
          .selectFrom("habit_checkins")
          .select(["habit_id", "date", "note"])
          .where("habit_id", "in", ids)
          .where("date", ">=", start)
          .where("date", "<=", today)
          .execute(),
        db
          .selectFrom("habit_rest_days")
          .select(["habit_id", "date"])
          .where("habit_id", "in", ids)
          .where("date", ">=", start)
          .where("date", "<=", today)
          .execute(),
      ])
    : [[], []];

  const habits = habitRows.map((h) => {
    const own = checkins.filter((c) => c.habit_id === h.id);
    const year: YearHabit = {
      id: h.id,
      schedule: h.schedule,
      weeklyTarget: h.weekly_target,
      createdOn: local(h.created_at),
      archivedOn: h.archived_at ? local(h.archived_at) : null,
      checkins: new Set(own.map((c) => c.date)),
      rests: new Set(rests.filter((r) => r.habit_id === h.id).map((r) => r.date)),
      notes: new Map(own.flatMap((c) => (c.note ? [[c.date, c.note] as const] : []))),
    };
    return { name: h.name, active: h.archived_at === null, year };
  });

  const active = habits.filter((h) => h.active).map((h) => ({ id: h.year.id, name: h.name }));
  // "Your patterns" (lib/progress/patterns.ts) always look at every habit, whichever one is picked.
  const found = patterns(habits.map((h) => ({ ...h.year, name: h.name })), today);
  const picked = habits.find((h) => h.active && h.year.id === habitParam);
  if (picked) {
    return { today, start, active, habit: { id: picked.year.id, name: picked.name }, days: habitYearDays(picked.year, today), patterns: found } as const;
  }
  const days = yearDays(habits.map((h) => h.year), today);
  return { today, start, active, habit: null, days, summary: yearSummary(days, today), patterns: found } as const;
}

export type Year = Awaited<ReturnType<typeof getYear>>;
