import "server-only";
import { todayIn } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import { parseLesson } from "@/lib/lessons/queries";
import type { LessonContent } from "@/lib/lessons/schema";
import {
  collectMistakes,
  type Mistake,
  type MistakeAttempt,
  type MistakeDay,
  type PracticeResult,
} from "./collect";
import { parsePractice } from "./practice";
import { needsReview, reviewStage, type PracticeEvent, type ReviewStage } from "./review";

/** A mistake with where it stands today (lib/mistakes/review.ts). */
export type StagedMistake = Mistake & {
  stage: ReviewStage;
  /** Its practice exercises that were check-backs. */
  checks: ReadonlySet<string>;
};

type User = { id: string; timezone: string };

/** Each mistake's stage, from its practice exercises (any order), in the user's dates. */
function withStages(
  mistakes: Mistake[],
  practice: (PracticeEvent & { lessonId: string; exerciseIndex: number })[],
  timezone: string,
): StagedMistake[] {
  const today = todayIn(timezone);
  const dateOf = (time: Date) => todayIn(timezone, time);
  return mistakes.map((m) => {
    const mine = practice.filter((p) => p.lessonId === m.lessonId && p.exerciseIndex === m.exerciseIndex);
    const { stage, checks } = reviewStage({ fixedLaterAt: m.fixedLaterAt, practice: mine }, today, dateOf);
    return { ...m, stage, checks };
  });
}

/** Practice rows as the mistakes page and the actions read them, oldest first. */
function practiceQuery(userId: string) {
  return db
    .selectFrom("practice_exercises")
    .select([
      "practice_exercises.id",
      "practice_exercises.lesson_id",
      "practice_exercises.exercise_index",
      "practice_exercises.content",
      "practice_exercises.source",
      "practice_exercises.answer",
      "practice_exercises.is_correct",
      "practice_exercises.feedback",
      "practice_exercises.better_version",
      "practice_exercises.answered_at",
      "practice_exercises.created_at",
    ])
    .where("practice_exercises.user_id", "=", userId)
    .orderBy("practice_exercises.created_at")
    .orderBy("practice_exercises.id");
}

/** A practice exercise that passed validation, with its answer if given. */
export type PracticeRow = NonNullable<ReturnType<typeof toPractice>>;

function toPractice(row: Awaited<ReturnType<ReturnType<typeof practiceQuery>["execute"]>>[number]) {
  const exercise = parsePractice(row.content);
  if (!exercise) return null;
  return {
    id: row.id,
    lessonId: row.lesson_id,
    exerciseIndex: row.exercise_index,
    exercise,
    source: row.source,
    answer: row.answer,
    isCorrect: row.is_correct,
    feedback: row.feedback,
    betterVersion: row.better_version,
    answered: row.answered_at !== null,
    answeredAt: row.answered_at,
    createdAt: row.created_at,
  };
}

/** Every answer the user gave, with its lesson and track, oldest first. */
function attemptsQuery(userId: string) {
  return db
    .selectFrom("attempts")
    .innerJoin("lessons", "lessons.id", "attempts.lesson_id")
    .innerJoin("track_days", "track_days.id", "lessons.track_day_id")
    .innerJoin("tracks", "tracks.id", "track_days.track_id")
    .select([
      "tracks.id as track_id",
      "tracks.type",
      "track_days.day_number",
      "track_days.title as day_title",
      "lessons.id as lesson_id",
      "lessons.content",
      "attempts.exercise_index",
      "attempts.answer",
      "attempts.is_correct",
      "attempts.feedback",
      "attempts.better_version",
      "attempts.created_at",
    ])
    .where("tracks.user_id", "=", userId)
    .where("attempts.user_id", "=", userId)
    .orderBy("attempts.created_at")
    .orderBy("attempts.id");
}

type AttemptRow = Awaited<ReturnType<ReturnType<typeof attemptsQuery>["execute"]>>[number];

/**
 * Each track's mistakes, from its answers (in order) and its practice
 * results. Each lesson comes back once per answer: it's parsed once, and a
 * lesson that fails validation is left out, with its answers.
 */
function mistakesByTrack(rows: AttemptRow[], practice: PracticeResult[]): Map<string, Mistake[]> {
  const days = new Map<string, MistakeDay | null>();
  const byTrack = new Map<string, { days: MistakeDay[]; attempts: MistakeAttempt[] }>();
  for (const row of rows) {
    if (!days.has(row.lesson_id)) {
      const lesson: LessonContent | null = parseLesson(row.type, row.content);
      const day = lesson && { lessonId: row.lesson_id, dayNumber: row.day_number, dayTitle: row.day_title, lesson };
      days.set(row.lesson_id, day);
      if (day) {
        const track = byTrack.get(row.track_id) ?? { days: [], attempts: [] };
        track.days.push(day);
        byTrack.set(row.track_id, track);
      }
    }
    if (!days.get(row.lesson_id)) continue;
    byTrack.get(row.track_id)!.attempts.push({
      dayNumber: row.day_number,
      exerciseIndex: row.exercise_index,
      answer: row.answer,
      isCorrect: row.is_correct,
      feedback: row.feedback,
      betterVersion: row.better_version,
      createdAt: row.created_at,
    });
  }
  return new Map([...byTrack].map(([trackId, t]) => [trackId, collectMistakes(t.days, t.attempts, practice)]));
}

/**
 * A track's mistakes, each with its stage, and their practice exercises, or
 * undefined if it isn't the user's track. Three queries side by side: the
 * track, every answer the user gave in it with its lesson, and the practice
 * exercises.
 */
export async function getTrackMistakes(user: User, trackId: string) {
  const userId = user.id;
  const [track, rows, practiceRows] = await Promise.all([
    db
      .selectFrom("tracks")
      .select(["id", "title", "type", "status"])
      .where("id", "=", trackId)
      .where("user_id", "=", userId)
      .executeTakeFirst(),
    attemptsQuery(userId).where("tracks.id", "=", trackId).execute(),
    practiceQuery(userId)
      .innerJoin("lessons", "lessons.id", "practice_exercises.lesson_id")
      .innerJoin("track_days", "track_days.id", "lessons.track_day_id")
      .where("track_days.track_id", "=", trackId)
      .execute(),
  ]);
  if (!track) return undefined;

  const practice = practiceRows.map(toPractice).filter((p) => p !== null);
  const mistakes = mistakesByTrack(rows, practice.filter((p) => p.answered)).get(trackId) ?? [];
  return { track, mistakes: withStages(mistakes, practice, user.timezone), practice };
}

/**
 * How many mistakes each active track has left to review, for Today and
 * Week in review; tracks with none are left out. Only lessons with an answer
 * saved as wrong are loaded (every mistake has one), so this stays cheap
 * however many lessons the user has done.
 */
export async function getMistakeCounts(user: User): Promise<{ trackId: string; trackTitle: string; count: number }[]> {
  const userId = user.id;
  const withWrongAnswers = db
    .selectFrom("attempts")
    .select("lesson_id")
    .where("user_id", "=", userId)
    .where("is_correct", "=", false);
  const [tracks, rows, practiceRows] = await Promise.all([
    db
      .selectFrom("tracks")
      .select(["id", "title"])
      .where("user_id", "=", userId)
      .where("status", "=", "active")
      .where("type", "!=", "reading")
      .orderBy("created_at")
      .execute(),
    attemptsQuery(userId)
      .where("tracks.status", "=", "active")
      .where("lessons.id", "in", withWrongAnswers)
      .execute(),
    // Every practice exercise, for the stages (a check-back due counts too).
    db
      .selectFrom("practice_exercises")
      .select(["id", "lesson_id", "exercise_index", "is_correct", "answered_at", "created_at"])
      .where("user_id", "=", userId)
      .execute(),
  ]);

  const practice = practiceRows.map((p) => ({
    id: p.id,
    lessonId: p.lesson_id,
    exerciseIndex: p.exercise_index,
    isCorrect: p.is_correct,
    answered: p.answered_at !== null,
    answeredAt: p.answered_at,
    createdAt: p.created_at,
  }));
  const mistakes = mistakesByTrack(rows, practice.filter((p) => p.answered));
  return tracks.flatMap((track) => {
    const count = withStages(mistakes.get(track.id) ?? [], practice, user.timezone).filter((m) =>
      needsReview(m.stage),
    ).length;
    return count > 0 ? [{ trackId: track.id, trackTitle: track.title, count }] : [];
  });
}

/**
 * One mistake, for the practice actions: the lesson and its track (for the
 * prompt), the mistake itself (undefined if that exercise wasn't one), and
 * its practice exercises so far. Undefined if the lesson isn't the user's.
 */
export async function getMistake(user: User, lessonId: string, exerciseIndex: number) {
  const userId = user.id;
  const [lessonRow, attemptRows, practiceRows] = await Promise.all([
    db
      .selectFrom("lessons")
      .innerJoin("track_days", "track_days.id", "lessons.track_day_id")
      .innerJoin("tracks", "tracks.id", "track_days.track_id")
      .select([
        "lessons.content",
        "track_days.day_number",
        "track_days.title as day_title",
        "tracks.id as track_id",
        "tracks.title",
        "tracks.topic",
        "tracks.type",
        "tracks.level",
        "tracks.details",
      ])
      .where("lessons.id", "=", lessonId)
      .where("tracks.user_id", "=", userId)
      .executeTakeFirst(),
    db
      .selectFrom("attempts")
      .select(["answer", "is_correct", "feedback", "better_version", "created_at"])
      .where("lesson_id", "=", lessonId)
      .where("user_id", "=", userId)
      .where("exercise_index", "=", exerciseIndex)
      .orderBy("created_at")
      .orderBy("id")
      .execute(),
    practiceQuery(userId)
      .where("practice_exercises.lesson_id", "=", lessonId)
      .where("practice_exercises.exercise_index", "=", exerciseIndex)
      .execute(),
  ]);
  if (!lessonRow) return undefined;
  const lesson = parseLesson(lessonRow.type, lessonRow.content);
  const exercise = lesson?.exercises[exerciseIndex];
  if (!lesson || !exercise || lessonRow.type === "reading" || !lessonRow.level) return undefined;

  const [mistake] = collectMistakes(
    [{ lessonId, dayNumber: lessonRow.day_number, dayTitle: lessonRow.day_title, lesson }],
    attemptRows.map((a) => ({
      dayNumber: lessonRow.day_number,
      exerciseIndex,
      answer: a.answer,
      isCorrect: a.is_correct,
      feedback: a.feedback,
      betterVersion: a.better_version,
      createdAt: a.created_at,
    })),
  ).filter((m) => m.exerciseIndex === exerciseIndex);
  const practice = practiceRows.map(toPractice).filter((p) => p !== null);

  return {
    track: {
      id: lessonRow.track_id,
      title: lessonRow.title,
      topic: lessonRow.topic,
      type: lessonRow.type,
      level: lessonRow.level,
      details: lessonRow.details,
    },
    exercise,
    mistake: mistake && withStages([mistake], practice, user.timezone)[0],
    practice,
  };
}

/** A practice exercise the user owns, with its track's type and level (for feedback). */
export async function getOwnedPractice(userId: string, practiceId: string) {
  const row = await practiceQuery(userId)
    .innerJoin("lessons", "lessons.id", "practice_exercises.lesson_id")
    .innerJoin("track_days", "track_days.id", "lessons.track_day_id")
    .innerJoin("tracks", "tracks.id", "track_days.track_id")
    .select(["tracks.id as track_id", "tracks.type", "tracks.level"])
    .where("practice_exercises.id", "=", practiceId)
    .executeTakeFirst();
  if (!row) return undefined;
  const practice = toPractice(row);
  if (!practice || row.type === "reading" || !row.level) return undefined;
  return { ...practice, trackId: row.track_id, trackType: row.type, level: row.level };
}

/**
 * Which practice exercises were check-backs (written after their mistake was
 * fixed: lib/mistakes/review.ts), among the user's practice on these lessons.
 * For Week in review, which tells "fixed in practice" from "learned".
 */
export async function checkBackIds(userId: string, lessonIds: string[]): Promise<Set<string>> {
  if (lessonIds.length === 0) return new Set();
  const [practiceRows, attemptRows] = await Promise.all([
    db
      .selectFrom("practice_exercises")
      .select(["id", "lesson_id", "exercise_index", "is_correct", "answered_at", "created_at"])
      .where("user_id", "=", userId)
      .where("lesson_id", "in", lessonIds)
      .execute(),
    db
      .selectFrom("attempts")
      .select(["lesson_id", "exercise_index", "is_correct", "created_at"])
      .where("user_id", "=", userId)
      .where("lesson_id", "in", lessonIds)
      .orderBy("created_at")
      .orderBy("id")
      .execute(),
  ]);

  const checks = new Set<string>();
  const keys = new Set(practiceRows.map((p) => `${p.lesson_id}:${p.exercise_index}`));
  for (const key of keys) {
    const practice = practiceRows
      .filter((p) => `${p.lesson_id}:${p.exercise_index}` === key)
      .map((p) => ({
        id: p.id,
        createdAt: p.created_at,
        answered: p.answered_at !== null,
        answeredAt: p.answered_at,
        isCorrect: p.is_correct,
      }));
    // A later right try in the lesson fixes it too (practice only exists for a wrong first answer).
    const tries = attemptRows.filter((a) => `${a.lesson_id}:${a.exercise_index}` === key);
    const fixedLaterAt = tries.slice(1).find((a) => a.is_correct === true)?.created_at ?? null;
    // Which exercises were check-backs doesn't depend on today, only on the order of events.
    const result = reviewStage({ fixedLaterAt, practice }, "9999-12-31", () => "0000-01-01");
    for (const id of result.checks) checks.add(id);
  }
  return checks;
}
