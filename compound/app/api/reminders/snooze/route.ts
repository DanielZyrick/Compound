import { getCurrentUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { snoozeDueNotes, unsnoozeNotes } from "@/lib/notes/snooze-due";
import { refuseButtonRequest } from "@/lib/reminders/same-site";
import { snoozedMessage } from "@/lib/reminders/snooze";
import { snoozeRemindersSchema } from "@/lib/validation/reminders";

/**
 * A reminder's "Snooze to tomorrow" button: the service worker (public/sw.js)
 * posts { date } with the session cookie, and every open to-do due today or
 * overdue moves to tomorrow. The answer carries the dates they had and the
 * quiet notification's words; its Undo button posts { date, undo } to put each
 * back. Refused if the reminder was for another day; the worker then opens the
 * Due view instead. Only from this site, as JSON (lib/reminders/same-site.ts).
 */
export async function POST(request: Request) {
  const refused = refuseButtonRequest(request);
  if (refused) return refused;

  const user = await getCurrentUser();
  if (!user?.onboarded_at) return Response.json({ error: "Sign in first." }, { status: 401 });

  const parsed = snoozeRemindersSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Not a snooze." }, { status: 400 });
  const today = todayIn(user.timezone);
  if (parsed.data.date !== today) {
    return Response.json({ error: "That reminder was for another day." }, { status: 409 });
  }

  const headers = { "Cache-Control": "no-store" };
  if (parsed.data.undo) {
    const restored = await unsnoozeNotes(user.id, today, parsed.data.undo);
    return Response.json({ ok: true, restored }, { headers });
  }
  const snoozed = await snoozeDueNotes(user.id, today);
  return Response.json({ ok: true, snoozed, message: snoozedMessage(snoozed.length) }, { headers });
}
