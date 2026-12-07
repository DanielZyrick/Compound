import { describe, expect, it } from "vitest";
import { describeFinish, goalRecap, type GoalRecapInput } from "./recap";

// Nov 1 to Nov 30 with 5 buffer days: work is planned to end on Nov 25.
const goal = (doneOn: (string | null)[][], extra: Partial<GoalRecapInput> = {}): GoalRecapInput => ({
  startDate: "2026-11-01",
  deadline: "2026-11-30",
  originalDeadline: null,
  bufferDays: 5,
  milestones: doneOn.map((steps) => ({ steps: steps.map((d) => ({ doneOn: d })) })),
  targetCents: null,
  savedCents: 0,
  ...extra,
});

describe("goalRecap", () => {
  it("is null while a step is left, or with no steps", () => {
    expect(goalRecap(goal([["2026-11-03", null]]))).toBeNull();
    expect(goalRecap(goal([]))).toBeNull();
  });

  it("finishes on the day the last step was ticked, in any order", () => {
    const recap = goalRecap(goal([["2026-11-20", "2026-11-05"], ["2026-11-10"]]))!;
    expect(recap).toMatchObject({ finishedOn: "2026-11-20", tookDays: 20, steps: 3, milestones: 2 });
  });

  it("uses no buffer when it finishes by the planned work end", () => {
    expect(goalRecap(goal([["2026-11-25"]]))).toMatchObject({ daysBeforeDeadline: 5, bufferUsed: 0, bufferDays: 5 });
  });

  it("counts buffer days for a finish past the work end, up to the buffer", () => {
    expect(goalRecap(goal([["2026-11-27"]]))).toMatchObject({ daysBeforeDeadline: 3, bufferUsed: 2 });
    expect(goalRecap(goal([["2026-11-30"]]))).toMatchObject({ daysBeforeDeadline: 0, bufferUsed: 5 });
    // After the deadline: all of the buffer, and the days after.
    expect(goalRecap(goal([["2026-12-02"]]))).toMatchObject({ daysBeforeDeadline: -2, bufferUsed: 5 });
  });

  it("measures against the deadline as it is now, after an extension", () => {
    expect(goalRecap(goal([["2026-12-02"]], { deadline: "2026-12-10" }))).toMatchObject({ daysBeforeDeadline: 8, bufferUsed: 0 });
  });

  it("has no extension when the deadline never moved", () => {
    expect(goalRecap(goal([["2026-11-20"]]))?.extension).toBeNull();
  });

  it("also measures against the first deadline after an extension", () => {
    // First due Nov 30, moved to Dec 10; finished Dec 2: after the first one.
    expect(goalRecap(goal([["2026-12-02"]], { originalDeadline: "2026-11-30", deadline: "2026-12-10" }))?.extension).toEqual({
      from: "2026-11-30",
      days: 10,
      daysBeforeFirst: -2,
    });
    // Finished Nov 28: early even for the first deadline.
    expect(
      goalRecap(goal([["2026-11-28"]], { originalDeadline: "2026-11-30", deadline: "2026-12-10" }))?.extension?.daysBeforeFirst,
    ).toBe(2);
  });

  it("says 1 day when every step was done on (or before) the start", () => {
    expect(goalRecap(goal([["2026-10-30"]]))?.tookDays).toBe(1);
  });

  it("includes savings only with a target, and says whether it was reached", () => {
    expect(goalRecap(goal([["2026-11-10"]]))?.savings).toBeNull();
    expect(goalRecap(goal([["2026-11-10"]], { targetCents: 3_000_000, savedCents: 3_000_000 }))?.savings).toEqual({
      savedCents: 3_000_000,
      targetCents: 3_000_000,
      reached: true,
    });
    expect(goalRecap(goal([["2026-11-10"]], { targetCents: 3_000_000, savedCents: 2_500_000 }))?.savings?.reached).toBe(false);
  });
});

describe("describeFinish", () => {
  it("says before, on or after the deadline", () => {
    expect(describeFinish(4)).toBe("4 days before the deadline");
    expect(describeFinish(1)).toBe("1 day before the deadline");
    expect(describeFinish(0)).toBe("on the deadline");
    expect(describeFinish(-2)).toBe("2 days after the deadline");
    expect(describeFinish(-3, "the first one")).toBe("3 days after the first one");
    expect(describeFinish(0, "the first one")).toBe("on the first one");
  });
});
