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
  // The error starts at the first unindented line after the last frame, e.g.
  // "NameError: name 'x' is not defined", and may run over several lines.
  let lastFrame = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^\s*File "/.test(lines[i])) {
      lastFrame = i;
      break;
    }
  }
  let start = lines.findIndex((line, i) => i > lastFrame && /^\S/.test(line) && !line.startsWith("Traceback"));
  if (start === -1) start = lines.length - 1;
  let error = lines.slice(start);
  // For a missing module, Pyodide adds install instructions (micropip) that
  // don't apply to a learner here: keep its first line only.
  if (/^ModuleNotFoundError:/.test(error[0] ?? "")) error = error.slice(0, 1);
  return [...kept, ...error].join("\n");
}

/**
 * The module a "No module named ..." error is about (its top-level package), or null.
 * @param {string} error
 * @returns {string | null}
 */
export function missingModule(error) {
  const match = error.match(/No module named '([\w.]+)'/);
  return match ? match[1].split(".")[0] : null;
}

/**
 * A line explaining a missing module. A standard module that's missing is
 * one a browser can't run (turtle and tkinter open windows, curses and
 * readline need a terminal); anything else is a package that isn't installed.
 * @param {string} name
 * @param {boolean} isStandard whether it's part of Python's standard library
 */
export function missingModuleNote(name, isStandard) {
  return isStandard
    ? `${name} is part of Python's standard library, but it can't run in a browser.`
    : "Only Python's standard library is available here, not packages such as numpy.";
}
