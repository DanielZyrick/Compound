import { describe, expect, it } from "vitest";
import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { Weekday } from "@/lib/db/types";
import {
  habitYearDays,
  monthLabels,
  shareLevel,
  toWeeks,
  YEAR_WEEKS,
  yearDays,
  yearStart,
  yearSummary,
  type YearHabit,
} from "./year";

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const today = "2026-12-16"; // a Wednesday

function habit(overrides: Partial<Omit<YearHabit, "checkins" | "rests">> & { checkins?: string[]; rests?: string[] } = {}): YearHabit {
  const { checkins = [], rests = [], ...rest } = overrides;
  return {
    id: "h1",
    schedule: EVERY_DAY,
    weeklyTarget: null,
    createdOn: "2026-01-01",
    archivedOn: null,
    ...rest,
    checkins: new Set(checkins),
    rests: new Set(rests),
  };
}

const dayOf = (days: ReturnType<typeof yearDays>, date: string) => days.find((d) => d.date === date)!;

describe("yearStart", () => {
  it("is the Monday 52 weeks before this week's", () => {
    expect(yearStart(today)).toBe("2025-12-15");
    expect(weekdayOf(yearStart(today))).toBe(1);
    // On a Monday and on a Sunday, still 53 whole weeks.
    expect(yearStart("2026-12-14")).toBe("2025-12-15");
    expect(yearStart("2026-12-20")).toBe("2025-12-15");
  });
});

describe("yearDays", () => {
  it("covers 53 weeks, Monday to Sunday, with the rest of this week still to come", () => {
    const days = yearDays([], today);
    expect(days).toHaveLength(YEAR_WEEKS * 7);
    expect(days[0].date).toBe("2025-12-15");
    expect(days.at(-1)!.date).toBe("2026-12-20");
    expect(days.filter((d) => d.kind === "future").map((d) => d.date)).toEqual([
      "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20",
    ]);
    expect(days.filter((d) => d.kind === "none")).toHaveLength(YEAR_WEEKS * 7 - 4);
  });

  it("shades a day by the share of due habits done", () => {
    const read = habit({ id: "read", checkins: ["2026-12-01", "2026-12-02", "2026-12-03"] });
    const gym = habit({ id: "gym", checkins: ["2026-12-01", "2026-12-02"] });
    const stretch = habit({ id: "stretch", checkins: ["2026-12-01"] });
    const days = yearDays([read, gym, stretch], today);
    expect(dayOf(days, "2026-12-01")).toEqual({ date: "2026-12-01", kind: "share", done: 3, due: 3, level: 4 });
    expect(dayOf(days, "2026-12-02")).toMatchObject({ done: 2, due: 3, level: 3 });
    expect(dayOf(days, "2026-12-03")).toMatchObject({ done: 1, due: 3, level: 2 });
    expect(dayOf(days, "2026-12-04")).toMatchObject({ kind: "share", done: 0, due: 3, level: 0 });
  });

  it("leaves out days before a habit was made, after it was archived, and days off", () => {
    const weekdays = habit({ schedule: [1, 2, 3, 4, 5], createdOn: "2026-06-01", archivedOn: "2026-09-01" });
    const days = yearDays([weekdays], today);
    expect(dayOf(days, "2026-05-29").kind).toBe("none"); // before (a Friday)
    expect(dayOf(days, "2026-06-01")).toMatchObject({ kind: "share", level: 0 }); // a Monday, missed
    expect(dayOf(days, "2026-06-06").kind).toBe("none"); // a Saturday
    expect(dayOf(days, "2026-09-01").kind).toBe("none"); // archived that day
  });

  it("counts a check-in even on a day the habit isn't scheduled now", () => {
    const days = yearDays([habit({ schedule: [1], checkins: ["2026-12-05"] })], today); // a Saturday
    expect(dayOf(days, "2026-12-05")).toMatchObject({ kind: "share", done: 1, due: 1, level: 4 });
  });

  it("never counts a times-a-week habit as due on a day without a check-in", () => {
    const gym = habit({ weeklyTarget: 3, checkins: ["2026-12-07"] });
    const days = yearDays([gym], today);
    expect(dayOf(days, "2026-12-07")).toMatchObject({ kind: "share", level: 4 });
    expect(dayOf(days, "2026-12-08").kind).toBe("none");
  });

  it("marks a day where every due habit rested as rest, and leaves rests out of the share", () => {
    const read = habit({ id: "read", rests: ["2026-12-01", "2026-12-02"] });
    const gym = habit({ id: "gym", checkins: ["2026-12-02"] });
    const days = yearDays([read], today);
    expect(dayOf(days, "2026-12-01").kind).toBe("rest");
    const both = yearDays([read, gym], today);
    expect(dayOf(both, "2026-12-02")).toMatchObject({ kind: "share", done: 1, due: 1, level: 4 });
  });

  it("shows today as pending until something is done", () => {
    expect(dayOf(yearDays([habit()], today), today)).toEqual({ date: today, kind: "pending", done: 0, due: 1 });
    expect(dayOf(yearDays([habit({ checkins: [today] })], today), today)).toMatchObject({ kind: "share", level: 4 });
  });
});

describe("shareLevel", () => {
  it("steps from none to all", () => {
    expect([shareLevel(0, 4), shareLevel(1, 4), shareLevel(2, 4), shareLevel(3, 4), shareLevel(4, 4)]).toEqual([0, 1, 2, 3, 4]);
    expect([shareLevel(1, 2), shareLevel(1, 3), shareLevel(2, 3)]).toEqual([2, 2, 3]);
  });
});

describe("habitYearDays", () => {
  it("draws one habit like the 30-day grid, with notes, over the same weeks", () => {
    const read = habit({ schedule: [3], createdOn: "2026-11-01", checkins: ["2026-12-09"], rests: ["2026-12-02"] });
    const days = habitYearDays({ ...read, notes: new Map([["2026-12-09", "ran 5 km"]]) }, today);
    expect(days).toHaveLength(YEAR_WEEKS * 7);
    const on = (date: string) => days.find((d) => d?.date === date);
    expect(on("2026-10-28")?.status).toBe("before");
    expect(on("2026-11-25")?.status).toBe("missed");
    expect(on("2026-12-02")?.status).toBe("rest");
    expect(on("2026-12-09")).toEqual({ date: "2026-12-09", status: "done", note: "ran 5 km" });
    expect(on("2026-12-10")?.status).toBe("off");
    expect(on(today)?.status).toBe("pending");
    expect(days.slice(-4)).toEqual([null, null, null, null]);
  });
});

describe("toWeeks", () => {
  it("cuts days into columns of seven", () => {
    const weeks = toWeeks(Array.from({ length: 14 }, (_, i) => i));
    expect(weeks).toEqual([[0, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13]]);
  });
});

describe("monthLabels", () => {
  it("names each month over the week holding its 1st", () => {
    const labels = monthLabels(yearStart(today));
    // The first column (Dec 15) has no room before January (Dec 29 - Jan 4), so it's left out.
    expect(labels[0]).toEqual({ week: 2, label: "Jan" });
    expect(labels.map((l) => l.label)).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    for (const { week, label } of labels) {
      const monday = addDays(yearStart(today), week * 7);
      const sunday = addDays(monday, 6);
      expect(monday.slice(5, 7) !== sunday.slice(5, 7) || monday.endsWith("-01"), label).toBe(true);
    }
  });

  it("names the first column too when the next month is 3 or more columns away", () => {
    const labels = monthLabels("2026-06-01"); // a Monday, June 1st
    expect(labels[0]).toEqual({ week: 0, label: "Jun" });
    const midMonth = monthLabels("2026-06-08");
    expect(midMonth[0]).toEqual({ week: 0, label: "Jun" });
    expect(midMonth[1]).toEqual({ week: 3, label: "Jul" }); // Jun 29 - Jul 5
  });
});

describe("yearSummary", () => {
  it("adds up check-ins, perfect days and the share done, counting today only for what's done", () => {
    const read = habit({ id: "read", checkins: ["2026-12-14", "2026-12-15", today] });
    const gym = habit({ id: "gym", checkins: ["2026-12-14"] });
    const days = yearDays([read, gym], today).filter((d) => d.date >= "2026-12-14");
    // Mon: 2 of 2 (perfect). Tue: 1 of 2. Wed (today): 1 done, gym still to do.
    expect(yearSummary(days, today)).toEqual({ checkins: 4, perfectDays: 1, percent: 80 }); // 4 of 5
  });

  it("has no share when nothing was due", () => {
    expect(yearSummary(yearDays([], today), today)).toEqual({ checkins: 0, perfectDays: 0, percent: null });
  });
});
