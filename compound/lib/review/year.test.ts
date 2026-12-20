import { describe, expect, it } from "vitest";
import type { Weekday } from "@/lib/db/types";
import type { ReviewGoal } from "./month";
import type { ReviewHabit } from "./week";
import { firstYear, reviewYear, reviewYearFor, sameDayLastYear, yearCardFor, type YearInput } from "./year";

// 2026: January 1 is a Thursday, January 5 a Monday. December 17 is day 351 of 365.
const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function habit(overrides: Partial<Omit<ReviewHabit, "checkins">> & { checkins?: string[] } = {}): ReviewHabit {
  const { checkins = [], ...rest } = overrides;
  return { id: "h1", name: "Read", schedule: EVERY_DAY, createdOn: "2025-01-01", archivedOn: null, ...rest, checkins: new Set(checkins) };
}

function input(overrides: Partial<YearInput> = {}): YearInput {
  return {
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
  };
}

const days = (from: number, to: number, month: string) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${month}-${String(from + i).padStart(2, "0")}`);

describe("reviewYear", () => {
  it("compares a year in progress with the same days of last year", () => {
    const review = reviewYear(
      input({ habits: [habit({ checkins: [...days(1, 5, "2026-01"), ...days(1, 10, "2026-12"), ...days(1, 20, "2025-12")] })] }),
    );
    expect(review).toMatchObject({ isCurrentYear: true, daysElapsed: 351, daysInYear: 365, previousEnd: "2025-12-17", activeDays: 15 });
    expect(review.totals).toMatchObject({ checkinsDone: 15, checkinsDue: 350 }); // today isn't due until done
    expect(review.previous).toMatchObject({ checkinsDone: 17, checkinsDue: 351 }); // Dec 18-20 come after the point compared
    expect(review.sentence).toBe("You showed up 15 of 351 days so far, checked in 15 times.");
  });

  it("compares a finished year with the whole year before", () => {
    const review = reviewYear(
      input({ year: 2025, habits: [habit({ createdOn: "2024-01-01", checkins: [...days(1, 10, "2025-01"), ...days(1, 3, "2024-01")] })] }),
    );
    expect(review).toMatchObject({ isCurrentYear: false, daysElapsed: 365, previousEnd: "2024-12-31" });
    expect(review.totals.checkinsDone).toBe(10);
    expect(review.previous.checkinsDone).toBe(3);
    expect(review.sentence).toBe("You showed up 10 of 365 days, checked in 10 times.");
  });

  it("knows a leap year and has a quiet sentence for an empty one", () => {
    const review = reviewYear(input({ year: 2024, today: "2026-12-17" }));
    expect(review.daysInYear).toBe(366);
    expect(review.sentence).toBe("A quiet year. Small steps still count, and every year is a fresh start.");
    expect(reviewYear(input()).sentence).toBe("Nothing logged yet this year. One small step today gets it started.");
  });

  it("counts days showed up per month, and picks the best month", () => {
    const review = reviewYear(
      input({
        today: "2026-03-15",
        habits: [habit({ checkins: [...days(1, 5, "2026-01"), ...days(10, 14, "2026-02"), ...days(1, 2, "2026-03")] })],
      }),
    );
    expect(review.months).toHaveLength(12);
    expect(review.months[0]).toEqual({ month: "2026-01", activeDays: 5, daysElapsed: 31, daysCounted: 31, daysInMonth: 31 });
    expect(review.months[2]).toEqual({ month: "2026-03", activeDays: 2, daysElapsed: 15, daysCounted: 15, daysInMonth: 31 });
    expect(review.months[3]).toEqual({ month: "2026-04", activeDays: 0, daysElapsed: 0, daysCounted: 0, daysInMonth: 30 });
    expect(review.bestMonth?.month).toBe("2026-01"); // a tie with February goes to the earlier month
  });

  it("names no best month until two months have days showed up", () => {
    const review = reviewYear(input({ today: "2026-03-15", habits: [habit({ checkins: days(1, 5, "2026-01") })] }));
    expect(review.bestMonth).toBeNull();
  });

  it("gives each habit its year: due days for set days, weeks met for a weekly target", () => {
    const review = reviewYear(
      input({
        today: "2026-01-25", // a Sunday: this week isn't over
        habits: [
          habit({ id: "read", createdOn: "2026-01-01", checkins: days(1, 10, "2026-01") }),
          habit({ id: "gym", name: "Gym", weeklyTarget: 2, createdOn: "2026-01-01", checkins: ["2026-01-05", "2026-01-06", "2026-01-12"] }),
          habit({ id: "old", name: "Old", createdOn: "2025-06-01", archivedOn: "2026-01-10", checkins: ["2026-01-02"] }),
          habit({ id: "gone", name: "Gone", createdOn: "2025-06-01", archivedOn: "2025-12-01" }),
        ],
      }),
    );
    expect(review.habits).toEqual([
      { id: "read", name: "Read", weeklyTarget: null, done: 10, due: 24, weeks: null, archived: false },
      { id: "gym", name: "Gym", weeklyTarget: 2, done: 3, due: 3, weeks: { met: 1, of: 2 }, archived: false },
      { id: "old", name: "Old", weeklyTarget: null, done: 1, due: 9, weeks: null, archived: true },
    ]);
  });

  it("counts what got done: steps per goal, lessons per track, people kept in touch with", () => {
    const step = (goalId: string, goalTitle: string, doneOn: string) => ({ goalId, goalTitle, title: "Step", doneOn });
    const lesson = (trackId: string, trackTitle: string, doneOn: string) =>
      ({ trackId, trackTitle, trackType: "skill" as const, dayNumber: 1, dayTitle: "Day", doneOn });
    const practice = (isCorrect: boolean, isCheck: boolean) =>
      ({ trackId: "t1", trackTitle: "Python", dayNumber: 1, dayTitle: "Day", isCorrect, isCheck, answeredOn: "2026-05-01" });
    const review = reviewYear(
      input({
        steps: [
          step("a", "Run a 10K", "2026-02-01"),
          step("a", "Run a 10K", "2026-03-01"),
          step("b", "Launch", "2026-04-01"),
          step("b", "Launch", "2026-04-02"),
          step("b", "Launch", "2026-04-03"),
          step("b", "Launch", "2025-12-30"), // last year
        ],
        lessons: [lesson("t1", "Python", "2026-01-10"), lesson("t2", "English", "2026-01-11"), lesson("t1", "Python", "2026-01-12")],
        todos: [{ id: "n1", title: "Pay rent", doneOn: "2026-06-01" }],
        touchpoints: [
          { contactId: "c1", name: "Ana", happenedOn: "2026-02-01" },
          { contactId: "c1", name: "Ana", happenedOn: "2026-03-01" },
          { contactId: "c2", name: "Ben", happenedOn: "2026-03-02" },
        ],
        practice: [practice(true, false), practice(true, true), practice(false, false)],
      }),
    );
    expect(review.done).toEqual({
      goals: [
        { goalId: "b", title: "Launch", count: 3 },
        { goalId: "a", title: "Run a 10K", count: 2 },
      ],
      tracks: [
        { trackId: "t1", title: "Python", type: "skill", count: 2 },
        { trackId: "t2", title: "English", type: "skill", count: 1 },
      ],
      todos: 1,
      touchpoints: 3,
      people: 2,
      fixes: 1,
      learned: 1,
    });
  });

  it("sums up the money: earned, spent and saved against last year, and the top 5 categories", () => {
    const expense = (categoryId: string, amountCents: number, occurredOn = "2026-03-01") =>
      ({ categoryId, categoryName: categoryId.toUpperCase(), amountCents, occurredOn });
    const review = reviewYear(
      input({
        expenses: [
          expense("food", 60000),
          expense("rent", 50000),
          expense("bills", 40000),
          expense("fun", 30000),
          expense("gifts", 20000),
          expense("misc", 10000),
          expense("food", 50000, "2025-03-01"),
          expense("food", 99999, "2025-12-20"), // after the point compared
        ],
        income: [
          { occurredOn: "2026-02-01", amountCents: 300000 },
          { occurredOn: "2025-02-01", amountCents: 100000 },
        ],
      }),
    );
    expect(review.money.current).toEqual({ earnedCents: 300000, spentCents: 210000, savedCents: 90000, savedShare: 0.3 });
    expect(review.money.previous).toEqual({ earnedCents: 100000, spentCents: 50000, savedCents: 50000, savedShare: 0.5 });
    expect(review.categories.map((c) => c.categoryId)).toEqual(["food", "rent", "bills", "fun", "gifts"]);
    expect(review.categories[0]).toEqual({ categoryId: "food", name: "FOOD", cents: 60000, share: 60000 / 210000 });
    expect(review.otherCategories).toBe(1);
  });

  it("shows the goals going that year, with today's status on this year only", () => {
    const goal: ReviewGoal = {
      id: "g1",
      title: "Launch",
      startDate: "2026-02-01",
      status: "behind",
      milestones: [{ title: "Build", weight: 1, steps: [{ doneOn: "2026-03-01" }, { doneOn: null }] }],
    };
    const done: ReviewGoal = { ...goal, id: "g0", startDate: "2025-01-01", milestones: [{ title: "Old", weight: 1, steps: [{ doneOn: "2025-06-01" }] }] };
    const [g, ...rest] = reviewYear(input({ goals: [goal, done] })).goals;
    expect(rest).toEqual([]); // finished last year
    expect(g).toMatchObject({ id: "g1", progressStart: 0, progressEnd: 0.5, stepsDone: 1, status: "behind" });
    expect(reviewYear(input({ today: "2027-01-03", goals: [goal] })).goals[0].status).toBeNull();
  });
});

describe("sameDayLastYear", () => {
  it("moves a date back a year, February 29 to the 28th", () => {
    expect(sameDayLastYear("2026-03-01")).toBe("2025-03-01");
    expect(sameDayLastYear("2028-02-29")).toBe("2027-02-28");
  });
});

describe("reviewYearFor", () => {
  const first = "2024-05-10";
  it("opens this year, or last year in the first week of January", () => {
    expect(reviewYearFor(undefined, "2026-12-17", first)).toBe(2026);
    expect(reviewYearFor(undefined, "2027-01-01", first)).toBe(2026);
    expect(reviewYearFor(undefined, "2027-01-07", first)).toBe(2026);
    expect(reviewYearFor(undefined, "2027-01-08", first)).toBe(2027);
  });

  it("keeps the year between the first year and this one", () => {
    expect(reviewYearFor("2025", "2026-12-17", first)).toBe(2025);
    expect(reviewYearFor("2020", "2026-12-17", first)).toBe(2024);
    expect(reviewYearFor("2030", "2026-12-17", first)).toBe(2026);
    expect(reviewYearFor("26", "2026-12-17", first)).toBe(2026);
    expect(reviewYearFor(["2025"], "2026-12-17", first)).toBe(2026);
  });

  it("stays on this year in early January for someone who started this year", () => {
    expect(reviewYearFor(undefined, "2027-01-03", "2027-01-02")).toBe(2027);
  });
});

describe("firstYear", () => {
  it("is the year of the first day, never after today", () => {
    expect(firstYear("2026-12-17", "2024-05-10")).toBe(2024);
    expect(firstYear("2026-12-17", "2027-01-01")).toBe(2026);
  });
});

describe("yearCardFor", () => {
  it("looks back on last year in the first week of January", () => {
    expect(yearCardFor("2027-01-01")).toEqual({ year: 2026, title: "2026, looking back" });
    expect(yearCardFor("2027-01-07")).toEqual({ year: 2026, title: "2026, looking back" });
  });

  it("is null the rest of the year", () => {
    expect(yearCardFor("2027-01-08")).toBeNull();
    expect(yearCardFor("2026-12-31")).toBeNull();
    expect(yearCardFor("2027-02-01")).toBeNull();
  });
});

describe("reviewYear for someone who started during the year", () => {
  it("counts days from their first day, in the sentence and in that month", () => {
    const review = reviewYear(
      input({ firstDay: "2026-12-10", habits: [habit({ createdOn: "2026-12-10", checkins: days(10, 12, "2026-12") })] }),
    );
    expect(review).toMatchObject({ daysElapsed: 351, daysCounted: 8 }); // Dec 10-17
    expect(review.sentence).toBe("You showed up 3 of 8 days so far, checked in 3 times.");
    expect(review.months[11]).toMatchObject({ daysElapsed: 17, daysCounted: 8 });
    expect(review.months[10]).toMatchObject({ daysElapsed: 30, daysCounted: 0 });
  });

  it("says today on their first day", () => {
    const review = reviewYear(input({ firstDay: "2026-12-17", habits: [habit({ createdOn: "2026-12-17", checkins: ["2026-12-17"] })] }));
    expect(review.sentence).toBe("You showed up today, checked in 1 time.");
  });
});

describe("reviewYear with nothing to compare with", () => {
  // December 17, 2026: compared with January 1 to December 17, 2025.
  it("is first for someone who started this year", () => {
    expect(reviewYear(input({ firstDay: "2026-03-01" })).noComparison).toBe("first");
  });

  it("is not yet for someone who started late last year, after the day compared with", () => {
    expect(reviewYear(input({ firstDay: "2025-12-20" })).noComparison).toBe("not yet");
  });

  it("compares as usual once the account existed at that point last year", () => {
    expect(reviewYear(input({ firstDay: "2025-06-01" })).noComparison).toBeNull();
  });

  it("compares a finished year with the whole year before", () => {
    const january = { today: "2027-01-03" };
    expect(reviewYear(input({ ...january, firstDay: "2025-12-20" })).noComparison).toBeNull();
    expect(reviewYear(input({ ...january, firstDay: "2026-03-01" })).noComparison).toBe("first");
  });
});
