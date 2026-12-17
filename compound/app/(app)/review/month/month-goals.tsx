import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { formatShortDate } from "@/lib/dates/calendar";
import type { MonthGoal } from "@/lib/review/month";
import { GoalStatusBadge } from "../../goals/goal-status";

/**
 * Each goal that was going during the month: how far it got (the bar's lighter
 * part is where the month began, the darker part what the month added), the
 * steps and milestones done in it, and today's status, or the day it was
 * finished.
 */
export function MonthGoals({ goals }: { goals: MonthGoal[] }) {
  return (
    <ul className="mt-3 divide-y rounded-xl border">
      {goals.map((goal) => {
        const start = Math.round(goal.progressStart * 100);
        const end = Math.round(goal.progressEnd * 100);
        return (
          <li key={goal.id} className="px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <Link href={`/goals/${goal.id}`} className="min-w-0 font-medium wrap-break-word underline-offset-4 hover:underline">
                {goal.title}
              </Link>
              {goal.finishedOn ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                  <CircleCheck className="size-3.5" aria-hidden />
                  Finished {formatShortDate(goal.finishedOn)}
                </span>
              ) : (
                goal.status && <GoalStatusBadge status={goal.status} />
              )}
            </div>
            <div className="mt-2 flex items-center gap-3">
              <div
                role="progressbar"
                aria-label={`${goal.title}: progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={end}
                aria-valuetext={end > start ? `${end}%, up from ${start}%` : `${end}%`}
                className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-secondary"
              >
                <div className="h-full bg-primary/40" style={{ width: `${start}%` }} />
                <div className="h-full bg-primary" style={{ width: `${end - start}%` }} />
              </div>
              <span className="text-sm tabular-nums">{end}%</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{summary(goal, start, end)}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** "Up from 38% · 4 steps done · Milestone done: Plan" */
function summary(goal: MonthGoal, start: number, end: number): string {
  const parts = [
    end > start ? `Up from ${start}%` : "No change",
    goal.stepsDone === 0 ? "No steps done" : `${goal.stepsDone} ${goal.stepsDone === 1 ? "step" : "steps"} done`,
  ];
  if (goal.milestonesFinished.length > 0) {
    const label = goal.milestonesFinished.length === 1 ? "Milestone done" : "Milestones done";
    parts.push(`${label}: ${goal.milestonesFinished.join(", ")}`);
  }
  return parts.join(" · ");
}
