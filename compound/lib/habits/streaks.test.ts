import { describe, expect, it } from "vitest";
import type { Weekday } from "@/lib/db/types";
import { bestStreak, currentStreak, habitStreaks, streakLabel } from "./streaks";

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const MON_WED_FRI: Weekday[] = [1, 3, 5];

// Reference week (2026): Sun 25, Mon 26, Tue 27, Wed 28, Thu 29, Fri 30, Sat 31 October.

describe("currentStreak", () => {
  it("is 0 with no check-ins", () => {
    expect(currentStreak({ schedule: EVERY_DAY, checkins: [], today: "2026-10-27" })).toBe(0);
  });

  it("counts consecutive days ending today", () => {
    const checkins = ["2026-10-25", "2026-10-26", "2026-10-27"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27" })).toBe(3);
  });

  it("keeps the streak while today isn't checked yet", () => {
    const checkins = ["2026-10-25", "2026-10-26"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27" })).toBe(2);
  });

  it("breaks when a past scheduled day was missed", () => {
    // Missed the 26th.
    const checkins = ["2026-10-24", "2026-10-25", "2026-10-27"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27" })).toBe(1);
  });

  it("is 0 when yesterday was missed and today isn't checked", () => {
    const checkins = ["2026-10-24", "2026-10-25"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27" })).toBe(0);
  });

  it("skips unscheduled days", () => {
    // Mon 19, Wed 21, Fri 23, Mon 26: the gaps are unscheduled days.
    const checkins = ["2026-10-19", "2026-10-21", "2026-10-23", "2026-10-26"];
    expect(currentStreak({ schedule: MON_WED_FRI, checkins, today: "2026-10-27" })).toBe(4);
  });

  it("breaks on a missed scheduled day even with unscheduled days around it", () => {
    // Missed Wed 21.
    const checkins = ["2026-10-19", "2026-10-23", "2026-10-26"];
    expect(currentStreak({ schedule: MON_WED_FRI, checkins, today: "2026-10-27" })).toBe(2);
  });

  it("ignores check-ins on unscheduled days", () => {
    // Tue 27 is not scheduled; it neither adds to nor breaks the streak.
    const checkins = ["2026-10-23", "2026-10-26", "2026-10-27"];
    expect(currentStreak({ schedule: MON_WED_FRI, checkins, today: "2026-10-27" })).toBe(2);
  });

  it("counts across month and year boundaries", () => {
    const checkins = ["2026-12-30", "2026-12-31", "2027-01-01"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2027-01-01" })).toBe(3);
  });

  it("does not depend on check-in order or duplicates", () => {
    const checkins = ["2026-10-27", "2026-10-25", "2026-10-26", "2026-10-26"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27" })).toBe(3);
  });

  it("keeps the streak through a rest day, without counting it", () => {
    // Rested on the 26th: 24, 25, 27 count; the 26th neither adds nor breaks.
    const checkins = ["2026-10-24", "2026-10-25", "2026-10-27"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27", rests: ["2026-10-26"] })).toBe(3);
    // Without the rest day it breaks.
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27" })).toBe(1);
  });

  it("keeps the streak when resting today, and through rest days in a row", () => {
    const checkins = ["2026-10-23", "2026-10-24"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27", rests: ["2026-10-25", "2026-10-26", "2026-10-27"] })).toBe(2);
  });

  it("still breaks on a missed day that wasn't a rest day", () => {
    // Rested on the 26th, but the 25th was simply missed.
    const checkins = ["2026-10-24", "2026-10-27"];
    expect(currentStreak({ schedule: EVERY_DAY, checkins, today: "2026-10-27", rests: ["2026-10-26"] })).toBe(1);
  });

  it("only rests on scheduled days: a Mon/Wed/Fri habit resting on Wednesday", () => {
    // Mon 19, (rest Wed 21), Fri 23, Mon 26.
    const checkins = ["2026-10-19", "2026-10-23", "2026-10-26"];
    expect(currentStreak({ schedule: MON_WED_FRI, checkins, today: "2026-10-27", rests: ["2026-10-21"] })).toBe(3);
  });
});

describe("bestStreak", () => {
  it("is 0 with no check-ins", () => {
    expect(bestStreak({ schedule: EVERY_DAY, checkins: [] })).toBe(0);
  });

  it("finds the longest run, not the latest one", () => {
    // 3 in a row (19–21), a gap, then 2 in a row (25–26).
    const checkins = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-25", "2026-10-26"];
    expect(bestStreak({ schedule: EVERY_DAY, checkins })).toBe(3);
  });

  it("skips unscheduled days within a run", () => {
    // Mon/Wed/Fri across two weeks, nothing missed.
    const checkins = ["2026-10-19", "2026-10-21", "2026-10-23", "2026-10-26", "2026-10-28"];
    expect(bestStreak({ schedule: MON_WED_FRI, checkins })).toBe(5);
  });

  it("ignores check-ins on unscheduled days and duplicates", () => {
    const checkins = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-21"];
    expect(bestStreak({ schedule: MON_WED_FRI, checkins })).toBe(2);
  });

  it("carries a run across a rest day without counting it", () => {
    // 19, 20, (rest 21), 22, 23: a run of 4.
    const checkins = ["2026-10-19", "2026-10-20", "2026-10-22", "2026-10-23"];
    expect(bestStreak({ schedule: EVERY_DAY, checkins, rests: ["2026-10-21"] })).toBe(4);
    expect(bestStreak({ schedule: EVERY_DAY, checkins })).toBe(2);
  });

  it("is never smaller than the current streak", () => {
    const checkins = ["2026-10-25", "2026-10-26", "2026-10-27"];
    const today = "2026-10-27";
    expect(bestStreak({ schedule: EVERY_DAY, checkins })).toBeGreaterThanOrEqual(
      currentStreak({ schedule: EVERY_DAY, checkins, today }),
    );
  });
});

describe("habitStreaks", () => {
  it("counts days for set days, and weeks for a weekly target", () => {
    const checkins = ["2026-12-01", "2026-12-02", "2026-12-07", "2026-12-08"];
    const everyDay = [0, 1, 2, 3, 4, 5, 6] as const;
    expect(habitStreaks({ schedule: everyDay, weeklyTarget: null }, checkins, "2026-12-08")).toEqual({ current: 2, best: 2, unit: "day" });
    expect(habitStreaks({ schedule: everyDay, weeklyTarget: 2 }, checkins, "2026-12-08")).toEqual({ current: 2, best: 2, unit: "week" });
  });

  it("uses rest days for set days only", () => {
    const everyDay = [0, 1, 2, 3, 4, 5, 6] as const;
    const checkins = ["2026-12-06", "2026-12-08"];
    expect(habitStreaks({ schedule: everyDay, weeklyTarget: null }, checkins, "2026-12-08", ["2026-12-07"])).toEqual({ current: 2, best: 2, unit: "day" });
    // A weekly target ignores them: the week is what counts.
    expect(habitStreaks({ schedule: everyDay, weeklyTarget: 2 }, checkins, "2026-12-08", ["2026-12-07"]).unit).toBe("week");
  });
});

describe("streakLabel", () => {
  it("names the unit", () => {
    expect(streakLabel(4, "day")).toBe("4-day streak");
    expect(streakLabel(2, "week")).toBe("2-week streak");
  });
});
