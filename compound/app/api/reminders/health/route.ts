import { refuseCron } from "@/lib/reminders/cron-auth";
import { checkIsLate } from "@/lib/reminders/health";
import { lastHourlyCheck } from "@/lib/reminders/queries";

/**
 * Is the hourly reminder check still coming? Asked by the GitHub backup
 * (.github/workflows/reminders.yml), which fails, and so emails the owner, on a
 * 503. Same secret as the send route. 200 when cron-job.org called within the
 * last 2 hours (`checkIsLate`), 503 when it hasn't. Says nothing else.
 */
export async function GET(request: Request) {
  const refused = refuseCron(request);
  if (refused) return refused;

  const late = checkIsLate(await lastHourlyCheck(), new Date());
  return Response.json(late ? { error: "The hourly check is late." } : { ok: true }, {
    status: late ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
