import { daysBetween } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import { workEndFor } from "./schedule";

// A finished goal's recap, at the top of its page once every step is done.
// Worked out from what's already saved (dates, steps, savings), never stored.
// The finish is measured against the deadline as it is now; if it was
// extended, `extension` also measures it against the first one.

export type GoalRecapInput = {
  startDate: CalendarDate;
  deadline: CalendarDate;
  /** The first deadline, if it was extended (null: never). */
  originalDeadline: CalendarDate | null;
  bufferDays: number;
  /** Each milestone's steps and the day each was done (null: not done). */
  milestones: { steps: { doneOn: CalendarDate | null }[] }[];
  targetCents: number | null;
  savedCents: number;
};

export type GoalRecap = {
  /** The day the last step was ticked. */
  finishedOn: CalendarDate;
  /** Days before the deadline (negative: after it). */
  daysBeforeDeadline: number;
  /** Calendar days from the start to the finish, both counted. */
  tookDays: number;
  bufferDays: number;
  /** Days the finish ran past the planned work end, at most the buffer. */
  bufferUsed: number;
  steps: number;
  milestones: number;
  /** Null when the goal has no savings target. */
  savings: { savedCents: number; targetCents: number; reached: boolean } | null;
  /** Null when the deadline was never extended. */
  extension: {
    /** The first deadline. */
    from: CalendarDate;
    /** How far the deadline moved. */
    days: number;
    /** Days before the first deadline (negative: after it). */
    daysBeforeFirst: number;
  } | null;
};

/** The recap, or null while a step is left (or there are none). */
export function goalRecap(goal: GoalRecapInput): GoalRecap | null {
  const steps = goal.milestones.flatMap((m) => m.steps);
  if (steps.length === 0 || steps.some((s) => s.doneOn === null)) return null;
  const finishedOn = steps.reduce((last, s) => (s.doneOn! > last ? s.doneOn! : last), steps[0].doneOn!);

  const workEnd = workEndFor(goal.deadline, goal.bufferDays);
  return {
    finishedOn,
    daysBeforeDeadline: daysBetween(finishedOn, goal.deadline),
    // Steps can be ticked before the start date; never show 0 or less.
    tookDays: Math.max(1, daysBetween(goal.startDate, finishedOn) + 1),
    bufferDays: goal.bufferDays,
    bufferUsed: Math.min(goal.bufferDays, Math.max(0, daysBetween(workEnd, finishedOn))),
    steps: steps.length,
    milestones: goal.milestones.length,
    savings:
      goal.targetCents === null
        ? null
        : { savedCents: goal.savedCents, targetCents: goal.targetCents, reached: goal.savedCents >= goal.targetCents },
    extension:
      goal.originalDeadline === null
        ? null
        : {
            from: goal.originalDeadline,
            days: daysBetween(goal.originalDeadline, goal.deadline),
            daysBeforeFirst: daysBetween(finishedOn, goal.originalDeadline),
          },
  };
}

/** "4 days before the deadline", "on the deadline", "1 day after the first deadline". */
export function describeFinish(daysBeforeDeadline: number, which = "the deadline"): string {
  if (daysBeforeDeadline === 0) return `on ${which}`;
  const n = Math.abs(daysBeforeDeadline);
  return `${n} ${n === 1 ? "day" : "days"} ${daysBeforeDeadline > 0 ? "before" : "after"} ${which}`;
}
