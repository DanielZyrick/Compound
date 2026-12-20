import { formatLongDate, weekdayOf } from "@/lib/dates/calendar";
import type { MonthReview } from "@/lib/review/month";
import { cn } from "@/lib/utils";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** 0 for a Monday ... 6 for a Sunday: the first day's column. */
export function mondayColumn(date: string): number {
  return (weekdayOf(date) + 6) % 7;
}

/** The month's sentence, and the month as a calendar: a filled day is one the user did something. */
export function MonthSummary({ review, today }: { review: MonthReview; today: string }) {
  return (
    <section aria-label="Summary" className="rounded-2xl border bg-grid p-5 sm:p-6">
      <p className="font-heading text-xl leading-snug text-balance sm:text-2xl">{review.sentence}</p>
      <div className="mt-5 max-w-xs">
        <div aria-hidden className="grid grid-cols-7 gap-1.5 text-center text-xs text-muted-foreground">
          {DAY_LETTERS.map((letter, i) => (
            <span key={i}>{letter}</span>
          ))}
        </div>
        <ol aria-label="Days you showed up" className="mt-1.5 grid grid-cols-7 gap-1.5">
          {review.days.map((day, i) => {
            const isToday = day.date === today;
            const label = day.active
              ? "showed up"
              : day.future
                ? "still to come"
                : isToday
                  ? "today, nothing yet"
                  : day.before
                    ? "before you started"
                    : "nothing logged";
            return (
              <li
                key={day.date}
                title={`${formatLongDate(day.date)}: ${label}`}
                style={i === 0 ? { gridColumnStart: mondayColumn(day.date) + 1 } : undefined}
                className={cn(
                  "grid aspect-square place-items-center rounded-full text-xs tabular-nums",
                  day.active
                    ? "bg-success text-success-foreground"
                    : isToday
                      ? "border-2 border-dashed border-primary font-semibold"
                      : day.future
                        ? "border border-dashed border-muted-foreground/40 text-muted-foreground"
                        : day.before
                          ? "text-muted-foreground"
                          : "border-2 border-border bg-background text-muted-foreground",
                )}
              >
                <span aria-hidden>{Number(day.date.slice(8))}</span>
                <span className="sr-only">
                  {formatLongDate(day.date)}: {label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
