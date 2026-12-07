"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WeekdayPicker } from "@/components/weekday-picker";
import type { Weekday } from "@/lib/db/types";
import { EVERY_DAY, MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET } from "@/lib/habits/weekly";
import { cn } from "@/lib/utils";
import { habitSchema } from "@/lib/validation/habits";
import { saveHabit } from "./actions";

type Props = {
  /** The habit being edited; leave out to add a new one. */
  habit?: { id: string; name: string; schedule: Weekday[]; weeklyTarget: number | null; fromLesson: boolean };
  onDone: () => void;
};

export function HabitForm({ habit, onDone }: Props) {
  const [name, setName] = useState(habit?.name ?? "");
  const [schedule, setSchedule] = useState<Weekday[]>(habit?.schedule ?? EVERY_DAY);
  // "On set days" (null) or "N times a week, any days" (lib/habits/weekly.ts).
  const [weekly, setWeekly] = useState(habit?.weeklyTarget != null);
  const [target, setTarget] = useState(habit?.weeklyTarget ?? 3);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const idPrefix = habit ? `habit-${habit.id}` : "new-habit";

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    // Check here first for instant feedback; the server checks again.
    const input = { name, schedule: weekly ? EVERY_DAY : schedule, weeklyTarget: weekly ? target : null };
    const parsed = habitSchema.safeParse(input);
    if (!parsed.success) {
      return setErrors([...new Set(parsed.error.issues.map((issue) => issue.message))]);
    }
    startTransition(async () => {
      const result = await saveHabit({ id: habit?.id, ...input });
      if (result.errors.length > 0) setErrors(result.errors);
      else onDone();
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${idPrefix}-name`}>{habit ? "Habit name" : "New habit"}</Label>
        <Input
          id={`${idPrefix}-name`}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setErrors([]); // the old message no longer applies
          }}
          placeholder="e.g. Read 10 pages"
          maxLength={60}
          autoFocus
          className="h-10 bg-background"
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">How often</legend>
        {/* A learning track's habit is every day, ticked by its lessons. */}
        {!habit?.fromLesson && (
          <div className="flex w-fit rounded-lg border bg-background p-0.5">
            <ModeButton on={!weekly} onClick={() => setWeekly(false)}>
              On set days
            </ModeButton>
            <ModeButton on={weekly} onClick={() => setWeekly(true)}>
              Times a week
            </ModeButton>
          </div>
        )}
        {weekly ? (
          <>
            <TargetPicker value={target} onChange={setTarget} />
            <p className="text-xs text-muted-foreground">Any days you like. A day without it isn&apos;t a miss.</p>
          </>
        ) : (
          <WeekdayPicker
            value={schedule}
            onChange={(days) => {
              setSchedule(days);
              setErrors([]);
            }}
          />
        )}
      </fieldset>

      {errors.length > 0 && (
        <ul role="alert" className="text-sm text-destructive">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : habit ? "Save" : "Add habit"}
        </Button>
      </div>
    </form>
  );
}

function ModeButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-md px-3 py-1 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/** 1 to 6 times a week (7 would be every day: set days). */
function TargetPicker({ value, onChange }: { value: number; onChange: (target: number) => void }) {
  const choices = Array.from({ length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 }, (_, i) => MIN_WEEKLY_TARGET + i);
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Times a week">
      {choices.map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${n} ${n === 1 ? "time" : "times"} a week`}
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={cn(
            "size-9 rounded-full text-sm font-medium tabular-nums transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === n ? "bg-primary text-primary-foreground" : "border text-muted-foreground hover:bg-muted",
          )}
        >
          {n}
        </button>
      ))}
      <span className="ml-2 text-sm text-muted-foreground">a week</span>
    </div>
  );
}
