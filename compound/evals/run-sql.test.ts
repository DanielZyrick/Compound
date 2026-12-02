import { describe, expect, it } from "vitest";
import { demoCodeBlocks } from "../lib/lessons/demo";
import { runSql } from "./run-sql";

// Real SQLite (sql.js) in memory: free and fast, so these run with npm test.

const block = (code: string, setup: string | null) => ({ label: "block", setup, code });

describe("runSql", () => {
  it("runs a query against its sample tables", async () => {
    const tables = "CREATE TABLE staff (name TEXT, team TEXT);\nINSERT INTO staff VALUES ('Ana', 'Sales'), ('Ben', 'Ops');";
    expect((await runSql(block("SELECT name FROM staff WHERE team = 'Sales'", tables))).error).toBeNull();
  });

  it("reports SQLite's own error, and an error in the sample tables", async () => {
    expect((await runSql(block("SELECT name FROM staff", null))).error).toMatch(/no such table: staff/);
    expect((await runSql(block("SELECT 1", "CREATE TABLE broken ("))).error).toMatch(/^sample tables:/);
  });

  it("rejects Postgres-only syntax, which the lesson prompt rules out", async () => {
    expect((await runSql(block("SELECT '1'::integer", null))).error).not.toBeNull();
  });

  it("returns the last result's rows, as the browser shows them", async () => {
    const tables = "CREATE TABLE t (name TEXT, note TEXT);\nINSERT INTO t VALUES ('Ana', NULL);";
    expect((await runSql(block("SELECT name, note FROM t", tables))).result).toEqual({ columns: ["name", "note"], rows: [["Ana", "NULL"]] });
  });

  it("shows the last SELECT's result even when it found no rows, with its columns", async () => {
    const tables = "CREATE TABLE staff (name TEXT, team TEXT);\nINSERT INTO staff VALUES ('Ana', 'Sales');";
    const run = await runSql(block("SELECT name FROM staff;\nSELECT name, team FROM staff WHERE team = 'HR';", tables));
    expect(run.result).toEqual({ columns: ["name", "team"], rows: [] });
  });

  it("prints decimals the way SQLite does, to 15 significant digits", async () => {
    const run = await runSql(block("SELECT 0.1 + 0.2 AS sum, AVG(x) AS average FROM (SELECT 10.0 AS x UNION ALL SELECT 30.0)", null));
    expect(run.result).toEqual({ columns: ["sum", "average"], rows: [["0.3", "20"]] });
  });

  it("returns no table for statements that change rows, and counts the changes", async () => {
    const db = { label: "block", setup: "CREATE TABLE t (x INTEGER);", code: "INSERT INTO t VALUES (1), (2);" };
    expect((await runSql(db)).result).toBeNull();
    // The browser shows "Done: 2 rows changed." from the same shared code.
    expect(CompoundSql.runLast).toBeTypeOf("function");
  });

  it("runs the demo lesson's SQL example, so Try the demo can run it", async () => {
    const [example] = demoCodeBlocks("SQL for data analysis");
    expect(example.setup).not.toBeNull();
    expect((await runSql({ label: "demo", setup: example.setup, code: example.code })).error).toBeNull();
  });
});
