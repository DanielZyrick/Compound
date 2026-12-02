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
/* global initSqlJs */
importScripts("/runner/sqljs/sql-wasm-browser.js");

const MAX_ROWS = 200;
let SQL = null;

/** One cell as text, the way a database tool shows it. */
function cell(value) {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Uint8Array) return `(${value.length} bytes)`;
  return String(value);
}

/** Rows changed so far in this database, by SQLite's own count. */
function totalChanges(db) {
  return Number(db.exec("SELECT total_changes()")[0].values[0][0]);
}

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
    const before = totalChanges(db);
    const results = db.exec(String(data.code ?? ""));
    const last = results.at(-1);
    if (last) {
      self.postMessage({
        type: "result",
        lines: [],
        truncated: last.values.length > MAX_ROWS,
        table: { columns: last.columns, rows: last.values.slice(0, MAX_ROWS).map((row) => row.map(cell)), total: last.values.length },
        error: null,
      });
    } else {
      // No rows to show: say what changed instead (an INSERT, UPDATE or DELETE).
      const changed = totalChanges(db) - before;
      self.postMessage({
        type: "result",
        lines: [{ stream: "out", text: changed > 0 ? `Done: ${changed} ${changed === 1 ? "row" : "rows"} changed.` : "Done. The query returned no rows." }],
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
