import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates/calendar";
import type { Weekday } from "@/lib/db/types";
import { archivedRecord, finishedWith } from "./archived";

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const days = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i));

describe("archivedRecord", () => {
  it("counts weeks for a habit with a weekly target", () => {
    // Twice a week for three weeks (from Monday Nov 16), archived on Sunday Dec 6.
    const checkins = ["2026-11-16", "2026-11-18", "2026-11-23", "2026-11-25", "2026-11-30", "2026-12-02"];
    expect(archivedRecord({ schedule: EVERY_DAY, weeklyTarget: 2, checkins, archivedOn: "2026-12-06" })).toEqual({
      streak: 3,
      best: 3,
      unit: "week",
      total: 6,
    });
  });

  it("keeps the streak it had on the day it was archived", () => {
    // 30 days in a row, the last on the day it was archived.
    const checkins = days("2026-11-04", 30);
    expect(archivedRecord({ schedule: EVERY_DAY, checkins, archivedOn: "2026-12-03" })).toEqual({ streak: 30, best: 30, unit: "day", total: 30 });
  });

  it("shows a streak that had already broken, and the best one before it", () => {
    const checkins = [...days("2026-11-01", 10), ...days("2026-11-20", 3)];
    expect(archivedRecord({ schedule: EVERY_DAY, checkins, archivedOn: "2026-12-01" })).toEqual({ streak: 0, best: 10, unit: "day", total: 13 });
  });

  it("ignores check-ins after it was archived, and handles none at all", () => {
    expect(archivedRecord({ schedule: EVERY_DAY, checkins: ["2026-11-30", "2026-12-05"], archivedOn: "2026-12-01" }).total).toBe(1);
    expect(archivedRecord({ schedule: EVERY_DAY, checkins: [], archivedOn: "2026-12-01" })).toEqual({ streak: 0, best: 0, unit: "day", total: 0 });
  });

  it("counts only scheduled days, as streaks always do", () => {
    // Weekdays only: Mon 30 Nov to Fri 4 Dec, archived on the Saturday.
    const weekdays: Weekday[] = [1, 2, 3, 4, 5];
    expect(archivedRecord({ schedule: weekdays, checkins: days("2026-11-30", 5), archivedOn: "2026-12-05" }).streak).toBe(5);
  });
});

describe("finishedWith", () => {
  it("names the finished track that retired a habit", () => {
    expect(finishedWith([{ title: "Python Foundations in 30 Days", status: "completed" }])).toBe("Python Foundations in 30 Days");
    expect(finishedWith([{ title: "Old", status: "archived" }, { title: "Done", status: "completed" }])).toBe("Done");
  });

  it("is null for a habit you archived yourself, or one an unfinished track archived (those can be restored)", () => {
    expect(finishedWith([])).toBeNull();
    expect(finishedWith([{ title: "Paused", status: "archived" }])).toBeNull();
    expect(finishedWith([{ title: "Still going", status: "active" }, { title: "Done", status: "completed" }])).toBeNull();
  });
});
