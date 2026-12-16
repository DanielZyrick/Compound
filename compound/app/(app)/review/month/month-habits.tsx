import { formatLongDate, formatShortDate } from "@/lib/dates/calendar";
import type { MonthHabit } from "@/lib/review/month";
import type { HabitDayStatus } from "@/lib/review/week";
import { cn } from "@/lib/utils";
import { CELL, STATUS_LABELS } from "../../progress/checkin-grid";
import { mondayColumn } from "./month-summary";

// The same squares as the Progress grid, plus an outline for days still to come.
const CELLS: Record<HabitDayStatus, string> = { ...CELL, future: "border border-dashed border-muted-foreground/30" };
const LABELS: Record<HabitDayStatus, string> = { ...STATUS_LABELS, future: "Still to come" };

/** More notes than this fold away under "N notes". */
const NOTES_SHOWN = 3;

/** Each habit's month as a small calendar, with how much of it was done, then its notes. */
export function MonthHabits({ habits }: { habits: MonthHabit[] }) {
  return (
    <ul className="mt-3 divide-y rounded-xl border">
      {habits.map((habit) => (
        <li key={habit.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4 py-3">
          <div className="min-w-0 flex-1 basis-40">
            <p className="font-medium wrap-break-word">{habit.name}</p>
            <p className="text-sm tabular-nums text-muted-foreground">{countLine(habit)}</p>
          </div>
          <ol aria-hidden className="grid grid-cols-7 gap-1">
            {habit.days.map((day, i) => (
              <li
                key={day.date}
                title={`${formatLongDate(day.date)}: ${LABELS[day.status]}`}
                style={i === 0 ? { gridColumnStart: mondayColumn(day.date) + 1 } : undefined}
                className={cn("relative size-4 rounded-[3px]", CELLS[day.status])}
              />
            ))}
          </ol>
          {habit.notes.length > 0 && <Notes habit={habit} />}
        </li>
      ))}
    </ul>
  );
}

/** "22 of 28 due days", or for a weekly target "Target met 3 of 4 weeks". */
function countLine(habit: MonthHabit): string {
  if (habit.weeks) {
    return habit.weeks.of > 0
      ? `Target met ${habit.weeks.met} of ${habit.weeks.of} ${habit.weeks.of === 1 ? "week" : "weeks"}`
      : `${habit.done} done, no whole week yet`;
  }
  return habit.due > 0 ? `${habit.done} of ${habit.due} due days` : habit.done > 0 ? `${habit.done} done` : "Nothing due";
}

function Notes({ habit }: { habit: MonthHabit }) {
  const list = (
    <ul aria-label={`Notes on ${habit.name}`} className="space-y-0.5 text-sm text-muted-foreground">
      {habit.notes.map((note) => (
        <li key={note.date} className="wrap-break-word">
          <span aria-hidden className="font-medium">
            {formatShortDate(note.date)}
          </span>
          <span className="sr-only">{formatLongDate(note.date)}</span>
          <span aria-hidden> · </span>
          <span className="sr-only">: </span>
          {note.text}
        </li>
      ))}
    </ul>
  );
  if (habit.notes.length <= NOTES_SHOWN) return <div className="basis-full">{list}</div>;
  return (
    <details className="basis-full">
      <summary className="cursor-pointer text-sm text-muted-foreground">{habit.notes.length} notes</summary>
      <div className="mt-1">{list}</div>
    </details>
  );
}
