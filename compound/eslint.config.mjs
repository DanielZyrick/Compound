import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Playwright's generated reports and results (also gitignored).
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    // Language runtimes copied from node_modules (also gitignored).
    "public/runner/pyodide/**",
    "public/runner/sqljs/**",
  ]),
]);

export default eslintConfig;
