import { describe, expect, it } from "vitest";
import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { Weekday } from "@/lib/db/types";
import { comebackPattern, habitsPattern, monthPattern, PATTERN_DAYS, patterns, weekdayPattern, type PatternHabit } from "./patterns";

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const today = "2026-12-16"; // a Wednesday
const window = Array.from({ length: PATTERN_DAYS }, (_, i) => addDays(today, i - PATTERN_DAYS));

function habit(overrides: Partial<Omit<PatternHabit, "checkins" | "rests">> & { checkins?: string[]; rests?: string[] } = {}): PatternHabit {
  const { checkins = [], rests = [], ...rest } = overrides;
  return {
    id: "h1",
    name: "Read",
    schedule: EVERY_DAY,
    weeklyTarget: null,
    createdOn: "2026-01-01",
    archivedOn: null,
    ...rest,
    checkins: new Set(checkins),
    rests: new Set(rests),
  };
}

/** Every day in the window except those on the given weekdays. */
const allBut = (...weekdays: number[]) => window.filter((d) => !weekdays.includes(weekdayOf(d)));

describe("weekdayPattern", () => {
  it("names the best and the worst weekday", () => {
    const read = habit({ checkins: allBut(5) }); // never on Fridays
    expect(weekdayPattern([read], window)).toMatchObject({
      best: 1, // every other day is 100%: the first, Monday, wins the tie
      bestPercent: 100,
      worst: 5,
      worstPercent: 0,
      text: "You do best on Mondays (100%) and miss Fridays most (0%).",
    });
  });

  it("stays quiet when the weekdays are within 10 points", () => {
    expect(weekdayPattern([habit({ checkins: window })], window)).toBeNull();
  });

  it("needs 4 due check-ins behind a weekday, and leaves out rest days and times-a-week habits", () => {
    const fridays = window.filter((d) => weekdayOf(d) === 5);
    // Only Mondays and Fridays scheduled, all but 3 Fridays rested: Friday has too little to judge.
    const read = habit({ schedule: [1, 5], checkins: window.filter((d) => weekdayOf(d) === 1), rests: fridays.slice(3) });
    const gym = habit({ id: "gym", weeklyTarget: 3, checkins: window.filter((d) => weekdayOf(d) === 1) });
    expect(weekdayPattern([read, gym], window)).toBeNull();
  });
});

describe("habitsPattern", () => {
  it("names the steadiest and the slipping habit", () => {
    const read = habit({ name: "Read", checkins: window });
    const stretch = habit({ id: "s", name: "Stretch", checkins: window.filter((_, i) => i % 2 === 0) });
    expect(habitsPattern([read, stretch], window, today)?.text).toBe(
      "Read is your steadiest habit (100%). Stretch slips most (50%).",
    );
  });

  it("scores a times-a-week habit by the whole weeks it met its target", () => {
    const read = habit({ name: "Read", checkins: window });
    // 3 times in 8 of the last 12 weeks; the 4 most recent had only 2.
    const mondays = Array.from({ length: 12 }, (_, i) => addDays("2026-12-14", -7 * (i + 1)));
    const gymDays = mondays.flatMap((m, i) => (i < 4 ? [m, addDays(m, 2)] : [m, addDays(m, 2), addDays(m, 4)]));
    const gym = habit({ id: "g", name: "Gym", weeklyTarget: 3, checkins: gymDays });
    expect(habitsPattern([read, gym], window, today)).toMatchObject({ steadiest: "Read", slipping: "Gym", slippingPercent: 67 });
  });

  it("needs two scored habits 15 points apart, and never names an archived one", () => {
    const read = habit({ name: "Read", checkins: window });
    const close = habit({ id: "c", name: "Close", checkins: window.slice(10) }); // 88%
    expect(habitsPattern([read, close], window, today)).toBeNull();
    const old = habit({ id: "o", name: "Old", archivedOn: "2026-12-01" });
    expect(habitsPattern([read, old], window, today)).toBeNull();
    const brandNew = habit({ id: "n", name: "New", createdOn: addDays(today, -3) }); // 3 due days: too few
    expect(habitsPattern([read, brandNew], window, today)).toBeNull();
  });
});

describe("monthPattern", () => {
  it("compares this month so far with the same days of last month", () => {
    // Dec 1-15 all done; Nov 1-15 every other day.
    const nov = Array.from({ length: 15 }, (_, i) => addDays("2026-11-01", i)).filter((_, i) => i % 2 === 0);
    const dec = Array.from({ length: 15 }, (_, i) => addDays("2026-12-01", i));
    expect(monthPattern([habit({ checkins: [...nov, ...dec] })], today)).toEqual({
      kind: "month",
      percent: 100,
      lastPercent: 53, // 8 of 15
      text: "This month: 100%, up from 53% at this point last month.",
    });
    const flat = monthPattern([habit({ checkins: [] })], today);
    expect(flat?.text).toBe("This month: 0%, the same as at this point last month.");
  });

  it("waits until the month's second week", () => {
    expect(monthPattern([habit()], "2026-12-07")).toBeNull();
    expect(monthPattern([habit()], "2026-12-08")).not.toBeNull();
  });

  it("stops at last month's end when it was shorter", () => {
    // March 31: Feb 1-28 against March 1-30.
    const feb = Array.from({ length: 28 }, (_, i) => addDays("2027-02-01", i));
    expect(monthPattern([habit({ checkins: feb })], "2027-03-31")).toMatchObject({ percent: 0, lastPercent: 100 });
  });
});

describe("comebackPattern", () => {
  it("counts how often the next due day after a miss was done", () => {
    // Missed every 4th day; the day after each miss is done, except after the first two.
    const missed = window.filter((_, i) => i % 4 === 0);
    const skippedTwice = [addDays(missed[0], 1), addDays(missed[1], 1)];
    const read = habit({ checkins: window.filter((d) => !missed.includes(d) && !skippedTwice.includes(d)) });
    const result = comebackPattern([read], window)!;
    expect(result.misses).toBe(23); // 21 planned misses + the 2 skipped days (each followed by a done day)
    expect(result.percent).toBe(91); // 21 of 23
    expect(result.text).toBe("After a missed day, you're back on it the next time 91% of the time.");
  });

  it("skips over days the habit isn't due, and needs 3 misses", () => {
    const mondays = window.filter((d) => weekdayOf(d) === 1);
    const read = habit({ schedule: [1], checkins: mondays.filter((_, i) => i % 2 === 1) }); // missed, done, missed...
    expect(comebackPattern([read], window)).toMatchObject({ misses: 6, percent: 100 });
    expect(comebackPattern([habit({ checkins: window.slice(2) })], window)).toBeNull(); // 2 misses
  });
});

describe("patterns", () => {
  it("shows only what there's enough data for", () => {
    expect(patterns([], today)).toEqual([]);
    const read = habit({ name: "Read", checkins: allBut(5) });
    const kinds = patterns([read], today).map((p) => p.kind);
    expect(kinds).toEqual(["weekday", "month", "comeback"]); // one habit: nothing to rank
  });
});
