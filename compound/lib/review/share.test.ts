import { describe, expect, it } from "vitest";
import type { Weekday } from "@/lib/db/types";
import { reviewWeek, type ReviewHabit, type ReviewInput, type ReviewLesson } from "./week";
import { reviewMonth, type MonthInput } from "./month";
import {
  canShare,
  monthShareCard,
  sharePeriod,
  weekShareCard,
  yearShareCard,
  type ShareCalendar,
  type ShareMonths,
  type ShareWeek,
} from "./share";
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

const months = (card: ReturnType<typeof yearShareCard>) => card.chart as ShareMonths;
const calendar = (card: ReturnType<typeof monthShareCard>) => card.chart as ShareCalendar;

function monthReview(overrides: Partial<MonthInput> = {}) {
  return reviewMonth({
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
  });
}

function weekReview(overrides: Partial<ReviewInput> = {}) {
  return reviewWeek({
    monday: "2026-12-14",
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

const week = (card: ReturnType<typeof weekShareCard>) => card.chart as ShareWeek;

const days = (from: number, to: number, month: string) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${month}-${String(from + i).padStart(2, "0")}`);

describe("yearShareCard", () => {
  it("draws the year as counts: the sentence, three numbers and a bar per month", () => {
    const year = review({
      habits: [habit([...days(1, 31, "2026-03"), ...days(1, 10, "2026-05")])],
      lessons: [lesson("2026-03-02"), lesson("2026-03-03"), lesson("2026-05-01", "reading")],
      steps: [
        { goalId: "g1", goalTitle: "Run a 10K", title: "Run 3 km", doneOn: "2026-03-04" },
        { goalId: "g1", goalTitle: "Run a 10K", title: "Run 5 km", doneOn: "2026-05-02" },
      ],
    });
    const card = yearShareCard(year, "2025-01");
    expect(card.title).toBe("2026");
    expect(card.sentence).toBe(year.sentence);
    expect(card.stats).toEqual([
      { value: "41 of 350", label: "habit check-ins" },
      { value: "3", label: "lessons and readings" },
      { value: "2", label: "goal steps" },
    ]);
    expect(months(card).months).toHaveLength(12);
    expect(months(card).months[2]).toEqual({ letter: "M", share: 1, state: "counted" });
    expect(months(card).months[4]).toEqual({ letter: "M", share: 10 / 31, state: "counted" });
    expect(months(card).months[0]).toEqual({ letter: "J", share: 0, state: "counted" });
    expect(months(card).bestMonth).toBe("Best month: March, 31 days");
  });

  it("leaves out numbers at 0 and says 1 of a thing in the singular", () => {
    const card = yearShareCard(review({ lessons: [lesson("2026-06-01")], steps: [] }), "2025-01");
    expect(card.stats).toEqual([{ value: "1", label: "lesson" }]);

    const readings = yearShareCard(review({ lessons: [lesson("2026-06-01", "reading"), lesson("2026-06-02", "reading")] }), "2025-01");
    expect(readings.stats).toEqual([{ value: "2", label: "readings" }]);

    const step = yearShareCard(review({ steps: [{ goalId: "g", goalTitle: "G", title: "S", doneOn: "2026-02-01" }] }), "2025-01");
    expect(step.stats).toEqual([{ value: "1", label: "goal step" }]);
  });

  it("draws months before the first one and still to come quietly, with no best month from one month", () => {
    const year = review({ today: "2026-10-20", habits: [habit(days(1, 20, "2026-09"), "2026-09-01")] });
    const card = yearShareCard(year, "2026-09");
    expect(months(card).months.slice(0, 8).every((m) => m.state === "before")).toBe(true);
    expect(months(card).months[8]).toMatchObject({ letter: "S", state: "counted" });
    expect(months(card).months[9].state).toBe("counted");
    expect(months(card).months.slice(10).every((m) => m.state === "future")).toBe(true);
    expect(months(card).bestMonth).toBeNull();
  });
});

describe("monthShareCard", () => {
  it("draws the month as a Monday-first calendar, marked like the page's", () => {
    // December 2026 starts on a Tuesday; today is the 17th, with the 16th showed up.
    const review = monthReview({ habits: [habit(["2026-12-01", "2026-12-16"], "2026-11-01")], lessons: [lesson("2026-12-02")] });
    const card = monthShareCard(review, "2026-12-17");
    expect(card.title).toBe("December 2026");
    expect(card.sentence).toBe(review.sentence);
    expect(card.stats).toEqual([
      { value: "2 of 16", label: "habit check-ins" },
      { value: "1", label: "lesson" },
    ]);
    const { weeks } = calendar(card);
    expect(weeks).toHaveLength(5);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0]).toBeNull();
    expect(weeks[0][1]).toEqual({ day: 1, state: "active" });
    expect(weeks[0][2]).toEqual({ day: 2, state: "active" });
    expect(weeks[0][3]).toEqual({ day: 3, state: "none" });
    expect(weeks[2][6]).toEqual({ day: 20, state: "future" });
    expect(weeks[2][2]).toEqual({ day: 16, state: "active" });
    expect(weeks[2][3]).toEqual({ day: 17, state: "today" });
    expect(weeks[4].slice(0, 4).map((d) => d?.day)).toEqual([28, 29, 30, 31]);
    expect(weeks[4].slice(4)).toEqual([null, null, null]);
  });

  it("marks days before the first day, and gives a month starting on a Sunday six rows", () => {
    // November 2026 starts on a Sunday; the user started on the 10th.
    const review = monthReview({ month: "2026-11", firstDay: "2026-11-10", habits: [habit(["2026-11-10"], "2026-11-10")] });
    const { weeks } = calendar(monthShareCard(review, "2026-12-17"));
    expect(weeks).toHaveLength(6);
    expect(weeks[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(weeks[0][6]).toEqual({ day: 1, state: "before" });
    expect(weeks[2][1]).toEqual({ day: 10, state: "active" });
    expect(weeks[2][2]).toEqual({ day: 11, state: "none" });
    expect(weeks[5][0]).toEqual({ day: 30, state: "none" });
  });
});

describe("weekShareCard", () => {
  it("draws the week as seven days, Monday first, marked like the page's dots", () => {
    // Monday the 14th to Sunday the 20th; today is Thursday the 17th, with Tuesday and Wednesday showed up.
    const review = weekReview({ habits: [habit(["2026-12-15", "2026-12-16"], "2026-11-01")], lessons: [lesson("2026-12-16")] });
    const card = weekShareCard(review, "2026-12-17");
    expect(card.title).toBe("Dec 14 – 20, 2026");
    expect(card.sentence).toBe(review.sentence);
    expect(card.stats).toEqual([
      // Today counts only once it is done, so Monday to Wednesday are due.
      { value: "2 of 3", label: "habit check-ins" },
      { value: "1", label: "lesson" },
    ]);
    expect(week(card).days).toEqual([
      { day: 14, state: "none" },
      { day: 15, state: "active" },
      { day: 16, state: "active" },
      { day: 17, state: "today" },
      { day: 18, state: "future" },
      { day: 19, state: "future" },
      { day: 20, state: "future" },
    ]);
  });

  it("marks days before the first day, and names a week across the new year by both years", () => {
    const review = weekReview({
      monday: "2026-12-28",
      today: "2027-01-05",
      firstDay: "2026-12-30",
      habits: [habit(["2026-12-31"], "2026-12-30")],
    });
    const card = weekShareCard(review, "2027-01-05");
    expect(card.title).toBe("Dec 28 – Jan 3, 2027");
    expect(week(card).days.map((d) => d.state)).toEqual(["before", "before", "none", "active", "none", "none", "none"]);
    expect(week(card).days.map((d) => d.day)).toEqual([28, 29, 30, 31, 1, 2, 3]);
  });
});

describe("canShare", () => {
  it("needs at least one day showed up", () => {
    expect(canShare(review())).toBe(false);
    expect(canShare(review({ lessons: [lesson("2026-06-01")] }))).toBe(true);
  });
});

describe("sharePeriod", () => {
  it("knows a year, a month and a week by the period's shape", () => {
    expect(sharePeriod("2026")).toEqual({
      unit: "year",
      src: "/api/review/year/image?year=2026",
      title: "My 2026 in Compound",
      fileName: "compound-2026.png",
    });
    expect(sharePeriod("2026-12")).toEqual({
      unit: "month",
      src: "/api/review/month/image?month=2026-12",
      title: "My December 2026 in Compound",
      fileName: "compound-2026-12.png",
    });
    expect(sharePeriod("2026-12-14")).toEqual({
      unit: "week",
      src: "/api/review/week/image?week=2026-12-14",
      title: "My week of Dec 14, 2026 in Compound",
      fileName: "compound-week-2026-12-14.png",
    });
  });
});
