import { getCurrentUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { setHabitDoneToday } from "@/lib/habits/checkin";
import { markDoneSchema } from "@/lib/validation/reminders";

/**
 * A reminder's "Mark done" button: the service worker (public/sw.js) posts
 * { habitId, date } with the session cookie, and the habit is ticked for today
 * by the same rules as Today's checkbox (lib/habits/checkin.ts). The Undo
 * button on the notification that follows posts { habitId, date, done: false }
 * and unticks it by the same rules. Refused if the reminder was for another
 * day; the worker then opens Today instead.
 *
 * Cross-site requests can't get here signed in: the session cookie is SameSite=Lax,
 * a JSON body needs a CORS preflight this route never allows, and the Origin, when
 * the browser sends one, must be this site.
 */
export async function POST(request: Request) {
  if (!fromThisSite(request)) {
    return Response.json({ error: "Not allowed." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Send JSON." }, { status: 415 });
  }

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

/** True without an Origin header (some browsers leave it out), or when it names this site. */
function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false; // "null" (a sandboxed page) or anything else that isn't an address
  }
}
