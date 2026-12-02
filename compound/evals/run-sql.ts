import initSqlJs from "sql.js";
import type { SqlBlock, SqlRun } from "../lib/lessons/evals";

// Runs a lesson's SQL examples the way the learner's browser does: SQLite
// (sql.js), a fresh in-memory database per example, its sample tables first.
// sql.js has no file or network access, so running the AI's SQL here is safe.

let sqlJs: Awaited<ReturnType<typeof initSqlJs>> | null = null;

export async function runSql(block: SqlBlock): Promise<SqlRun> {
  sqlJs ??= await initSqlJs();
  const db = new sqlJs.Database();
  try {
    if (block.setup) {
      try {
        db.exec(block.setup);
      } catch (error) {
        return { block, error: `sample tables: ${error instanceof Error ? error.message : String(error)}` };
      }
    }
    const last = db.exec(block.code).at(-1);
    // Cells as the browser's runner shows them (public/runner/sql.js).
    const cell = (value: unknown) => (value === null || value === undefined ? "NULL" : String(value));
    return { block, error: null, result: last ? { columns: last.columns, rows: last.values.map((row) => row.map(cell)) } : null };
  } catch (error) {
    return { block, error: error instanceof Error ? error.message : String(error) };
  } finally {
    db.close();
  }
}
