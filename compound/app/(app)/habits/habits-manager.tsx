"use client";

import { useState, useTransition } from "react";
import { Archive, ArchiveRestore, CircleCheck, Pencil, Plus } from "lucide-react";
import { StreakBadge } from "@/components/streak-badge";
import { Button } from "@/components/ui/button";
import { formatShortDate } from "@/lib/dates/calendar";
import { FILL_IN_DAYS } from "@/lib/habits/fill-in";
import { MAX_REST_DAYS_PER_MONTH } from "@/lib/habits/rest";
import type { ArchivedHabit, HabitOverview } from "@/lib/habits/queries";
import { streakLabel } from "@/lib/habits/streaks";
import { describeHabitSchedule, describeWeek } from "@/lib/habits/weekly";
import { MAX_ACTIVE_HABITS } from "@/lib/validation/habits";
import { setArchived } from "./actions";
import { HabitForm } from "./habit-form";
import { PastDays } from "./past-days";

/** `currentYear`: dates in it are shown without the year. */
type Props = { active: HabitOverview[]; archived: ArchivedHabit[]; currentYear: string };

// Which habit is open in the form: "new", a habit's id, or none.
type Editing = "new" | string | null;

export function HabitsManager({ active, archived, currentYear }: Props) {
  const [editing, setEditing] = useState<Editing>(active.length === 0 ? "new" : null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const atLimit = active.length >= MAX_ACTIVE_HABITS;

  function archive(id: string, archived: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setArchived({ id, archived });
      if (result.errors.length > 0) setError(result.errors[0]);
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <section>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            Active <span className="font-normal text-muted-foreground">({active.length})</span>
          </h2>
          {editing !== "new" && (
            <Button
              onClick={() => setEditing("new")}
              disabled={atLimit}
              title={atLimit ? `Up to ${MAX_ACTIVE_HABITS} active habits` : undefined}
            >
              <Plus />
              New habit
            </Button>
          )}
        </div>
        {active.some((h) => !h.fromLesson) && (
          <p className="mt-1 text-sm text-muted-foreground">
            Missed a day? Tap it to fill it in, but be honest. Ill or away? Tap again for a rest day ({MAX_REST_DAYS_PER_MONTH} a
            month), which keeps the streak. Only the last {FILL_IN_DAYS} days can be changed.
          </p>
        )}

        <ul className="mt-4 flex flex-col gap-3">
          {editing === "new" && (
            <li>
              <HabitForm onDone={() => setEditing(null)} />
            </li>
          )}
          {active.map((habit) => (
            <li key={habit.id}>
              {editing === habit.id ? (
                <HabitForm habit={habit} onDone={() => setEditing(null)} />
              ) : (
                <HabitCard
                  habit={habit}
                  disabled={pending}
                  onEdit={() => setEditing(habit.id)}
                  onArchive={() => archive(habit.id, true)}
                />
              )}
            </li>
          ))}
        </ul>

        {active.length === 0 && editing !== "new" && (
          <p className="mt-4 text-sm text-muted-foreground">No active habits. Add one to get started.</p>
        )}
      </section>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {archived.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer font-semibold">
            Archived <span className="font-normal text-muted-foreground">({archived.length})</span>
          </summary>
          <p className="mt-1 text-sm text-muted-foreground">
            Hidden from Today. Their history is kept, so restoring brings the streak back.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {archived.map((habit) => (
              <li key={habit.id} className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2">
                <div className="min-w-0">
                  <p className="line-clamp-2 break-words text-muted-foreground">{habit.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {streakLabel(habit.streak, habit.unit)} · best {habit.best} · {habit.total} {habit.total === 1 ? "day" : "days"} done ·
                    archived {formatShortDate(habit.archivedOn, currentYear)}
                  </p>
                  {habit.finishedWith && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-success">
                      <CircleCheck className="size-3.5 shrink-0" aria-hidden />
                      Finished with {habit.finishedWith}
                    </p>
                  )}
                </div>
                {/* A finished track's habit has no lessons left to tick it, so it isn't restored. */}
                {!habit.finishedWith && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => archive(habit.id, false)}
                    aria-label={`Restore ${habit.name}`}
                  >
                    <ArchiveRestore />
                    Restore
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function HabitCard({
  habit,
  disabled,
  onEdit,
  onArchive,
}: {
  habit: HabitOverview;
  disabled: boolean;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const { name, streak, streakUnit, totalCheckins } = habit;

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-medium break-words">{name}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {describeHabitSchedule(habit)} · {totalCheckins} {totalCheckins === 1 ? "check-in" : "check-ins"}
          </p>
          {habit.week && <p className="text-sm font-medium tabular-nums">{describeWeek(habit.week)}</p>}
        </div>

        <StreakBadge count={streak} unit={streakUnit} showZero />

        <div className="flex shrink-0">
          <Button variant="ghost" size="icon" onClick={onEdit} disabled={disabled} aria-label={`Edit ${name}`}>
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onArchive}
            disabled={disabled}
            aria-label={`Archive ${name}`}
          >
            <Archive />
          </Button>
        </div>
      </div>

      {habit.fromLesson ? (
        <p className="text-sm text-muted-foreground">Ticked off by finishing a lesson.</p>
      ) : (
        <PastDays habitId={habit.id} habitName={name} days={habit.pastDays} />
      )}
    </div>
  );
}
