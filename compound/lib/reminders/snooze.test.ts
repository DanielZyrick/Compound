import { describe, expect, it } from "vitest";
import { snoozedMessage, snoozeFor } from "./snooze";

const none = { names: [], total: 0 };
const rent = { names: ["Pay rent"], total: 1 };
const read = (done: boolean, due = true) => ({ name: "Read", dueToday: due, doneToday: done });
const day = "2026-12-28";

describe("snoozeFor", () => {
  it("offers the button when to-dos are all that's left", () => {
    expect(snoozeFor({ habits: [], followUps: none, dueNotes: rent }, day)).toEqual({ date: day });
    // A habit done, or not due today, isn't left.
    expect(snoozeFor({ habits: [read(true), read(false, false)], followUps: none, dueNotes: rent }, day)).toEqual({ date: day });
  });

  it("doesn't when a habit or a follow-up is left too, or no to-do is due", () => {
    expect(snoozeFor({ habits: [read(false)], followUps: none, dueNotes: rent }, day)).toBeNull();
    expect(snoozeFor({ habits: [], followUps: { names: ["Ana"], total: 1 }, dueNotes: rent }, day)).toBeNull();
    expect(snoozeFor({ habits: [], followUps: none, dueNotes: none }, day)).toBeNull();
  });
});

describe("snoozedMessage", () => {
  it("counts what moved, and says so when nothing could", () => {
    expect(snoozedMessage(1)).toEqual({ title: "1 to-do snoozed to tomorrow", body: "Nothing else left today." });
    expect(snoozedMessage(3).title).toBe("3 to-dos snoozed to tomorrow");
    expect(snoozedMessage(0)).toEqual({ title: "Nothing left to snooze", body: "Your to-dos are already done or moved." });
  });
});
