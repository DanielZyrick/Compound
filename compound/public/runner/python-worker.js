// Runs a learner's Python in a Web Worker with Pyodide (Python compiled to
// WebAssembly), and sends back what it printed. Started by lib/runner/run.ts
// through /runner/python (app/runner/python/route.ts), whose security policy
// applies here: WebAssembly allowed, and no network except Pyodide's own
// files under /runner/pyodide/. The worker stays loaded between runs on a
// page, so only the first run waits for Python; each run gets fresh globals.
import { loadPyodide } from "./pyodide/pyodide.mjs";
import { MAX_OUTPUT } from "./format.js";
import { shortTraceback } from "./python-errors.js";

/** @type {{ stream: "out" | "err"; text: string }[]} */
let lines = [];
let size = 0;
let truncated = false;

function write(stream) {
  return (text) => {
    if (truncated) return;
    size += text.length + 1;
    if (size > MAX_OUTPUT) {
      truncated = true;
      return;
    }
    lines.push({ stream, text });
  };
}

const loading = (async () => {
  const pyodide = await loadPyodide({
    indexURL: "/runner/pyodide/",
    // Python's `js` module sees an empty object, not the worker's globals,
    // so `from js import fetch` finds nothing (the policy blocks it too).
    jsglobals: {},
    stdout: write("out"),
    stderr: write("err"),
  });
  pyodide.setStdout({ batched: write("out") });
  pyodide.setStderr({ batched: write("err") });
  pyodide.setStdin({
    stdin: () => {
      throw new Error("input() isn't available here: put the value in the code instead.");
    },
  });
  return pyodide;
})();

loading.then(
  () => self.postMessage({ type: "ready" }),
  (error) => self.postMessage({ type: "result", lines: [], truncated: false, error: `Python couldn't load: ${error?.message ?? error}` }),
);

self.onmessage = async (event) => {
  const code = String(event.data?.code ?? "");
  lines = [];
  size = 0;
  truncated = false;
  let error = null;
  try {
    const pyodide = await loading;
    const globals = pyodide.globals.get("dict")();
    try {
      await pyodide.runPythonAsync(code, { globals });
    } finally {
      globals.destroy();
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    error = /Traceback|Error:/.test(message) ? shortTraceback(message) : message;
    if (/ModuleNotFoundError/.test(error)) error += "\nOnly Python's standard library is available here.";
  }
  self.postMessage({ type: "result", lines, truncated, error });
};
