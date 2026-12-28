import { getCurrentUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { setHabitDoneToday } from "@/lib/habits/checkin";
import { refuseButtonRequest } from "@/lib/reminders/same-site";
import { markDoneSchema } from "@/lib/validation/reminders";

/**
 * A reminder's "Mark done" button: the service worker (public/sw.js) posts
 * { habitId, date } with the session cookie, and the habit is ticked for today
 * by the same rules as Today's checkbox (lib/habits/checkin.ts). The Undo
 * button on the notification that follows posts { habitId, date, done: false }
 * and unticks it by the same rules. Refused if the reminder was for another
 * day; the worker then opens Today instead. Only from this site, as JSON
 * (`refuseButtonRequest`, lib/reminders/same-site.ts).
 */
export async function POST(request: Request) {
  const refused = refuseButtonRequest(request);
  if (refused) return refused;

  const user = await getCurrentUser();
  if (!user?.onboarded_at) return Response.json({ error: "Sign in first." }, { status: 401 });

  const parsed = markDoneSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Not a habit." }, { status: 400 });
  if (parsed.data.date !== todayIn(user.timezone)) {
    return Response.json({ error: "That reminder was for another day." }, { status: 409 });
  }
  if (!(await setHabitDoneToday(user, parsed.data.habitId, parsed.data.done))) {
    return Response.json({ error: "That habit can't be changed from here." }, { status: 404 });
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

