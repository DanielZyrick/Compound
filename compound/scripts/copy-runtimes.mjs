// Copies the in-browser language runtimes the code runners need from
// node_modules into public/runner/, so the app serves them itself (no CDN, so
// the security policy stays on this site). Runs after every npm install
// (postinstall), locally, on CI and on Vercel. The copies are gitignored.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/** Each runtime: the package it comes from, the files to copy, and where they go under public/runner/. */
export const RUNTIMES = [
  {
    name: "Python (Pyodide)",
    from: "pyodide",
    to: "pyodide",
    files: ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"],
  },
  { name: "SQL (sql.js)", from: "sql.js/dist", to: "sqljs", files: ["sql-wasm-browser.js", "sql-wasm-browser.wasm"] },
];

for (const runtime of RUNTIMES) {
  const from = join("node_modules", runtime.from);
  const to = join("public", "runner", runtime.to);
  if (!existsSync(from)) {
    // An install without it (say, a partial one): skip; that language just can't run.
    console.warn(`[copy-runtimes] ${from} not found; ${runtime.name} won't run.`);
    continue;
  }
  mkdirSync(to, { recursive: true });
  for (const file of runtime.files) copyFileSync(join(from, file), join(to, file));
  console.log(`[copy-runtimes] ${runtime.name}: copied ${runtime.files.length} files to ${to}`);
}
