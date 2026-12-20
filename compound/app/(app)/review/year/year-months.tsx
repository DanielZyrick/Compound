import Link from "next/link";
import type { Month } from "@/lib/money/summary";
import type { YearMonth, YearReview } from "@/lib/review/year";

/** "March", from "2026-03". */
export function monthName(month: Month): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
}

/** Every row's columns: the month, its bar, its count. */
const ROW = "grid grid-cols-[5.5rem_1fr_8.5rem] items-center gap-3 px-4 py-2 text-sm sm:grid-cols-[6rem_1fr_9rem]";

/**
 * Days showed up in each month, as a bar and a count, each month linking to its
 * own review. Months before the user's first one fold into one row ("January to
 * November"), so a new account isn't a list of empty months; months still to
 * come have nothing to count yet.
 */
export function YearMonths({ review, firstMonth }: { review: YearReview; firstMonth: Month }) {
  const before = review.months.filter((m) => m.month < firstMonth);
  const months = review.months.filter((m) => m.month >= firstMonth);
  return (
    <>
      {review.bestMonth && (
        <p className="mt-1 text-sm text-muted-foreground">
          Your best month: {monthName(review.bestMonth.month)}, {review.bestMonth.activeDays} days showed up.
        </p>
      )}
      <ol aria-label="Days you showed up, by month" className="mt-3 divide-y rounded-xl border">
        {before.length > 0 && (
          <li className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-2 text-sm text-muted-foreground">
            <span>
              {monthName(before[0].month)}
              {before.length > 1 && ` to ${monthName(before.at(-1)!.month)}`}
            </span>
            <span>Before you started</span>
          </li>
        )}
        {months.map((m) => {
          const future = m.daysElapsed === 0;
          const counted = !future;
          return (
            <li key={m.month} className={ROW}>
              {counted ? (
                <Link href={`/review/month?month=${m.month}`} className="font-medium underline-offset-4 hover:underline">
                  {monthName(m.month)}
                </Link>
              ) : (
                <span className="text-muted-foreground">{monthName(m.month)}</span>
              )}
              <div aria-hidden className="h-2 overflow-hidden rounded-full bg-secondary">
                {counted && <div className="h-full rounded-full bg-success" style={{ width: `${(m.activeDays / m.daysInMonth) * 100}%` }} />}
              </div>
              <span className="text-right text-muted-foreground tabular-nums">
                {future ? "Still to come" : countLine(m)}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/**
 * "18 of 30 days", or "12 of 17 days so far" for the month that's going. In the
 * user's first month it counts from their first day.
 */
function countLine(m: YearMonth): string {
  return `${m.activeDays} of ${m.daysCounted} ${m.daysCounted === 1 ? "day" : "days"}${m.daysElapsed < m.daysInMonth ? " so far" : ""}`;
}
