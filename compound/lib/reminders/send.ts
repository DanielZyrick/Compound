import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { getDueFollowUps } from "@/lib/contacts/queries";
import { getTodayHabits } from "@/lib/habits/queries";
import { getDueNotes } from "@/lib/notes/queries";
import { reminderDue, reminderMessage } from "./due";
import { isPushDemo } from "./push";
import { sendToUser } from "./queries";

// The hourly check (app/api/reminders/send): everyone whose reminder hour has
// come, who hasn't had today's reminder, gets one if habits, follow-ups or
// to-dos are left for today.

export type SendSummary = {
  /** Users with reminders on and at least one device. */
  checked: number;
  /** Of those, how many were due this hour (and not reminded yet today). */
  due: number;
  /** Notifications that reached a device. */
  sent: number;
  /** In demo mode only (the e2e tests): who would have got what. */
  messages?: { userId: string; title: string; body: string }[];
};

/**
 * onlyUserId: limits the check to one account. Only the route in demo mode passes it, so
 * the e2e tests, running side by side, each check their own test user and no one else.
 */
export async function sendDueReminders(now: Date, { onlyUserId }: { onlyUserId?: string } = {}): Promise<SendSummary> {
  // Only users who could get one: reminders on, a device, a real (non-demo) account that finished onboarding.
  const users = await db
    .selectFrom("users")
    .select(["id", "timezone", "reminder_hour", "reminded_on"])
    .$if(onlyUserId !== undefined, (qb) => qb.where("id", "=", onlyUserId!))
    .where("reminder_hour", "is not", null)
    .where("is_demo", "=", false)
    .where("onboarded_at", "is not", null)
    .where((eb) => eb.exists(eb.selectFrom("push_subscriptions").select("id").whereRef("push_subscriptions.user_id", "=", "users.id")))
    .execute();

  const summary: SendSummary = { checked: users.length, due: 0, sent: 0, ...(isPushDemo() ? { messages: [] } : {}) };

  for (const user of users) {
    const today = reminderDue(
      { timezone: user.timezone, reminderHour: user.reminder_hour, remindedOn: user.reminded_on },
      now,
    );
    if (!today) continue;

    // Claim today's reminder first, so two checks running at once can't both send it.
    const claimed = await db
      .updateTable("users")
      .set({ reminded_on: today })
      .where("id", "=", user.id)
      .where(sql<boolean>`reminded_on is distinct from ${today}::date`)
      .returning("id")
      .executeTakeFirst();
    if (!claimed) continue;
    summary.due++;

    const [{ habits }, followUps, dueNotes] = await Promise.all([
      getTodayHabits(user.id, today),
      getDueFollowUps(user.id, today),
      getDueNotes(user.id, today),
    ]);
    const message = reminderMessage({
      habits,
      followUps: { names: followUps.contacts.map((c) => c.name), total: followUps.total },
      dueNotes,
    });
    if (!message) continue; // everything's done: nothing to say

    const { sent } = await sendToUser(user.id, { ...message, url: "/today" });
    summary.sent += sent;
    summary.messages?.push({ userId: user.id, ...message });
  }
  return summary;
}
