"use client";

import { startTransition, useOptimistic, useState } from "react";
import Link from "next/link";
import { BookOpen, Check } from "lucide-react";
import { StreakBadge } from "@/components/streak-badge";
import { describeSchedule } from "@/lib/dates/schedule";
import type { TodayHabit } from "@/lib/habits/queries";
import { applyTick, describeWeek } from "@/lib/habits/weekly";
import type { WeekDay } from "@/lib/habits/week";
import { cn } from "@/lib/utils";
import { setCheckin } from "./actions";
import { WeekStrip } from "./week-strip";

type Toggle = { id: string; done: boolean };

// Checking a habit updates the screen immediately (optimistic), then the
// server saves it and re-renders the page. If saving fails, React drops the
// optimistic change and the row goes back to how it was.
export function HabitChecklist({ habits, week, today }: { habits: TodayHabit[]; week: WeekDay[]; today: string }) {
  const [shown, applyToggle] = useOptimistic(habits, (state, { id, done }: Toggle) =>
    state.map((h) => (h.id === id ? applyTick(h, done) : h)),
  );
  const [failed, setFailed] = useState(false);

  function toggle(habit: TodayHabit) {
    const done = !habit.doneToday;
    setFailed(false);
    startTransition(async () => {
      applyToggle({ id: habit.id, done });
      const { ok } = await setCheckin({ habitId: habit.id, done });
      if (!ok) setFailed(true);
    });
  }

  // A weekly habit whose target is met counts only if it's ticked today
  // (lib/habits/weekly.ts `dueToday`), so "N of M" can still reach M.
  const counted = shown.filter((h) => h.dueToday);
  const doneCount = counted.filter((h) => h.doneToday).length;
  const total = counted.length;
  // Keep today's mark in the week strip in step with the optimistic ticks.
  const shownWeek = week.map((day) =>
    day.date === today
      ? {
          ...day,
          done: doneCount,
          due: total,
          status: total === 0 ? "rest" : doneCount === total ? "done" : doneCount > 0 ? "partial" : "pending",
        }
      : day,
  ) as WeekDay[];

  return (
    <section aria-labelledby="today-habits" className="rounded-2xl border p-5 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 id="today-habits" className="font-semibold">
          Habits
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {total === 0 ? "Nothing left today" : `${doneCount} of ${total} done`}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Habits done today"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={doneCount}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${total === 0 ? 100 : (doneCount / total) * 100}%` }}
        />
      </div>

      <div className="mt-4 border-t pt-4">
        <WeekStrip days={shownWeek} today={today} />
      </div>

      <ul className="mt-3 flex flex-col gap-1">
        {shown.map((habit) => (
          <li key={habit.id}>
            {habit.trackId ? (
              <LessonHabitRow habit={habit} trackId={habit.trackId} />
            ) : (
              <HabitRow habit={habit} onToggle={() => toggle(habit)} />
            )}
          </li>
        ))}
      </ul>

      {failed && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Couldn&apos;t save that. Please try again.
        </p>
      )}
    </section>
  );
}

const rowClass =
  "flex w-full items-center gap-3 rounded-xl p-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

function HabitRow({ habit, onToggle }: { habit: TodayHabit; onToggle: () => void }) {
  const { name, schedule, doneToday, streak, streakUnit, week } = habit;

  return (
    <button type="button" role="checkbox" aria-checked={doneToday} onClick={onToggle} className={rowClass}>
      <Tick done={doneToday} />

      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "line-clamp-2 block font-medium break-words transition-colors",
            doneToday && "text-muted-foreground line-through",
          )}
        >
          {name}
        </span>
        <span className="block text-xs text-muted-foreground">{week ? describeWeek(week) : describeSchedule(schedule)}</span>
      </span>
      <StreakBadge count={streak} unit={streakUnit} />
    </button>
  );
}

/**
 * A learning track's habit: finishing the track's lesson ticks it
 * (lib/tracks/complete.ts), so it isn't a checkbox. It opens the track instead.
 */
function LessonHabitRow({ habit, trackId }: { habit: TodayHabit; trackId: string }) {
  const { name, doneToday, streak, streakUnit } = habit;
  return (
    <Link href={`/tracks/${trackId}`} className={rowClass}>
      {doneToday ? (
        <Tick done />
      ) : (
        <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-dashed border-border text-muted-foreground">
          <BookOpen className="size-3.5" aria-hidden />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={cn("line-clamp-2 block font-medium break-words", doneToday && "text-muted-foreground line-through")}>
          {name}
        </span>
        <span className="block text-xs text-muted-foreground">
          {doneToday ? "Done: today's lesson is finished" : "Ticked when you finish today's lesson"}
        </span>
      </span>
      <StreakBadge count={streak} unit={streakUnit} />
    </Link>
  );
}

function Tick({ done }: { done: boolean }) {
  return (
    <span
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
        done ? "border-success bg-success text-success-foreground" : "border-border",
      )}
    >
      {done && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

