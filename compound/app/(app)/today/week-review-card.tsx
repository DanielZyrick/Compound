import { Suspense } from "react";
import Link from "next/link";
import { ChartColumn } from "lucide-react";
import { ShareReviewButton } from "@/components/share-review-button";
import { buttonVariants } from "@/components/ui/button";
import { monthCardFor } from "@/lib/review/month";
import { getMonthReview, getWeekReview, getYearReview } from "@/lib/review/queries";
import { canShare } from "@/lib/review/share";
import { reviewCardFor } from "@/lib/review/week";
import { yearCardFor } from "@/lib/review/year";

type User = { id: string; timezone: string; created_at: Date };

/**
 * On Sundays and Mondays, Today shows the week's sentence with a link to the
 * full Week in review; on the 1st, last month's with a link to Month in review
 * (instead of the week's, when the 1st is a Sunday or Monday); in the first week
 * of January, last year's with a link to Year in review (instead of either) and
 * a Share your year button (the month's card a Share your month one).
 * Other days it renders nothing and loads nothing.
 *
 * The card itself is drawn at once and only the sentence streams in, behind a
 * placeholder the size of the text, so the cards below it don't jump down
 * when it arrives.
 */
export function WeekReviewCard({ user, today }: { user: User; today: string }) {
  const year = yearCardFor(today);
  if (year) {
    const href = `/review/year?year=${year.year}`;
    // Drawn at once as the year's card, Share button included, unless the user has no last year.
    return (
      <Suspense
        fallback={
          <CardFrame name="Year in review" title={year.title} href={href} action={<ShareReviewButton period={String(year.year)} />}>
            <SentencePlaceholder />
          </CardFrame>
        }
      >
        <YearCard user={user} today={today} year={year.year} title={year.title} href={href} />
      </Suspense>
    );
  }
  return <MonthOrWeekCard user={user} today={today} />;
}

/**
 * Last year's card. Someone who started this year has no last year
 * (getYearReview keeps them in their first one): they get the month's or the
 * week's card, or none, as on any other day.
 */
async function YearCard({ user, today, year, title, href }: { user: User; today: string; year: number; title: string; href: string }) {
  const { review } = await getYearReview(user, String(year));
  if (review.year !== year) return <MonthOrWeekCard user={user} today={today} />;
  return (
    <CardFrame name="Year in review" title={title} href={href} action={canShare(review) && <ShareReviewButton period={String(year)} />}>
      <Sentence>{review.sentence}</Sentence>
    </CardFrame>
  );
}

/** Last month's card on the 1st, else the week's on a Sunday or Monday, else nothing. */
function MonthOrWeekCard({ user, today }: { user: User; today: string }) {
  const month = monthCardFor(today);
  if (month) {
    const href = `/review/month?month=${month.month}`;
    // Drawn at once as the month's card, Share button included, the same as the card that streams in, unless the user has no last month.
    return (
      <Suspense
        fallback={
          <CardFrame name="Month in review" title={month.title} href={href} action={<ShareReviewButton period={month.month} />}>
            <SentencePlaceholder />
          </CardFrame>
        }
      >
        <MonthCard user={user} today={today} month={month.month} title={month.title} href={href} />
      </Suspense>
    );
  }
  return <WeekCard user={user} today={today} />;
}

/**
 * Last month's card. Someone who started this month has no last month
 * (getMonthReview keeps them in their first one, so the sentence would be this
 * month's): they get the week's card on a Sunday or Monday, or none, as the
 * reminder does.
 */
async function MonthCard({ user, today, month, title, href }: { user: User; today: string; month: string; title: string; href: string }) {
  const { review } = await getMonthReview(user, month);
  if (review.month !== month) return <WeekCard user={user} today={today} />;
  return (
    <CardFrame name="Month in review" title={title} href={href} action={canShare(review) && <ShareReviewButton period={month} />}>
      <Sentence>{review.sentence}</Sentence>
    </CardFrame>
  );
}

function WeekCard({ user, today }: { user: User; today: string }) {
  const week = reviewCardFor(today);
  if (!week) return null;
  return (
    <CardFrame name="Week in review" title={week.title} href={`/review?week=${week.week}`}>
      <WeekSentence user={user} week={week.week} />
    </CardFrame>
  );
}

/** The card, drawn at once; `children` is the sentence, which streams in. `action` goes before the link (the Share button). */
function CardFrame({
  name,
  title,
  href,
  action,
  children,
}: {
  name: string;
  title: string;
  href: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={name}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border bg-grid p-4 sm:p-5"
    >
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
        <Suspense fallback={<SentencePlaceholder />}>{children}</Suspense>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {action}
        <Link href={href} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ChartColumn />
          {name}
        </Link>
      </div>
    </section>
  );
}

async function WeekSentence({ user, week }: { user: User; week: string }) {
  const { review } = await getWeekReview(user, week, { withUpcoming: false });
  return <Sentence>{review.sentence}</Sentence>;
}

function Sentence({ children }: { children: string }) {
  return <p className="mt-1 font-heading text-lg leading-snug text-balance">{children}</p>;
}

/** Two lines of text on a phone, one on wider screens: what the sentence usually takes. */
function SentencePlaceholder() {
  return (
    <div aria-hidden className="mt-1 animate-pulse text-lg leading-snug">
      <div className="flex h-[1lh] items-center">
        <div className="h-4 w-full rounded bg-muted" />
      </div>
      <div className="flex h-[1lh] items-center sm:hidden">
        <div className="h-4 w-2/3 rounded bg-muted" />
      </div>
    </div>
  );
}
