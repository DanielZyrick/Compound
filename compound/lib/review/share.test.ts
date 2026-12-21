import { describe, expect, it } from "vitest";
import type { Weekday } from "@/lib/db/types";
import type { ReviewHabit, ReviewLesson } from "./week";
import { canShareYear, shareCard, shareFileName } from "./share";
import { reviewYear, type YearInput } from "./year";

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function habit(checkins: string[], createdOn = "2025-01-01"): ReviewHabit {
  return { id: "h1", name: "Read", schedule: EVERY_DAY, createdOn, archivedOn: null, checkins: new Set(checkins) };
}

function lesson(doneOn: string, trackType: ReviewLesson["trackType"] = "skill"): ReviewLesson {
  return { trackId: "t1", trackTitle: "Python", trackType, dayNumber: 1, dayTitle: "Lists", doneOn };
}

function review(overrides: Partial<YearInput> = {}) {
  return reviewYear({
    year: 2026,
    today: "2026-12-17",
    habits: [],
    lessons: [],
    steps: [],
    todos: [],
    touchpoints: [],
    practice: [],
    expenses: [],
    ...overrides,
  });
}

const days = (from: number, to: number, month: string) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${month}-${String(from + i).padStart(2, "0")}`);

describe("shareCard", () => {
  it("draws the year as counts: the sentence, three numbers and a bar per month", () => {
    const year = review({
      habits: [habit([...days(1, 31, "2026-03"), ...days(1, 10, "2026-05")])],
      lessons: [lesson("2026-03-02"), lesson("2026-03-03"), lesson("2026-05-01", "reading")],
      steps: [
        { goalId: "g1", goalTitle: "Run a 10K", title: "Run 3 km", doneOn: "2026-03-04" },
        { goalId: "g1", goalTitle: "Run a 10K", title: "Run 5 km", doneOn: "2026-05-02" },
      ],
    });
    const card = shareCard(year, "2025-01");
    expect(card.year).toBe(2026);
    expect(card.sentence).toBe(year.sentence);
    expect(card.stats).toEqual([
      { value: "41 of 350", label: "habit check-ins" },
      { value: "3", label: "lessons and readings" },
      { value: "2", label: "goal steps" },
    ]);
    expect(card.months).toHaveLength(12);
    expect(card.months[2]).toEqual({ letter: "M", share: 1, state: "counted" });
    expect(card.months[4]).toEqual({ letter: "M", share: 10 / 31, state: "counted" });
    expect(card.months[0]).toEqual({ letter: "J", share: 0, state: "counted" });
    expect(card.bestMonth).toBe("Best month: March, 31 days");
  });

  it("leaves out numbers at 0 and says 1 of a thing in the singular", () => {
    const card = shareCard(review({ lessons: [lesson("2026-06-01")], steps: [] }), "2025-01");
    expect(card.stats).toEqual([{ value: "1", label: "lesson" }]);

    const readings = shareCard(review({ lessons: [lesson("2026-06-01", "reading"), lesson("2026-06-02", "reading")] }), "2025-01");
    expect(readings.stats).toEqual([{ value: "2", label: "readings" }]);

    const step = shareCard(review({ steps: [{ goalId: "g", goalTitle: "G", title: "S", doneOn: "2026-02-01" }] }), "2025-01");
    expect(step.stats).toEqual([{ value: "1", label: "goal step" }]);
  });

  it("draws months before the first one and still to come quietly, with no best month from one month", () => {
    const year = review({ today: "2026-10-20", habits: [habit(days(1, 20, "2026-09"), "2026-09-01")] });
    const card = shareCard(year, "2026-09");
    expect(card.months.slice(0, 8).every((m) => m.state === "before")).toBe(true);
    expect(card.months[8]).toMatchObject({ letter: "S", state: "counted" });
    expect(card.months[9].state).toBe("counted");
    expect(card.months.slice(10).every((m) => m.state === "future")).toBe(true);
    expect(card.bestMonth).toBeNull();
  });
});

describe("canShareYear", () => {
  it("needs at least one day showed up", () => {
    expect(canShareYear(review())).toBe(false);
    expect(canShareYear(review({ lessons: [lesson("2026-06-01")] }))).toBe(true);
  });
});

describe("shareFileName", () => {
  it("names the file after the year", () => {
    expect(shareFileName(2026)).toBe("compound-2026.png");
  });
});
