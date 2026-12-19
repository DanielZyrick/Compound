import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { formatMoney } from "@/lib/money/amount";
import { formatMonth, monthOf, monthRange, shiftMonth } from "@/lib/money/summary";
import { getMonthReview } from "@/lib/review/queries";
import type { MonthCategory, MonthReview, MoneyPeriod } from "@/lib/review/month";
import { cn, inlineLink } from "@/lib/utils";
import { DoneList } from "../done-list";
import { StatTiles } from "../summary";
import { MonthGoals } from "./month-goals";
import { MonthHabits } from "./month-habits";
import { MonthSummary } from "./month-summary";

export const metadata: Metadata = { title: "Month in review" };

export default function MonthReviewPage({ searchParams }: PageProps<"/review/month">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <Suspense fallback={<div aria-hidden className="h-96 animate-pulse rounded-2xl bg-muted" />}>
        <Review searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Review({ searchParams }: Pick<PageProps<"/review/month">, "searchParams">) {
  const user = await requireOnboardedUser();
  const { review, today, earliest } = await getMonthReview(user, (await searchParams).month);
  const current = monthOf(today);
  // The month's last week, or this week while the month is going.
  const lastDay = monthRange(review.month).end;
  const week = lastDay < today ? lastDay : today;

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Month in review</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <span>{review.isCurrentMonth ? "This month so far" : review.month === shiftMonth(current, -1) ? "Last month" : "Looking back"}</span>
            {" · "}
            <Link href={`/review?week=${week}`} className={inlineLink}>
              Week in review
            </Link>
          </p>
        </div>
        <MonthNav month={review.month} earliest={earliest} current={current} />
      </header>

      <div className="mt-8 flex flex-col gap-10">
        <MonthSummary review={review} today={today} />
        <StatTiles
          totals={review.totals}
          previous={review.previous}
          // A month in progress is compared with the same days of last month.
          versus={review.isCurrentMonth && review.daysElapsed < review.daysInMonth ? "this point last month" : "the month before"}
          currency={user.currency}
        />

        {review.habits.length > 0 && (
          <section aria-labelledby="habits-heading">
            <h2 id="habits-heading" className="text-lg font-semibold">
              Habits
            </h2>
            <MonthHabits habits={review.habits} />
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
          <DoneList done={review.done} period="month" />
        </section>

        {(review.categories.length > 0 || review.money.current.earnedCents > 0) && <Spending review={review} currency={user.currency} />}
      </div>
    </>
  );
}

function MonthNav({ month, earliest, current }: { month: string; earliest: string; current: string }) {
  const atStart = month <= earliest;
  const atEnd = month >= current;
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
    <nav aria-label="Month" className="flex items-center gap-2">
      <Link
        href={`/review/month?month=${current}`}
        aria-disabled={atEnd}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), atEnd && "pointer-events-none opacity-50")}
      >
        This month
      </Link>
      {step(`/review/month?month=${shiftMonth(month, -1)}`, "Previous month", atStart, <ChevronLeft />)}
      <span className="min-w-36 text-center text-sm font-medium tabular-nums">{formatMonth(month)}</span>
      {step(`/review/month?month=${shiftMonth(month, 1)}`, "Next month", atEnd, <ChevronRight />)}
    </nav>
  );
}

/** Where the money went, by category, each against its monthly budget when it has one. */
function Spending({ review, currency }: { review: MonthReview; currency: string }) {
  return (
    <section aria-labelledby="spending-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="spending-heading" className="text-lg font-semibold">
          Where the money went
        </h2>
        <Link href={`/money?month=${review.month}`} className="text-sm text-primary underline-offset-4 hover:underline">
          Open Money
        </Link>
      </div>
      {review.money.current.earnedCents > 0 && <MoneyLines review={review} currency={currency} />}
      {review.categories.length > 0 && (
        <ul className="mt-3 divide-y rounded-xl border">
          {review.categories.map((c) => (
            <li key={c.categoryId} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{c.name}</span>
                {c.budget && <BudgetLine category={c} currency={currency} />}
              </span>
              <span className="shrink-0 tabular-nums">{formatMoney(c.cents, currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * What came in, went out and was left this month, then the same for last month
 * (the same days of it while this month is going, as the tiles compare).
 */
function MoneyLines({ review, currency }: { review: MonthReview; currency: string }) {
  const { current, previous } = review.money;
  const money = (cents: number) => formatMoney(cents, currency);
  const lastMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
    new Date(`${shiftMonth(review.month, -1)}-01T00:00:00Z`),
  );
  const inProgress = review.isCurrentMonth && review.daysElapsed < review.daysInMonth;
  return (
    <div className="mt-2 text-sm">
      <p>
        Earned {money(current.earnedCents)} · Spent {money(current.spentCents)} ·{" "}
        {current.savedCents >= 0
          ? `Saved ${money(current.savedCents)} (${percent(current)} of income)`
          : `${money(-current.savedCents)} more than you earned`}
      </p>
      {previous.earnedCents > 0 && (
        <p className="text-muted-foreground">
          {inProgress ? `By this point in ${lastMonth}` : lastMonth}:{" "}
          {previous.savedCents >= 0
            ? `saved ${money(previous.savedCents)} (${percent(previous)})`
            : `spent ${money(-previous.savedCents)} more than came in`}
        </p>
      )}
    </div>
  );
}

/** The share of income saved, as a whole percentage: "28%". */
function percent(period: MoneyPeriod): string {
  return `${Math.round((period.savedShare ?? 0) * 100)}%`;
}

function BudgetLine({ category, currency }: { category: MonthCategory; currency: string }) {
  const { left, budget } = category.budget!;
  return left < 0 ? (
    <span className="block text-xs text-destructive">
      {formatMoney(-left, currency)} over the {formatMoney(budget, currency)} budget
    </span>
  ) : (
    <span className="block text-xs text-muted-foreground">
      {formatMoney(left, currency)} left of {formatMoney(budget, currency)}
    </span>
  );
}
