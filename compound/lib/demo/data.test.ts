import { describe, expect, it } from "vitest";
import { addDays, weekdayOf } from "@/lib/dates/calendar";
import { habitStreaks } from "@/lib/habits/streaks";
import { goalPlanSchema } from "@/lib/goals/plan";
import { goalRecap } from "@/lib/goals/recap";
import { scheduleGoal } from "@/lib/goals/schedule";
import { lessonSchema } from "@/lib/lessons/schema";
import { collectMistakes } from "@/lib/mistakes/collect";
import { practiceSchema } from "@/lib/mistakes/practice";
import { reviewStage } from "@/lib/mistakes/review";
import { DEFAULT_CATEGORIES } from "@/lib/money/categories";
import { shiftMonth } from "@/lib/money/summary";
import { patterns } from "@/lib/progress/patterns";
import { trackRecap } from "@/lib/tracks/recap";
import { MAX_HABIT_NOTE } from "@/lib/validation/limits";
import { DEMO_HISTORY_DAYS, demoData, type DemoData } from "./data";

type LessonTrack = DemoData["skillTrack"];

// What lib/demo/create.ts saves, in the shapes the app's mistake logic reads.
const lessonId = (day: number) => `lesson-${day}`;
const lessonDays = (track: LessonTrack) =>
  track.days.filter((d) => d.lesson).map((d) => ({ lessonId: lessonId(d.day), dayNumber: d.day, dayTitle: d.title, lesson: d.lesson! }));
/** Each exercise's one saved answer: multiple choice graded, written answers not (demo). */
const firstAttempts = (track: LessonTrack) =>
  track.days.flatMap((d) =>
    (d.lesson?.exercises ?? []).map((exercise, index) => ({
      dayNumber: d.day,
      exerciseIndex: index,
      answer: exercise.type === "multiple_choice" ? String(d.missed?.exercise === index ? d.missed.choice : exercise.answerIndex) : exercise.sampleAnswer,
      isCorrect: exercise.type === "multiple_choice" ? d.missed?.exercise !== index : null,
      feedback: null,
      betterVersion: null,
      createdAt: new Date(),
    })),
  );
const practiceResults = (track: LessonTrack) =>
  track.practice.map((p) => ({ lessonId: lessonId(p.day), exerciseIndex: p.exercise, isCorrect: true }));
const midday = (date: string) => new Date(`${date}T12:00:00Z`);

// A few "todays", including month and year boundaries and a leap day.
const TODAYS = ["2026-11-19", "2026-03-01", "2027-01-01", "2028-02-29"];

describe.each(TODAYS)("demoData on %s", (today) => {
  const data = demoData(today);
  const yesterday = addDays(today, -1);
  const stageOf = (track: LessonTrack, day: number, exercise: number) =>
    reviewStage(
      {
        fixedLaterAt: null,
        practice: track.practice
          .filter((p) => p.day === day && p.exercise === exercise)
          .map((p, i) => ({ id: String(i), createdAt: midday(p.writtenOn), answered: true, answeredAt: midday(p.answeredOn), isCorrect: true })),
      },
      today,
      (time) => time.toISOString().slice(0, 10),
    ).stage;

  it("only puts check-ins in each habit's history (at most 12 weeks), never today", () => {
    for (const habit of data.habits) {
      expect(habit.startedDaysAgo).toBeLessThanOrEqual(DEMO_HISTORY_DAYS);
      for (const date of habit.checkins) {
        expect(date < today).toBe(true);
        expect(date >= addDays(today, -habit.startedDaysAgo)).toBe(true);
      }
    }
  });

  it("starts the track's habit with the track, so the days before it aren't misses", () => {
    for (const [kind, track] of [["skill", data.skillTrack], ["finished", data.finishedTrack]] as const) {
      const learn = data.habits.find((h) => h.track === kind)!;
      expect(addDays(today, -learn.startedDaysAgo)).toBe(track.startDate);
    }
  });

  it("has enough history for Your patterns: Saturday is Read's weakest day, and it comes back after misses", () => {
    const found = patterns(
      data.habits.map((h, i) => ({
        id: String(i),
        name: h.name,
        schedule: h.schedule,
        weeklyTarget: h.weeklyTarget,
        createdOn: addDays(today, -h.startedDaysAgo),
        archivedOn: h.retiredDaysAgo === null ? null : addDays(today, -h.retiredDaysAgo),
        checkins: new Set(h.checkins),
        rests: new Set(h.rests),
      })),
      today,
    );
    expect(found.find((p) => p.kind === "weekday")).toMatchObject({ worst: 6 });
    expect(found.some((p) => p.kind === "comeback")).toBe(true);
  });

  it("finished an earlier goal four weeks ago, before its deadline", () => {
    const g = data.finishedGoal;
    const steps = g.milestones.flatMap((m) => m.steps);
    for (const step of steps) expect(step.doneOn > g.startDate && step.doneOn < today).toBe(true);
    const recap = goalRecap({ ...g, originalDeadline: null, targetCents: null, savedCents: 0 });
    expect(recap).toMatchObject({ finishedOn: g.finishedOn });
    expect(g.finishedOn).toBe(addDays(today, -27));
    expect(g.finishedOn <= g.deadline).toBe(true);
  });

  it("gives the habits live streaks, so Today and Habits look used", () => {
    const streak = (name: string) => {
      const habit = data.habits.find((h) => h.name.startsWith(name))!;
      return habitStreaks(habit, habit.checkins, today).current;
    };
    expect(streak("Read 10 pages")).toBe(8);
    expect(streak("Go to the gym")).toBeGreaterThan(0);
    expect(streak("Learn:")).toBe(4);
  });

  it("puts every habit note on one of its check-ins, within the note limit", () => {
    const read = data.habits.find((h) => h.name === "Read 10 pages")!;
    expect(read.notes.length).toBeGreaterThan(0);
    for (const h of data.habits) {
      for (const note of h.notes) {
        expect(h.checkins).toContain(note.date);
        expect(note.text.length).toBeLessThanOrEqual(MAX_HABIT_NOTE);
      }
    }
  });

  it("gives Read one rest day, on a day it wasn't done and before its current streak", () => {
    const read = data.habits.find((h) => h.name === "Read 10 pages")!;
    expect(read.rests).toHaveLength(1);
    expect(read.checkins).not.toContain(read.rests[0]);
    expect(habitStreaks(read, read.checkins, today, read.rests).current).toBe(8);
    expect(data.habits.filter((h) => h.weeklyTarget !== null || h.track !== null).every((h) => h.rests.length === 0)).toBe(true);
  });

  it("has finished the Python track's first four days, one a day up to yesterday, with valid lessons", () => {
    const done = data.skillTrack.days.filter((d) => d.completedOn);
    expect(done.map((d) => d.day)).toEqual([1, 2, 3, 4]);
    expect(done.at(-1)!.completedOn).toBe(yesterday);
    for (const day of done) expect(lessonSchema("skill").safeParse(day.lesson).success).toBe(true);
    // Day 5 opens today, and the linked habit was ticked by those lessons.
    expect(data.skillTrack.days[4]).toMatchObject({ day: 5, completedOn: null, lesson: null });
    const learn = data.habits.find((h) => h.track === "skill")!;
    expect(learn.checkins).toEqual(done.map((d) => d.completedOn));
  });

  it("finished a seven-day thinking track 34 days ago, one day a day, with valid lessons", () => {
    const track = data.finishedTrack;
    expect(track.type).toBe("thinking");
    expect(track.days).toHaveLength(7);
    expect(track.days.map((d) => d.completedOn)).toEqual(track.days.map((_, i) => addDays(today, -40 + i)));
    for (const day of track.days) expect(lessonSchema("thinking").safeParse(day.lesson).success).toBe(true);
    // Its recap: started 40 days ago, took 7 days, one mistake (day 3), fixed.
    const mistakes = collectMistakes(lessonDays(track), firstAttempts(track), practiceResults(track));
    expect(mistakes.map((m) => [m.dayNumber, m.exerciseIndex, m.fixedInPractice])).toEqual([[3, 0, true]]);
    const recap = trackRecap({
      type: "thinking",
      startDate: track.startDate,
      finishedOn: track.days.at(-1)!.completedOn!,
      totalDays: track.days.length,
      firstAnswers: firstAttempts(track),
      mistakes,
      reflections: 0,
    });
    expect(recap).toMatchObject({
      finishedOn: addDays(today, -34),
      tookDays: 7,
      exercises: { answered: 21, rightFirstTime: 6, mistakes: 1, fixed: 1 },
    });
  });

  it("ticked the finished track's habit with its lessons, then retired it on the last one's day", () => {
    const learn = data.habits.find((h) => h.track === "finished")!;
    const lessonDays = data.finishedTrack.days.map((d) => d.completedOn);
    expect(learn.checkins).toEqual(lessonDays);
    expect(addDays(today, -learn.retiredDaysAgo!)).toBe(lessonDays.at(-1));
    // Only that habit is archived.
    expect(data.habits.filter((h) => h.retiredDaysAgo !== null)).toEqual([learn]);
    // Its record when archived: a 7-day streak.
    expect(habitStreaks(learn, learn.checkins, addDays(today, -learn.retiredDaysAgo!)).current).toBe(7);
  });

  it("got two multiple-choice questions wrong, and fixed the older one in practice", () => {
    const track = data.skillTrack;
    const mistakes = collectMistakes(lessonDays(track), firstAttempts(track), practiceResults(track));
    expect(mistakes.map((m) => [m.dayNumber, m.exerciseIndex, m.fixedInPractice])).toEqual([
      [4, 0, false],
      [2, 1, true],
    ]);
  });

  it("puts each mistake where it should stand today: fixed and coming back, to review, and learned", () => {
    // Day 2's fix was yesterday, so its check-back comes in six days; day 4's can be practised now.
    expect(stageOf(data.skillTrack, 2, 1)).toEqual({ kind: "fixed", fixedOn: yesterday, checkOn: addDays(yesterday, 7) });
    expect(stageOf(data.skillTrack, 4, 0)).toEqual({ kind: "review", practice: "ready", afterCheck: false });
    // The finished track's: fixed 37 days ago, right on its check-back a week later.
    expect(stageOf(data.finishedTrack, 3, 0)).toEqual({ kind: "learned", learnedOn: addDays(today, -30) });
  });

  it("writes each practice exercise for a real mistake, as a fresh exercise the schema accepts, answered right", () => {
    for (const track of [data.skillTrack, data.finishedTrack]) {
      const asked: string[] = [];
      for (const p of track.practice) {
        const day = track.days[p.day - 1];
        expect(day.missed?.exercise).toBe(p.exercise);
        const original = day.lesson!.exercises[p.exercise];
        expect(practiceSchema(original, asked).safeParse({ exercise: p.content }).success).toBe(true);
        expect(p.answer).toBe(String(p.content.answerIndex));
        expect(p.writtenOn > day.completedOn! && p.answeredOn >= p.writtenOn && p.answeredOn < today).toBe(true);
        asked.push(p.content.question);
      }
    }
  });

  it("has a goal plan that passes the AI schema and is on track", () => {
    const { goal } = data;
    const plan = {
      milestones: goal.milestones.map((m) => ({ ...m, steps: m.steps.map((s) => s.title) })),
      guide: goal.guide,
    };
    expect(goalPlanSchema.safeParse(plan).success).toBe(true);
    const schedule = scheduleGoal({
      startDate: goal.startDate,
      deadline: goal.deadline,
      bufferDays: goal.bufferDays,
      today,
      milestones: goal.milestones.map((m) => ({
        id: String(m.position),
        weight: m.weight,
        plannedDue: m.plannedDue,
        stepsDone: m.steps.filter((s) => s.doneOn).length,
        stepsTotal: m.steps.length,
      })),
    });
    expect(schedule.status).toBe("on_track");
    for (const step of goal.milestones.flatMap((m) => m.steps)) {
      if (step.doneOn) expect(step.doneOn < today).toBe(true);
    }
  });

  it("records money in whole cents, in real categories, with only income going to the goal", () => {
    for (const t of data.transactions) {
      expect(Number.isInteger(t.amountCents) && t.amountCents > 0).toBe(true);
      expect(DEFAULT_CATEGORIES[t.kind].map((c) => c.name)).toContain(t.category);
      if (t.toGoal) expect(t.kind).toBe("income");
      expect(t.occurredOn <= today).toBe(true);
    }
    for (const name of Object.keys(data.budgets)) {
      expect(DEFAULT_CATEGORIES.expense.map((c) => c.name)).toContain(name);
    }
  });

  it("adds each repeating item at most once a month (the unique index), never in the future, with one left to add", () => {
    // Month ends and starts are where a day falls back or a month is skipped.
    for (const day of ["2026-03-01", "2026-03-02", "2026-03-31", "2026-01-31", "2028-02-29", "2026-12-05", today]) {
      const sample = demoData(day);
      const thisMonth = day.slice(0, 7);
      for (const rule of sample.recurring) {
        expect(DEFAULT_CATEGORIES[rule.kind].map((c) => c.name)).toContain(rule.category);
        expect(rule.startsOn < day).toBe(true);
        const added = sample.transactions.filter((t) => t.recurring === rule.key);
        const months = added.map((t) => t.occurredOn.slice(0, 7));
        expect(new Set(months).size).toBe(months.length);
        for (const t of added) expect(t.occurredOn <= day).toBe(true);
      }
      // Every item was added in each of the two months before this one.
      for (const rule of sample.recurring) {
        const months = sample.transactions.filter((t) => t.recurring === rule.key).map((t) => t.occurredOn.slice(0, 7));
        expect(months).toEqual(expect.arrayContaining([shiftMonth(thisMonth, -2), shiftMonth(thisMonth, -1)]));
      }
      const music = sample.recurring.find((r) => r.key === "music")!;
      expect(sample.transactions.some((t) => t.recurring === "music" && t.occurredOn.startsWith(thisMonth))).toBe(false);
      expect(music.startsOn.slice(0, 7) < thisMonth).toBe(true);
    }
  });

  it("has an open repeating to-do with a due date, so Notes shows one", () => {
    expect(data.notes.some((n) => n.repeat === "weekly" && n.dueOn !== null && !n.doneOn)).toBe(true);
  });

  it("has Call Mom on Sunday due on the next Sunday after today, whatever day it is", () => {
    // 2026-12-27 is a Sunday: every day of that week and the Sunday itself.
    for (let offset = 0; offset < 8; offset++) {
      const day = addDays("2026-12-27", offset);
      const call = demoData(day).notes.find((n) => n.title === "Call Mom on Sunday")!;
      expect(weekdayOf(call.dueOn!)).toBe(0);
      expect(call.dueOn! > day && call.dueOn! <= addDays(day, 7)).toBe(true);
    }
  });

  it("has a note due today and a contact to follow up with, so Today's cards show", () => {
    expect(data.notes.some((n) => n.dueOn === today && !n.doneOn)).toBe(true);
    expect(data.contacts.some((c) => c.followUpOn <= today)).toBe(true);
  });
});
