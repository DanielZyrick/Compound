// Is the hourly reminder check still coming? Pure, so it's tested without a
// database. The route (app/api/reminders/health) asks it with the time of the
// last check (scheduler_checks), and the GitHub backup fails when it says late.

/**
 * How long without an hourly check before it counts as late: two missed calls
 * in a row (a check at 10:07, none at 11:07 or 12:07, late from 12:07 on).
 */
export const HOURLY_CHECK_MAX_GAP_HOURS = 2;

/** True when no hourly check came in the last 2 hours, or none ever has. */
export function checkIsLate(lastCheck: Date | null, now: Date): boolean {
  if (!lastCheck) return true;
  return now.getTime() - lastCheck.getTime() > HOURLY_CHECK_MAX_GAP_HOURS * 60 * 60 * 1000;
}
