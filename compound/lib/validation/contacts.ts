import { z } from "zod";
import { SNOOZE_CHOICES } from "@/lib/dates/snooze";
import { NEXT_FOLLOW_UPS } from "@/lib/contacts/follow-up";

import { CONTACT_LIMITS, MAX_TOUCHPOINT_NOTE } from "./limits";

export { CONTACT_LIMITS, MAX_TOUCHPOINT_NOTE };

/** Optional text: trimmed, with an empty answer saved as null. */
function optional(max: number, what: string) {
  return z
    .string()
    .trim()
    .max(max, { error: `Keep ${what} under ${max} characters.` })
    .optional()
    .transform((text) => (text ? text : null));
}

const name = z
  .string()
  .trim()
  .min(1, { error: "Every contact needs a name." })
  .max(CONTACT_LIMITS.name, { error: `Keep the name under ${CONTACT_LIMITS.name} characters.` });

/** The quick-add row: a name and, optionally, a company. */
export const quickAddContactSchema = z.object({ name, company: optional(CONTACT_LIMITS.company, "the company") });

/** The full contact form. */
export const saveContactSchema = z.object({
  id: z.uuid(),
  name,
  company: optional(CONTACT_LIMITS.company, "the company"),
  role: optional(CONTACT_LIMITS.role, "the role"),
  whereMet: optional(CONTACT_LIMITS.whereMet, "where you met"),
  email: z
    .union([z.literal(""), z.email({ error: "That email address doesn't look right." }).max(CONTACT_LIMITS.email)])
    .optional()
    .transform((email) => (email ? email : null)),
  phone: z
    .string()
    .trim()
    .max(CONTACT_LIMITS.phone, { error: `Keep the phone number under ${CONTACT_LIMITS.phone} characters.` })
    .regex(/^[0-9+()\-.\s]*$/, { error: "Use only digits, spaces and + ( ) - in the phone number." })
    .optional()
    .transform((phone) => (phone ? phone : null)),
  linkedin: z
    .string()
    .trim()
    .max(CONTACT_LIMITS.linkedin, { error: `Keep the link under ${CONTACT_LIMITS.linkedin} characters.` })
    .refine((link) => link === "" || /^https:\/\/[^\s]+\.[^\s]+/.test(link), {
      error: "Paste the full link, starting with https://",
    })
    .optional()
    .transform((link) => (link ? link : null)),
  notes: optional(CONTACT_LIMITS.notes, "the notes"),
  followUpOn: z
    .union([z.literal(""), z.iso.date({ error: "Choose a follow-up date." })])
    .optional()
    .transform((date) => (date ? date : null)),
  goalId: z
    .union([z.literal(""), z.uuid()])
    .optional()
    .transform((id) => (id ? id : null)),
});

export const deleteContactSchema = z.object({ id: z.uuid() });

export type SaveContactInput = z.input<typeof saveContactSchema>;


/** Logging that you were in touch, and when to follow up next. */
export const logTouchpointSchema = z.object({
  contactId: z.uuid(),
  happenedOn: z.iso.date({ error: "Choose when you were in touch." }),
  note: optional(MAX_TOUCHPOINT_NOTE, "the note"),
  next: z.union([z.enum(NEXT_FOLLOW_UPS), z.iso.date()], { error: "Choose when to follow up next." }),
});

export const deleteTouchpointSchema = z.object({ id: z.uuid() });
/** Snooze on Today's follow-ups card: tomorrow or a week from today. */
export const snoozeFollowUpSchema = z.object({ contactId: z.uuid(), until: z.enum(SNOOZE_CHOICES) });
/**
 * Undo after Today's "Snooze all to tomorrow": each contact it moved and the
 * follow-up date it had, at most 1,000 (the contacts limit).
 */
export const undoSnoozeFollowUpsSchema = z.object({
  undo: z
    .array(z.object({ id: z.uuid(), followUpOn: z.iso.date() }))
    .min(1)
    .max(1000),
});
