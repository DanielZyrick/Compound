import "server-only";
import { todayIn } from "@/lib/dates/calendar";
import { sql } from "kysely";
import { db } from "@/lib/db";
import type { CalendarDate } from "@/lib/db/types";
import type { NoteColor } from "./colors";
import type { NoteFilter } from "./filter";
import type { NoteRepeat } from "./repeat";

export type Note = {
  id: string;
  title: string;
  body: string | null;
  pinned: boolean;
  done: boolean;
  color: NoteColor;
  dueOn: CalendarDate | null;
  /** How often it comes back once ticked off; null for a one-off (and for a done copy, which handed it on). */
  repeat: NoteRepeat | null;
};

function notes(userId: string) {
  return db
    .selectFrom("notes")
    .select(["id", "title", "body", "pinned", "color", "done_at", "due_on", "repeat"])
    .where("user_id", "=", userId);
}

function toNote(row: {
  id: string;
  title: string;
  body: string | null;
  pinned: boolean;
  color: NoteColor;
  done_at: Date | null;
  due_on: CalendarDate | null;
  repeat: NoteRepeat | null;
}): Note {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    pinned: row.pinned,
    color: row.color,
    done: row.done_at !== null,
    dueOn: row.due_on,
    repeat: row.repeat,
  };
}

/**
 * The Notes page: open notes first; pinned at the top, then by due date (soonest first), then newest.
 * Due is the open ones due today or overdue, the longest overdue first (as the reminder lists them).
 */
export async function getNotes(user: { id: string; timezone: string }, filter: NoteFilter): Promise<Note[]> {
  if (filter === "due") {
    const rows = await notes(user.id)
      .where("done_at", "is", null)
      .where("due_on", "<=", todayIn(user.timezone))
      .orderBy("due_on")
      .orderBy("pinned", "desc")
      .orderBy("updated_at", "desc")
      .execute();
    return rows.map(toNote);
  }
  let query = notes(user.id);
  if (filter === "open") query = query.where("done_at", "is", null);
  if (filter === "done") query = query.where("done_at", "is not", null);
  const rows = await query
    .orderBy((eb) => eb("done_at", "is not", null)) // open (false) before done (true)
    .orderBy("pinned", "desc")
    .orderBy(sql`due_on asc nulls last`)
    .orderBy("updated_at", "desc")
    .execute();
  return rows.map(toNote);
}

/**
 * The Today card: up to `limit` open notes (overdue and due today first, then
 * pinned, then newest), plus the ones ticked off today, so a tick stays
 * visible for the rest of the day. `dueCount` is how many open notes are
 * overdue or due today.
 */
export async function getTodayNotes(user: { id: string; timezone: string }, today: CalendarDate, limit = 4) {
  const [open, recentlyDone, counts] = await Promise.all([
    notes(user.id)
      .where("done_at", "is", null)
      .orderBy(sql`(due_on is not null and due_on <= ${today}) desc`)
      .orderBy(sql`case when due_on <= ${today} then due_on end asc`)
      .orderBy("pinned", "desc")
      .orderBy("updated_at", "desc")
      .limit(limit)
      .execute(),
    notes(user.id).where("done_at", "is not", null).orderBy("done_at", "desc").limit(limit).execute(),
    db
      .selectFrom("notes")
      .select((eb) => [
        eb.fn.countAll<string>().as("open"),
        eb.fn.countAll<string>().filterWhere("due_on", "<=", today).as("due"),
      ])
      .where("user_id", "=", user.id)
      .where("done_at", "is", null)
      .executeTakeFirstOrThrow(),
  ]);
  const doneToday = recentlyDone.filter((n) => n.done_at && todayIn(user.timezone, n.done_at) === today);
  return {
    notes: [...open, ...doneToday].slice(0, limit).map(toNote),
    openCount: Number(counts.open),
    dueCount: Number(counts.due),
  };
}

/** Open notes due today or overdue, for a reminder: up to `limit` titles (oldest due first) and how many in all. */
export async function getDueNotes(userId: string, today: CalendarDate, limit = 3) {
  const due = db
    .selectFrom("notes")
    .where("user_id", "=", userId)
    .where("done_at", "is", null)
    .where("due_on", "<=", today);
  const [rows, { count }] = await Promise.all([
    due.select("title").orderBy("due_on").orderBy("updated_at", "desc").limit(limit).execute(),
    due.select((eb) => eb.fn.countAll<string>().as("count")).executeTakeFirstOrThrow(),
  ]);
  return { names: rows.map((r) => r.title), total: Number(count) };
}

/** How many open notes are overdue or due today: the number on the Notes page's Due pill. */
export async function countDueNotes(userId: string, today: CalendarDate): Promise<number> {
  const { count } = await db
    .selectFrom("notes")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("user_id", "=", userId)
    .where("done_at", "is", null)
    .where("due_on", "<=", today)
    .executeTakeFirstOrThrow();
  return Number(count);
}

/** Whether any open note is overdue or due today: the sidebar's attention dot on Notes. */
export async function notesNeedAttention(userId: string, today: CalendarDate): Promise<boolean> {
  const row = await db
    .selectFrom("notes")
    .select("id")
    .where("user_id", "=", userId)
    .where("done_at", "is", null)
    .where("due_on", "<=", today)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
