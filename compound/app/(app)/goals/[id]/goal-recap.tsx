import Link from "next/link";
import { CircleCheck, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatShortDate } from "@/lib/dates/calendar";
import { formatMoney } from "@/lib/money/amount";
import { describeFinish, type GoalRecap as Recap } from "@/lib/goals/recap";
import { cn } from "@/lib/utils";

/** At the top of a goal once every step is done: when, how it went, and what's next. */
export function GoalRecap({ recap, currency, year }: { recap: Recap; currency: string; year: string }) {
  const late = recap.daysBeforeDeadline < 0;
  return (
    <section aria-label="Recap" className="rounded-2xl border border-success/30 bg-success/10 p-5">
      <p className="flex items-center gap-2 font-semibold">
        <CircleCheck className="size-5 text-success" aria-hidden />
        Finished {formatShortDate(recap.finishedOn, year)}
        <span className={cn("font-normal", late ? "text-destructive" : "text-muted-foreground")}>
          · {describeFinish(recap.daysBeforeDeadline)}
        </span>
      </p>
      {recap.extension && (
        <p className="mt-1 text-sm text-muted-foreground">
          Deadline moved from {formatShortDate(recap.extension.from, year)} (+{plural(recap.extension.days, "day")}): finished{" "}
          {describeFinish(recap.extension.daysBeforeFirst, "the first one")}.
        </p>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-2">
        <Stat label="Took" value={plural(recap.tookDays, "day")} />
        <Stat
          label="Buffer used"
          value={recap.bufferDays === 0 ? "None planned" : recap.bufferUsed === 0 ? "None" : `${recap.bufferUsed} of ${recap.bufferDays} days`}
        />
        <Stat label="Steps done" value={String(recap.steps)} detail={`across ${plural(recap.milestones, "milestone")}`} />
      </dl>

      {recap.savings && (
        <p className="mt-4 text-sm">
          <span className="font-medium tabular-nums">
            {formatMoney(recap.savings.savedCents, currency)} saved of {formatMoney(recap.savings.targetCents, currency)}
          </span>
          <span className="text-muted-foreground">
            {recap.savings.reached ? " · target reached" : " · short of the target"}
          </span>
        </p>
      )}

      <Link href="/goals/new" className={buttonVariants({ className: "mt-4" })}>
        <Plus />
        Set a new goal
      </Link>
    </section>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl border bg-background p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
