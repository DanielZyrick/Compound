import { createHash, timingSafeEqual } from "node:crypto";
import { isPushDemo } from "@/lib/reminders/push";
import { sendDueReminders } from "@/lib/reminders/send";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The hourly reminder check, called by a scheduled GitHub Actions workflow
 * (.github/workflows/reminders.yml) with `Authorization: Bearer <CRON_SECRET>`.
 * Sends today's reminder to everyone whose hour has come (lib/reminders/send.ts).
 * Without CRON_SECRET set, it refuses every request.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Reminders aren't set up." }, { status: 503 });
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }

  // Demo mode (e2e) only: ?user= checks one test account, so tests running side by side don't take each other's.
  const only = isPushDemo() ? new URL(request.url).searchParams.get("user") : null;
  const summary = await sendDueReminders(new Date(), only && UUID.test(only) ? { onlyUserId: only } : {});
  return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
}

/** Compares in constant time (hashing first makes the lengths equal), so timing can't reveal the secret. */
function sameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
