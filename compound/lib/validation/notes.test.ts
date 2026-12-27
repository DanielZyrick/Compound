import { describe, expect, it } from "vitest";
import { saveNoteSchema, setNoteDoneSchema } from "./notes";

describe("saveNoteSchema", () => {
  it("trims the title and turns an empty body into null", () => {
    expect(saveNoteSchema.parse({ title: "  Call the bank  ", body: "   " })).toEqual({ title: "Call the bank", body: null });
    expect(saveNoteSchema.parse({ title: "Call the bank" })).toEqual({ title: "Call the bank", body: null });
  });

  it("keeps the body's line breaks", () => {
    expect(saveNoteSchema.parse({ title: "List", body: "eggs\nmilk" }).body).toBe("eggs\nmilk");
  });

  it("needs a title", () => {
    const result = saveNoteSchema.safeParse({ title: "   " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe("Write something first.");
  });

  it("limits the title and body length", () => {
    expect(saveNoteSchema.safeParse({ title: "a".repeat(121) }).success).toBe(false);
    expect(saveNoteSchema.safeParse({ title: "a".repeat(120) }).success).toBe(true);
    expect(saveNoteSchema.safeParse({ title: "a", body: "b".repeat(5001) }).success).toBe(false);
  });

  it("accepts only the sticky-note colours", () => {
    expect(saveNoteSchema.parse({ title: "x", color: "pink" }).color).toBe("pink");
    expect(saveNoteSchema.safeParse({ title: "x", color: "purple" }).success).toBe(false);
  });

  it("only accepts a real id when editing", () => {
    expect(saveNoteSchema.safeParse({ id: "not-a-uuid", title: "x" }).success).toBe(false);
  });

  it("accepts a repeat with a due date, and null to make it a one-off", () => {
    expect(saveNoteSchema.parse({ title: "Pay rent", dueOn: "2027-01-01", repeat: "monthly" }).repeat).toBe("monthly");
    expect(saveNoteSchema.parse({ title: "Pay rent", dueOn: null, repeat: null }).repeat).toBeNull();
    expect(saveNoteSchema.safeParse({ title: "x", dueOn: "2027-01-01", repeat: "yearly" }).success).toBe(false);
  });

  it("refuses a repeat without a due date", () => {
    for (const dueOn of [undefined, null]) {
      const result = saveNoteSchema.safeParse({ title: "Water the plants", dueOn, repeat: "weekly" });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe("A repeating to-do needs a due date.");
    }
  });
});

describe("setNoteDoneSchema", () => {
  it("needs an id and a boolean", () => {
    expect(setNoteDoneSchema.safeParse({ id: "00000000-0000-4000-8000-000000000000", done: true }).success).toBe(true);
    expect(setNoteDoneSchema.safeParse({ id: "00000000-0000-4000-8000-000000000000", done: "yes" }).success).toBe(false);
  });
});
