import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { dueBadge, NOTE_FILTERS, noteFilterFrom, notesHref, type NoteFilter } from "@/lib/notes/filter";
import { countDueNotes, getNotes } from "@/lib/notes/queries";
import { cn } from "@/lib/utils";
import { NotesManager } from "./notes-manager";
import { QuickAddNote } from "./quick-add";
import { SnoozeAll } from "@/components/snooze-all";
import { snoozeAllDue, undoSnoozeAll } from "./actions";

export const metadata: Metadata = { title: "Notes" };

const EMPTY: Record<NoteFilter, string> = {
  open: "No notes yet. Write one above.",
  due: "Nothing due. You're all caught up.",
  done: "Nothing ticked off yet.",
  all: "No notes yet. Write one above.",
};

export default function NotesPage({ searchParams }: PageProps<"/notes">) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
      <p className="mt-1 text-muted-foreground">Quick notes and to-dos. Pin what matters; tick off what&apos;s done.</p>

      <div className="mt-6 max-w-xl">
        <QuickAddNote focusFromUrl />
      </div>

      <Suspense fallback={<div aria-hidden className="mt-6 h-64 animate-pulse rounded-2xl bg-muted" />}>
        <NotesList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NotesList({ searchParams }: Pick<PageProps<"/notes">, "searchParams">) {
  const user = await requireOnboardedUser();
  const filter = noteFilterFrom((await searchParams).filter);
  const today = todayIn(user.timezone);
  const [notes, dueCount] = await Promise.all([getNotes(user, filter), countDueNotes(user.id, today)]);
  const badge = dueBadge(dueCount);

  return (
    <>
      <nav aria-label="Show" className="mt-6 flex gap-1">
        {NOTE_FILTERS.map((f) => (
          <Link
            key={f.value}
            href={notesHref(f.value)}
            aria-current={f.value === filter ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1 text-sm",
              f.value === filter ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {f.label}
            {f.value === "due" && badge && " "}
            {f.value === "due" && badge && (
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs font-medium",
                  f.value === filter ? "bg-primary-foreground/20" : "bg-chart-3/20 text-foreground",
                )}
              >
                {badge}
              </span>
            )}
          </Link>
        ))}
      </nav>

      {/* Outside the board, so its Undo stays once the list is empty. */}
      {filter === "due" && <SnoozeAll dueCount={dueCount} snoozeAll={snoozeAllDue} undo={undoSnoozeAll} />}

      <div className="mt-4">
        {notes.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
            {EMPTY[filter]}
          </p>
        ) : (
          <NotesManager key={filter} notes={notes} today={today} />
        )}
      </div>
    </>
  );
}
