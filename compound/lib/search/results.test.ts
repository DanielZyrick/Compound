import { describe, expect, it } from "vitest";
import { notesHref } from "@/lib/notes/filter";
import { matchPages } from "./pages";
import { MAX_QUERY, noteDay, normalizeQuery, orderGroups, toResults, type SearchRows, type SearchResult } from "./results";

const empty: SearchRows = { habits: [], habitNotes: [], goals: [], tracks: [], lessons: [], notes: [], contacts: [] };
const today = "2026-12-15";

describe("normalizeQuery", () => {
  it("trims, joins spaces and cuts long searches", () => {
    expect(normalizeQuery("  call   the\tbank ")).toBe("call the bank");
    expect(normalizeQuery("x".repeat(150))).toHaveLength(MAX_QUERY);
    expect(normalizeQuery("   ")).toBe("");
  });
});

describe("toResults", () => {
  it("links each kind to its page", () => {
    const results = toResults({
      habits: [{ id: "h1", name: "Gym", archived: false }],
      habitNotes: [{ habit_id: "h1", habit_name: "Gym", archived: false, date: "2026-12-09", note: "ran 5 km" }],
      goals: [{ id: "g1", title: "Launch portfolio", status: "active" }],
      tracks: [{ id: "t1", title: "Python basics", status: "active" }],
      lessons: [{ track_id: "t1", track_title: "Python basics", day_number: 3, title: "Loops" }],
      notes: [{ id: "n1", title: "Call the bank", done: false }],
      contacts: [{ id: "c1", name: "Ana Reyes", role: "Engineer", company: "Acme" }],
    }, today);
    expect(results.map((r) => r.href)).toEqual([
      "/habits",
      "/progress?habit=h1",
      "/goals/g1",
      "/tracks/t1",
      "/tracks/t1/day/3",
      "/notes",
      "/contacts/c1",
    ]);
    expect(results.find((r) => r.kind === "lesson")).toMatchObject({ id: "t1/3", detail: "Day 3 · Python basics" });
    expect(results.find((r) => r.kind === "contact")?.detail).toBe("Engineer · Acme");
  });

  it("says what's finished or archived, and opens done notes on the Done filter", () => {
    const results = toResults({
      ...empty,
      habits: [{ id: "h1", name: "Gym", archived: true }],
      goals: [{ id: "g1", title: "Run 5k", status: "completed" }],
      tracks: [
        { id: "t1", title: "Spanish", status: "completed" },
        { id: "t2", title: "Excel", status: "archived" },
      ],
      notes: [{ id: "n1", title: "Pay rent", done: true }],
      contacts: [{ id: "c1", name: "Ben", role: null, company: null }],
    }, today);
    expect(results.map((r) => r.detail)).toEqual(["Archived", "Done", "Finished", "Archived", "Done", null]);
    expect(results.find((r) => r.kind === "note")?.href).toBe("/notes?filter=done");
  });
});

describe("habit notes", () => {
  const ran = { habit_id: "h1", habit_name: "Run", archived: false, date: "2026-12-09", note: "ran 5 km in the rain" };

  it("shows the note, with its habit and day, and opens that habit's year", () => {
    const [result] = toResults({ ...empty, habitNotes: [ran] }, today);
    expect(result).toEqual({
      kind: "habitNote",
      id: "h1/2026-12-09",
      title: "ran 5 km in the rain",
      detail: "Run · Wed, Dec 9",
      href: "/progress?habit=h1",
    });
  });

  it("says the year when it isn't this year", () => {
    const [result] = toResults({ ...empty, habitNotes: [{ ...ran, date: "2025-12-09" }] }, today);
    expect(result.detail).toBe("Run · Tue, Dec 9, 2025");
    expect(noteDay("2026-01-01", today)).toBe("Thu, Jan 1");
  });

  it("opens Habits for an archived habit's note, and says it's archived", () => {
    const [result] = toResults({ ...empty, habitNotes: [{ ...ran, archived: true }] }, today);
    expect(result).toMatchObject({ detail: "Run · Wed, Dec 9 · Archived", href: "/habits" });
  });

  it("groups them right after Habits", () => {
    const results = toResults(
      { ...empty, habits: [{ id: "h1", name: "Run", archived: false }], habitNotes: [ran], notes: [{ id: "n1", title: "Run club", done: false }] },
      today,
    );
    expect(orderGroups("run", results).map((g) => g.label)).toEqual(["Habits", "Habit notes", "Notes"]);
  });
});

describe("orderGroups", () => {
  const habit: SearchResult = { kind: "habit", id: "h", title: "Morning money check", detail: null, href: "/habits" };
  const note: SearchResult = { kind: "note", id: "n", title: "Money for rent", detail: null, href: "/notes" };

  it("keeps the fixed order and skips empty kinds", () => {
    const groups = orderGroups("rent", [note, habit]);
    expect(groups.map((g) => g.label)).toEqual(["Habits", "Notes"]);
  });

  it("puts pages first when a page name starts with the search", () => {
    const groups = orderGroups("mon", [...matchPages("mon"), habit]);
    expect(groups[0].label).toBe("Pages");
    expect(groups[0].results[0].title).toBe("Money");
  });

  it("puts pages last when they only match a keyword", () => {
    const groups = orderGroups("rent", [...matchPages("rent"), note]);
    expect(groups.map((g) => g.label)).toEqual(["Notes", "Pages"]);
  });
});

describe("matchPages", () => {
  it("suggests a few pages before anything is typed", () => {
    expect(matchPages("").map((p) => p.title)).toContain("Add expense");
    expect(matchPages("").length).toBeLessThan(10);
  });

  it("matches names and keywords, every word, ignoring case", () => {
    expect(matchPages("SETT").map((p) => p.title)).toEqual(["Settings"]);
    expect(matchPages("calendar").map((p) => p.title)).toEqual(["Schedule", "Settings"]);
    expect(matchPages("money budget").map((p) => p.title)).toEqual(["Money", "Categories and budgets"]);
    expect(matchPages("zzz")).toEqual([]);
  });

  it("puts names that start with the search first", () => {
    expect(matchPages("money")[0].title).toBe("Money");
    expect(matchPages("note")[0].title).toBe("Notes");
  });

  it("opens the Notes page's Due view for due, overdue and to-do", () => {
    const due = matchPages("due");
    expect(due.map((p) => p.title)).toEqual(["Due to-dos"]);
    expect(due[0].href).toBe(notesHref("due"));
    expect(matchPages("overdue").map((p) => p.title)).toEqual(["Due to-dos"]);
    expect(matchPages("to-do").map((p) => p.title)).toEqual(["New note", "Notes", "Due to-dos"]);
  });
});
