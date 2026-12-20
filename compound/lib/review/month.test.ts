import { describe, expect, it } from "vitest";
import type { Weekday } from "@/lib/db/types";
import {
  firstMonth,
  monthCardFor,
  monthGoals,
  moneyPeriod,
  reviewMonth,
  reviewMonthFor,
  sameDayLastMonth,
  weeksMet,
  type MonthInput,
  type ReviewGoal,
} from "./month";
import type { ReviewHabit } from "./week";

// December 2026: the 1st is a Tuesday, the 7th, 14th, 21st and 28th are Mondays.
const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function habit(overrides: Partial<Omit<ReviewHabit, "checkins">> & { checkins?: string[] } = {}): ReviewHabit {
  const { checkins = [], ...rest } = overrides;
  return { id: "h1", name: "Read", schedule: EVERY_DAY, createdOn: "2026-10-01", archivedOn: null, ...rest, checkins: new Set(checkins) };
}

function input(overrides: Partial<MonthInput> = {}): MonthInput {
  return {
    month: "2026-12",
    today: "2026-12-17",
    habits: [],
    lessons: [],
    steps: [],
    todos: [],
    touchpoints: [],
    practice: [],
    expenses: [],
    budgets: [],
    ...overrides,
  };
}

const days = (from: number, to: number, month = "2026-12") =>
  Array.from({ length: to - from + 1 }, (_, i) => `${month}-${String(from + i).padStart(2, "0")}`);

describe("reviewMonth", () => {
  it("compares a month in progress with the same days of last month", () => {
    const review = reviewMonth(
      input({
        habits: [habit({ checkins: [...days(1, 10), ...days(1, 20, "2026-11")] })],
        steps: [
          { goalId: "g", goalTitle: "Ship", title: "Draft", doneOn: "2026-12-03" },
          { goalId: "g", goalTitle: "Ship", title: "Old", doneOn: "2026-11-25" }, // after Nov 17: not compared
        ],
      }),
    );
    expect(review).toMatchObject({ isCurrentMonth: true, daysElapsed: 17, daysInMonth: 31, previousEnd: "2026-11-17" });
    expect(review.totals).toMatchObject({ checkinsDone: 10, checkinsDue: 16, steps: 1 }); // today isn't due until done
    expect(review.previous).toMatchObject({ checkinsDone: 17, checkinsDue: 17, steps: 0 });
    expect(review.activeDays).toBe(10);
    expect(review.days).toHaveLength(31);
    expect(review.sentence).toBe("You showed up 10 of 17 days so far, finished 1 goal step and checked in 10 times.");
  });

  it("compares a finished month with the whole month before", () => {
    const review = reviewMonth(input({ month: "2026-11", habits: [habit({ checkins: [...days(1, 31, "2026-10"), ...days(1, 30, "2026-11")] })] }));
    expect(review).toMatchObject({ isCurrentMonth: false, daysElapsed: 30, previousEnd: "2026-10-31" });
    expect(review.totals.checkinsDone).toBe(30);
    expect(review.previous.checkinsDone).toBe(31);
    expect(review.sentence).toBe("You showed up every day, checked in 30 times.");
  });

  it("shows each habit's month in squares, with its notes", () => {
    const read = habit({ checkins: ["2026-12-01", "2026-12-02"], notes: new Map([["2026-12-02", "chapter 4"]]) });
    const [row] = reviewMonth(input({ habits: [read] })).habits;
    expect(row.days).toHaveLength(31);
    expect(row.days.slice(0, 4).map((d) => d.status)).toEqual(["done", "done", "missed", "missed"]);
    expect(row.days[16].status).toBe("pending"); // today
    expect(row.days[17].status).toBe("future");
    expect(row).toMatchObject({ done: 2, due: 16, weeks: null, notes: [{ date: "2026-12-02", text: "chapter 4" }] });
  });

  it("counts a weekly target in whole weeks that ended this month", () => {
    // Weeks ending Dec 6, 13 and 20 (today is the 17th, so only the first two are over).
    const gym = habit({
      id: "g",
      name: "Gym",
      weeklyTarget: 3,
      checkins: ["2026-11-30", "2026-12-02", "2026-12-04", "2026-12-08", "2026-12-15", "2026-12-16"],
    });
    const [row] = reviewMonth(input({ habits: [gym] })).habits;
    expect(row.weeks).toEqual({ met: 1, of: 2 });
    expect(row.done).toBe(5); // Nov 30 is last month's
  });

  it("adds each budget to its category, budgeted ones with nothing spent too", () => {
    const review = reviewMonth(
      input({
        expenses: [
          { categoryId: "food", categoryName: "Food", amountCents: 600_000, occurredOn: "2026-12-05" },
          { categoryId: "fun", categoryName: "Fun", amountCents: 50_000, occurredOn: "2026-12-06" },
          { categoryId: "food", categoryName: "Food", amountCents: 999, occurredOn: "2026-11-30" },
        ],
        budgets: [
          { categoryId: "food", name: "Food", budgetCents: 500_000 },
          { categoryId: "bills", name: "Bills", budgetCents: 300_000 },
        ],
      }),
    );
    expect(review.categories.map((c) => [c.name, c.cents, c.budget?.left ?? null])).toEqual([
      ["Food", 600_000, -100_000],
      ["Fun", 50_000, null],
      ["Bills", 0, 300_000],
    ]);
    expect(review.categories[0].budget?.tone).toBe("over");
  });

  it("is kind about an empty month", () => {
    expect(reviewMonth(input()).sentence).toBe("Nothing logged yet this month. One small step today gets it started.");
    expect(reviewMonth(input({ month: "2026-11" })).sentence).toBe(
      "A quiet month. Small steps still count, and every month is a fresh start.",
    );
  });
});

describe("sameDayLastMonth", () => {
  it("keeps the day, or takes last month's last day when it's shorter", () => {
    expect(sameDayLastMonth("2026-12-17")).toBe("2026-11-17");
    expect(sameDayLastMonth("2026-12-31")).toBe("2026-11-30");
    expect(sameDayLastMonth("2026-03-31")).toBe("2026-02-28");
    expect(sameDayLastMonth("2028-03-30")).toBe("2028-02-29"); // a leap year
    expect(sameDayLastMonth("2027-01-15")).toBe("2026-12-15");
  });
});

describe("weeksMet", () => {
  const gym = (overrides: Partial<ReviewHabit> = {}) => ({ ...habit({ weeklyTarget: 2 }), ...overrides });

  it("leaves out weeks before the habit was made and after it was archived", () => {
    const checkins = new Set(days(1, 31));
    expect(weeksMet(gym({ checkins }), 2, "2026-12-01", "2026-12-31", "2027-01-05")).toEqual({ met: 4, of: 4 });
    expect(weeksMet(gym({ checkins, createdOn: "2026-12-08" }), 2, "2026-12-01", "2026-12-31", "2027-01-05")).toEqual({ met: 2, of: 2 });
    expect(weeksMet(gym({ checkins, archivedOn: "2026-12-20" }), 2, "2026-12-01", "2026-12-31", "2027-01-05")).toEqual({ met: 2, of: 2 });
  });

  it("doesn't count the week still going, even on its Sunday", () => {
    expect(weeksMet(gym(), 2, "2026-12-01", "2026-12-31", "2026-12-20").of).toBe(2); // Sunday the 20th: weeks to the 6th and 13th
  });
});

describe("reviewMonthFor", () => {
  const firstDay = "2026-06-10";

  it("opens this month, or last month on the 1st", () => {
    expect(reviewMonthFor(undefined, "2026-12-17", firstDay)).toBe("2026-12");
    expect(reviewMonthFor(undefined, "2026-12-01", firstDay)).toBe("2026-11");
  });

  it("opens the month asked for, kept between the first month and this one", () => {
    expect(reviewMonthFor("2026-09", "2026-12-17", firstDay)).toBe("2026-09");
    expect(reviewMonthFor("2027-02", "2026-12-17", firstDay)).toBe("2026-12");
    expect(reviewMonthFor("2025-01", "2026-12-17", firstDay)).toBe("2026-06");
  });

  it("ignores a value that isn't a month", () => {
    for (const value of ["2026-13", "2026-1", "december", "2026-12-01", ["2026-09"]]) {
      expect(reviewMonthFor(value, "2026-12-17", firstDay)).toBe("2026-12");
    }
  });

  it("starts at this month for a user who joined on the 1st", () => {
    expect(reviewMonthFor(undefined, "2026-12-01", "2026-12-01")).toBe("2026-12");
    expect(firstMonth("2026-12-01", "2026-12-01")).toBe("2026-12");
  });
});

describe("monthCardFor", () => {
  it("looks back on last month on the 1st, across a new year too", () => {
    expect(monthCardFor("2026-12-01")).toEqual({ month: "2026-11", title: "Last month, looking back" });
    expect(monthCardFor("2027-01-01")).toEqual({ month: "2026-12", title: "Last month, looking back" });
  });

  it("shows no card the rest of the month", () => {
    for (const day of ["2026-12-02", "2026-12-15", "2026-12-31"]) expect(monthCardFor(day)).toBeNull();
  });
});

describe("monthGoals", () => {
  const steps = (...doneOn: (string | null)[]) => doneOn.map((d) => ({ doneOn: d }));
  function goal(overrides: Partial<ReviewGoal> = {}): ReviewGoal {
    return { id: "g1", title: "Launch", startDate: "2026-10-01", status: "on_track", milestones: [], ...overrides };
  }

  it("measures progress by effort at the start and end of the month, with steps and milestones done in it", () => {
    const [g] = monthGoals(
      [
        goal({
          status: "behind",
          milestones: [
            { title: "Plan", weight: 1, steps: steps("2026-11-20", "2026-12-05") },
            { title: "Build", weight: 3, steps: steps("2026-12-10", null, null) },
          ],
        }),
      ],
      "2026-12",
      "2026-12-17",
    );
    expect(g).toEqual({
      id: "g1",
      title: "Launch",
      progressStart: 0.125, // half of Plan (1 of 4)
      progressEnd: 0.5, // all of Plan, a third of Build (1 + 1 of 4)
      stepsDone: 2,
      milestonesFinished: ["Plan"],
      finishedOn: null,
      status: "behind",
    });
  });

  it("says when a goal was finished in the month, without a status", () => {
    const [g] = monthGoals(
      [goal({ status: "completed", milestones: [{ title: "Plan", weight: 1, steps: steps("2026-11-30", "2026-12-09") }] })],
      "2026-12",
      "2026-12-17",
    );
    expect(g).toMatchObject({ progressEnd: 1, finishedOn: "2026-12-09", status: null, milestonesFinished: ["Plan"] });
  });

  it("leaves out goals finished before the month and goals not started by its end", () => {
    const goals = monthGoals(
      [
        goal({ id: "done", milestones: [{ title: "Plan", weight: 1, steps: steps("2026-11-28") }] }),
        goal({ id: "later", startDate: "2027-01-05", milestones: [{ title: "Plan", weight: 1, steps: steps(null) }] }),
        goal({ id: "new", startDate: "2026-12-12", milestones: [{ title: "Plan", weight: 1, steps: steps("2026-12-12", null) }] }),
      ],
      "2026-12",
      "2026-12-17",
    );
    expect(goals.map((g) => [g.id, g.progressStart, g.progressEnd])).toEqual([["new", 0, 0.5]]);
  });

  it("counts a past month only up to its last day and shows no status for it", () => {
    const [g] = monthGoals(
      [goal({ status: "at_risk", milestones: [{ title: "Plan", weight: 1, steps: steps("2026-10-15", "2026-11-03", "2026-12-02", null) }] })],
      "2026-11",
      "2026-12-17",
    );
    expect(g).toMatchObject({ progressStart: 0.25, progressEnd: 0.5, stepsDone: 1, milestonesFinished: [], finishedOn: null, status: null });
  });

  it("counts a milestone with no steps as not started and never finished", () => {
    const [g] = monthGoals(
      [
        goal({
          milestones: [
            { title: "Plan", weight: 1, steps: steps("2026-12-03") },
            { title: "Later", weight: 1, steps: [] },
          ],
        }),
      ],
      "2026-12",
      "2026-12-17",
    );
    expect(g).toMatchObject({ progressStart: 0, progressEnd: 0.5, milestonesFinished: ["Plan"], finishedOn: null, status: "on_track" });
  });

  it("is part of the month's review", () => {
    const review = reviewMonth(input({ goals: [goal({ milestones: [{ title: "Plan", weight: 1, steps: steps("2026-12-03", null) }] })] }));
    expect(review.goals).toHaveLength(1);
    expect(reviewMonth(input()).goals).toEqual([]);
  });
});

describe("moneyPeriod", () => {
  const expense = (occurredOn: string, amountCents: number) => ({ occurredOn, amountCents });

  it("adds up what came in and went out between two days, both counted, and the share saved", () => {
    const money = moneyPeriod(
      [expense("2026-11-01", 1_000_00), expense("2026-11-30", 2_260_00), expense("2026-12-01", 5_000_00)],
      [{ occurredOn: "2026-11-15", amountCents: 4_500_00 }, { occurredOn: "2026-10-31", amountCents: 9_999_00 }],
      "2026-11-01",
      "2026-11-30",
    );
    expect(money).toEqual({ earnedCents: 4_500_00, spentCents: 3_260_00, savedCents: 1_240_00, savedShare: 1_240_00 / 4_500_00 });
  });

  it("goes below zero when more went out than came in", () => {
    const money = moneyPeriod([expense("2026-11-03", 3_210_00)], [{ occurredOn: "2026-11-01", amountCents: 3_000_00 }], "2026-11-01", "2026-11-30");
    expect(money.savedCents).toBe(-210_00);
    expect(money.savedShare).toBeCloseTo(-0.07);
  });

  it("has no share with nothing earned", () => {
    expect(moneyPeriod([expense("2026-11-03", 500_00)], [], "2026-11-01", "2026-11-30")).toEqual({
      earnedCents: 0,
      spentCents: 500_00,
      savedCents: -500_00,
      savedShare: null,
    });
  });
});

describe("reviewMonth money", () => {
  const expense = (occurredOn: string, amountCents: number) => ({ categoryId: "food", categoryName: "Food", occurredOn, amountCents });

  it("compares a month in progress with the same days of last month", () => {
    const review = reviewMonth(
      input({
        // Today is Dec 17: last month counts up to Nov 17.
        expenses: [expense("2026-12-05", 1_000_00), expense("2026-11-10", 800_00), expense("2026-11-20", 700_00)],
        income: [
          { occurredOn: "2026-12-01", amountCents: 3_000_00 },
          { occurredOn: "2026-11-01", amountCents: 2_000_00 },
          { occurredOn: "2026-11-25", amountCents: 9_000_00 }, // after Nov 17: not compared
        ],
      }),
    );
    expect(review.money.current).toMatchObject({ earnedCents: 3_000_00, spentCents: 1_000_00, savedCents: 2_000_00 });
    expect(review.money.previous).toMatchObject({ earnedCents: 2_000_00, spentCents: 800_00, savedCents: 1_200_00 });
  });

  it("compares a finished month with the whole month before", () => {
    const review = reviewMonth(
      input({
        month: "2026-11",
        expenses: [expense("2026-10-31", 400_00)],
        income: [{ occurredOn: "2026-10-28", amountCents: 1_000_00 }],
      }),
    );
    expect(review.money.previous).toMatchObject({ earnedCents: 1_000_00, spentCents: 400_00, savedShare: 0.6 });
    expect(review.money.current).toEqual({ earnedCents: 0, spentCents: 0, savedCents: 0, savedShare: null });
  });
});

describe("reviewMonth for someone who started during the month", () => {
  it("counts days from their first day, and says so far only while the month is going", () => {
    const first = { firstDay: "2026-12-10", habits: [habit({ createdOn: "2026-12-10", checkins: days(10, 14) })] };
    const going = reviewMonth(input(first));
    expect(going).toMatchObject({ daysElapsed: 17, daysCounted: 8, previousEnd: "2026-11-17" }); // the comparison is unchanged
    expect(going.days.filter((d) => d.before)).toHaveLength(9);
    expect(going.sentence).toBe("You showed up 5 of 8 days so far, checked in 5 times.");
    const over = reviewMonth(input({ ...first, today: "2027-01-05" }));
    expect(over).toMatchObject({ daysCounted: 22 });
    expect(over.sentence).toBe("You showed up 5 of 22 days, checked in 5 times.");
  });
});

describe("reviewMonth with nothing to compare with", () => {
  // December 17: compared with November 1 to 17.
  it("is first for someone who started this month", () => {
    expect(reviewMonth(input({ firstDay: "2026-12-05" })).noComparison).toBe("first");
  });

  it("is not yet for someone who started last month, after the 17th", () => {
    expect(reviewMonth(input({ firstDay: "2026-11-20" })).noComparison).toBe("not yet");
  });

  it("compares as usual from the first day on", () => {
    expect(reviewMonth(input({ firstDay: "2026-11-17" })).noComparison).toBeNull();
    expect(reviewMonth(input({ firstDay: "2026-11-20", month: "2026-11" })).noComparison).toBe("first");
  });
});
