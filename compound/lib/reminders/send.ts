import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { getDueFollowUps } from "@/lib/contacts/queries";
import { getTodayHabits } from "@/lib/habits/queries";
import { getDueNotes } from "@/lib/notes/queries";
import { getMonthReview, getWeekReview, getYearReview } from "@/lib/review/queries";
import type { CalendarDate } from "@/lib/db/types";
import { monthCardFor } from "@/lib/review/month";
import { yearCardFor } from "@/lib/review/year";
import { isWeekDay, markDoneFor, monthMessage, reminderDue, reminderMessage, reminderUrl, weekMessage, yearMessage, type ReminderMessage } from "./due";
import { isPushDemo, type PushMessage } from "./push";
import { sendToUser } from "./queries";
import { snoozeFor } from "./snooze";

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
  messages?: ({ userId: string } & PushMessage)[];
};

/**
 * onlyUserId: limits the check to one account. Only the route in demo mode passes it, so
 * the e2e tests, running side by side, each check their own test user and no one else.
 */
export async function sendDueReminders(now: Date, { onlyUserId }: { onlyUserId?: string } = {}): Promise<SendSummary> {
  // Only users who could get one: reminders on, a device, a real (non-demo) account that finished onboarding.
  const users = await db
    .selectFrom("users")
    .select(["id", "timezone", "reminder_hour", "reminded_on", "reminders_resume_on", "created_at"])
    .$if(onlyUserId !== undefined, (qb) => qb.where("id", "=", onlyUserId!))
    .where("reminder_hour", "is not", null)
    .where("is_demo", "=", false)
    .where("onboarded_at", "is not", null)
    .where((eb) => eb.exists(eb.selectFrom("push_subscriptions").select("id").whereRef("push_subscriptions.user_id", "=", "users.id")))
    .execute();

  const summary: SendSummary = { checked: users.length, due: 0, sent: 0, ...(isPushDemo() ? { messages: [] } : {}) };

  for (const user of users) {
    const today = reminderDue(
      { timezone: user.timezone, reminderHour: user.reminder_hour, remindedOn: user.reminded_on, resumeOn: user.reminders_resume_on },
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

    const message = await todaysReminder(user, today);
    if (!message) continue; // everything's done: nothing to say

    const { sent } = await sendToUser(user.id, message);
    summary.sent += sent;
    summary.messages?.push({ userId: user.id, ...message });
  }
  return summary;
}

/** What the reviews need to know about a user. */
type ReminderUser = { id: string; timezone: string; created_at: Date };

/**
 * What today's reminder says, or null when there'd be none (an ordinary day with
 * everything done). The hourly check sends it; Settings shows it as a preview
 * (demo accounts too), so the preview is always what would arrive.
 */
export async function todaysReminder(user: ReminderUser, today: CalendarDate): Promise<PushMessage | null> {
  const [{ habits }, followUps, dueNotes] = await Promise.all([
    getTodayHabits(user.id, today),
    getDueFollowUps(user.id, today),
    getDueNotes(user.id, today),
  ]);
  const input = {
    habits,
    followUps: { names: followUps.contacts.map((c) => c.name), total: followUps.total },
    dueNotes,
  };
  const left = reminderMessage(input);

  // January 1: last year. The 1st: last month. Sundays: the week so far. All always sent. Other days: only if something's left.
  let message: PushMessage | null = await lookBack(user, today, left);
  if (!message && left) message = { ...left, url: reminderUrl(input) };
  if (!message) return null;

  // One habit left that can be ticked by hand: the notification gets a "Mark done" button.
  // Only to-dos left: a "Snooze to tomorrow" one. Never both (one needs a habit left, the other none).
  const markDone = markDoneFor(input, today);
  const snooze = snoozeFor(input, today);
  return { ...message, ...(markDone && { markDone }), ...(snooze && { snooze }) };
}

/**
 * The look back that replaces the day's reminder: on January 1, last year; on
 * the 1st, last month (the same rule as Today's card, `monthCardFor`, so it wins
 * over a Sunday and there's still one notification a day); on Sundays, the week
 * so far. Null on other days. Today shows the year's card all week, but the
 * notification looks back on the year once.
 */
async function lookBack(user: ReminderUser, today: CalendarDate, left: ReminderMessage | null): Promise<PushMessage | null> {
  const year = yearCardFor(today);
  if (year && today.endsWith("-01-01")) {
    const { review } = await getYearReview(user, String(year.year));
    // Someone who started this year has no last year: getYearReview keeps them in their first one.
    if (review.year === year.year) return yearMessage(year.year, review.sentence, left);
  }
  const card = monthCardFor(today);
  if (card) {
    const { review } = await getMonthReview(user, card.month);
    // Someone who started this month has no last month: getMonthReview keeps them in their first one.
    if (review.month === card.month) return monthMessage(card.month, review.sentence, left);
  }
  if (isWeekDay(today)) {
    // Week in review counts up to the real today (the clock, not `now`); the route passes the clock, so they agree.
    const { review } = await getWeekReview(user, today, { withUpcoming: false });
    return weekMessage(review.sentence, left);
  }
  return null;
}
