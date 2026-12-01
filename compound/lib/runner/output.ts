// Comparing what code printed with what a lesson says it prints. Shared by
// the Run button (lib/runner/run.ts) and the lesson evals.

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
