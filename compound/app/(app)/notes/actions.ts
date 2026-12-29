"use server";

import { refresh } from "next/cache";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { addDays, todayIn } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import { SNOOZE_DAYS } from "@/lib/dates/snooze";
import { nextDue, repeatDayFor } from "@/lib/notes/repeat";
import { snoozeDueNotes, unsnoozeNotes, type SnoozedNote } from "@/lib/notes/snooze-due";
import { snoozedMessage } from "@/lib/reminders/snooze";
import {
  deleteNoteSchema,
  saveNoteSchema,
  setNoteDoneSchema,
  setNotePinnedSchema,
  snoozeNoteSchema,
  undoSnoozeAllSchema,
} from "@/lib/validation/notes";

export type NoteActionResult = { errors: string[] };

const SOMETHING_WRONG = "Something went wrong. Please refresh and try again.";
const GONE = "That note no longer exists.";

/**
 * Open notes and to-dos one person can have: plenty, and it stops runaway
 * scripts. Done ones don't count, so the history a repeating to-do leaves
 * (a done note each time) never gets in the way of writing a new one.
 */
const MAX_OPEN_NOTES = 500;
/** A backstop on everything kept, done included: about 27 years of a daily to-do. */
const MAX_NOTES_KEPT = 10_000;

/** Adds a note, or edits one when `id` is given. */
export async function saveNote(input: unknown): Promise<NoteActionResult> {
  const user = await requireOnboardedUser();
  const parsed = saveNoteSchema.safeParse(input);
  if (!parsed.success) return { errors: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const { id, title, body, color, dueOn, repeat } = parsed.data;

  if (id) {
    // Clearing the due date ends a repeat (it needs one); a new due date moves a monthly one's day.
    const repeatChange =
      repeat !== undefined
        ? { repeat, repeat_day: repeatDayFor(repeat, dueOn ?? null) }
        : dueOn === null
          ? { repeat: null, repeat_day: null }
          : {};
    const updated = await db
      .updateTable("notes")
      .set({
        title,
        body,
        ...(color && { color }),
        ...(dueOn !== undefined && { due_on: dueOn }),
        ...repeatChange,
        updated_at: new Date(),
      })
      .where("id", "=", id)
      .where("user_id", "=", user.id)
      .executeTakeFirst();
    if (updated.numUpdatedRows === BigInt(0)) return { errors: [GONE] };
  } else {
    const counts = await db
      .selectFrom("notes")
      .select((eb) => [eb.fn.countAll<string>().filterWhere("done_at", "is", null).as("open"), eb.fn.countAll<string>().as("kept")])
      .where("user_id", "=", user.id)
      .executeTakeFirstOrThrow();
    if (Number(counts.open) >= MAX_OPEN_NOTES) {
      return { errors: [`You can have up to ${MAX_OPEN_NOTES} open notes. Tick off or delete some you no longer need.`] };
    }
    if (Number(counts.kept) >= MAX_NOTES_KEPT) {
      return { errors: [`You've kept ${MAX_NOTES_KEPT.toLocaleString("en-US")} notes. Delete some old done ones to add more.`] };
    }
    await db
      .insertInto("notes")
      .values({
        user_id: user.id,
        title,
        body,
        color,
        due_on: dueOn ?? null,
        repeat: repeat ?? null,
        repeat_day: repeatDayFor(repeat ?? null, dueOn ?? null),
      })
      .execute();
  }

  refresh();
  return { errors: [] };
}

/**
 * Ticks a note off, or opens it again. Ticking a repeating to-do off also adds
 * a fresh copy with the next due date (`nextDue`), which takes the repeat on;
 * opening the done one again removes that copy if it's still open, and takes
 * the repeat back, so a mis-tap doesn't leave two. The note's row is locked,
 * so a double tap can't add two copies.
 */
export async function setNoteDone(input: unknown): Promise<NoteActionResult> {
  const user = await requireOnboardedUser();
  const parsed = setNoteDoneSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };
  const { id, done } = parsed.data;

  const found = await db.transaction().execute(async (trx) => {
    const note = await trx
      .selectFrom("notes")
      .select(["id", "title", "body", "pinned", "color", "done_at", "due_on", "repeat", "repeat_day"])
      .where("id", "=", id)
      .where("user_id", "=", user.id)
      .forUpdate()
      .executeTakeFirst();
    if (!note) return false;
    if (done === (note.done_at !== null)) return true; // already so (a second tap)

    if (done) {
      const repeats = note.repeat !== null && note.due_on !== null;
      await trx
        .updateTable("notes")
        .set({ done_at: new Date(), ...(repeats && { repeat: null, repeat_day: null }) })
        .where("id", "=", id)
        .execute();
      if (repeats) {
        await trx
          .insertInto("notes")
          .values({
            user_id: user.id,
            title: note.title,
            body: note.body,
            pinned: note.pinned,
            color: note.color,
            due_on: nextDue({ repeat: note.repeat!, repeatDay: note.repeat_day, dueOn: note.due_on! }, todayIn(user.timezone)),
            repeat: note.repeat,
            repeat_day: note.repeat_day,
            repeated_from: id,
          })
          .execute();
      }
      return true;
    }

    // Opened again: the copy it made, if that's still open, goes, and hands the repeat back.
    const copy = await trx
      .deleteFrom("notes")
      .where("repeated_from", "=", id)
      .where("user_id", "=", user.id)
      .where("done_at", "is", null)
      .returning(["repeat", "repeat_day"])
      .executeTakeFirst();
    await trx
      .updateTable("notes")
      .set({ done_at: null, ...(copy?.repeat && { repeat: copy.repeat, repeat_day: copy.repeat_day }) })
      .where("id", "=", id)
      .execute();
    return true;
  });
  if (!found) return { errors: [GONE] };

  refresh();
  return { errors: [] };
}

/**
 * "Snooze": moves an open to-do's due date to tomorrow or a week from today
 * (the user's dates). Only the date: a repeating one keeps its day
 * (repeat_day), so its next copy still falls on it.
 */
export async function snoozeNote(input: unknown): Promise<NoteActionResult> {
  const user = await requireOnboardedUser();
  const parsed = snoozeNoteSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  const updated = await db
    .updateTable("notes")
    .set({ due_on: addDays(todayIn(user.timezone), SNOOZE_DAYS[parsed.data.until]), updated_at: new Date() })
    .where("id", "=", parsed.data.id)
    .where("user_id", "=", user.id)
    .where("done_at", "is", null)
    .where("due_on", "is not", null)
    .executeTakeFirst();
  if (updated.numUpdatedRows === BigInt(0)) return { errors: ["That to-do is done or no longer has a due date."] };

  refresh();
  return { errors: [] };
}

export type SnoozeAllResult = { snoozed: SnoozedNote[]; message: string };

/**
 * The Due view's "Snooze all to tomorrow": every open to-do due today or overdue
 * moves to tomorrow, as the reminder's button does (the same function). Returns
 * them with the dates they had, for Undo.
 */
export async function snoozeAllDue(): Promise<SnoozeAllResult> {
  const user = await requireOnboardedUser();
  const snoozed = await snoozeDueNotes(user.id, todayIn(user.timezone));
  refresh();
  return { snoozed, message: `${snoozedMessage(snoozed.length).title}.` };
}

/** Undo: each to-do back on its own date (only the user's own, still open and still due tomorrow). */
export async function undoSnoozeAll(input: unknown): Promise<NoteActionResult> {
  const user = await requireOnboardedUser();
  const parsed = undoSnoozeAllSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  const restored = await unsnoozeNotes(user.id, todayIn(user.timezone), parsed.data.undo);
  refresh();
  if (restored === 0) return { errors: ["Those to-dos were done or moved again, so there was nothing to put back."] };
  return { errors: [] };
}

/** Pins a note to the top, or unpins it. */
export async function setNotePinned(input: unknown): Promise<NoteActionResult> {
  const user = await requireOnboardedUser();
  const parsed = setNotePinnedSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  const updated = await db
    .updateTable("notes")
    .set({ pinned: parsed.data.pinned })
    .where("id", "=", parsed.data.id)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (updated.numUpdatedRows === BigInt(0)) return { errors: [GONE] };

  refresh();
  return { errors: [] };
}

export async function deleteNote(input: unknown): Promise<NoteActionResult> {
  const user = await requireOnboardedUser();
  const parsed = deleteNoteSchema.safeParse(input);
  if (!parsed.success) return { errors: [SOMETHING_WRONG] };

  await db.deleteFrom("notes").where("id", "=", parsed.data.id).where("user_id", "=", user.id).execute();

  refresh();
  return { errors: [] };
}
