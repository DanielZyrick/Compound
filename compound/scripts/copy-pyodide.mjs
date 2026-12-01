// Copies the Pyodide files the Python runner needs from node_modules into
// public/runner/pyodide/, so the app serves them itself (no CDN, so the
// security policy stays on this site). Runs after every npm install
// (postinstall), locally, on CI and on Vercel. The copies are gitignored.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const PYODIDE_FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];

const from = join("node_modules", "pyodide");
const to = join("public", "runner", "pyodide");

if (!existsSync(from)) {
  // An install without Pyodide (say, a partial one): skip, Python just can't run.
  console.warn("[copy-pyodide] node_modules/pyodide not found; Python examples won't run.");
} else {
  mkdirSync(to, { recursive: true });
  for (const file of PYODIDE_FILES) copyFileSync(join(from, file), join(to, file));
  console.log(`[copy-pyodide] copied ${PYODIDE_FILES.length} files to ${to}`);
}
