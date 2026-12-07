"use client";

import { useState, useTransition } from "react";
import { Check, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sameOutput, sameTable } from "@/lib/runner/output";
import { printedText, runCode, RUNNERS, type RunnerLanguage, type RunResult, type RunTable } from "@/lib/runner/run";
import { cn } from "@/lib/utils";

/** The runner's short note, if it has one (TypeScript: types aren't checked). */
export function noteFor(language: RunnerLanguage): string | null {
  const spec = RUNNERS[language];
  return "note" in spec ? spec.note : null;
}

/** Runs code on demand and keeps the last result. `loading` names the language while it downloads (Python's first run). */
export function useRunner(language: RunnerLanguage) {
  const [result, setResult] = useState<RunResult | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (code: string, setup: string | null = null) =>
    startTransition(async () => {
      const next = await runCode(language, code, {
        setup,
        onLoading: () => setLoading(RUNNERS[language].label),
        // Loaded: from here the button says "Running…".
        onReady: () => setLoading(null),
      });
      setLoading(null);
      setResult(next);
    });
  return { result, pending, loading, run, clear: () => setResult(null) };
}

/** What a run printed, its error if any, and (for a lesson example) whether it matches the expected output. */
export function RunOutput({ result, expected = null, className }: { result: RunResult; expected?: string | null; className?: string }) {
  const printed = printedText(result.lines);
  // A query's rows are compared as SQLite's command line prints them (sameTable); null: nothing to compare.
  const matches =
    expected === null || result.error !== null
      ? null
      : result.table
        ? sameTable(expected, result.table.columns, result.table.rows)
        : sameOutput(expected, printed);

  return (
    <div role="status" aria-label="Run output" className={cn("text-sm", className)}>
      <p className="text-xs font-medium text-muted-foreground">Output</p>
      {result.table && <ResultTable table={result.table} />}
      {result.lines.length > 0 ? (
        <pre className="mt-1.5 overflow-x-auto font-mono text-[13px] leading-relaxed">
          {result.lines.map((line, i) => (
            <samp key={i} className={cn("block", line.stream === "err" && "text-destructive")}>
              {line.text}
            </samp>
          ))}
        </pre>
      ) : (
        !result.error && !result.table && <p className="mt-1 text-muted-foreground">Nothing was printed.</p>
      )}
      {result.truncated && (
        <p className="mt-1 text-xs text-muted-foreground">
          {result.table
            ? `Showing the first ${result.table.rows.length} of ${result.table.total} rows.`
            : "The output was cut off: it was very long."}
        </p>
      )}
      {result.error && <p className="mt-1.5 font-mono text-[13px] text-destructive">{result.error}</p>}
      {matches !== null && (
        <p className={cn("mt-2 flex items-center gap-1.5 text-xs font-medium", matches ? "text-success" : "text-destructive")}>
          {matches ? <Check className="size-3.5" /> : <X className="size-3.5" />}
          {matches ? "Matches the expected output" : "Doesn't match the expected output"}
        </p>
      )}
    </div>
  );
}

/** A query's result as a real table, scrolling sideways when it's wide. */
function ResultTable({ table }: { table: RunTable }) {
  return (
    <div className="mt-1.5 overflow-x-auto rounded-md border bg-background">
      <table className="w-full text-left font-mono text-[13px]">
        <caption className="sr-only">Query result, {table.total} {table.total === 1 ? "row" : "rows"}</caption>
        <thead className="bg-muted/60">
          <tr>
            {table.columns.map((column, i) => (
              <th key={i} scope="col" className="px-3 py-1.5 font-medium whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {table.rows.map((row, i) => (
            <tr key={i}>
              {row.map((value, j) => (
                <td key={j} className={cn("px-3 py-1.5 whitespace-nowrap", value === "NULL" && "text-muted-foreground")}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.total === 0 && <p className="px-3 py-2 text-muted-foreground">No rows.</p>}
    </div>
  );
}

/** The Run button. `label` names what it runs, for screen readers; `loading` is the language still downloading. */
export function RunButton({
  onClick,
  pending,
  label,
  loading = null,
  dark = false,
}: {
  onClick: () => void;
  pending: boolean;
  label: string;
  loading?: string | null;
  dark?: boolean;
}) {
  const text = loading ? `Loading ${loading}…` : pending ? "Running…" : "Run";
  if (dark) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-label={label}
        className="flex h-7 items-center gap-1 rounded-md px-2 text-xs text-white/70 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-60"
      >
        <Play className="size-3.5" />
        {text}
      </button>
    );
  }
  return (
    <Button type="button" variant="outline" onClick={onClick} disabled={pending} aria-label={label}>
      <Play />
      {text}
    </Button>
  );
}

/**
 * Run for a lesson example: a bar under the code with the button, then what
 * it printed, checked against the lesson's expected output.
 */
export function RunExample({
  language,
  code,
  expected,
  title,
  setup = null,
}: {
  language: RunnerLanguage;
  code: string;
  expected: string | null;
  title: string;
  /** Runs first: an SQL example's sample tables. */
  setup?: string | null;
}) {
  const { result, pending, loading, run } = useRunner(language);
  return (
    <div className="border-t border-foreground/15 bg-[#1b1a17]">
      <div className="flex items-center justify-between gap-3 py-1 pr-1.5 pl-4">
        <p className="text-xs text-white/70">
          Runs in your browser{noteFor(language) && <> · {noteFor(language)}</>}
        </p>
        <RunButton dark onClick={() => run(code, setup)} pending={pending} loading={loading} label={`Run ${title}`} />
      </div>
      {result && <RunOutput result={result} expected={expected} className="border-t border-foreground/15 bg-muted px-4 py-3" />}
    </div>
  );
}
