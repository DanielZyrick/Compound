import { describe, expect, it } from "vitest";
import { trackRecap, type RecapInput } from "./recap";

const base: RecapInput = {
  type: "skill",
  startDate: "2026-11-28",
  finishedOn: "2026-12-04",
  totalDays: 7,
  firstAnswers: [],
  mistakes: [],
  reflections: 0,
};

describe("trackRecap", () => {
  it("counts the days from start to finish, both included", () => {
    expect(trackRecap(base).tookDays).toBe(7);
    expect(trackRecap({ ...base, finishedOn: "2026-12-10" }).tookDays).toBe(13);
  });

  it("says 1 day when finished on (or before) the start date", () => {
    expect(trackRecap({ ...base, finishedOn: "2026-11-28" }).tookDays).toBe(1);
    expect(trackRecap({ ...base, finishedOn: "2026-11-27" }).tookDays).toBe(1);
  });

  it("counts answers, first-time right answers, mistakes and fixes", () => {
    const recap = trackRecap({
      ...base,
      firstAnswers: [{ isCorrect: true }, { isCorrect: false }, { isCorrect: false }, { isCorrect: true }],
      mistakes: [
        { fixedLater: true, fixedInPractice: false },
        { fixedLater: false, fixedInPractice: false },
      ],
    });
    expect(recap.exercises).toEqual({ answered: 4, rightFirstTime: 2, mistakes: 2, fixed: 1 });
    expect(recap.reflections).toBeNull();
  });

  it("counts a mistake fixed both later and in practice once", () => {
    const recap = trackRecap({
      ...base,
      firstAnswers: [{ isCorrect: false }],
      mistakes: [{ fixedLater: true, fixedInPractice: true }],
    });
    expect(recap.exercises?.fixed).toBe(1);
  });

  it("counts a choice saved as wrong but re-graded right (not a mistake) as right", () => {
    // The answer row says false; collectMistakes re-grades it and finds no mistake.
    const recap = trackRecap({ ...base, firstAnswers: [{ isCorrect: false }], mistakes: [] });
    expect(recap.exercises?.rightFirstTime).toBe(1);
  });

  it("leaves ungraded answers (demo mode) out of the right count, but counts them as answered", () => {
    const recap = trackRecap({ ...base, firstAnswers: [{ isCorrect: null }, { isCorrect: true }] });
    expect(recap.exercises).toEqual({ answered: 2, rightFirstTime: 1, mistakes: 0, fixed: 0 });
  });

  it("gives thinking tracks the same exercise numbers", () => {
    expect(trackRecap({ ...base, type: "thinking", firstAnswers: [{ isCorrect: true }] }).exercises?.answered).toBe(1);
  });

  it("gives reading tracks their reflections and no exercise numbers", () => {
    const recap = trackRecap({ ...base, type: "reading", reflections: 5, firstAnswers: [{ isCorrect: true }] });
    expect(recap.exercises).toBeNull();
    expect(recap.reflections).toBe(5);
  });
});
