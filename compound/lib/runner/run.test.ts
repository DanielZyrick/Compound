import { describe, expect, it } from "vitest";
import { printedText, runnerFor, RUNNERS, sqlSetupFrom } from "./run";

describe("runnerFor", () => {
  it("runs JavaScript under its usual names, whatever the case or spacing", () => {
    expect(["javascript", "JS", " js ", "mjs"].map(runnerFor)).toEqual(["javascript", "javascript", "javascript", "javascript"]);
  });

  it("runs Python under its usual names", () => {
    expect(["python", "Python3", "py"].map(runnerFor)).toEqual(["python", "python", "python"]);
  });

  it("runs SQL (with SQLite)", () => {
    expect(["sql", "SQLite"].map(runnerFor)).toEqual(["sql", "sql"]);
  });

  it("runs TypeScript, but not TSX (React code can't run on its own)", () => {
    expect(["typescript", "TS", "tsx"].map(runnerFor)).toEqual(["typescript", "typescript", null]);
  });

  it("runs TypeScript in the JavaScript worker, once its types are removed, and says types aren't checked", () => {
    expect(RUNNERS.typescript.url).toBe(RUNNERS.javascript.url);
    expect(RUNNERS.typescript.prepare).toBe("strip-types");
    expect(RUNNERS.typescript.note).toMatch(/types aren't checked/i);
  });

  it("says 'Loading…' only for runners that download something big (Python, SQL)", () => {
    const downloading = Object.entries(RUNNERS).filter(([, spec]) => "downloads" in spec && spec.downloads).map(([name]) => name);
    expect(downloading.sort()).toEqual(["python", "sql"]);
  });

  it("has no runner for other languages yet, so they show no Run button", () => {
    expect(["postgresql", "bash", "java", "", null, undefined].map(runnerFor)).toEqual([null, null, null, null, null, null]);
  });
});

describe("sqlSetupFrom", () => {
  const tables = "CREATE TABLE staff (name TEXT, team TEXT);\nINSERT INTO staff VALUES ('Ana', 'Sales');";

  it("takes an SQL task's tables from its question code", () => {
    expect(sqlSetupFrom({ language: "sql", code: tables })).toBe(tables);
    expect(sqlSetupFrom({ language: "SQL", code: "create table t (x integer);" })).toBe("create table t (x integer);");
  });

  it("ignores a query to fix, other languages, and no code at all", () => {
    expect(sqlSetupFrom({ language: "sql", code: "SELECT name FROM staff WHERE team = 'Sales'" })).toBeNull();
    expect(sqlSetupFrom({ language: "python", code: "# CREATE TABLE in a comment" })).toBeNull();
    expect(sqlSetupFrom(null)).toBeNull();
  });

  it("keeps every runner under /runner/, where its own security policy applies", () => {
    for (const { url } of Object.values(RUNNERS)) expect(url).toMatch(/^\/runner\/[\w-]+(\.js)?$/);
  });

  it("keeps Python loaded between runs, and gives JavaScript a fresh worker each time", () => {
    expect(RUNNERS.python.keepWarm).toBe(true);
    expect(RUNNERS.javascript.keepWarm).toBe(false);
  });
});

describe("printedText", () => {
  it("joins printed lines, errors included, as one text to compare", () => {
    expect(
      printedText([
        { stream: "out", text: "1 read" },
        { stream: "err", text: "careful" },
      ]),
    ).toBe("1 read\ncareful");
    expect(printedText([])).toBe("");
  });
});
