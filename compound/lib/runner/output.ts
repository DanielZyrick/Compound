// Comparing what code printed with what a lesson says it prints. Shared by
// the Run button (lib/runner/run.ts) and the lesson evals.

/** One row as SQLite's command line prints it: values joined by |. NULL prints as nothing, as there. */
function rowText(row: string[]): string {
  return row.map((value) => (value === "NULL" ? "" : value.trim())).join("|");
}

/**
 * An expected row, tidied: spaces around | don't count, nor a | at both ends
 * (a Markdown-style row). A single | at the end is an empty last value.
 */
function tidyRow(line: string): string {
  let row = line.trim();
  if (row.length > 1 && row.startsWith("|") && row.endsWith("|")) row = row.slice(1, -1);
  return row
    .split("|")
    .map((value) => value.trim())
    .join("|");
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
  const want = lines.map(tidyRow);
  const got = rows.map(rowText);
  const header = rowText(columns);
  return want.join("\n") === got.join("\n") || want.join("\n") === [header, ...got].join("\n");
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
