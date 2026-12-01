// Shortens a Python traceback from Pyodide to what a learner needs: the lines
// of their own code it points at, and the error itself. Pyodide's own frames
// (its internal files) are left out. Unit tested in lib/runner/python-errors.test.ts.

/**
 * @param {string} traceback
 * @returns {string}
 */
export function shortTraceback(traceback) {
  const lines = traceback.replace(/\r\n/g, "\n").trimEnd().split("\n");
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    // Frames from the learner's code are reported as File "<exec>".
    if (/^\s*File "<exec>"/.test(lines[i])) {
      kept.push(lines[i].trim().replace('File "<exec>", ', ""));
      // The code on that line, when Python shows it.
      const next = lines[i + 1];
      if (next !== undefined && /^\s{4,}\S/.test(next) && !/^\s*File "/.test(next)) kept.push(`  ${next.trim()}`);
    }
  }
  // The error is the last line that isn't indented, e.g. "NameError: name 'x' is not defined".
  const error = [...lines].reverse().find((line) => /^\S/.test(line) && !line.startsWith("Traceback")) ?? lines.at(-1) ?? "";
  return [...kept, error].join("\n");
}
