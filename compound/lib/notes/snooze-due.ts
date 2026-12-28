import "server-only";
import { addDays } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import type { CalendarDate } from "@/lib/db/types";

// The reminder's "Snooze to tomorrow" button (/api/reminders/snooze): every open
// to-do due today or overdue moves to tomorrow, like the Snooze menu's Tomorrow
// (repeat_day stays, so a repeating one still comes back on its day). Undo puts
// each back on its own date.

export type SnoozedNote = { id: string; dueOn: CalendarDate };

/** Moves the user's due to-dos to tomorrow and returns them with the dates they had. */
export async function snoozeDueNotes(userId: string, today: CalendarDate): Promise<SnoozedNote[]> {
  return db.transaction().execute(async (trx) => {
    // Locked, so the dates returned are the ones the update replaced.
    const due = await trx
      .selectFrom("notes")
      .select(["id", "due_on"])
      .where("user_id", "=", userId)
      .where("done_at", "is", null)
      .where("due_on", "<=", today)
      .forUpdate()
      .execute();
    if (due.length === 0) return [];
    await trx
      .updateTable("notes")
      .set({ due_on: addDays(today, 1), updated_at: new Date() })
      .where("id", "in", due.map((n) => n.id))
      .execute();
    return due.map((n) => ({ id: n.id, dueOn: n.due_on! }));
  });
}

/**
 * Undo: each to-do back on the date it had, but only the user's own, still open
 * and still due tomorrow (one moved again since is left alone), and only to a
 * date on or before today (a snooze only ever moved those). Returns how many.
 */
export async function unsnoozeNotes(userId: string, today: CalendarDate, notes: SnoozedNote[]): Promise<number> {
  const byDate = new Map<CalendarDate, string[]>();
  for (const note of notes) {
    if (note.dueOn > today) continue;
    byDate.set(note.dueOn, [...(byDate.get(note.dueOn) ?? []), note.id]);
  }
  if (byDate.size === 0) return 0;
  const tomorrow = addDays(today, 1);
  return db.transaction().execute(async (trx) => {
    let restored = 0;
    // One update per date (a handful: today and the days overdue), not one per note.
    for (const [dueOn, ids] of byDate) {
      const result = await trx
        .updateTable("notes")
        .set({ due_on: dueOn, updated_at: new Date() })
        .where("user_id", "=", userId)
        .where("id", "in", ids)
        .where("done_at", "is", null)
        .where("due_on", "=", tomorrow)
        .executeTakeFirst();
      restored += Number(result.numUpdatedRows);
    }
    return restored;
  });
}
