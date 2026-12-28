import { z } from "zod";

// What the browser sends when a device turns on notifications (PushSubscription.toJSON()),
// and the reminder hour from Settings.

/**
 * The push services browsers use: Chrome (Google), Firefox (Mozilla), Safari (Apple)
 * and Edge on Windows (Microsoft). The server sends each reminder to the device's
 * endpoint, so only these hosts are accepted: any other address would let someone
 * make the server send requests wherever they like.
 */
export function isPushServiceUrl(endpoint: string): boolean {
  return pushServiceOf(endpoint) !== null;
}

export type PushService = "Google" | "Mozilla" | "Apple" | "Microsoft";

/** Who runs the push service behind an endpoint (named in the data export), or null if it isn't one of these. */
export function pushServiceOf(endpoint: string): PushService | null {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return null;
  const host = url.hostname;
  if (host === "fcm.googleapis.com") return "Google";
  if (host === "updates.push.services.mozilla.com") return "Mozilla";
  if (host === "web.push.apple.com") return "Apple";
  if (host.endsWith(".notify.windows.com")) return "Microsoft";
  return null;
}

// Keys are base64url: p256dh is a 65-byte public key (87 characters), auth 16 bytes (22).
const base64url = (max: number) => z.string().max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/);

const SUBSCRIPTION_ERROR = "This browser sent a notification address Compound can't use.";

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(2000).refine(isPushServiceUrl, { error: SUBSCRIPTION_ERROR }),
  keys: z.object({ p256dh: base64url(200), auth: base64url(100) }, { error: SUBSCRIPTION_ERROR }),
});

/** The hour (0-23, the user's timezone) to remind them, or null for off. */
export const reminderHourSchema = z.object({
  hour: z.union([z.null(), z.int().min(0).max(23)], { error: "Choose a time." }),
});

/** "Pause reminders": the day they start again (checked against today by `pauseRefusal`, lib/reminders/due.ts). */
export const pauseRemindersSchema = z.object({
  resumeOn: z.iso.date({ error: "Choose the day reminders start again." }),
});

/**
 * The notification's "Mark done" button (public/sw.js): which habit, and the day the
 * reminder was for, so a tap after midnight can't tick the wrong day. `done: false` is
 * the Undo button on the notification that follows: it unticks the same habit.
 */
export const markDoneSchema = z.object({
  habitId: z.uuid(),
  date: z.iso.date(),
  done: z.boolean().default(true),
});

/**
 * The notification's "Snooze to tomorrow" button (public/sw.js): the day the reminder
 * was for. `undo` is the Undo button on the notification that follows: each to-do the
 * snooze moved and the date it had, at most 500 (the open-notes limit).
 */
export const snoozeRemindersSchema = z.object({
  date: z.iso.date(),
  undo: z
    .array(z.object({ id: z.uuid(), dueOn: z.iso.date() }))
    .max(500)
    .optional(),
});
