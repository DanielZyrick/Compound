import initSqlJs from "sql.js";
import type { SqlBlock, SqlRun } from "../lib/lessons/evals";
// The same "run it, take the last result" code the browser's SQL runner uses.
import "../public/runner/sql-run.js";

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
    const { table } = CompoundSql.runLast(db, block.code, 1000);
    return { block, error: null, result: table ? { columns: table.columns, rows: table.rows } : null };
  } catch (error) {
    return { block, error: error instanceof Error ? error.message : String(error) };
  } finally {
    db.close();
  }
}
