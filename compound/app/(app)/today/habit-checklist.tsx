"use client";

import { startTransition, useId, useOptimistic, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, Check, Moon } from "lucide-react";
import { StreakBadge } from "@/components/streak-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { describeSchedule } from "@/lib/dates/schedule";
import type { TodayHabit } from "@/lib/habits/queries";
import { applyTick, describeWeek } from "@/lib/habits/weekly";
import type { WeekDay } from "@/lib/habits/week";
import { cn } from "@/lib/utils";
import { MAX_HABIT_NOTE } from "@/lib/validation/limits";
import { setCheckin, setNoteToday, setRestToday } from "./actions";
import { WeekStrip } from "./week-strip";

type Change =
  | { kind: "tick"; id: string; done: boolean }
  | { kind: "rest"; id: string; rest: boolean }
  | { kind: "note"; id: string; note: string | null };

const SAVE_ERROR = "Couldn't save that. Please try again.";

/** A habit right after a tick, a rest or a note, before the server answers. */
function applyChange(habit: TodayHabit, change: Change): TodayHabit {
  // The note is shown as typed; the server collapses spaces when it saves.
  if (change.kind === "note") return { ...habit, note: change.note?.trim() || null };
  if (change.kind === "rest") {
    if (habit.restingToday === change.rest) return habit;
    return {
      ...habit,
      restingToday: change.rest,
      dueToday: !change.rest,
      restDaysLeft: habit.restDaysLeft + (change.rest ? -1 : 1),
    };
  }
  // Ticking a resting habit done ends the rest (the server deletes it too).
  const awake =
    change.done && habit.restingToday
      ? { ...habit, restingToday: false, dueToday: true, restDaysLeft: habit.restDaysLeft + 1 }
      : habit;
  // Unticking deletes the check-in, and its note with it.
  return { ...applyTick(awake, change.done), note: change.done ? habit.note : null };
}

// Checking a habit updates the screen immediately (optimistic), then the
// server saves it and re-renders the page. If saving fails, React drops the
// optimistic change and the row goes back to how it was.
export function HabitChecklist({ habits, week, today }: { habits: TodayHabit[]; week: WeekDay[]; today: string }) {
  const [shown, apply] = useOptimistic(habits, (state, change: Change) =>
    state.map((h) => (h.id === change.id ? applyChange(h, change) : h)),
  );
  const [error, setError] = useState<string | null>(null);

  function toggle(habit: TodayHabit) {
    const done = !habit.doneToday;
    setError(null);
    startTransition(async () => {
      apply({ kind: "tick", id: habit.id, done });
      const { ok } = await setCheckin({ habitId: habit.id, done });
      if (!ok) setError(SAVE_ERROR);
    });
  }

  function rest(habit: TodayHabit, rest: boolean) {
    setError(null);
    startTransition(async () => {
      apply({ kind: "rest", id: habit.id, rest });
      const result = await setRestToday({ habitId: habit.id, rest });
      if (!result.ok) setError(result.error);
    });
  }

  function saveNote(habit: TodayHabit, note: string) {
    setError(null);
    startTransition(async () => {
      apply({ kind: "note", id: habit.id, note });
      const result = await setNoteToday({ habitId: habit.id, note });
      if (!result.ok) setError(result.error);
    });
  }

  // A weekly habit whose target is met counts only if it's ticked today
  // (lib/habits/weekly.ts `dueToday`), so "N of M" can still reach M. A habit
  // resting today isn't counted either.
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
              <HabitRow
                habit={habit}
                onToggle={() => toggle(habit)}
                onRest={(on) => rest(habit, on)}
                onNote={(note) => saveNote(habit, note)}
              />
            )}
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

const rowClass =
  "flex w-full items-center gap-3 rounded-xl p-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

function restLeftText(left: number) {
  return `${left} rest ${left === 1 ? "day" : "days"} left this month`;
}

/**
 * A habit with a checkbox. Beside it: for a set-days habit not done yet, a Rest
 * button (a planned day off that doesn't break the streak, lib/habits/rest.ts);
 * once it's done, a button to add or edit today's note, shown under the row.
 */
function HabitRow({
  habit,
  onToggle,
  onRest,
  onNote,
}: {
  habit: TodayHabit;
  onToggle: () => void;
  onRest: (rest: boolean) => void;
  onNote: (note: string) => void;
}) {
  const { name, schedule, doneToday, streak, streakUnit, week, restingToday, restDaysLeft, weeklyTarget, note } = habit;
  const canRest = weeklyTarget === null && !doneToday && !restingToday && restDaysLeft > 0;
  const subtitle = restingToday
    ? `Resting today · ${restLeftText(restDaysLeft)}`
    : week
      ? describeWeek(week)
      : describeSchedule(schedule);

  const [editing, setEditing] = useState(false);
  const noteButton = useRef<HTMLButtonElement>(null);
  const editorId = useId();
  // The note button stays put while the box is open, so focus can go back to it.
  function closeEditor() {
    setEditing(false);
    noteButton.current?.focus();
  }

  return (
    <div>
      <div className="flex items-center gap-1">
        <button type="button" role="checkbox" aria-checked={doneToday} onClick={onToggle} className={cn(rowClass, "min-w-0")}>
          {restingToday ? <RestMark /> : <Tick done={doneToday} />}

          <span className="min-w-0 flex-1">
            <span
              className={cn(
                "line-clamp-2 block font-medium break-words transition-colors",
                (doneToday || restingToday) && "text-muted-foreground",
                doneToday && "line-through",
              )}
            >
              {name}
            </span>
            <span className="block text-xs text-muted-foreground">{subtitle}</span>
          </span>
          <StreakBadge count={streak} unit={streakUnit} />
        </button>
        {restingToday ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onRest(false)} className="shrink-0">
            Undo<span className="sr-only"> rest day for {name}</span>
          </Button>
        ) : doneToday ? (
          <Button
            ref={noteButton}
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={editing}
            aria-controls={editing ? editorId : undefined}
            onClick={() => (editing ? closeEditor() : setEditing(true))}
            className="shrink-0 text-muted-foreground"
          >
            {note ? "Edit note" : "Add note"}
            <span className="sr-only"> for {name}</span>
          </Button>
        ) : (
          canRest && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onRest(true)} className="shrink-0 text-muted-foreground">
              Rest<span className="sr-only"> day for {name}</span>
            </Button>
          )
        )}
      </div>
      {doneToday && editing ? (
        <NoteEditor
          id={editorId}
          habitName={name}
          note={note}
          onSave={(text) => {
            onNote(text);
            closeEditor();
          }}
          onCancel={closeEditor}
        />
      ) : (
        doneToday && note && <p className="pr-2 pb-1 pl-12 text-sm break-words text-muted-foreground">{note}</p>
      )}
    </div>
  );
}

/** A one-line box for today's note: Enter (or Save) saves, Escape (or Cancel) closes it. Empty removes the note. */
function NoteEditor({
  id,
  habitName,
  note,
  onSave,
  onCancel,
}: {
  id: string;
  habitName: string;
  note: string | null;
  onSave: (note: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(note ?? "");
  return (
    <form
      id={id}
      className="flex items-center gap-1 pr-0 pb-1 pl-12"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(text);
      }}
    >
      <Input
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        maxLength={MAX_HABIT_NOTE}
        placeholder="How did it go?"
        aria-label={`Note for ${habitName}`}
        enterKeyHint="done"
      />
      <Button type="submit" size="sm" className="shrink-0">
        Save
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel} className="shrink-0">
        Cancel
      </Button>
    </form>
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

function RestMark() {
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-dashed border-border text-muted-foreground">
      <Moon className="size-3.5" aria-hidden />
    </span>
  );
}
