import "server-only";
import { addDays } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import type { CalendarDate } from "@/lib/db/types";

// Today's "Snooze all to tomorrow" on the Follow up card: every follow-up due today
// or earlier moves to tomorrow, like the Snooze menu's Tomorrow. Undo puts each
// back on its own date. The to-dos' version is lib/notes/snooze-due.ts.

export type SnoozedFollowUp = { id: string; followUpOn: CalendarDate };

/** Moves the user's due follow-ups to tomorrow and returns them with the dates they had. */
export async function snoozeDueFollowUps(userId: string, today: CalendarDate): Promise<SnoozedFollowUp[]> {
  return db.transaction().execute(async (trx) => {
    // Locked, so the dates returned are the ones the update replaced.
    const due = await trx
      .selectFrom("contacts")
      .select(["id", "follow_up_on"])
      .where("user_id", "=", userId)
      .where("follow_up_on", "<=", today)
      .forUpdate()
      .execute();
    if (due.length === 0) return [];
    await trx
      .updateTable("contacts")
      .set({ follow_up_on: addDays(today, 1), updated_at: new Date() })
      .where("id", "in", due.map((c) => c.id))
      .execute();
    return due.map((c) => ({ id: c.id, followUpOn: c.follow_up_on! }));
  });
}

/**
 * Undo: each follow-up back on the date it had, but only the user's own and still
 * due tomorrow (one logged or moved since is left alone), and only to a date on or
 * before today (a snooze only ever moved those). Returns how many.
 */
export async function unsnoozeFollowUps(
  userId: string,
  today: CalendarDate,
  contacts: SnoozedFollowUp[],
): Promise<number> {
  const byDate = new Map<CalendarDate, string[]>();
  for (const contact of contacts) {
    if (contact.followUpOn > today) continue;
    byDate.set(contact.followUpOn, [...(byDate.get(contact.followUpOn) ?? []), contact.id]);
  }
  if (byDate.size === 0) return 0;
  const tomorrow = addDays(today, 1);
  return db.transaction().execute(async (trx) => {
    let restored = 0;
    // One update per date (a handful), not one per contact.
    for (const [followUpOn, ids] of byDate) {
      const result = await trx
        .updateTable("contacts")
        .set({ follow_up_on: followUpOn, updated_at: new Date() })
        .where("user_id", "=", userId)
        .where("id", "in", ids)
        .where("follow_up_on", "=", tomorrow)
        .executeTakeFirst();
      restored += Number(result.numUpdatedRows);
    }
    return restored;
  });
}
