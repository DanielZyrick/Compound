import { describe, expect, it } from "vitest";
// Plain JavaScript in public/runner/, served as-is to the Python worker.
import { shortTraceback } from "@/public/runner/python-errors.js";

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
