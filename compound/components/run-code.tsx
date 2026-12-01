"use client";

import { useState, useTransition } from "react";
import { Check, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sameOutput } from "@/lib/runner/output";
import { printedText, runCode, RUNNERS, type RunnerLanguage, type RunResult } from "@/lib/runner/run";
import { cn } from "@/lib/utils";

/** Runs code on demand and keeps the last result. `loading` names the language while it downloads (Python's first run). */
export function useRunner(language: RunnerLanguage) {
  const [result, setResult] = useState<RunResult | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (code: string) =>
    startTransition(async () => {
      const next = await runCode(language, code, { onLoading: () => setLoading(RUNNERS[language].label) });
      setLoading(null);
      setResult(next);
    });
  return { result, pending, loading, run, clear: () => setResult(null) };
}

/** What a run printed, its error if any, and (for a lesson example) whether it matches the expected output. */
export function RunOutput({ result, expected = null, className }: { result: RunResult; expected?: string | null; className?: string }) {
  const printed = printedText(result.lines);
  const matches = expected !== null && result.error === null ? sameOutput(expected, printed) : null;

  return (
    <div role="status" aria-label="Run output" className={cn("text-sm", className)}>
      <p className="text-xs font-medium text-muted-foreground">Output</p>
      {result.lines.length > 0 ? (
        <pre className="mt-1.5 overflow-x-auto font-mono text-[13px] leading-relaxed">
          {result.lines.map((line, i) => (
            <samp key={i} className={cn("block", line.stream === "err" && "text-destructive")}>
              {line.text}
            </samp>
          ))}
        </pre>
      ) : (
        !result.error && <p className="mt-1 text-muted-foreground">Nothing was printed.</p>
      )}
      {result.truncated && <p className="mt-1 text-xs text-muted-foreground">The output was cut off: it was very long.</p>}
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
export function RunExample({ language, code, expected, title }: { language: RunnerLanguage; code: string; expected: string | null; title: string }) {
  const { result, pending, loading, run } = useRunner(language);
  return (
    <div className="border-t border-foreground/15 bg-[#1b1a17]">
      <div className="flex items-center justify-between gap-3 py-1 pr-1.5 pl-4">
        <p className="text-xs text-white/45">Runs in your browser</p>
        <RunButton dark onClick={() => run(code)} pending={pending} loading={loading} label={`Run ${title}`} />
      </div>
      {result && <RunOutput result={result} expected={expected} className="border-t border-foreground/15 bg-muted px-4 py-3" />}
    </div>
  );
}
