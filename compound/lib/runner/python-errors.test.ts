import { describe, expect, it } from "vitest";
// Plain JavaScript in public/runner/, served as-is to the Python worker.
import { missingModule, missingModuleNote, shortTraceback } from "@/public/runner/python-errors.js";

// What Pyodide reports: its own frames first, then the learner's code ("<exec>").
const traceback = `Traceback (most recent call last):
  File "/lib/python314.zip/_pyodide/_base.py", line 597, in eval_code_async
    await CodeRunner(
  File "/lib/python314.zip/_pyodide/_base.py", line 411, in run_async
    coroutine = eval(self.code, globals, locals)
                ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  File "<exec>", line 3, in <module>
  File "<exec>", line 2, in total
NameError: name 'prices' is not defined`;

describe("shortTraceback", () => {
  it("keeps the learner's own lines and the error, without Pyodide's frames", () => {
    expect(shortTraceback(traceback)).toBe("line 3, in <module>\nline 2, in total\nNameError: name 'prices' is not defined");
  });

  it("keeps the code Python shows under a line", () => {
    const withCode = `Traceback (most recent call last):\n  File "<exec>", line 1, in <module>\n    print(1 / 0)\n          ~~^~~\nZeroDivisionError: division by zero`;
    expect(shortTraceback(withCode)).toBe("line 1, in <module>\n  print(1 / 0)\nZeroDivisionError: division by zero");
  });

  it("shows a syntax error as it is", () => {
    const syntax = `  File "<exec>", line 1\n    print("hi"\n         ^\nSyntaxError: '(' was never closed`;
    expect(shortTraceback(syntax)).toBe(`line 1\n  print("hi"\nSyntaxError: '(' was never closed`);
  });
});

describe("shortTraceback with messages over several lines", () => {
  it("keeps every line of the error, not just the last", () => {
    const multi = `Traceback (most recent call last):\n  File "<exec>", line 1, in <module>\nValueError: first line\nsecond line`;
    expect(shortTraceback(multi)).toBe("line 1, in <module>\nValueError: first line\nsecond line");
  });

  it("drops Pyodide's install instructions after a missing module (as Pyodide words it)", () => {
    const numpy = [
      "Traceback (most recent call last):",
      '  File "/lib/python314.zip/_pyodide/_base.py", line 420, in run_async',
      "    coroutine = eval(self.code, globals, locals)",
      '  File "<exec>", line 1, in <module>',
      "ModuleNotFoundError: No module named 'numpy'",
      "The module 'numpy' is included in the Pyodide distribution, but it is not installed.",
      "You can install it by calling:",
      '  await micropip.install("numpy") in Python, or',
      '  await pyodide.loadPackage("numpy") in JavaScript',
      "See https://pyodide.org/en/stable/usage/loading-packages.html for more details.",
    ].join("\n");
    expect(shortTraceback(numpy)).toBe("line 1, in <module>\nModuleNotFoundError: No module named 'numpy'");
  });
});

describe("missingModule", () => {
  it("finds the top-level module a ModuleNotFoundError is about", () => {
    expect(missingModule("ModuleNotFoundError: No module named 'turtle'")).toBe("turtle");
    expect(missingModule("line 1, in <module>\nModuleNotFoundError: No module named 'numpy.linalg'")).toBe("numpy");
    expect(missingModule("NameError: name 'x' is not defined")).toBeNull();
  });
});

describe("missingModuleNote", () => {
  it("says a missing standard module can't run in a browser, not that it isn't standard", () => {
    expect(missingModuleNote("turtle", true)).toBe("turtle is part of Python's standard library, but it can't run in a browser.");
  });

  it("says an outside package isn't available", () => {
    expect(missingModuleNote("numpy", false)).toMatch(/^Only Python's standard library is available here/);
  });
});
