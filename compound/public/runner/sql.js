// Runs a learner's SQL in a Web Worker with sql.js (SQLite compiled to
// WebAssembly), and sends back the result as a table. Started by
// lib/runner/run.ts. A classic worker, because sql.js's browser build sets a
// global (initSqlJs) rather than exporting a module.
//
// Safety: this file is served with the code runners' strict policy
// (lib/security/headers.ts, runnerContentSecurityPolicy): no network at all.
// The page fetches sql.js's WebAssembly and hands it over in the first
// message, so the worker never needs to download anything itself. Each run
// gets a fresh in-memory database: the sample tables, then the query.
/* global initSqlJs, CompoundSql */
importScripts("/runner/sqljs/sql-wasm-browser.js", "/runner/sql-run.js");

const MAX_ROWS = 200;
let SQL = null;

function message(error) {
  return error instanceof Error ? error.message : String(error);
}

self.onmessage = async (event) => {
  const data = event.data ?? {};

  if (data.type === "init") {
    try {
      SQL = await initSqlJs({ wasmBinary: data.wasm });
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({ type: "result", lines: [], truncated: false, table: null, error: `SQL couldn't load: ${message(error)}` });
    }
    return;
  }

  const db = new SQL.Database();
  try {
    if (data.setup) {
      try {
        db.exec(String(data.setup));
      } catch (error) {
        throw new Error(`The sample tables didn't load: ${message(error)}`);
      }
    }
    // The last statement that returns rows, with its columns even when it found none.
    const { table, changed } = CompoundSql.runLast(db, String(data.code ?? ""), MAX_ROWS);
    if (table) {
      self.postMessage({ type: "result", lines: [], truncated: table.total > MAX_ROWS, table, error: null });
    } else {
      // Nothing returns rows: say what changed instead (an INSERT, UPDATE or DELETE).
      self.postMessage({
        type: "result",
        lines: [{ stream: "out", text: changed > 0 ? `Done: ${changed} ${changed === 1 ? "row" : "rows"} changed.` : "Done." }],
        truncated: false,
        table: null,
        error: null,
      });
    }
  } catch (error) {
    self.postMessage({ type: "result", lines: [], truncated: false, table: null, error: `Error: ${message(error)}` });
  } finally {
    db.close();
  }
};
