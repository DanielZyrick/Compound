"use client";

import { startTransition, useId, useOptimistic, useState } from "react";
import { Moon } from "lucide-react";
import { HabitNoteEditor } from "@/components/habit-note-editor";
import { Button } from "@/components/ui/button";
import { nextState, type DayState, type PastDay } from "@/lib/habits/fill-in";
import { cn } from "@/lib/utils";
import { setPastCheckin, setPastNote } from "./actions";

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const LONG = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

function asDate(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

/** "Tue 9" */
function shortDay(date: string) {
  return `${WEEKDAY.format(asDate(date))} ${Number(date.slice(8))}`;
}

/** A ref that focuses its button when it's attached: the button the note box closed back to. */
function focusOnAttach(button: HTMLButtonElement | null) {
  button?.focus();
}

type Change = { kind: "state"; date: string; to: DayState } | { kind: "note"; date: string; note: string | null };

function applyChange(days: PastDay[], change: Change): PastDay[] {
  return days.map((d) => {
    if (d.date !== change.date) return d;
    // The note is shown as typed; the server collapses spaces when it saves.
    if (change.kind === "note") return { ...d, note: change.note?.trim() || null };
    // Anything but done deletes the check-in, and its note with it.
    const done = change.to === "done";
    return { ...d, done, rested: change.to === "rest", note: done ? d.note : null };
  });
}

/**
 * The last week for one habit. Tapping a day it was due cycles it: done, then
 * a rest day (set-days habits, while the month has one left), then back to
 * missed. The change shows at once, then the server saves it. A done day can
 * take a note: "Add note" shows for the day just ticked, and notes already
 * written are listed under the days, each with an Edit button.
 */
export function PastDays({ habitId, habitName, days }: { habitId: string; habitName: string; days: PastDay[] }) {
  const [shown, apply] = useOptimistic(days, applyChange);
  const [error, setError] = useState<string | null>(null);
  // The day just ticked done: it gets an "Add note" button.
  const [justTicked, setJustTicked] = useState<string | null>(null);
  // The day whose note box is open.
  const [editing, setEditing] = useState<string | null>(null);
  // The day whose Add or Edit button gets focus back when the box closes (a day never shows both).
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const editorId = useId();

  function toggle(day: PastDay) {
    const to = nextState(day);
    setError(null);
    setJustTicked(to === "done" ? day.date : null);
    setFocusDay(null);
    if (editing === day.date) setEditing(null);
    startTransition(async () => {
      apply({ kind: "state", date: day.date, to });
      const result = await setPastCheckin({ habitId, date: day.date, state: to });
      if (result.errors.length > 0) setError(result.errors[0]);
    });
  }

  function openEditor(date: string) {
    setFocusDay(null);
    setEditing(date);
  }

  function closeEditor(date: string) {
    setEditing(null);
    setFocusDay(date);
  }

  function saveNote(date: string, text: string) {
    setError(null);
    closeEditor(date);
    startTransition(async () => {
      apply({ kind: "note", date, note: text });
      const result = await setPastNote({ habitId, date, note: text });
      if (result.errors.length > 0) setError(result.errors[0]);
    });
  }

  function editor(day: PastDay) {
    return (
      <HabitNoteEditor
        id={editorId}
        label={`Note for ${habitName} on ${LONG.format(asDate(day.date))}`}
        note={day.note}
        onSave={(text) => saveNote(day.date, text)}
        onCancel={() => closeEditor(day.date)}
        className="mt-2"
      />
    );
  }

  const noted = shown.filter((d) => d.done && d.note);
  const ticked = shown.find((d) => d.date === justTicked && d.done && !d.note);

  return (
    <div>
      <ol aria-label={`${habitName}, last 7 days`} className="grid grid-cols-7 gap-1">
        {shown.map((day) => (
          <li key={day.date}>
            <button
              type="button"
              aria-pressed={day.done}
              disabled={!day.open}
              onClick={() => toggle(day)}
              className={cn(
                "flex w-full flex-col items-center gap-0.5 rounded-xl border py-1.5 text-center outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                day.done
                  ? "border-success bg-success text-success-foreground"
                  : day.rested
                    ? "border-muted-foreground/60 bg-muted"
                    : day.open
                    ? "border-dashed border-muted-foreground/40 hover:border-foreground/60 hover:bg-muted"
                    : "border-transparent text-subtle",
              )}
            >
              <span className="sr-only">
                {`${habitName} on ${LONG.format(asDate(day.date))}`}
                {day.rested && ", rest day"}
              </span>
              <span aria-hidden className={cn("text-[11px]", !day.done && "text-muted-foreground")}>
                {WEEKDAY.format(asDate(day.date))}
              </span>
              <span aria-hidden className="flex items-center gap-0.5 text-sm font-semibold tabular-nums">
                {day.rested && <Moon className="size-3" />}
                {Number(day.date.slice(8))}
              </span>
            </button>
          </li>
        ))}
      </ol>

      {noted.length > 0 && (
        <ul aria-label={`Notes on ${habitName}`} className="mt-2 space-y-1 text-sm">
          {noted.map((day) =>
            editing === day.date ? (
              <li key={day.date}>{editor(day)}</li>
            ) : (
              <li key={day.date} className="flex items-center gap-2">
                <span className="w-14 shrink-0 text-muted-foreground tabular-nums">
                  <span aria-hidden>{shortDay(day.date)}</span>
                  <span className="sr-only">{LONG.format(asDate(day.date))}</span>
                </span>
                <span className="min-w-0 flex-1 break-words">{day.note}</span>
                <Button
                  ref={focusDay === day.date ? focusOnAttach : undefined}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openEditor(day.date)}
                  className="shrink-0 text-muted-foreground"
                >
                  Edit<span className="sr-only"> note for {habitName} on {LONG.format(asDate(day.date))}</span>
                </Button>
              </li>
            ),
          )}
        </ul>
      )}

      {ticked &&
        (editing === ticked.date ? (
          editor(ticked)
        ) : (
          <Button
            ref={focusDay === ticked.date ? focusOnAttach : undefined}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openEditor(ticked.date)}
            className="mt-1 -ml-2 text-muted-foreground"
          >
            Add note<span className="sr-only"> for {habitName} on {LONG.format(asDate(ticked.date))}</span>
            <span aria-hidden> for {shortDay(ticked.date)}</span>
          </Button>
        ))}

      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
