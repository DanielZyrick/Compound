import { LogoMark } from "@/components/logo";
import { hourLabel } from "@/lib/reminders/due";
import type { PushMessage } from "@/lib/reminders/push";

/**
 * Settings → Reminders: today's reminder, drawn like a phone notification. The
 * message comes from `todaysReminder` (lib/reminders/send.ts), the same function
 * the hourly check sends, so it's exactly what would arrive. Demo accounts see it
 * too: their notifications can't be turned on, but they can see what one says.
 */
export function ReminderPreview({
  message,
  hour,
  paused = false,
}: {
  message: PushMessage | null;
  hour: number | null;
  /** Reminders are paused today (Pause reminders): drawn all the same, but it won't be sent. */
  paused?: boolean;
}) {
  return (
    // One per page (Settings), so a fixed id names the group.
    <div role="group" aria-labelledby="todays-reminder" className="flex flex-col gap-2">
      <h3 id="todays-reminder" className="text-sm font-medium">
        Today&apos;s reminder
      </h3>
      {paused && message && (
        <p className="text-sm text-muted-foreground">Reminders are paused, so this won&apos;t be sent today.</p>
      )}
      {message ? (
        <div className="flex gap-3 rounded-xl border bg-card p-3 shadow-xs">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
            <LogoMark className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Compound{hour !== null && ` · ${hourLabel(hour)}`}</p>
            <p className="font-medium wrap-break-word">{message.title}</p>
            <p className="text-sm text-muted-foreground wrap-break-word">{message.body}</p>
            {/* The notification's own button (public/sw.js), shown here as a label: it does nothing on this page. */}
            {message.markDone && (
              <p className="mt-2 inline-block rounded-md border px-2 py-1 text-xs font-medium">
                <span className="sr-only">With a button: </span>
                Mark {message.markDone.name} done
              </p>
            )}
            {message.snooze && (
              <p className="mt-2 inline-block rounded-md border px-2 py-1 text-xs font-medium">
                <span className="sr-only">With a button: </span>
                Snooze to tomorrow
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Everything&apos;s done for today, so no reminder would be sent.</p>
      )}
    </div>
  );
}
