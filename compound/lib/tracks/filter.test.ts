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
  it("shows tracks with lessons left, finished ones, or both, keeping their order", () => {
    expect(filterTracks(tracks, "active").map((t) => t.id)).toEqual(["rag", "english"]);
    expect(filterTracks(tracks, "completed").map((t) => t.id)).toEqual(["python"]);
    expect(filterTracks(tracks, "all").map((t) => t.id)).toEqual(["rag", "python", "english"]);
  });
});

describe("trackCounts", () => {
  it("counts each filter for its pill", () => {
    expect(trackCounts(tracks)).toEqual({ active: 2, completed: 1, all: 3 });
    expect(trackCounts([])).toEqual({ active: 0, completed: 0, all: 0 });
  });
});
