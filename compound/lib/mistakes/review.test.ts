import { describe, expect, it } from "vitest";
import { todayIn } from "@/lib/dates/calendar";
import { MAX_PRACTICE_PER_MISTAKE } from "./practice";
import { needsReview, reviewStage, settledOn, type PracticeEvent } from "./review";

// Times are in UTC; dates are worked out in Manila (UTC+8), as for a user there.
const dateOf = (time: Date) => todayIn("Asia/Manila", time);
const at = (iso: string) => new Date(iso);
let n = 0;
const row = (createdAt: string, answer?: { at: string; isCorrect: boolean | null }): PracticeEvent => ({
  id: `p${++n}`,
  createdAt: at(createdAt),
  answered: answer !== undefined,
  answeredAt: answer ? at(answer.at) : null,
  isCorrect: answer ? answer.isCorrect : null,
});
const stageOf = (practice: PracticeEvent[], today: string, fixedLaterAt: string | null = null) =>
  reviewStage({ fixedLaterAt: fixedLaterAt ? at(fixedLaterAt) : null, practice }, today, dateOf).stage;

describe("reviewStage", () => {
  it("starts as a mistake to review, ready to practise", () => {
    expect(stageOf([], "2026-12-01")).toEqual({ kind: "review", practice: "ready", afterCheck: false });
  });

  it("waits for an unanswered exercise, and runs out after the limit", () => {
    expect(stageOf([row("2026-12-01T01:00Z")], "2026-12-01")).toMatchObject({ practice: "waiting" });
    const wrongs = Array.from({ length: MAX_PRACTICE_PER_MISTAKE }, () =>
      row("2026-12-01T01:00Z", { at: "2026-12-01T01:05Z", isCorrect: false }),
    );
    expect(stageOf(wrongs, "2026-12-01")).toMatchObject({ practice: "used_up" });
  });

  it("is fixed by a right practice answer, then due for a check-back a week later (in the user's dates)", () => {
    // 20:00 UTC on Nov 30 is Dec 1 in Manila.
    const practice = [row("2026-11-30T19:00Z", { at: "2026-11-30T20:00Z", isCorrect: true })];
    expect(stageOf(practice, "2026-12-07")).toEqual({ kind: "fixed", fixedOn: "2026-12-01", checkOn: "2026-12-08" });
    expect(stageOf(practice, "2026-12-08")).toEqual({ kind: "check_due", fixedOn: "2026-12-01" });
    expect(stageOf(practice, "2027-01-20")).toMatchObject({ kind: "check_due" });
  });

  it("is fixed by a later right try in the lesson, too", () => {
    expect(stageOf([], "2026-12-03", "2026-12-01T02:00Z")).toMatchObject({ kind: "fixed", checkOn: "2026-12-08" });
  });

  it("marks the exercise written after the fix as the check-back, and waits for its answer", () => {
    const fix = row("2026-12-01T01:00Z", { at: "2026-12-01T01:05Z", isCorrect: true });
    const check = row("2026-12-08T01:00Z");
    const { stage, checks } = reviewStage({ fixedLaterAt: null, practice: [check, fix] }, "2026-12-08", dateOf);
    expect(stage).toEqual({ kind: "checking" });
    expect([...checks]).toEqual([check.id]);
  });

  it("is learned for good when the check-back is right", () => {
    const practice = [
      row("2026-12-01T01:00Z", { at: "2026-12-01T01:05Z", isCorrect: true }),
      row("2026-12-08T01:00Z", { at: "2026-12-08T01:05Z", isCorrect: true }),
    ];
    expect(stageOf(practice, "2027-03-01")).toEqual({ kind: "learned", learnedOn: "2026-12-08" });
  });

  it("goes back to review, with a fresh set of practice, when the check-back is wrong", () => {
    const fixAndFail = [
      row("2026-12-01T01:00Z", { at: "2026-12-01T01:01Z", isCorrect: false }),
      row("2026-12-01T01:02Z", { at: "2026-12-01T01:03Z", isCorrect: false }),
      row("2026-12-01T01:04Z", { at: "2026-12-01T01:05Z", isCorrect: true }), // 3rd: the limit
      row("2026-12-08T01:00Z", { at: "2026-12-08T01:05Z", isCorrect: false }), // the check
    ];
    expect(stageOf(fixAndFail, "2026-12-08")).toEqual({ kind: "review", practice: "ready", afterCheck: true });

    // Fixed again: another check-back a week after the new fix.
    const fixedAgain = [...fixAndFail, row("2026-12-09T01:00Z", { at: "2026-12-09T01:05Z", isCorrect: true })];
    expect(stageOf(fixedAgain, "2026-12-10")).toMatchObject({ kind: "fixed", checkOn: "2026-12-16" });
  });

  it("keeps the check-back due when its answer isn't graded (demo mode)", () => {
    const practice = [
      row("2026-12-01T01:00Z", { at: "2026-12-01T01:05Z", isCorrect: true }),
      row("2026-12-08T01:00Z", { at: "2026-12-08T01:05Z", isCorrect: null }),
    ];
    expect(stageOf(practice, "2026-12-08")).toEqual({ kind: "check_due", fixedOn: "2026-12-01" });
  });

  it("never fixes on an ungraded practice answer", () => {
    expect(stageOf([row("2026-12-01T01:00Z", { at: "2026-12-01T01:05Z", isCorrect: null })], "2026-12-20")).toEqual({
      kind: "review",
      practice: "ready",
      afterCheck: false,
    });
  });

  it("takes the first fix: a lesson retry after a practice fix changes nothing", () => {
    const practice = [row("2026-12-01T01:00Z", { at: "2026-12-01T01:05Z", isCorrect: true })];
    expect(stageOf(practice, "2026-12-02", "2026-12-02T03:00Z")).toMatchObject({ fixedOn: "2026-12-01" });
  });
});

describe("needsReview and settledOn", () => {
  it("counts what's to review, a check-back due, and one being checked", () => {
    expect(needsReview({ kind: "review", practice: "ready", afterCheck: false })).toBe(true);
    expect(needsReview({ kind: "check_due", fixedOn: "2026-12-01" })).toBe(true);
    expect(needsReview({ kind: "checking" })).toBe(true);
    expect(needsReview({ kind: "fixed", fixedOn: "2026-12-01", checkOn: "2026-12-08" })).toBe(false);
    expect(needsReview({ kind: "learned", learnedOn: "2026-12-08" })).toBe(false);
  });

  it("says when a fix or a check-back settled it", () => {
    expect(settledOn({ kind: "fixed", fixedOn: "2026-12-01", checkOn: "2026-12-08" })).toBe("2026-12-01");
    expect(settledOn({ kind: "learned", learnedOn: "2026-12-08" })).toBe("2026-12-08");
    expect(settledOn({ kind: "checking" })).toBeNull();
  });
});
