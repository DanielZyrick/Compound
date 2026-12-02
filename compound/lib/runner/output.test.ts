import { describe, expect, it } from "vitest";
import { sameOutput, sameTable } from "./output";

describe("sameOutput", () => {
  it("ignores line endings, trailing spaces and blank lines around the output", () => {
    expect(sameOutput("1 read\n2 practise\n", "1 read  \r\n2 practise")).toBe(true);
    expect(sameOutput("1 read", "1  read")).toBe(false);
  });
});

describe("sameTable", () => {
  const columns = ["name", "total"];
  const rows = [
    ["Ada", "50"],
    ["Ben", "20"],
  ];

  it("matches rows written as SQLite's command line prints them", () => {
    expect(sameTable("Ada|50\nBen|20", columns, rows)).toBe(true);
  });

  it("allows a header line, spaces around |, and | at the ends", () => {
    expect(sameTable("name|total\nAda|50\nBen|20", columns, rows)).toBe(true);
    expect(sameTable("| Ada | 50 |\n| Ben | 20 |", columns, rows)).toBe(true);
    expect(sameTable("name | total\n---|---\nAda | 50\nBen | 20", columns, rows)).toBe(true);
  });

  it("says no when a row is wrong or in the wrong order", () => {
    expect(sameTable("Ada|50\nBen|25", columns, rows)).toBe(false);
    expect(sameTable("Ben|20\nAda|50", columns, rows)).toBe(false);
  });

  it("has no verdict when the output isn't written as rows", () => {
    expect(sameTable("Returns each customer's total.", columns, rows)).toBeNull();
    expect(sameTable("Ada 50\nBen 20", columns, rows)).toBeNull();
  });

  it("prints NULL as nothing, as the command line does", () => {
    expect(sameTable("Cleo|", columns, [["Cleo", "NULL"]])).toBe(true);
  });
});
