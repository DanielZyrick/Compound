import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ShareReviewButton } from "@/components/share-review-button";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { formatMoney } from "@/lib/money/amount";
import { monthOf } from "@/lib/money/summary";
import { getYearReview } from "@/lib/review/queries";
import { canShare } from "@/lib/review/share";
import type { YearReview } from "@/lib/review/year";
import { cn, inlineLink } from "@/lib/utils";
import { MonthGoals } from "../month/month-goals";
import { MoneyLines } from "../money-lines";
import { StatTiles } from "../summary";
import { YearDone } from "./year-done";
import { YearHabits } from "./year-habits";
import { YearMonths } from "./year-months";

export const metadata: Metadata = { title: "Year in review" };

export default function YearReviewPage({ searchParams }: PageProps<"/review/year">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <Suspense fallback={<div aria-hidden className="h-96 animate-pulse rounded-2xl bg-muted" />}>
        <Review searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Review({ searchParams }: Pick<PageProps<"/review/year">, "searchParams">) {
  const user = await requireOnboardedUser();
  const { review, today, earliest, firstMonth } = await getYearReview(user, (await searchParams).year);
  const current = Number(today.slice(0, 4));
  // The year's last month, or this month while the year is going.
  const month = review.isCurrentYear ? monthOf(today) : `${review.year}-12`;
  const inProgress = review.isCurrentYear && review.daysElapsed < review.daysInYear;

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Year in review</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <span>{review.isCurrentYear ? "This year so far" : review.year === current - 1 ? "Last year" : "Looking back"}</span>
            {" · "}
            <Link href={`/review/month?month=${month}`} className={inlineLink}>
              Month in review
            </Link>
          </p>
        </div>
        <YearNav year={review.year} earliest={earliest} current={current} />
      </header>

      <div className="mt-8 flex flex-col gap-10">
        <section aria-label="Summary" className="rounded-2xl border bg-grid p-5 sm:p-6">
          <p className="font-heading text-xl leading-snug text-balance sm:text-2xl">{review.sentence}</p>
        </section>
        <StatTiles
          totals={review.totals}
          previous={review.previous}
          // A year in progress is compared with the same days of last year.
          versus={inProgress ? "this point last year" : "the year before"}
          noComparison={review.noComparison}
          unit="year"
          currency={user.currency}
        />
        {canShare(review) && (
          <div className="-mt-6">
            <ShareReviewButton period={String(review.year)} />
          </div>
        )}

        <section aria-labelledby="months-heading">
          <h2 id="months-heading" className="text-lg font-semibold">
            Month by month
          </h2>
          <YearMonths review={review} firstMonth={firstMonth} />
        </section>

        {review.habits.length > 0 && (
          <section aria-labelledby="habits-heading">
            <h2 id="habits-heading" className="text-lg font-semibold">
              Habits
            </h2>
            <YearHabits habits={review.habits} />
          </section>
        )}

        {review.goals.length > 0 && (
          <section aria-labelledby="goals-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="goals-heading" className="text-lg font-semibold">
                Goals
              </h2>
              <Link href="/goals" className="text-sm text-primary underline-offset-4 hover:underline">
                Open Goals
              </Link>
            </div>
            <MonthGoals goals={review.goals} />
          </section>
        )}

        <section aria-labelledby="done-heading">
          <h2 id="done-heading" className="text-lg font-semibold">
            What you got done
          </h2>
          <YearDone done={review.done} />
        </section>

        {(review.categories.length > 0 || review.money.current.earnedCents > 0) && (
          <Spending review={review} inProgress={inProgress} currency={user.currency} />
        )}
      </div>
    </>
  );
}

function YearNav({ year, earliest, current }: { year: number; earliest: number; current: number }) {
  const atStart = year <= earliest;
  const atEnd = year >= current;
  const step = (href: string, label: string, disabled: boolean, icon: React.ReactNode) => (
    <Link
      href={href}
      aria-label={label}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : undefined}
      className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), disabled && "pointer-events-none opacity-40")}
    >
      {icon}
    </Link>
  );
  return (
    <nav aria-label="Year" className="flex items-center gap-2">
      <Link
        href={`/review/year?year=${current}`}
        aria-disabled={atEnd}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), atEnd && "pointer-events-none opacity-50")}
      >
        This year
      </Link>
      {step(`/review/year?year=${year - 1}`, "Previous year", atStart, <ChevronLeft />)}
      <span className="min-w-12 text-center text-sm font-medium tabular-nums">{year}</span>
      {step(`/review/year?year=${year + 1}`, "Next year", atEnd, <ChevronRight />)}
    </nav>
  );
}

/** What came in and went out, then the biggest spending categories with their share. */
function Spending({ review, inProgress, currency }: { review: YearReview; inProgress: boolean; currency: string }) {
  const lastYear = String(review.year - 1);
  return (
    <section aria-labelledby="spending-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="spending-heading" className="text-lg font-semibold">
          Where the money went
        </h2>
        <Link href={`/money/year?year=${review.year}`} className="text-sm text-primary underline-offset-4 hover:underline">
          Open the year in Money
        </Link>
      </div>
      {review.money.current.earnedCents > 0 && (
        <MoneyLines money={review.money} previousLabel={review.noComparison ? null : inProgress ? `By this point in ${lastYear}` : lastYear} currency={currency} />
      )}
      {review.categories.length > 0 && (
        <ul aria-label="Top categories" className="mt-3 divide-y rounded-xl border">
          {review.categories.map((c) => (
            <li key={c.categoryId} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0 truncate">{c.name}</span>
              <span className="shrink-0 tabular-nums">
                <span className="mr-3 text-xs text-muted-foreground">{Math.round(c.share * 100)}%</span>
                {formatMoney(c.cents, currency)}
              </span>
            </li>
          ))}
          {review.otherCategories > 0 && (
            <li className="px-4 py-2.5 text-xs text-muted-foreground">
              and {review.otherCategories} more {review.otherCategories === 1 ? "category" : "categories"}
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
