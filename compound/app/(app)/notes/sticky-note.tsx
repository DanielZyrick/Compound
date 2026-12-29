"use client";

import { CalendarClock, Check, Pin, Repeat } from "lucide-react";
import type { CalendarDate } from "@/lib/db/types";
import { NOTE_PAPER, tiltFor } from "@/lib/notes/colors";
import { describeDue, isDue } from "@/lib/notes/due";
import type { Note } from "@/lib/notes/queries";
import { SnoozeMenu } from "@/components/snooze-menu";
import type { SnoozeUntil } from "@/lib/dates/snooze";
import { REPEAT_LABELS } from "@/lib/notes/repeat";
import { cn } from "@/lib/utils";

/** The paper itself: colour, slight tilt, shadow and a folded corner. */
export function Paper({
  note,
  small = false,
  className,
  children,
}: {
  note: Pick<Note, "id" | "color" | "pinned">;
  small?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <article
      data-color={note.color}
      className={cn(
        "theme-light relative flex flex-col rounded-[3px] border shadow-[0_1px_1px_rgba(0,0,0,0.05),0_10px_18px_-8px_rgba(0,0,0,0.25)] transition-transform duration-200 hover:rotate-0",
        NOTE_PAPER[note.color].paper,
        tiltFor(note.id),
        small ? "min-h-32 p-3 pt-4" : "min-h-40 p-3 pt-4 sm:min-h-48 sm:p-4 sm:pt-5",
        className,
      )}
    >
      {note.pinned && (
        <Pin
          aria-label="Pinned"
          className="absolute -top-2.5 left-1/2 size-5 -translate-x-1/2 rotate-12 fill-red-500 text-red-700 drop-shadow"
        />
      )}
      {children}
      {/* The folded corner. */}
      <span
        aria-hidden
        className="pointer-events-none absolute right-0 bottom-0 size-5 rounded-tl-md bg-gradient-to-tl from-black/10 via-black/5 to-transparent"
      />
    </article>
  );
}

/** A note on its paper, with the tick circle at the bottom and `actions` beside it. */
export function StickyNote({
  note,
  onToggle,
  onSnooze,
  actions,
  small = false,
  today,
}: {
  note: Note;
  onToggle: () => void;
  /** Offered while it's open and due today or overdue. */
  onSnooze?: (until: SnoozeUntil) => void;
  actions?: React.ReactNode;
  small?: boolean;
  /** Today in the user's timezone, to word the due date ("Due tomorrow"). */
  today: CalendarDate;
}) {
  const due = note.dueOn ? describeDue(note.dueOn, today, note.done) : null;
  const snooze = onSnooze && !note.done && isDue(note.dueOn, today) ? <SnoozeMenu name={note.title} onSnooze={onSnooze} /> : null;
  return (
    <Paper note={note} small={small} className={cn(note.done && "opacity-60")}>
      <h3
        className={cn(
          "font-hand leading-tight font-semibold break-words",
          small ? "line-clamp-3 text-xl" : "text-xl sm:text-2xl",
          note.done && "line-through",
        )}
      >
        {note.title}
      </h3>
      {note.body && (
        <p
          className={cn(
            "mt-1.5 text-sm break-words whitespace-pre-line text-foreground/75",
            small ? "line-clamp-2" : "line-clamp-6",
            note.done && "line-through",
          )}
        >
          {note.body}
        </p>
      )}

      {due && (
        <p
          className={cn(
            // Wraps between the date and the repeat (kept whole), so a narrow note never splits "Every week".
            "mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pt-2 text-xs",
            due.tone === "overdue" && "font-semibold text-red-700",
            due.tone === "today" && "font-semibold text-foreground",
            (due.tone === "upcoming" || due.tone === "done") && "text-foreground/75",
          )}
        >
          <span className="flex min-w-0 items-center gap-1">
            <CalendarClock aria-hidden className="size-3.5 shrink-0" />
            {due.label}
          </span>
          {note.repeat && (
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span className="sr-only">, </span>
              <Repeat aria-hidden className="size-3.5 shrink-0" />
              {REPEAT_LABELS[note.repeat]}
            </span>
          )}
        </p>
      )}
      <div className={cn("flex items-center justify-between gap-2", due ? "pt-2" : "mt-auto pt-3")}>
        <button
          type="button"
          role="checkbox"
          aria-checked={note.done}
          aria-label={note.title}
          onClick={onToggle}
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-full border-2 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
            note.done ? "border-foreground/70 bg-foreground/70 text-white" : "border-foreground/30 hover:border-foreground/60",
          )}
        >
          {note.done && <Check className="size-3.5" strokeWidth={3} />}
        </button>
        {(snooze || actions) && (
          <div className="flex items-center gap-0.5">
            {snooze}
            {actions}
          </div>
        )}
      </div>
    </Paper>
  );
}
