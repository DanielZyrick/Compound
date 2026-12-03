import { describe, expect, it } from "vitest";
import { habitStillNeeded } from "./habit";

describe("habitStillNeeded", () => {
  it("keeps a track's habit while a track using it has lessons left", () => {
    expect(habitStillNeeded([{ status: "active" }])).toBe(true);
    expect(habitStillNeeded([{ status: "completed" }, { status: "active" }])).toBe(true);
  });

  it("retires it once every track using it is finished or archived: nothing can tick it any more", () => {
    expect(habitStillNeeded([{ status: "completed" }])).toBe(false);
    expect(habitStillNeeded([{ status: "archived" }, { status: "completed" }])).toBe(false);
    expect(habitStillNeeded([])).toBe(false);
  });
});
