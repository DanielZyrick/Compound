import "server-only";
import { randomUUID } from "node:crypto";
import { sql, type Transaction } from "kysely";
import { todayIn } from "@/lib/dates/calendar";
import { isValidTimezone } from "@/lib/dates/timezone";
import { db } from "@/lib/db";
import type { CalendarDate, Database } from "@/lib/db/types";
import { DEFAULT_CATEGORIES } from "@/lib/money/categories";
import { repeatDayFor } from "@/lib/notes/repeat";
import { DEMO_HOURLY_CAP, DEMO_LIFETIME_HOURS, demoData, type DemoData, type DemoLessonTrack } from "./data";

// "Try the demo": creates a throwaway account filled with sample data. Called
// by the demo sign-in provider in auth.ts. Demo users never call the AI or
// Google (see runAiTask and lib/calendar), and they're deleted after a day.

export const DEMO_EMAIL_DOMAIN = "demo.compound.local";

/** Too many demos were started in the last hour. */
export class DemoBusyError extends Error {}

/** A date as a timestamp at midday UTC, for "done at" columns seeded from a calendar date. */
const middayOf = (date: CalendarDate) => new Date(`${date}T12:00:00Z`);

/**
 * Deletes demo accounts older than their lifetime. Everything they own goes
 * with them; transactions first, as in deleteUserData (lib/account/queries.ts).
 */
export async function deleteExpiredDemoUsers() {
  await db.transaction().execute(async (trx) => {
    const expired = trx
      .selectFrom("users")
      .select("id")
      .where("is_demo", "=", true)
      .where("created_at", "<", sql<Date>`now() - ${`${DEMO_LIFETIME_HOURS} hours`}::interval`);
    await trx.deleteFrom("transactions").where("user_id", "in", expired).execute();
    await trx.deleteFrom("users").where("id", "in", expired).execute();
  });
}

/** Creates a demo user with sample data, in the visitor's timezone if it's a valid one. */
export async function createDemoUser(timezone: unknown): Promise<{ id: string; email: string; name: string }> {
  await deleteExpiredDemoUsers();

  const recent = await db
    .selectFrom("users")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("is_demo", "=", true)
    .where("created_at", ">", sql<Date>`now() - interval '1 hour'`)
    .executeTakeFirstOrThrow();
  if (Number(recent.count) >= DEMO_HOURLY_CAP) throw new DemoBusyError();

  const zone = typeof timezone === "string" && isValidTimezone(timezone) ? timezone : "UTC";
  const data = demoData(todayIn(zone));

  return db.transaction().execute(async (trx) => {
    const user = await trx
      .insertInto("users")
      .values({
        email: `demo-${randomUUID()}@${DEMO_EMAIL_DOMAIN}`,
        name: data.user.name,
        timezone: zone,
        onboarded_at: new Date(),
        is_demo: true,
      })
      .returning(["id", "email"])
      .executeTakeFirstOrThrow();
    const userId = user.id;

    await trx.insertInto("focus_areas").values({ user_id: userId, ...data.focus }).execute();
    await trx
      .insertInto("profiles")
      .values({
        user_id: userId,
        role: data.profile.role,
        improve: data.profile.improve,
        skills: data.profile.skills,
        interests: data.profile.interests,
        daily_minutes: data.profile.dailyMinutes,
      })
      .execute();

    // Habits, each made on the day its history starts (the track's habit with the track).
    const habitRows = await trx
      .insertInto("habits")
      .values(data.habits.map((h) => ({ user_id: userId, name: h.name, schedule: h.schedule, weekly_target: h.weeklyTarget })))
      .returning(["id", "name"])
      .execute();
    const habitId = (name: string) => habitRows.find((h) => h.name === name)!.id;
    for (const h of data.habits) {
      await sql`update habits set created_at = now() - make_interval(days => ${h.startedDaysAgo}) where id = ${habitId(h.name)}`.execute(trx);
      // A finished track's habit, retired the day the track finished.
      if (h.retiredDaysAgo !== null) {
        await sql`update habits set archived_at = now() - make_interval(days => ${h.retiredDaysAgo}) where id = ${habitId(h.name)}`.execute(trx);
      }
    }
    await trx
      .insertInto("habit_checkins")
      .values(
        data.habits.flatMap((h) =>
          h.checkins.map((date) => ({
            habit_id: habitId(h.name),
            date,
            note: h.notes.find((n) => n.date === date)?.text ?? null,
          })),
        ),
      )
      .execute();
    await trx
      .insertInto("habit_rest_days")
      .values(data.habits.flatMap((h) => h.rests.map((date) => ({ habit_id: habitId(h.name), date }))))
      .execute();

    // The lesson tracks (the Python one going now, and the thinking one finished
    // earlier), each with its habit, finished lessons and answers.
    const trackHabit = (track: "skill" | "finished") => habitId(data.habits.find((h) => h.track === track)!.name);
    await saveLessonTrack(trx, userId, data.skillTrack, trackHabit("skill"));
    await saveLessonTrack(trx, userId, data.finishedTrack, trackHabit("finished"));

    // The reading track and its first reflection.
    const reading = data.readingTrack;
    const readingTrack = await trx
      .insertInto("tracks")
      .values({
        user_id: userId,
        title: reading.title,
        topic: reading.title,
        type: "reading",
        level: null,
        reading_plan: reading.planId,
        total_days: reading.days.length,
        start_date: reading.startDate,
        habit_id: null,
        plan_source: "fixed",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const readingDays = await trx
      .insertInto("track_days")
      .values(
        reading.days.map((d) => ({
          track_id: readingTrack.id,
          day_number: d.day,
          title: d.title,
          summary: d.summary,
          completed_at: d.completedOn ? middayOf(d.completedOn) : null,
        })),
      )
      .returning(["id", "day_number"])
      .execute();
    await trx
      .insertInto("reflections")
      .values({
        user_id: userId,
        track_day_id: readingDays.find((d) => d.day_number === reading.reflection.day)!.id,
        text: reading.reflection.text,
      })
      .execute();

    // The goals: the one under way, and one finished earlier.
    const goalId = await saveGoal(trx, userId, data.goal, {
      guide: JSON.stringify(data.goal.guide),
      targetCents: data.goal.targetCents,
      finishedOn: null,
    });
    await saveGoal(trx, userId, data.finishedGoal, { guide: null, targetCents: null, finishedOn: data.finishedGoal.finishedOn });

    // Money: the default categories (three with a budget), then the entries.
    const categories = await trx
      .insertInto("money_categories")
      .values(
        (["expense", "income"] as const).flatMap((kind) =>
          DEFAULT_CATEGORIES[kind].map((c, i) => ({
            user_id: userId,
            kind,
            name: c.name,
            icon: c.icon,
            position: i + 1,
            monthly_budget_cents: kind === "expense" ? (data.budgets[c.name] ?? null) : null,
          })),
        ),
      )
      .returning(["id", "kind", "name"])
      .execute();
    const categoryId = (kind: string, name: string) => categories.find((c) => c.kind === kind && c.name === name)!.id;
    // Repeating items, with their ids made here so transactions can point at them.
    const ruleId = new Map(data.recurring.map((r) => [r.key, randomUUID()]));
    await trx
      .insertInto("recurring_transactions")
      .values(
        data.recurring.map((r) => ({
          id: ruleId.get(r.key)!,
          user_id: userId,
          kind: r.kind,
          amount_cents: r.amountCents,
          category_id: categoryId(r.kind, r.category),
          note: r.note,
          day_of_month: r.dayOfMonth,
          starts_on: r.startsOn,
        })),
      )
      .execute();
    await trx
      .insertInto("transactions")
      .values(
        data.transactions.map((t) => ({
          user_id: userId,
          kind: t.kind,
          amount_cents: t.amountCents,
          category_id: categoryId(t.kind, t.category),
          note: t.note,
          occurred_on: t.occurredOn,
          goal_id: t.toGoal ? goalId : null,
          recurring_id: t.recurring ? ruleId.get(t.recurring)! : null,
        })),
      )
      .execute();

    await trx
      .insertInto("notes")
      .values(
        data.notes.map((n) => ({
          user_id: userId,
          title: n.title,
          body: n.body,
          pinned: n.pinned,
          color: n.color,
          due_on: n.dueOn,
          repeat: n.repeat ?? null,
          repeat_day: repeatDayFor(n.repeat ?? null, n.dueOn),
          done_at: n.doneOn ? middayOf(n.doneOn) : null,
        })),
      )
      .execute();

    const contacts = await trx
      .insertInto("contacts")
      .values(
        data.contacts.map((c) => ({
          user_id: userId,
          name: c.name,
          company: c.company,
          role: c.role,
          where_met: c.whereMet,
          email: c.email,
          notes: c.notes,
          follow_up_on: c.followUpOn,
          goal_id: c.linkedToGoal ? goalId : null,
        })),
      )
      .returning(["id", "name"])
      .execute();
    await trx
      .insertInto("contact_touchpoints")
      .values(
        data.contacts.flatMap((c) =>
          c.touchpoints.map((t) => ({
            contact_id: contacts.find((row) => row.name === c.name)!.id,
            happened_on: t.happenedOn,
            note: t.note,
          })),
        ),
      )
      .execute();

    // A sample calendar: demo users see example events, never Google.
    await trx
      .insertInto("calendar_connections")
      .values({ user_id: userId, google_email: "demo@example.com", refresh_token: "demo" })
      .execute();

    return { id: userId, email: user.email, name: data.user.name };
  });
}

type DemoGoal = Pick<DemoData["goal"], "title" | "why" | "details" | "startDate" | "deadline" | "bufferDays" | "milestones">;

/** Saves a demo goal with its milestones and steps; a finished one is marked completed on its last step's day. */
async function saveGoal(
  trx: Transaction<Database>,
  userId: string,
  g: DemoGoal,
  { guide, targetCents, finishedOn }: { guide: string | null; targetCents: number | null; finishedOn: CalendarDate | null },
): Promise<string> {
  const goal = await trx
    .insertInto("goals")
    .values({
      user_id: userId,
      title: g.title,
      why: g.why,
      details: g.details,
      start_date: g.startDate,
      deadline: g.deadline,
      buffer_days: g.bufferDays,
      plan_source: "demo",
      guide,
      target_cents: targetCents,
      ...(finishedOn ? { status: "completed" as const, completed_at: middayOf(finishedOn) } : {}),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const milestones = await trx
    .insertInto("goal_milestones")
    .values(
      g.milestones.map((m) => ({
        goal_id: goal.id,
        position: m.position,
        title: m.title,
        description: m.description,
        weight: m.weight,
        planned_due: m.plannedDue,
      })),
    )
    .returning(["id", "position"])
    .execute();
  await trx
    .insertInto("goal_steps")
    .values(
      g.milestones.flatMap((m) =>
        m.steps.map((s) => ({
          milestone_id: milestones.find((row) => row.position === m.position)!.id,
          position: s.position,
          title: s.title,
          done_on: s.doneOn,
        })),
      ),
    )
    .execute();
  return goal.id;
}

/** A demo skill or thinking track: its plan, finished lessons, answers and practice. Completed once every day is done. */
async function saveLessonTrack(trx: Transaction<Database>, userId: string, track: DemoLessonTrack, habitId: string) {
  const saved = await trx
    .insertInto("tracks")
    .values({
      user_id: userId,
      title: track.title,
      topic: track.topic,
      details: track.details,
      type: track.type,
      level: track.level,
      reading_plan: null,
      total_days: track.days.length,
      start_date: track.startDate,
      habit_id: habitId,
      status: track.days.every((d) => d.completedOn) ? "completed" : "active",
      plan_source: "demo",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const days = await trx
    .insertInto("track_days")
    .values(
      track.days.map((d) => ({
        track_id: saved.id,
        day_number: d.day,
        title: d.title,
        summary: d.summary,
        completed_at: d.completedOn ? middayOf(d.completedOn) : null,
      })),
    )
    .returning(["id", "day_number"])
    .execute();
  const finished = track.days.filter((d) => d.lesson);
  const lessons = await trx
    .insertInto("lessons")
    .values(
      finished.map((d) => ({
        track_day_id: days.find((row) => row.day_number === d.day)!.id,
        content: JSON.stringify(d.lesson),
        source: "demo" as const,
      })),
    )
    .returning(["id", "track_day_id"])
    .execute();
  await trx
    .insertInto("attempts")
    .values(
      finished.flatMap((d) => {
        const dayId = days.find((row) => row.day_number === d.day)!.id;
        const lessonId = lessons.find((l) => l.track_day_id === dayId)!.id;
        return d.lesson!.exercises.map((exercise, index) =>
          exercise.type === "multiple_choice"
            ? {
                lesson_id: lessonId,
                user_id: userId,
                exercise_index: index,
                answer: String(d.missed?.exercise === index ? d.missed.choice : exercise.answerIndex),
                is_correct: d.missed?.exercise !== index,
                feedback: exercise.explanation,
                better_version: null,
                source: "auto" as const,
              }
            : {
                lesson_id: lessonId,
                user_id: userId,
                exercise_index: index,
                answer: exercise.sampleAnswer,
                is_correct: null, // demo answers aren't graded
                feedback: "This is a demo account, so this answer wasn't sent to the AI for feedback.",
                better_version: null,
                source: "demo" as const,
              },
        );
      }),
    )
    .execute();

  // Practice on its mistakes, at the times it happened (the mistakes page works out each one's stage from them).
  if (track.practice.length > 0) {
    await trx
      .insertInto("practice_exercises")
      .values(
        track.practice.map((p) => ({
          user_id: userId,
          lesson_id: lessons.find((l) => l.track_day_id === days.find((row) => row.day_number === p.day)!.id)!.id,
          exercise_index: p.exercise,
          content: JSON.stringify(p.content),
          source: "demo" as const,
          answer: p.answer,
          is_correct: true,
          feedback: p.content.explanation,
          created_at: middayOf(p.writtenOn),
          answered_at: middayOf(p.answeredOn),
        })),
      )
      .execute();
  }
}
