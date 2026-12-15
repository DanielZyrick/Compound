import { describe, expect, it } from "vitest";
import type { Weekday } from "@/lib/db/types";
import { canFillIn, canNoteOn, nextState, pastDays } from "./fill-in";

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5];
const today = "2026-10-31"; // Saturday

describe("canFillIn", () => {
  const gym = { schedule: WEEKDAYS, createdOn: "2026-10-01" };

  it("allows a scheduled day in the last week", () => {
    expect(canFillIn(gym, "2026-10-30", today)).toBe(true); // Friday
    expect(canFillIn(gym, "2026-10-26", today)).toBe(true); // Monday
  });

  it("refuses today and the future", () => {
    expect(canFillIn({ ...gym, schedule: [6] }, today, today)).toBe(false);
    expect(canFillIn(gym, "2026-11-02", today)).toBe(false);
  });

  it("refuses days more than a week back", () => {
    expect(canFillIn({ ...gym, schedule: [0, 1, 2, 3, 4, 5, 6] }, "2026-10-24", today)).toBe(true); // 7 days back
    expect(canFillIn({ ...gym, schedule: [0, 1, 2, 3, 4, 5, 6] }, "2026-10-23", today)).toBe(false); // 8 days back
  });

  it("refuses days the habit wasn't scheduled", () => {
    expect(canFillIn(gym, "2026-10-25", today)).toBe(false); // Sunday
  });

  it("refuses days before the habit existed", () => {
    expect(canFillIn({ ...gym, createdOn: "2026-10-29" }, "2026-10-28", today)).toBe(false);
    expect(canFillIn({ ...gym, createdOn: "2026-10-29" }, "2026-10-29", today)).toBe(true);
  });
});

describe("pastDays", () => {
  it("lists the seven days before today, oldest first, with done and open", () => {
    const days = pastDays({ schedule: WEEKDAYS, createdOn: "2026-10-01", checkins: new Set(["2026-10-29"]) }, today);
    expect(days.map((d) => d.date)).toEqual([
      "2026-10-24", "2026-10-25", "2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30",
    ]);
    expect(days.map((d) => d.open)).toEqual([false, false, true, true, true, true, true]);
    expect(days.filter((d) => d.done).map((d) => d.date)).toEqual(["2026-10-29"]);
    expect(days.map((d) => d.canRest)).toEqual([false, false, true, true, true, true, true]);
  });

  it("marks rest days, and stops offering rest once the month has two", () => {
    const rests = new Set(["2026-10-03", "2026-10-27"]);
    const days = pastDays({ schedule: WEEKDAYS, createdOn: "2026-10-01", checkins: new Set(), rests }, today);
    const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
    expect(byDate["2026-10-27"]).toMatchObject({ rested: true, canRest: true }); // can stay a rest day
    expect(byDate["2026-10-28"]).toMatchObject({ rested: false, canRest: false }); // October has none left
  });

  it("counts each month on its own when the week crosses into a new one", () => {
    const rests = new Set(["2026-10-05", "2026-10-06"]);
    const days = pastDays({ schedule: [0, 1, 2, 3, 4, 5, 6], createdOn: "2026-10-01", checkins: new Set(), rests }, "2026-11-03");
    const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
    expect(byDate["2026-10-31"].canRest).toBe(false);
    expect(byDate["2026-11-01"].canRest).toBe(true);
  });

  it("never offers rest on a times-a-week habit", () => {
    const days = pastDays({ schedule: [0, 1, 2, 3, 4, 5, 6], weeklyTarget: 3, createdOn: "2026-10-01", checkins: new Set() }, today);
    expect(days.some((d) => d.canRest)).toBe(false);
  });

  it("carries each done day's note, and none on a day that isn't done", () => {
    const notes = new Map([
      ["2026-10-29", "ran 5 km"],
      ["2026-10-30", "left over from an untick"],
    ]);
    const days = pastDays({ schedule: WEEKDAYS, createdOn: "2026-10-01", checkins: new Set(["2026-10-28", "2026-10-29"]), notes }, today);
    const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
    expect(byDate["2026-10-29"].note).toBe("ran 5 km");
    expect(byDate["2026-10-28"].note).toBeNull(); // done, no note
    expect(byDate["2026-10-30"].note).toBeNull(); // not done
  });
});

describe("canNoteOn", () => {
  it("allows today and the last week", () => {
    expect(canNoteOn(today, today)).toBe(true);
    expect(canNoteOn("2026-10-30", today)).toBe(true);
    expect(canNoteOn("2026-10-24", today)).toBe(true); // 7 days back
  });

  it("refuses older days and the future", () => {
    expect(canNoteOn("2026-10-23", today)).toBe(false); // 8 days back
    expect(canNoteOn("2026-11-01", today)).toBe(false);
  });
});

describe("nextState", () => {
  it("cycles missed, done, rest day, missed", () => {
    expect(nextState({ done: false, rested: false, canRest: true })).toBe("done");
    expect(nextState({ done: true, rested: false, canRest: true })).toBe("rest");
    expect(nextState({ done: false, rested: true, canRest: true })).toBe("none");
  });

  it("skips the rest day when none can be taken", () => {
    expect(nextState({ done: true, rested: false, canRest: false })).toBe("none");
  });
});
