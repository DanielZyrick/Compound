import { describe, expect, it } from "vitest";
import {
  applyTick,
  bestWeeklyStreak,
  describeHabitSchedule,
  describeTarget,
  describeWeek,
  dueToday,
  weekProgress,
  weeklyStreak,
} from "./weekly";

// 2026-12-07 is a Monday; 2026-12-10 a Thursday; 2026-12-13 a Sunday.
const set = (...dates: string[]) => new Set(dates);

describe("weekProgress", () => {
  it("counts this week's check-ins, Monday to today", () => {
    expect(weekProgress(set("2026-12-06", "2026-12-07", "2026-12-09"), 3, "2026-12-10")).toEqual({
      done: 2,
      target: 3,
      met: false,
      reachable: true,
    });
  });

  it("is met once the target is reached, and counts past it", () => {
    expect(weekProgress(set("2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"), 3, "2026-12-10")).toMatchObject({ done: 4, met: true });
  });

  it("is out of reach when too few days are left, today included until it's ticked", () => {
    // Saturday with 1 of 3: Saturday and Sunday make 3 at most.
    expect(weekProgress(set("2026-12-08"), 3, "2026-12-12").reachable).toBe(true);
    // Sunday with 1 of 3: only Sunday is left.
    expect(weekProgress(set("2026-12-08"), 3, "2026-12-13").reachable).toBe(false);
    // Sunday, ticked, 2 of 3: no day left.
    expect(weekProgress(set("2026-12-08", "2026-12-13"), 3, "2026-12-13").reachable).toBe(false);
  });
});

describe("weeklyStreak", () => {
  // Weeks starting Nov 23, Nov 30 and Dec 7, twice each.
  const twiceAWeek = set("2026-11-23", "2026-11-25", "2026-11-30", "2026-12-04", "2026-12-07", "2026-12-08");

  it("counts the weeks in a row that met the target, this one included once it's met", () => {
    expect(weeklyStreak({ checkins: twiceAWeek, target: 2, today: "2026-12-10" })).toBe(3);
  });

  it("doesn't break while this week is still going", () => {
    expect(weeklyStreak({ checkins: set("2026-11-30", "2026-12-02", "2026-12-07"), target: 2, today: "2026-12-10" })).toBe(1);
    expect(weeklyStreak({ checkins: set("2026-11-30", "2026-12-02"), target: 2, today: "2026-12-07" })).toBe(1);
  });

  it("breaks on a finished week that fell short", () => {
    // The week of Nov 30 had one check-in.
    expect(weeklyStreak({ checkins: set("2026-11-23", "2026-11-25", "2026-12-01", "2026-12-07", "2026-12-08"), target: 2, today: "2026-12-10" })).toBe(1);
    // Last week fell short and this one isn't met yet.
    expect(weeklyStreak({ checkins: set("2026-11-23", "2026-11-25", "2026-12-01"), target: 2, today: "2026-12-10" })).toBe(0);
  });

  it("is 0 with no check-ins", () => {
    expect(weeklyStreak({ checkins: set(), target: 1, today: "2026-12-10" })).toBe(0);
  });
});

describe("bestWeeklyStreak", () => {
  it("finds the longest run of weeks that met the target", () => {
    const checkins = set(
      // Nov 2 and Nov 9: met; Nov 16: short; Nov 23, 30 and Dec 7: met.
      "2026-11-02", "2026-11-03", "2026-11-09", "2026-11-12", "2026-11-17",
      "2026-11-23", "2026-11-24", "2026-11-30", "2026-12-01", "2026-12-07", "2026-12-13",
    );
    expect(bestWeeklyStreak({ checkins, target: 2 })).toBe(3);
    expect(bestWeeklyStreak({ checkins, target: 1 })).toBe(6);
  });

  it("is 0 with no check-ins, or none enough", () => {
    expect(bestWeeklyStreak({ checkins: set(), target: 2 })).toBe(0);
    expect(bestWeeklyStreak({ checkins: set("2026-12-07"), target: 2 })).toBe(0);
  });
});

describe("dueToday", () => {
  it("counts until the target is met, then only when ticked today", () => {
    expect(dueToday(set("2026-12-07"), 2, "2026-12-10")).toBe(true);
    expect(dueToday(set("2026-12-07", "2026-12-08"), 2, "2026-12-10")).toBe(false);
    expect(dueToday(set("2026-12-07", "2026-12-10"), 2, "2026-12-10")).toBe(true);
  });
});

describe("describeTarget and describeWeek", () => {
  it("names the target", () => {
    expect([1, 2, 3, 6].map(describeTarget)).toEqual(["Once a week", "Twice a week", "3 times a week", "6 times a week"]);
  });

  it("describes either kind of habit", () => {
    expect(describeHabitSchedule({ schedule: [1, 3, 5], weeklyTarget: null })).toBe("Mon, Wed, Fri");
    expect(describeHabitSchedule({ schedule: [0, 1, 2, 3, 4, 5, 6], weeklyTarget: 3 })).toBe("3 times a week");
  });

  it("says how the week is going", () => {
    expect(describeWeek({ done: 1, target: 3, met: false, reachable: true })).toBe("1 of 3 this week");
    expect(describeWeek({ done: 3, target: 3, met: true, reachable: true })).toBe("Done for the week");
  });
});

describe("applyTick", () => {
  const daily = { doneToday: false, streak: 4, week: null, dueToday: true };
  const weekly = (done: number, streak = 2) => ({
    doneToday: false,
    streak,
    week: { done, target: 3, met: done >= 3, reachable: true },
    dueToday: done < 3,
  });

  it("moves a set-days streak by a day", () => {
    expect(applyTick(daily, true)).toEqual({ ...daily, doneToday: true, streak: 5 });
    expect(applyTick({ ...daily, doneToday: true }, false)).toEqual({ ...daily, streak: 3 });
  });

  it("counts a weekly tick toward the week, and the streak only when the target is crossed", () => {
    expect(applyTick(weekly(1), true)).toMatchObject({ doneToday: true, streak: 2, week: { done: 2, met: false }, dueToday: true });
    expect(applyTick(weekly(2), true)).toMatchObject({ streak: 3, week: { done: 3, met: true }, dueToday: true });
    // Unticking today's third: back below the target.
    expect(applyTick({ ...weekly(3, 3), doneToday: true }, false)).toMatchObject({ streak: 2, week: { done: 2, met: false }, dueToday: true });
  });

  it("does nothing when nothing changes", () => {
    expect(applyTick(daily, false)).toBe(daily);
  });
});
