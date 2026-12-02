// Runs a learner's Python in a Web Worker with Pyodide (Python compiled to
// WebAssembly), and sends back what it printed. Started by lib/runner/run.ts
// through /runner/python (app/runner/python/route.ts), whose security policy
// applies here: WebAssembly allowed, and no network except Pyodide's own
// files under /runner/pyodide/. The worker stays loaded between runs on a
// page, so only the first run waits for Python; each run gets fresh globals.
import { loadPyodide } from "./pyodide/pyodide.mjs";
import { MAX_OUTPUT } from "./format.js";
import { missingModule, missingModuleNote, shortTraceback } from "./python-errors.js";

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

// asyncio tasks the code started without waiting for them would keep running
// in this worker (it's kept for the next run) and print into later runs.
// The run is over, so they're cancelled.
const STOP_TASKS = `
import asyncio
_current = asyncio.current_task()
for _task in asyncio.all_tasks():
    if _task is not _current:
        _task.cancel()
`;

async function stopBackgroundTasks(pyodide) {
  const scratch = pyodide.globals.get("dict")();
  try {
    await pyodide.runPythonAsync(STOP_TASKS, { globals: scratch });
  } catch {
    // No event loop running, so no tasks to stop.
  } finally {
    scratch.destroy();
  }
}

/** Whether Python itself lists the module as part of its standard library. */
async function isStandardModule(name) {
  try {
    const pyodide = await loading;
    const check = pyodide.globals.get("dict")();
    try {
      check.set("name", name);
      return pyodide.runPython("import sys\nname in sys.stdlib_module_names", { globals: check }) === true;
    } finally {
      check.destroy();
    }
  } catch {
    return false;
  }
}

self.onmessage = async (event) => {
  const code = String(event.data?.code ?? "");
  lines = [];
  size = 0;
  truncated = false;
  let error = null;
  try {
    const pyodide = await loading;
    const globals = pyodide.globals.get("dict")();
    // As when a file is run with `python file.py`, so `if __name__ == "__main__":` works.
    globals.set("__name__", "__main__");
    try {
      await pyodide.runPythonAsync(code, { globals });
    } finally {
      globals.destroy();
      await stopBackgroundTasks(pyodide);
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    error = /Traceback|Error:/.test(message) ? shortTraceback(message) : message;
    const missing = /ModuleNotFoundError/.test(error) ? missingModule(error) : null;
    if (missing) error += `\n${missingModuleNote(missing, await isStandardModule(missing))}`;
  }
  self.postMessage({ type: "result", lines, truncated, error });
};
