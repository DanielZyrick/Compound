"use client";

import Link from "next/link";
import { StickyNote as StickyNoteIcon } from "lucide-react";
import type { CalendarDate } from "@/lib/db/types";
import { notesHref } from "@/lib/notes/filter";
import type { Note } from "@/lib/notes/queries";
import { StickyNote } from "../notes/sticky-note";
import { QuickAddNote } from "../notes/quick-add";
import { SnoozeAll } from "@/components/snooze-all";
import { snoozeAllDue, undoSnoozeAll } from "../notes/actions";
import { useNotes } from "../notes/use-notes";

/** Pinned and recent notes as small sticky notes, with quick add. Editing lives on the Notes page. */
export function NotesCard({
  notes,
  openCount,
  dueCount,
  today,
}: {
  notes: Note[];
  openCount: number;
  /** Open notes that are overdue or due today. */
  dueCount: number;
  today: CalendarDate;
}) {
  const { shown, error, toggleDone, snooze } = useNotes(notes);

  return (
    <section aria-labelledby="today-notes" className="rounded-2xl border p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 id="today-notes" className="flex items-center gap-2 font-semibold">
          <StickyNoteIcon className="size-4 text-primary" aria-hidden />
          Notes
          {dueCount > 0 && (
            <Link
              href={notesHref("due")}
              className="rounded-full bg-chart-3/20 px-2 py-0.5 font-sans text-xs font-medium text-foreground hover:bg-chart-3/35"
            >
              {dueCount} due
            </Link>
          )}
        </h2>
        <Link
          href="/notes"
          className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          See all{openCount > shown.filter((n) => !n.done).length ? ` ${openCount}` : ""}
        </Link>
      </div>

      <div className="mt-3">
        <QuickAddNote />
      </div>
      {/* Snoozed ones stay on the card, now due tomorrow. */}
      <SnoozeAll dueCount={dueCount} snoozeAll={snoozeAllDue} undo={undoSnoozeAll} />

      {shown.length > 0 && (
        <ul className="mt-5 grid grid-cols-2 gap-4">
          {shown.map((note) => (
            <li key={note.id}>
              <StickyNote
                note={note}
                today={today}
                onToggle={() => toggleDone(note)}
                onSnooze={(until) => snooze(note, until, today)}
                small
              />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
