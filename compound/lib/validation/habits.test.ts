import { describe, expect, it } from "vitest";
import { habitNoteSchema, pastNoteSchema, saveHabitSchema } from "./habits";
import { MAX_HABIT_NOTE } from "./limits";

describe("saveHabitSchema", () => {
  it("has no weekly target unless one is given: set days", () => {
    expect(saveHabitSchema.parse({ name: "Gym", schedule: [5, 1] })).toEqual({ name: "Gym", schedule: [1, 5], weeklyTarget: null });
  });

  it("takes a weekly target of 1 to 6 times", () => {
    expect(saveHabitSchema.parse({ name: "Gym", schedule: [1], weeklyTarget: 3 }).weeklyTarget).toBe(3);
    expect(saveHabitSchema.parse({ name: "Gym", schedule: [1], weeklyTarget: null }).weeklyTarget).toBeNull();
    for (const bad of [0, 7, 2.5]) {
      expect(saveHabitSchema.safeParse({ name: "Gym", schedule: [1], weeklyTarget: bad }).success).toBe(false);
    }
    expect(saveHabitSchema.safeParse({ name: "Gym", schedule: [1], weeklyTarget: 7 }).error?.issues[0].message).toBe(
      "Pick between 1 and 6 times a week.",
    );
  });
});

describe("habitNoteSchema", () => {
  const habitId = "8f14e45f-ceea-467a-9575-6f3b1c2d4e5a";
  const note = (text: string) => habitNoteSchema.parse({ habitId, note: text }).note;

  it("trims the note and collapses spaces and line breaks", () => {
    expect(note("  ran 5 km  ")).toBe("ran 5 km");
    expect(note("ran\n\n5   km")).toBe("ran 5 km");
  });

  it("turns an empty note into null, which removes it", () => {
    expect(note("")).toBeNull();
    expect(note("   \n ")).toBeNull();
  });

  it("allows MAX_HABIT_NOTE characters, counted after trimming", () => {
    expect(note("a".repeat(MAX_HABIT_NOTE))).toHaveLength(MAX_HABIT_NOTE);
    expect(note(`  ${"a".repeat(MAX_HABIT_NOTE)}  `)).toHaveLength(MAX_HABIT_NOTE);
    const tooLong = habitNoteSchema.safeParse({ habitId, note: "a".repeat(MAX_HABIT_NOTE + 1) });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0].message).toBe(`Keep notes to ${MAX_HABIT_NOTE} characters.`);
  });

  it("needs a habit id and a string", () => {
    expect(habitNoteSchema.safeParse({ habitId: "nope", note: "x" }).success).toBe(false);
    expect(habitNoteSchema.safeParse({ habitId, note: null }).success).toBe(false);
  });
});

describe("pastNoteSchema", () => {
  const habitId = "8f14e45f-ceea-467a-9575-6f3b1c2d4e5a";

  it("adds a day to the note, cleaned up the same way", () => {
    expect(pastNoteSchema.parse({ habitId, date: "2026-10-29", note: "  ran\n5 km " })).toEqual({
      habitId,
      date: "2026-10-29",
      note: "ran 5 km",
    });
    expect(pastNoteSchema.parse({ habitId, date: "2026-10-29", note: " " }).note).toBeNull();
  });

  it("needs a real date", () => {
    expect(pastNoteSchema.safeParse({ habitId, date: "2026-02-30", note: "x" }).success).toBe(false);
    expect(pastNoteSchema.safeParse({ habitId, date: "yesterday", note: "x" }).success).toBe(false);
    expect(pastNoteSchema.safeParse({ habitId, note: "x" }).success).toBe(false);
  });
});
