// Running code in the browser: the Run button on lesson examples and code-box
// answers. Each language has a runner, a Web Worker under /runner/ with its
// own strict security policy (lib/security/headers.ts). A worker says "ready"
// once loaded; the time limit starts then, so Python's first download doesn't
// count against it. JavaScript gets a fresh worker per run. Python's stays
// loaded between runs on a page (loading takes seconds), with fresh globals
// each run; after a time-out it's thrown away and loaded again next time.

type RunnerSpec = { url: string; keepWarm: boolean; label: string };

/** Each runnable language's worker. */
export const RUNNERS = {
  javascript: { url: "/runner/javascript.js", keepWarm: false, label: "JavaScript" },
  python: { url: "/runner/python", keepWarm: true, label: "Python" },
} as const satisfies Record<string, RunnerSpec>;

export type RunnerLanguage = keyof typeof RUNNERS;

const ALIASES: Record<string, RunnerLanguage> = {
  javascript: "javascript",
  js: "javascript",
  mjs: "javascript",
  python: "python",
  py: "python",
  python3: "python",
};

/** The runner for a code block's language, or null when it can't be run here. */
export function runnerFor(language: string | null | undefined): RunnerLanguage | null {
  return ALIASES[(language ?? "").trim().toLowerCase()] ?? null;
}

/** How long the code itself may run. */
export const RUN_TIMEOUT_MS = 3000;
/** How long a runner may take to load (Python downloads about 13 MB the first time). */
export const LOAD_TIMEOUT_MS = 90_000;

export type RunLine = { stream: "out" | "err"; text: string };

export type RunResult =
  | { status: "done"; lines: RunLine[]; truncated: boolean; error: string | null }
  | { status: "timeout"; lines: RunLine[]; truncated: boolean; error: string };

type WorkerMessage = { type: "ready" } | { type: "result"; lines: RunLine[]; truncated: boolean; error: string | null };

/** What was printed, as one text: what "Expected output" is compared with. */
export function printedText(lines: RunLine[]): string {
  return lines.map((line) => line.text).join("\n");
}

const failed = (error: string): RunResult => ({ status: "done", lines: [], truncated: false, error });

/** Loaded workers kept for the next run (Python). */
const warm = new Map<RunnerLanguage, Worker>();
/** One run at a time per language, so two Run buttons can't share a worker's output. */
const queues = new Map<RunnerLanguage, Promise<unknown>>();

/** Starts a runner and waits for it to say it's ready. */
function startWorker(language: RunnerLanguage, onLoading?: () => void): Promise<Worker | string> {
  const spec = RUNNERS[language];
  return new Promise((resolve) => {
    const worker = new Worker(spec.url, { type: "module", name: `compound-${language}-runner` });
    const timer = setTimeout(() => {
      worker.terminate();
      resolve(`${spec.label} took too long to load. Check your connection and try again.`);
    }, LOAD_TIMEOUT_MS);
    // A runner with something to download says so while it loads.
    const loadingNotice = setTimeout(() => onLoading?.(), 300);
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
  });
}

/** Sends code to a ready worker and waits for what it printed, up to the time limit. `usable`: the worker can run again. */
function runOn(worker: Worker, code: string, timeoutMs: number): Promise<{ result: RunResult; usable: boolean }> {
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
      resolve({
        usable: true,
        result: { status: "done", lines: event.data.lines, truncated: event.data.truncated, error: event.data.error },
      });
    };
    worker.onerror = (event) => {
      event.preventDefault();
      clearTimeout(timer);
      worker.terminate();
      resolve({ usable: false, result: failed(event.message || "The code runner stopped.") });
    };
    worker.postMessage({ code });
  });
}

/**
 * Runs code and resolves with what it printed. Never rejects: problems come
 * back as the result's error. `onLoading` is called if the runner has to load
 * first (Python's first run), so the button can say so.
 */
export function runCode(
  language: RunnerLanguage,
  code: string,
  { timeoutMs = RUN_TIMEOUT_MS, onLoading }: { timeoutMs?: number; onLoading?: () => void } = {},
): Promise<RunResult> {
  const spec = RUNNERS[language];
  const previous = queues.get(language) ?? Promise.resolve();
  const run = previous.then(async (): Promise<RunResult> => {
    let worker = warm.get(language);
    if (!worker) {
      const started = await startWorker(language, onLoading);
      if (typeof started === "string") return failed(started);
      worker = started;
    }
    warm.delete(language);
    const { result, usable } = await runOn(worker, code, timeoutMs);
    // Keep a loaded worker for next time, unless it was stopped or has to be fresh.
    if (spec.keepWarm && usable) warm.set(language, worker);
    else worker.terminate();
    return result;
  });
  queues.set(language, run.catch(() => undefined));
  return run;
}
