"use server";

import { refresh } from "next/cache";
import { signOut } from "@/auth";
import { deleteAccount } from "@/lib/account/queries";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { disconnect } from "@/lib/calendar/google";
import { todayIn } from "@/lib/dates/calendar";
import { db } from "@/lib/db";
import { pauseRefusal, testReminder } from "@/lib/reminders/due";
import { isPushDemo, pushKeys } from "@/lib/reminders/push";
import { removeDevice, saveDevice, sendToUser } from "@/lib/reminders/queries";
import { todaysReminder } from "@/lib/reminders/send";
import { pauseRemindersSchema, pushSubscriptionSchema, reminderHourSchema } from "@/lib/validation/reminders";
import {
  currencySettingSchema,
  deleteAccountSchema,
  displayNameSchema,
  timezoneSettingSchema,
} from "@/lib/validation/settings";

export type SettingsResult = { errors: string[] };

function messages(issues: { message: string }[]) {
  return [...new Set(issues.map((i) => i.message))];
}

/** Changes the name shown in the app. GitHub sign-in keeps it (only the avatar refreshes). */
export async function updateDisplayName(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  const parsed = displayNameSchema.safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  await db.updateTable("users").set({ name: parsed.data.name }).where("id", "=", user.id).execute();
  refresh();
  return { errors: [] };
}

/**
 * Changes the user's timezone, which decides when their day starts. Saved
 * check-ins keep their dates; only "today" moves.
 */
export async function updateTimezone(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  const parsed = timezoneSettingSchema.safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  await db.updateTable("users").set({ timezone: parsed.data.timezone }).where("id", "=", user.id).execute();
  refresh();
  return { errors: [] };
}

/**
 * Changes the currency amounts are shown in. Amounts aren't converted: it's
 * the currency the user records in, chosen once.
 */
export async function updateCurrency(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  const parsed = currencySettingSchema.safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  await db.updateTable("users").set({ currency: parsed.data.currency }).where("id", "=", user.id).execute();
  refresh();
  return { errors: [] };
}

/** Disconnects Google Calendar: revokes access at Google and deletes the stored tokens. */
export async function disconnectCalendar(): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  await disconnect(user);
  refresh();
  return { errors: [] };
}

const DEMO_REMINDERS = "Reminders aren't available in the demo.";
const NOT_SET_UP = "Reminders aren't set up on this server yet.";

/**
 * Turns notifications on for this device: saves the browser's push subscription
 * (only a real browser push service is accepted, lib/validation/reminders.ts).
 * The first device also turns reminders on, at 8 PM.
 */
export async function turnOnDevice(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  if (user.is_demo) return { errors: [DEMO_REMINDERS] };
  if (!pushKeys() && !isPushDemo()) return { errors: [NOT_SET_UP] };
  const parsed = pushSubscriptionSchema.safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  const { endpoint, keys } = parsed.data;
  await saveDevice(user.id, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
  refresh();
  return { errors: [] };
}

/** Turns notifications off for this device (the browser has already unsubscribed). */
export async function turnOffDevice(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  const parsed = pushSubscriptionSchema.pick({ endpoint: true }).safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  await removeDevice(user.id, parsed.data.endpoint);
  refresh();
  return { errors: [] };
}

/** The hour to remind the user (their timezone), or null for off on every device. */
export async function setReminderHour(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  if (user.is_demo) return { errors: [DEMO_REMINDERS] };
  const parsed = reminderHourSchema.safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  await db.updateTable("users").set({ reminder_hour: parsed.data.hour }).where("id", "=", user.id).execute();
  refresh();
  return { errors: [] };
}

/**
 * "Pause reminders": none until `resumeOn` (the user's date), then they start
 * again on their own. Tomorrow at the earliest, 90 days ahead at the latest.
 */
export async function pauseReminders(input: unknown): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  if (user.is_demo) return { errors: [DEMO_REMINDERS] };
  const parsed = pauseRemindersSchema.safeParse(input);
  if (!parsed.success) return { errors: messages(parsed.error.issues) };
  const refusal = pauseRefusal(parsed.data.resumeOn, todayIn(user.timezone));
  if (refusal) return { errors: [refusal] };

  await db.updateTable("users").set({ reminders_resume_on: parsed.data.resumeOn }).where("id", "=", user.id).execute();
  refresh();
  return { errors: [] };
}

/** "Resume now": ends a pause, so today's reminder comes at the hour if it hasn't been sent. */
export async function resumeReminders(): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  if (user.is_demo) return { errors: [DEMO_REMINDERS] };

  await db.updateTable("users").set({ reminders_resume_on: null }).where("id", "=", user.id).execute();
  refresh();
  return { errors: [] };
}

/**
 * "Send a test": today's reminder, the one the preview shows (or a fixed test
 * when nothing's left), to every device the user turned on, right now. It isn't
 * the day's reminder: reminded_on stays, so the real one still comes at the hour.
 */
export async function sendTestReminder(): Promise<SettingsResult & { sent?: number; notice?: string }> {
  const user = await requireOnboardedUser();
  if (user.is_demo) return { errors: [DEMO_REMINDERS] };
  const { message, notice } = testReminder(await todaysReminder(user, todayIn(user.timezone)));
  const { sent, devices } = await sendToUser(user.id, message);
  if (devices === 0) return { errors: ["Turn on notifications on a device first."] };
  if (sent === 0) return { errors: ["The test didn't go through. Turn notifications off and on again on this device."] };
  return { errors: [], sent, notice };
}

/**
 * "Delete my account": after the user types "delete", revokes Google Calendar
 * access, deletes the account and everything in it, and signs them out to
 * /login, which says it's done. Demo accounts leave from the demo banner instead.
 */
export async function deleteMyAccount(_previous: SettingsResult, formData: FormData): Promise<SettingsResult> {
  const user = await requireOnboardedUser();
  if (user.is_demo) return { errors: ["This is a demo account. Use “Sign in to start your own” to leave it."] };
  const parsed = deleteAccountSchema.safeParse({ confirm: formData.get("confirm") ?? "" });
  if (!parsed.success) return { errors: messages(parsed.error.issues) };

  await deleteAccount(user);
  await signOut({ redirectTo: "/login?deleted=1" });
  return { errors: [] };
}
