import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CategoryIcon } from "@/components/money/category-icon";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { formatMoney } from "@/lib/money/amount";
import { firstMoneyYear, getYear } from "@/lib/money/queries";
import { formatMonth } from "@/lib/money/summary";
import { pickYear, yearSummary, type YearMonth, type YearSummary } from "@/lib/money/year";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Money this year" };

export default function MoneyYearPage({ searchParams }: PageProps<"/money/year">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <Link href="/money" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Money
      </Link>
      <Suspense fallback={<div aria-hidden className="mt-6 h-96 animate-pulse rounded-2xl bg-muted" />}>
        <YearContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function YearContent({ searchParams }: Pick<PageProps<"/money/year">, "searchParams">) {
  const params = await searchParams;
  const user = await requireOnboardedUser();
  const today = todayIn(user.timezone);
  const thisYear = Number(today.slice(0, 4));
  const firstYear = (await firstMoneyYear(user.id)) ?? thisYear;
  const year = pickYear(params.year, firstYear, thisYear);
  const summary = yearSummary(await getYear(user.id, year), year, today);
  const currency = user.currency;
  const money = (cents: number) => formatMoney(cents, currency);

  return (
    <>
      <div className="mt-4 flex items-center justify-between gap-3">
        {year > firstYear ? (
          <Link href={`/money/year?year=${year - 1}`} aria-label="Previous year" className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <ChevronLeft />
          </Link>
        ) : (
          <span className="size-8" />
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{year}</h1>
        {year < thisYear ? (
          <Link href={`/money/year?year=${year + 1}`} aria-label="Next year" className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <ChevronRight />
          </Link>
        ) : (
          <span className="size-8" />
        )}
      </div>

      {summary.spent === 0 && summary.income === 0 ? (
        <p className="mt-8 rounded-2xl border p-6 text-center text-muted-foreground">Nothing recorded in {year}.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-8">
          <section aria-label="Year totals">
            <dl className="grid grid-cols-3 gap-3">
              <Tile label="Spent" value={money(summary.spent)} detail={`about ${money(summary.averageSpent)} a month`} />
              <Tile label="Earned" value={money(summary.income)} />
              <Tile
                label={summary.left < 0 ? "Over by" : "Left over"}
                value={money(Math.abs(summary.left))}
                tone={summary.left < 0 ? "text-destructive" : undefined}
              />
            </dl>
            {summary.biggest && (
              <p className="mt-3 text-sm text-muted-foreground">
                Your biggest month was {formatMonth(summary.biggest.month).split(" ")[0]} ({money(summary.biggest.spent)} spent).
              </p>
            )}
          </section>

          <section aria-labelledby="by-month">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="by-month" className="text-lg font-semibold">
                Month by month
              </h2>
              <p className="flex gap-3 text-xs text-muted-foreground">
                <Legend className="bg-chart-3" label="Spent" />
                <Legend className="bg-chart-2" label="Earned" />
              </p>
            </div>
            <ul className="mt-3 flex flex-col gap-1">
              {summary.months.map((m) => (
                <li key={m.month}>
                  <MonthRow month={m} scale={summary.scale} money={money} />
                </li>
              ))}
            </ul>
          </section>

          {summary.top.length > 0 && <WhereItWent summary={summary} money={money} />}
        </div>
      )}
    </>
  );
}

/** One month: two bars on the year's scale and what was left. Links to that month on Money. */
function MonthRow({ month, scale, money }: { month: YearMonth; scale: number; money: (cents: number) => string }) {
  const name = formatMonth(month.month).split(" ")[0];
  const width = (cents: number) => `${scale > 0 ? Math.max((cents / scale) * 100, cents > 0 ? 1 : 0) : 0}%`;
  const content = (
    <>
      <span className="sr-only">{month.future ? `${name}: not yet` : `${name}: spent ${money(month.spent)}, earned ${money(month.income)}`}</span>
      <span aria-hidden className="w-10 shrink-0 text-sm font-medium">{name.slice(0, 3)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-1" aria-hidden>
        <span className="h-2 rounded-full bg-chart-3" style={{ width: width(month.spent) }} />
        <span className="h-2 rounded-full bg-chart-2" style={{ width: width(month.income) }} />
      </span>
      <span aria-hidden className={cn("w-28 shrink-0 text-right text-sm tabular-nums", month.left < 0 && "text-destructive")}>
        {month.future ? "" : `${month.left < 0 ? "−" : ""}${money(Math.abs(month.left))}`}
      </span>
    </>
  );

  if (month.future) {
    return (
      <div className="flex items-center gap-3 rounded-xl p-2 text-muted-foreground">
        {content}
      </div>
    );
  }
  return (
    <Link
      href={`/money?month=${month.month}`}
      className="flex items-center gap-3 rounded-xl p-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {content}
    </Link>
  );
}

function WhereItWent({ summary, money }: { summary: YearSummary; money: (cents: number) => string }) {
  return (
    <section aria-labelledby="where-it-went">
      <h2 id="where-it-went" className="text-lg font-semibold">
        Where the money went
      </h2>
      <ul className="mt-3 flex flex-col gap-3 rounded-xl border p-4">
        {summary.top.map((c) => (
          <li key={c.categoryId} aria-label={c.name}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <CategoryIcon icon={c.icon} className="shrink-0 text-muted-foreground" />
                <span className="truncate">{c.name}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                {money(c.cents)} <span className="text-muted-foreground">· {Math.round(c.share * 100)}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-chart-3" style={{ width: `${c.share * 100}%` }} />
            </div>
          </li>
        ))}
        {summary.otherCents > 0 && (
          <li className="flex justify-between gap-3 text-sm text-muted-foreground">
            <span>Everything else</span>
            <span className="tabular-nums">{money(summary.otherCents)}</span>
          </li>
        )}
      </ul>
    </section>
  );
}

function Tile({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: string }) {
  return (
    <div className="rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 truncate text-base font-semibold tabular-nums sm:text-lg", tone)}>{value}</dd>
      {detail && <dd className="mt-0.5 text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn("size-2 rounded-full", className)} />
      {label}
    </span>
  );
}
