import { describe, expect, it } from "vitest";
import { filterTracks, trackCounts, trackFilterFrom } from "./filter";

const tracks = [
  { id: "rag", status: "active" },
  { id: "python", status: "completed" },
  { id: "english", status: "active" },
];

describe("trackFilterFrom", () => {
  it("reads ?show=, and falls back to Active for anything else", () => {
    expect(["active", "completed", "all"].map(trackFilterFrom)).toEqual(["active", "completed", "all"]);
    expect([undefined, "", "archived", ["all"], "ALL"].map(trackFilterFrom)).toEqual(["active", "active", "active", "active", "active"]);
  });
});

describe("filterTracks", () => {
  it("shows tracks with lessons left, finished ones, or both (active first)", () => {
    expect(filterTracks(tracks, "active").map((t) => t.id)).toEqual(["rag", "english"]);
    expect(filterTracks(tracks, "completed").map((t) => t.id)).toEqual(["python"]);
    expect(filterTracks(tracks, "all").map((t) => t.id)).toEqual(["rag", "english", "python"]);
  });
});

describe("filterTracks ordering", () => {
  const mixed = [
    { id: "new-active", status: "active", finishedOn: null },
    { id: "finished-nov", status: "completed", finishedOn: "2026-11-20" },
    { id: "old-active", status: "active", finishedOn: null },
    { id: "finished-dec", status: "completed", finishedOn: "2026-12-03" },
    { id: "finished-undated", status: "completed", finishedOn: null },
  ];

  it("lists finished tracks most recently finished first", () => {
    expect(filterTracks(mixed, "completed").map((t) => t.id)).toEqual(["finished-dec", "finished-nov", "finished-undated"]);
  });

  it("puts active tracks first in All, then finished ones by finish date", () => {
    expect(filterTracks(mixed, "all").map((t) => t.id)).toEqual([
      "new-active",
      "old-active",
      "finished-dec",
      "finished-nov",
      "finished-undated",
    ]);
  });
});

describe("trackCounts", () => {
  it("counts each filter for its pill", () => {
    expect(trackCounts(tracks)).toEqual({ active: 2, completed: 1, all: 3 });
    expect(trackCounts([])).toEqual({ active: 0, completed: 0, all: 0 });
  });
});
