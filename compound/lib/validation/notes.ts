import { z } from "zod";
import { NOTE_COLORS } from "@/lib/notes/colors";
import { SNOOZE_CHOICES } from "@/lib/dates/snooze";
import { NOTE_REPEATS } from "@/lib/notes/repeat";

import { MAX_NOTE_BODY, MAX_NOTE_TITLE } from "./limits";

export { MAX_NOTE_BODY, MAX_NOTE_TITLE };
/** Due dates can be in the past (already late), but not absurdly far ahead. */
const MAX_DUE_YEARS_AHEAD = 5;

/** A note from the quick-add box (title only) or the full form (title and text). */
export const saveNoteSchema = z
  .object({
  id: z.uuid().optional(), // present when editing
  title: z
    .string()
    .trim()
    .min(1, { error: "Write something first." })
    .max(MAX_NOTE_TITLE, { error: `Keep the title under ${MAX_NOTE_TITLE} characters.` }),
  body: z
    .string()
    .trim()
    .max(MAX_NOTE_BODY, { error: `Keep the note under ${MAX_NOTE_BODY.toLocaleString("en-US")} characters.` })
    .optional()
    .transform((body) => (body ? body : null)),
  color: z.enum(NOTE_COLORS).optional(), // new notes default to yellow
  // A date sets it, null clears it, and leaving it out keeps what's there.
  dueOn: z.iso
    .date({ error: "Choose a real date." })
    .refine((date) => Number(date.slice(0, 4)) <= new Date().getUTCFullYear() + MAX_DUE_YEARS_AHEAD, {
      error: `Choose a date within the next ${MAX_DUE_YEARS_AHEAD} years.`,
    })
    .nullable()
    .optional(),
  // A repeat sets it, null makes it a one-off, and leaving it out keeps what's there.
  repeat: z.enum(NOTE_REPEATS, { error: "Choose how often it repeats." }).nullable().optional(),
  })
  // The next copy's date is worked out from the due date (lib/notes/repeat.ts).
  .refine((note) => !note.repeat || typeof note.dueOn === "string", {
    error: "A repeating to-do needs a due date.",
    path: ["dueOn"],
  });

/** Snooze on a due to-do: tomorrow or a week from today. */
export const snoozeNoteSchema = z.object({
  id: z.uuid(),
  until: z.enum(SNOOZE_CHOICES),
});

/**
 * To-dos a "Snooze all" moved, each with the date it had, for Undo: at most 500
 * (the open-notes limit). Shared by the Notes page and the reminder's button.
 */
export const snoozedNotesSchema = z.array(z.object({ id: z.uuid(), dueOn: z.iso.date() })).max(500);

/** The Due view's Undo after "Snooze all to tomorrow". */
export const undoSnoozeAllSchema = z.object({ undo: snoozedNotesSchema.min(1) });

export const setNoteDoneSchema = z.object({ id: z.uuid(), done: z.boolean() });
export const setNotePinnedSchema = z.object({ id: z.uuid(), pinned: z.boolean() });
export const deleteNoteSchema = z.object({ id: z.uuid() });
