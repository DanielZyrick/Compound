// Comparing what code printed with what a lesson says it prints. Shared by
// the Run button (lib/runner/run.ts) and the lesson evals.

/** A cell as SQLite's command line prints it: NULL prints as nothing there. */
const shown = (value: string) => (value === "NULL" ? "" : value.trim());

/**
 * An expected row's values: spaces around | don't count, nor a | at both
 * ends (a Markdown-style row). A single | at the end is an empty last value.
 */
function rowValues(line: string): string[] {
  let row = line.trim();
  if (row.length > 1 && row.startsWith("|") && row.endsWith("|")) row = row.slice(1, -1);
  return row.split("|").map((value) => value.trim());
}

/**
 * Whether two values are the same. Numbers count as the same when they're
 * equal as numbers: SQLite prints a REAL 20 as 20.0, the browser as 20, and
 * decimals can differ in their last digit.
 */
function sameValue(want: string, got: string): boolean {
  if (want === got) return true;
  if (want === "" || got === "") return false;
  const a = Number(want);
  const b = Number(got);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

function sameRows(want: string[][], got: string[][]): boolean {
  return (
    want.length === got.length &&
    want.every((row, i) => row.length === got[i].length && row.every((value, j) => sameValue(value, shown(got[i][j]))))
  );
}

/** A sentence about the result ("Lists every customer."), not a row of values. */
const isSentence = (line: string) => !line.includes("|") && /\s/.test(line.trim()) && /[.!]$/.test(line.trim());

/**
 * Whether a query's result is what the lesson says: its expected output
 * lists the rows one per line, values separated by |, with or without a
 * header line of column names. null when the expected output isn't written
 * that way (a sentence, say), so there's nothing to compare.
 */
export function sameTable(expected: string, columns: string[], rows: string[][]): boolean | null {
  const lines = expected
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim() !== "" && !/^[\s|:+-]+$/.test(line)); // skip ---|--- rules
  const looksLikeRows = lines.length === rows.length || lines.length === rows.length + 1;
  if (!looksLikeRows || lines.some(isSentence) || (columns.length > 1 && lines.some((line) => !line.includes("|")))) {
    return null;
  }
  const want = lines.map(rowValues);
  // With or without a header line of column names first.
  return sameRows(want, rows) || sameRows(want, [columns, ...rows]);
}

/** Line endings, trailing spaces and blank lines around it don't count as a different output. */
export function sameOutput(expected: string, printed: string): boolean {
  const tidy = (value: string) =>
    value
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.trimEnd())
      .join("\n")
      // Blank lines before and after don't matter; indentation does.
      .replace(/^\n+|\n+$/g, "");
  return tidy(expected) === tidy(printed);
}
