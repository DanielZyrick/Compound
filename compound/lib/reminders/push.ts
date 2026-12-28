import "server-only";
import { sendNotification, WebPushError } from "web-push";
import type { MarkDone, ReminderMessage } from "./due";
import type { SnoozeAction } from "./snooze";

// Sending a notification to one device, through its browser's push service.
// web-push signs each request with the app's VAPID key (so the push service
// knows it's from Compound) and encrypts the message for that device only.

/** The VAPID keys from env, or null when reminders can't be offered (Settings says so). */
export function pushKeys(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

/** Demo mode (end-to-end tests): nothing is sent; every device counts as reached. */
export function isPushDemo(): boolean {
  return process.env.PUSH_DEMO_MODE === "1";
}

export type Device = { endpoint: string; p256dh: string; auth: string };

/** What the service worker (public/sw.js) shows, the page a tap opens, and an optional "Mark done" or "Snooze to tomorrow" button. */
export type PushMessage = ReminderMessage & { url: string; markDone?: MarkDone; snooze?: SnoozeAction };

/**
 * sent: the push service took it. gone: the device turned notifications off or
 * the subscription expired, so it should be forgotten. failed: anything else
 * (the push service is down, a network error); try again next time.
 */
export type PushResult = "sent" | "gone" | "failed";

export async function sendToDevice(device: Device, message: PushMessage): Promise<PushResult> {
  if (isPushDemo()) return "sent";
  const keys = pushKeys();
  if (!keys) return "failed";
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        vapidDetails: keys,
        // A reminder about today is useless tomorrow: the push service drops it after 4 hours.
        TTL: 4 * 60 * 60,
        timeout: 10_000,
      },
    );
    return "sent";
  } catch (error) {
    // 404 or 410: the push service no longer knows this device.
    const gone = error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410);
    return gone ? "gone" : "failed";
  }
}
