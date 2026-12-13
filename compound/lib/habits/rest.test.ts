import { describe, expect, it } from "vitest";
import { MAX_REST_DAYS_PER_MONTH, restDaysLeft, restRefusal, type RestCheck } from "./rest";

const check = (over: Partial<RestCheck> = {}): RestCheck => ({
  weeklyTarget: null,
  fromLesson: false,
  due: true,
  done: false,
  resting: false,
  rests: [],
  date: "2026-12-14",
  ...over,
});

describe("restDaysLeft", () => {
  it("counts only the rest days in that month", () => {
    expect(MAX_REST_DAYS_PER_MONTH).toBe(2);
    expect(restDaysLeft([], "2026-12-14")).toBe(2);
    expect(restDaysLeft(["2026-12-01"], "2026-12-14")).toBe(1);
    expect(restDaysLeft(["2026-11-29", "2026-11-30"], "2026-12-14")).toBe(2);
    expect(restDaysLeft(["2026-12-01", "2026-12-08"], "2026-12-14")).toBe(0);
  });

  it("never goes below 0, and counts a date once", () => {
    expect(restDaysLeft(["2026-12-01", "2026-12-02", "2026-12-03"], "2026-12-14")).toBe(0);
    expect(restDaysLeft(["2026-12-01", "2026-12-01"], "2026-12-14")).toBe(1);
  });

  it("starts again in January", () => {
    expect(restDaysLeft(["2026-12-30", "2026-12-31"], "2027-01-01")).toBe(2);
  });
});

describe("restRefusal", () => {
  it("allows a due, undone set-days habit with rest days left", () => {
    expect(restRefusal(check())).toBeNull();
    expect(restRefusal(check({ rests: ["2026-12-01"] }))).toBeNull();
  });

  it("allows taking a rest day that's already taken (nothing changes), even with none left", () => {
    expect(restRefusal(check({ resting: true, rests: ["2026-12-01", "2026-12-14"] }))).toBeNull();
  });

  it("refuses a times-a-week habit, a track's habit, a day it isn't due, and a day already done", () => {
    expect(restRefusal(check({ weeklyTarget: 3 }))).toMatch(/times-a-week habit has no rest days/);
    expect(restRefusal(check({ fromLesson: true }))).toMatch(/finishing its lesson/);
    expect(restRefusal(check({ due: false }))).toBe("This habit isn't due that day.");
    expect(restRefusal(check({ done: true }))).toBe("It's already done that day. Untick it first.");
  });

  it("refuses once the month's rest days are used", () => {
    expect(restRefusal(check({ rests: ["2026-12-01", "2026-12-08"] }))).toBe("No rest days left this month (2 a month).");
    // Last month's don't count.
    expect(restRefusal(check({ rests: ["2026-11-01", "2026-11-08"] }))).toBeNull();
  });
});
