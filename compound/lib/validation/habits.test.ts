import { describe, expect, it } from "vitest";
import { saveHabitSchema } from "./habits";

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
