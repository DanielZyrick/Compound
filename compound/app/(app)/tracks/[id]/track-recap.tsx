import Link from "next/link";
import { CircleCheck, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatShortDate } from "@/lib/dates/calendar";
import type { Recap } from "@/lib/tracks/recap";

type Reflection = { dayNumber: number; title: string; text: string };

/** At the top of a finished track's page: when, how it went, and what's next. */
export function TrackRecap({
  recap,
  reflections,
  retiredHabit,
  currentYear,
}: {
  recap: Recap;
  reflections: Reflection[];
  /** The track's habit, if finishing retired it (one another active track uses stays). */
  retiredHabit: string | null;
  currentYear: string;
}) {
  const date = (d: string) => formatShortDate(d, currentYear);
  return (
    <section aria-label="Recap" className="mt-4 rounded-2xl border border-success/30 bg-success/10 p-5">
      <p className="flex items-center gap-2 font-semibold">
        <CircleCheck className="size-5 text-success" aria-hidden />
        Finished {date(recap.finishedOn)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {recap.totalDays} days, from {date(recap.startDate)}
        {recap.tookDays !== recap.totalDays && <> · took {plural(recap.tookDays, "day")}</>}
      </p>

      <dl className={recap.exercises ? "mt-4 grid grid-cols-3 gap-2" : "mt-4 grid max-w-48 gap-2"}>
        {recap.exercises ? (
          <>
            <Stat label="Exercises answered" value={recap.exercises.answered} />
            <Stat label="Right first time" value={recap.exercises.rightFirstTime} />
            <Stat
              label="Mistakes fixed"
              value={recap.exercises.mistakes === 0 ? "0" : `${recap.exercises.fixed} of ${recap.exercises.mistakes}`}
            />
          </>
        ) : (
          <Stat label="Days with a reflection" value={`${recap.reflections ?? 0} of ${recap.totalDays}`} />
        )}
      </dl>

      {reflections.length > 0 && (
        <details className="mt-4 rounded-xl border bg-background p-3">
          <summary className="cursor-pointer text-sm font-medium">Your reflections ({reflections.length})</summary>
          <ol className="mt-3 flex flex-col gap-3">
            {reflections.map((r) => (
              <li key={r.dayNumber}>
                <p className="text-xs text-muted-foreground">
                  Day {r.dayNumber} · {r.title}
                </p>
                <p className="mt-0.5 text-sm whitespace-pre-line">{r.text}</p>
              </li>
            ))}
          </ol>
        </details>
      )}

      {retiredHabit && (
        <p className="mt-4 text-sm text-muted-foreground">
          Its habit, {retiredHabit}, is retired. Its record is under{" "}
          <Link href="/habits" className="underline underline-offset-2 hover:text-foreground">
            Habits → Archived
          </Link>
          .
        </p>
      )}

      <Link href="/tracks/new" className={buttonVariants({ className: "mt-4" })}>
        <Plus />
        Start a new track
      </Link>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border bg-background p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
