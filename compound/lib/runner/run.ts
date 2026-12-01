// Running code in the browser: the Run button on lesson examples and code-box
// answers. Each language has a runner, a Web Worker script under /runner/
// (served with its own strict security policy, lib/security/headers.ts).
// One fresh worker per run, stopped after RUN_TIMEOUT_MS, so nothing carries
// over between runs and an endless loop can't hang the page. JavaScript only
// for now; Python and SQL will add their own runners here.

/** Where each runnable language's worker lives. */
export const RUNNERS = {
  javascript: "/runner/javascript.js",
} as const;

export type RunnerLanguage = keyof typeof RUNNERS;

const ALIASES: Record<string, RunnerLanguage> = { javascript: "javascript", js: "javascript", mjs: "javascript" };

/** The runner for a code block's language, or null when it can't be run here. */
export function runnerFor(language: string | null | undefined): RunnerLanguage | null {
  return ALIASES[(language ?? "").trim().toLowerCase()] ?? null;
}

export const RUN_TIMEOUT_MS = 3000;

export type RunLine = { stream: "out" | "err"; text: string };

export type RunResult =
  | { status: "done"; lines: RunLine[]; truncated: boolean; error: string | null }
  | { status: "timeout"; lines: RunLine[]; truncated: boolean; error: string };

/** What was printed, as one text: what "Expected output" is compared with. */
export function printedText(lines: RunLine[]): string {
  return lines.map((line) => line.text).join("\n");
}

/** Runs code in a fresh worker. Never rejects: problems come back as the result's error. */
export function runCode(language: RunnerLanguage, code: string, timeoutMs = RUN_TIMEOUT_MS): Promise<RunResult> {
  return new Promise((resolve) => {
    const worker = new Worker(RUNNERS[language], { type: "module", name: `compound-${language}-runner` });
    let settled = false;
    const finish = (result: RunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(
      () =>
        finish({
          status: "timeout",
          lines: [],
          truncated: false,
          error: `Stopped after ${timeoutMs / 1000} seconds. Is there a loop that never ends?`,
        }),
      timeoutMs,
    );
    worker.onmessage = (event: MessageEvent<{ lines: RunLine[]; truncated: boolean; error: string | null }>) =>
      finish({ status: "done", ...event.data });
    // The worker itself failed to start or load (not the learner's code).
    worker.onerror = (event) => {
      event.preventDefault();
      finish({ status: "done", lines: [], truncated: false, error: event.message || "The code runner couldn't start." });
    };
    worker.postMessage({ code });
  });
}
