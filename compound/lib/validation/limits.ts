// Plain limits that forms show in the browser (maxLength, "12 / 120"). They
// live apart from the Zod schemas that use them, because importing anything
// from a schema file pulls Zod (about 33 KiB) into the page's JavaScript.
// Keep this file free of imports.

export const CONTACT_LIMITS = {
  name: 80,
  company: 80,
  role: 80,
  whereMet: 120,
  email: 254,
  phone: 40,
  linkedin: 200,
  notes: 2000,
} as const;

export const MAX_TOUCHPOINT_NOTE = 280;

export const MAX_NOTE_TITLE = 120;
export const MAX_NOTE_BODY = 5000;

export const PROFILE_LIMITS = { role: 120, improve: 300, skills: 300, interests: 300 } as const;

export const MAX_RESUME_BYTES = 4 * 1024 * 1024; // Vercel caps a request body at 4.5 MB

/** What to type to delete the account (Settings → Your data). */
export const DELETE_CONFIRMATION = "delete";

/** A habit's note for the day (habit_checkins.note). */
export const MAX_HABIT_NOTE = 140;

/** Pausing reminders: how far ahead they can start again, and the day the form suggests. */
export const MAX_PAUSE_DAYS = 90;
export const DEFAULT_PAUSE_DAYS = 7;
