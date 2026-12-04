import "server-only";
import { db } from "@/lib/db";
import type { CalendarDate } from "@/lib/db/types";
import { currentTrackDay, nextTrackDay } from "./progress";

/** The user's tracks, newest first, with how many days of each are done. */
export async function getTracks(userId: string) {
  const tracks = await db
    .selectFrom("tracks")
    .leftJoin("track_days", "track_days.track_id", "tracks.id")
    .select((eb) => [
      "tracks.id",
      "tracks.title",
      "tracks.topic",
      "tracks.type",
      "tracks.level",
      "tracks.total_days",
      "tracks.status",
      "tracks.plan_source",
      eb.fn.count<string>("track_days.completed_at").as("doneDays"),
      // When the last day was done: for a finished track, when it was finished.
      eb.fn.max("track_days.completed_at").as("lastDoneAt"),
    ])
    .where("tracks.user_id", "=", userId)
    .where("tracks.status", "!=", "archived")
    .groupBy("tracks.id")
    .orderBy("tracks.created_at", "desc")
    .execute();

  return tracks.map(({ lastDoneAt, ...t }) => ({
    ...t,
    doneDays: Number(t.doneDays),
    lastDoneAt: lastDoneAt ? new Date(lastDoneAt as string | Date) : null,
  }));
}

/** The day numbers of a track that are done, for the "open early" rule. */
export async function completedDayNumbers(trackId: string): Promise<Set<number>> {
  const rows = await db
    .selectFrom("track_days")
    .select("day_number")
    .where("track_id", "=", trackId)
    .where("completed_at", "is not", null)
    .execute();
  return new Set(rows.map((r) => r.day_number));
}

/** One of the user's tracks with its plan, or undefined if it isn't theirs. */
export async function getTrack(userId: string, trackId: string, today: CalendarDate) {
  const track = await db
    .selectFrom("tracks")
    .leftJoin("habits", "habits.id", "tracks.habit_id")
    .select([
      "tracks.id",
      "tracks.title",
      "tracks.topic",
      "tracks.details",
      "tracks.type",
      "tracks.level",
      "tracks.total_days",
      "tracks.start_date",
      "tracks.status",
      "tracks.plan_source",
      "habits.name as habit_name",
      "habits.archived_at as habit_archived_at",
    ])
    .where("tracks.id", "=", trackId)
    .where("tracks.user_id", "=", userId)
    .executeTakeFirst();
  if (!track) return undefined;

  const days = await db
    .selectFrom("track_days")
    .select(["day_number", "title", "summary", "completed_at"])
    .where("track_id", "=", trackId)
    .orderBy("day_number")
    .execute();

  const completedDays = new Set(days.filter((d) => d.completed_at !== null).map((d) => d.day_number));
  return {
    ...track,
    days,
    completedDays,
    calendarDay: currentTrackDay(track.start_date, today, track.total_days),
    nextDay: nextTrackDay(track.total_days, completedDays),
  };
}

/** The user's archived tracks, newest first, for Learn's Archived list. */
export function getArchivedTracks(userId: string) {
  return db
    .selectFrom("tracks")
    .select(["id", "title"])
    .where("user_id", "=", userId)
    .where("status", "=", "archived")
    .orderBy("created_at", "desc")
    .execute();
}

/**
 * What a finished track's recap needs beyond the track itself: the first
 * answer to each exercise (graded or not) and the reflections, by day. Two
 * queries side by side; the caller has already checked the track is the user's.
 */
export async function getTrackRecapData(userId: string, trackId: string) {
  const [firstAnswers, reflections] = await Promise.all([
    db
      .selectFrom("attempts")
      .innerJoin("lessons", "lessons.id", "attempts.lesson_id")
      .innerJoin("track_days", "track_days.id", "lessons.track_day_id")
      .distinctOn(["attempts.lesson_id", "attempts.exercise_index"])
      .select(["attempts.lesson_id", "attempts.exercise_index", "attempts.is_correct as isCorrect"])
      .where("track_days.track_id", "=", trackId)
      .where("attempts.user_id", "=", userId)
      .orderBy("attempts.lesson_id")
      .orderBy("attempts.exercise_index")
      .orderBy("attempts.created_at")
      .orderBy("attempts.id")
      .execute(),
    db
      .selectFrom("reflections")
      .innerJoin("track_days", "track_days.id", "reflections.track_day_id")
      .select(["track_days.day_number as dayNumber", "track_days.title", "reflections.text"])
      .where("track_days.track_id", "=", trackId)
      .where("reflections.user_id", "=", userId)
      .orderBy("track_days.day_number")
      .execute(),
  ]);
  return { firstAnswers, reflections };
}
