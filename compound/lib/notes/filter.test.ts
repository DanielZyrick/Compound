import { describe, expect, it } from "vitest";
import { dueBadge, noteFilterFrom, notesHref } from "./filter";

describe("noteFilterFrom", () => {
  it("reads ?filter=, and falls back to Open for anything else", () => {
    expect(["open", "due", "done", "all"].map(noteFilterFrom)).toEqual(["open", "due", "done", "all"]);
    expect([undefined, "", "overdue", ["due"], "DUE"].map(noteFilterFrom)).toEqual(["open", "open", "open", "open", "open"]);
  });
});

describe("dueBadge", () => {
  it("shows how many are due, nothing at 0, and 99+ past 99", () => {
    expect([0, 1, 12, 99, 100, 500].map(dueBadge)).toEqual([null, "1", "12", "99", "99+", "99+"]);
  });
});

describe("notesHref", () => {
  it("links Open to plain /notes and the others by name", () => {
    expect(notesHref("open")).toBe("/notes");
    expect(notesHref("due")).toBe("/notes?filter=due");
    expect(notesHref("done")).toBe("/notes?filter=done");
    expect(notesHref("all")).toBe("/notes?filter=all");
  });
});
