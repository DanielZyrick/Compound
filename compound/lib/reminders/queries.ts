import "server-only";
import { db } from "@/lib/db";
import { sendToDevice, type PushMessage } from "./push";

// Devices that turned notifications on (push_subscriptions), and sending to all
// of a user's devices.

/** At most this many devices per user; the oldest is dropped past it. */
export const MAX_DEVICES = 10;

/** The hour reminders start at when the first device turns them on: 8 PM. */
export const DEFAULT_REMINDER_HOUR = 20;

/**
 * Saves a device. The same browser signing in to another account moves to that
 * account (one endpoint, one owner). Turning on the first device also turns
 * reminders on, at 8 PM unless an hour is already set.
 */
export async function saveDevice(userId: string, device: { endpoint: string; p256dh: string; auth: string }) {
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto("push_subscriptions")
      .values({ user_id: userId, ...device })
      .onConflict((oc) =>
        oc.column("endpoint").doUpdateSet({ user_id: userId, p256dh: device.p256dh, auth: device.auth }),
      )
      .execute();
    const keep = trx
      .selectFrom("push_subscriptions")
      .select("id")
      .where("user_id", "=", userId)
      .orderBy("created_at", "desc")
      .limit(MAX_DEVICES);
    await trx.deleteFrom("push_subscriptions").where("user_id", "=", userId).where("id", "not in", keep).execute();
    await trx
      .updateTable("users")
      .set({ reminder_hour: DEFAULT_REMINDER_HOUR })
      .where("id", "=", userId)
      .where("reminder_hour", "is", null)
      .execute();
  });
}

/** Forgets a device (only the user's own). */
export async function removeDevice(userId: string, endpoint: string) {
  await db.deleteFrom("push_subscriptions").where("user_id", "=", userId).where("endpoint", "=", endpoint).execute();
}

/** The push addresses of the user's devices, so Settings can tell whether this browser is one. */
export async function listDeviceEndpoints(userId: string): Promise<string[]> {
  const rows = await db
    .selectFrom("push_subscriptions")
    .select("endpoint")
    .where("user_id", "=", userId)
    .orderBy("created_at")
    .execute();
  return rows.map((r) => r.endpoint);
}

/**
 * Sends a message to every device the user turned on, and forgets devices the
 * push service says are gone. Returns how many were reached.
 */
export async function sendToUser(userId: string, message: PushMessage): Promise<{ sent: number; devices: number }> {
  const devices = await db
    .selectFrom("push_subscriptions")
    .select(["id", "endpoint", "p256dh", "auth"])
    .where("user_id", "=", userId)
    .execute();
  const results = await Promise.all(devices.map((device) => sendToDevice(device, message)));
  const gone = devices.filter((_, i) => results[i] === "gone").map((d) => d.id);
  if (gone.length) await db.deleteFrom("push_subscriptions").where("id", "in", gone).execute();
  return { sent: results.filter((r) => r === "sent").length, devices: devices.length };
}

/** The job name the hourly reminder check is saved under in scheduler_checks. */
const HOURLY_CHECK = "reminders";

/** Notes that the hourly check came now (the backup's calls don't count: see the send route). */
export async function recordHourlyCheck(): Promise<void> {
  await db
    .insertInto("scheduler_checks")
    .values({ job: HOURLY_CHECK, checked_at: new Date() })
    .onConflict((oc) => oc.column("job").doUpdateSet({ checked_at: new Date() }))
    .execute();
}

/** When the hourly check last came, or null if it never has. */
export async function lastHourlyCheck(): Promise<Date | null> {
  const row = await db.selectFrom("scheduler_checks").select("checked_at").where("job", "=", HOURLY_CHECK).executeTakeFirst();
  return row?.checked_at ?? null;
}
