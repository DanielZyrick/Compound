import { refuseCron } from "@/lib/reminders/cron-auth";
import { isPushDemo } from "@/lib/reminders/push";
import { recordHourlyCheck } from "@/lib/reminders/queries";
import { sendDueReminders } from "@/lib/reminders/send";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The hourly reminder check, called every hour by cron-job.org with
 * `Authorization: Bearer <CRON_SECRET>`, and by the GitHub backup
 * (.github/workflows/reminders.yml) with `?from=backup`. Sends today's reminder
 * to everyone whose hour has come (lib/reminders/send.ts). Only the hourly calls
 * are noted (`recordHourlyCheck`), so /api/reminders/health can tell when they
 * stop. Without CRON_SECRET set, it refuses every request.
 */
export async function POST(request: Request) {
  const refused = refuseCron(request);
  if (refused) return refused;

  if (new URL(request.url).searchParams.get("from") !== "backup") await recordHourlyCheck();

  // Demo mode (e2e) only: ?user= checks one test account, so tests running side by side don't take each other's.
  const only = isPushDemo() ? new URL(request.url).searchParams.get("user") : null;
  const summary = await sendDueReminders(new Date(), only && UUID.test(only) ? { onlyUserId: only } : {});
  return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
}
