import { CalendarDays, Minus, Repeat, Scale, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { Pattern } from "@/lib/progress/patterns";

/** "Your patterns" on Progress: sentences written by code from the last 12 weeks (lib/progress/patterns.ts). */
export function PatternsView({ patterns }: { patterns: Pattern[] }) {
  return (
    <section aria-labelledby="patterns-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="patterns-heading" className="text-lg font-semibold">
          Your patterns
        </h2>
        <span className="text-sm text-muted-foreground">Last 12 weeks</span>
      </div>
      {patterns.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Patterns show up after a few weeks of check-ins.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {patterns.map((pattern) => {
            const Icon = iconFor(pattern);
            return (
              <li key={pattern.kind} className="flex items-start gap-3 rounded-xl border p-3 text-sm">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span>{pattern.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function iconFor(pattern: Pattern): LucideIcon {
  switch (pattern.kind) {
    case "weekday":
      return CalendarDays;
    case "habits":
      return Scale;
    case "month":
      return pattern.percent > pattern.lastPercent ? TrendingUp : pattern.percent < pattern.lastPercent ? TrendingDown : Minus;
    case "comeback":
      return Repeat;
  }
}
