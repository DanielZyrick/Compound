// Running code in the browser: the Run button on lesson examples and code-box
// answers. Each language has a runner, a Web Worker under /runner/ with its
// own strict security policy (lib/security/headers.ts). A worker says "ready"
// once loaded; the time limit starts then, so a first download doesn't count
// against it. JavaScript gets a fresh worker per run. Python and SQL stay
// loaded between runs on a page, with fresh globals or a fresh database each
// run; after a time-out the worker is thrown away and loaded again next time.
// TypeScript has its types removed on the page first (lib/runner/typescript.ts),
// then runs in the JavaScript worker.

import { stripTypes } from "./typescript";

type RunnerSpec = {
  url: string;
  /** Module workers can import; sql.js's browser build needs a classic one. */
  type: "module" | "classic";
  keepWarm: boolean;
  label: string;
  /**
   * A file the page fetches and hands to the worker before it's ready, so
   * the worker itself needs no network (sql.js's WebAssembly).
   */
  preload?: string;
  /** A step on the page before the code is sent: TypeScript's types are removed. */
  prepare?: "strip-types";
  /** It downloads something big the first time, so the button says "Loading …" meanwhile. */
  downloads?: true;
  /** A short line shown next to Run, when there's something to know. */
  note?: string;
};

/** Each runnable language's worker. */
export const RUNNERS = {
  javascript: { url: "/runner/javascript.js", type: "module", keepWarm: false, label: "JavaScript" },
  typescript: {
    url: "/runner/javascript.js",
    type: "module",
    keepWarm: false,
    label: "TypeScript",
    prepare: "strip-types",
    note: "Types aren't checked when it runs.",
  },
  python: { url: "/runner/python", type: "module", keepWarm: true, label: "Python", downloads: true },
  sql: {
    url: "/runner/sql.js",
    type: "classic",
    keepWarm: true,
    label: "SQL",
    preload: "/runner/sqljs/sql-wasm-browser.wasm",
    downloads: true,
  },
} as const satisfies Record<string, RunnerSpec>;

export type RunnerLanguage = keyof typeof RUNNERS;

const ALIASES: Record<string, RunnerLanguage> = {
  javascript: "javascript",
  js: "javascript",
  mjs: "javascript",
  typescript: "typescript",
  ts: "typescript",
  python: "python",
  py: "python",
  python3: "python",
  sql: "sql",
  sqlite: "sql",
};

/** The runner for a code block's language, or null when it can't be run here. */
export function runnerFor(language: string | null | undefined): RunnerLanguage | null {
  return ALIASES[(language ?? "").trim().toLowerCase()] ?? null;
}

/**
 * The tables an SQL code-box task gives the learner (its question's code),
 * to run before their answer. Only real table definitions count: a query to
 * fix, say, isn't setup.
 */
export function sqlSetupFrom(code: { language: string; code: string } | null | undefined): string | null {
  if (!code || runnerFor(code.language) !== "sql") return null;
  return /\bcreate\s+table\b/i.test(code.code) ? code.code : null;
}

/** How long the code itself may run. */
export const RUN_TIMEOUT_MS = 3000;
/** How long a runner may take to load (Python downloads about 13 MB the first time). */
export const LOAD_TIMEOUT_MS = 90_000;

export type RunLine = { stream: "out" | "err"; text: string };

/** A query's result: its columns and rows as text (at most a few hundred), and how many rows there were. */
export type RunTable = { columns: string[]; rows: string[][]; total: number };

type RunBody = { lines: RunLine[]; truncated: boolean; table?: RunTable | null };

export type RunResult = (
  | ({ status: "done"; error: string | null } & RunBody)
  | ({ status: "timeout"; error: string } & RunBody)
);

type WorkerMessage = { type: "ready" } | ({ type: "result"; error: string | null } & RunBody);

/** What was printed, as one text: what "Expected output" is compared with. */
export function printedText(lines: RunLine[]): string {
  return lines.map((line) => line.text).join("\n");
}

const failed = (error: string): RunResult => ({ status: "done", lines: [], truncated: false, error });

/** Loaded workers kept for the next run (Python, SQL). */
const warm = new Map<RunnerLanguage, Worker>();
/** One run at a time per language, so two Run buttons can't share a worker's output. */
const queues = new Map<RunnerLanguage, Promise<unknown>>();

/** Starts a runner and waits for it to say it's ready. */
function startWorker(language: RunnerLanguage, onLoading?: () => void): Promise<Worker | string> {
  const spec: RunnerSpec = RUNNERS[language];
  return new Promise((resolve) => {
    const worker = new Worker(spec.url, { type: spec.type, name: `compound-${language}-runner` });
    const timer = setTimeout(() => {
      worker.terminate();
      resolve(`${spec.label} took too long to load. Check your connection and try again.`);
    }, LOAD_TIMEOUT_MS);
    // A runner with something to download says so while it loads.
    const loadingNotice = spec.downloads ? setTimeout(() => onLoading?.(), 300) : undefined;
    const done = (result: Worker | string) => {
      clearTimeout(timer);
      clearTimeout(loadingNotice);
      worker.onmessage = null;
      worker.onerror = null;
      resolve(result);
    };
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (event.data.type === "ready") return done(worker);
      // A result before "ready": the runner failed to load and says why.
      worker.terminate();
      done(event.data.error ?? `${spec.label} couldn't start.`);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      done(event.message || `${spec.label} couldn't start.`);
    };
    if (spec.preload) {
      // The page (which may fetch from this site) downloads it, then hands it over.
      fetch(spec.preload)
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.arrayBuffer();
        })
        .then((wasm) => worker.postMessage({ type: "init", wasm }, [wasm]))
        .catch(() => {
          worker.terminate();
          done(`${spec.label} couldn't load. Check your connection and try again.`);
        });
    }
  });
}

/** Sends code to a ready worker and waits for the result, up to the time limit. `usable`: the worker can run again. */
function runOn(
  worker: Worker,
  message: { code: string; setup: string | null },
  timeoutMs: number,
): Promise<{ result: RunResult; usable: boolean }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      worker.onmessage = null;
      worker.terminate();
      resolve({
        usable: false,
        result: {
          status: "timeout",
          lines: [],
          truncated: false,
          error: `Stopped after ${timeoutMs / 1000} seconds. Is there a loop that never ends?`,
        },
      });
    }, timeoutMs);
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (event.data.type !== "result") return;
      clearTimeout(timer);
      worker.onmessage = null;
      const { lines, truncated, table = null, error } = event.data;
      resolve({ usable: true, result: { status: "done", lines, truncated, table, error } });
    };
    worker.onerror = (event) => {
      event.preventDefault();
      clearTimeout(timer);
      worker.terminate();
      resolve({ usable: false, result: failed(event.message || "The code runner stopped.") });
    };
    worker.postMessage(message);
  });
}

/**
 * Runs code and resolves with the result. Never rejects: problems come back
 * as the result's error. `setup` runs first (SQL's sample tables).
 * `onLoading` is called if the runner has to download first, so the button can say so, and
 * `onReady` once it's loaded and the code itself starts running.
 */
export function runCode(
  language: RunnerLanguage,
  code: string,
  {
    timeoutMs = RUN_TIMEOUT_MS,
    onLoading,
    onReady,
    setup = null,
  }: { timeoutMs?: number; onLoading?: () => void; onReady?: () => void; setup?: string | null } = {},
): Promise<RunResult> {
  const spec: RunnerSpec = RUNNERS[language];
  const previous = queues.get(language) ?? Promise.resolve();
  const run = previous.then(async (): Promise<RunResult> => {
    if (spec.prepare === "strip-types") {
      const stripped = await stripTypes(code);
      if (stripped.error !== null) return failed(stripped.error);
      code = stripped.code;
    }
    let worker = warm.get(language);
    if (!worker) {
      const started = await startWorker(language, onLoading);
      if (typeof started === "string") return failed(started);
      worker = started;
    }
    onReady?.();
    warm.delete(language);
    const { result, usable } = await runOn(worker, { code, setup }, timeoutMs);
    // Keep a loaded worker for next time, unless it was stopped or has to be fresh.
    if (spec.keepWarm && usable) warm.set(language, worker);
    else worker.terminate();
    return result;
  });
  queues.set(language, run.catch(() => undefined));
  return run;
}
