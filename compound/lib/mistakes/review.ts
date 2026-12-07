import { addDays } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import { MAX_PRACTICE_PER_MISTAKE } from "./practice";

// Where a mistake stands, worked out from its history (never stored, like
// streaks): fixing it isn't the end. A week after it's fixed it comes back
// once as a "check-back": a fresh exercise on the same idea. Right, and it's
// learned for good; wrong, and it's a mistake to review again, with a fresh
// set of practice exercises, then another check a week after the next fix.

/** Days from a fix to its check-back. */
export const CHECK_AFTER_DAYS = 7;

/** A practice exercise's history, as the stage needs it. */
export type PracticeEvent = {
  id: string;
  createdAt: Date;
  answered: boolean;
  answeredAt: Date | null;
  /** null: not graded (demo mode), which never fixes or fails anything. */
  isCorrect: boolean | null;
};

export type ReviewStage =
  /** To review. `practice` says what Practice can do; `afterCheck` when a check-back brought it back. */
  | { kind: "review"; practice: "ready" | "waiting" | "used_up"; afterCheck: boolean }
  /** Fixed; it comes back on `checkOn`. */
  | { kind: "fixed"; fixedOn: CalendarDate; checkOn: CalendarDate }
  /** The check-back is due: one more try. */
  | { kind: "check_due"; fixedOn: CalendarDate }
  /** The check-back exercise is written and waiting for an answer. */
  | { kind: "checking" }
  /** Right on the check-back: done for good. */
  | { kind: "learned"; learnedOn: CalendarDate };

export type ReviewHistory = {
  /** When a later try in the lesson got it right (fixed later), if one did. */
  fixedLaterAt: Date | null;
  /** Its practice exercises, any order. */
  practice: PracticeEvent[];
};

/**
 * A mistake's stage today, and which of its practice exercises were
 * check-backs. `dateOf` turns a time into the user's own date.
 */
export function reviewStage(
  history: ReviewHistory,
  today: CalendarDate,
  dateOf: (time: Date) => CalendarDate,
): { stage: ReviewStage; checks: Set<string> } {
  type Walk =
    | { kind: "open"; round: PracticeEvent[]; afterCheck: boolean }
    | { kind: "fixed"; at: Date }
    | { kind: "checking"; fixedAt: Date }
    | { kind: "learned"; at: Date };
  let walk: Walk = { kind: "open", round: [], afterCheck: false };
  const checks = new Set<string>();

  // The lesson fix and the practice exercises, in the order they happened.
  // A practice exercise counts from when it was written.
  const events: ({ type: "lesson"; at: Date } | { type: "practice"; at: Date; row: PracticeEvent })[] = [
    ...(history.fixedLaterAt ? [{ type: "lesson" as const, at: history.fixedLaterAt }] : []),
    ...history.practice.map((row) => ({ type: "practice" as const, at: row.createdAt, row })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  for (const event of events) {
    if (walk.kind === "learned") break;
    if (event.type === "lesson") {
      if (walk.kind === "open") walk = { kind: "fixed", at: event.at };
      continue;
    }
    const { row } = event;
    if (walk.kind === "open") {
      walk.round.push(row);
      if (row.isCorrect === true && row.answeredAt) walk = { kind: "fixed", at: row.answeredAt };
      continue;
    }
    // Written after the fix: a check-back.
    checks.add(row.id);
    const fixedAt: Date = walk.kind === "fixed" ? walk.at : walk.fixedAt;
    if (!row.answered) walk = { kind: "checking", fixedAt };
    else if (row.isCorrect === true) walk = { kind: "learned", at: row.answeredAt ?? row.createdAt };
    else if (row.isCorrect === false) walk = { kind: "open", round: [], afterCheck: true };
    // Not graded (demo mode): the check-back is still to do.
    else walk = { kind: "fixed", at: fixedAt };
  }

  switch (walk.kind) {
    case "open": {
      const practice = walk.round.some((r) => !r.answered)
        ? "waiting"
        : walk.round.length >= MAX_PRACTICE_PER_MISTAKE
          ? "used_up"
          : "ready";
      return { stage: { kind: "review", practice, afterCheck: walk.afterCheck }, checks };
    }
    case "fixed": {
      const fixedOn = dateOf(walk.at);
      const checkOn = addDays(fixedOn, CHECK_AFTER_DAYS);
      return { stage: today >= checkOn ? { kind: "check_due", fixedOn } : { kind: "fixed", fixedOn, checkOn }, checks };
    }
    case "checking":
      return { stage: { kind: "checking" }, checks };
    case "learned":
      return { stage: { kind: "learned", learnedOn: dateOf(walk.at) }, checks };
  }
}

/** Does it count as a mistake to review (Today, the track page, "To review")? */
export function needsReview(stage: ReviewStage): boolean {
  return stage.kind === "review" || stage.kind === "check_due" || stage.kind === "checking";
}

/** Was it settled today (fixed or learned), so its card stays in view until tomorrow? */
export function settledOn(stage: ReviewStage): CalendarDate | null {
  if (stage.kind === "fixed") return stage.fixedOn;
  if (stage.kind === "learned") return stage.learnedOn;
  return null;
}
