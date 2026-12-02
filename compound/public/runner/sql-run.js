// Runs SQL in a sql.js database and returns the last statement's result, the
// same way in the browser (public/runner/sql.js loads this with importScripts)
// and in the lesson eval (evals/run-sql.ts imports it). A plain script that
// sets one global, because the browser worker is a classic worker.
// Unit tested in evals/run-sql.test.ts.
(function () {
  /**
   * One value as text, the way SQLite's command line shows it: NULL, and
   * decimals to 15 significant digits (so 0.1 + 0.2 is 0.3, not 0.30000000000000004).
   * @param {unknown} value
   */
  function cellText(value) {
    if (value === null || value === undefined) return "NULL";
    if (value instanceof Uint8Array) return `(${value.length} bytes)`;
    if (typeof value === "number" && Number.isFinite(value) && !Number.isInteger(value)) {
      return String(Number(value.toPrecision(15)));
    }
    return String(value);
  }

  /** Rows changed so far in this database, by SQLite's own count. */
  function totalChanges(db) {
    return Number(db.exec("SELECT total_changes()")[0].values[0][0]);
  }

  /**
   * Runs every statement in `code` and returns the last one that returns rows
   * (a SELECT), with its columns even when it found no rows. When no
   * statement returns rows, `table` is null and `changed` says how many rows
   * changed (an INSERT, UPDATE or DELETE). Throws SQLite's error.
   * @returns {{ table: { columns: string[], rows: string[][], total: number } | null, changed: number }}
   */
  function runLast(db, code, maxRows) {
    const before = totalChanges(db);
    let table = null;
    for (const statement of db.iterateStatements(code)) {
      const columns = statement.getColumnNames();
      const rows = [];
      let total = 0;
      while (statement.step()) {
        total += 1;
        if (rows.length < maxRows) rows.push(statement.get().map(cellText));
      }
      // A statement with columns returns rows, even if it found none this time.
      if (columns.length > 0) table = { columns, rows, total };
    }
    return { table, changed: totalChanges(db) - before };
  }

  globalThis.CompoundSql = { cellText, runLast };
})();
