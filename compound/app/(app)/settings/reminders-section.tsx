"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Check, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { CalendarDate } from "@/lib/db/types";
import { hourLabel, REMINDER_HOURS } from "@/lib/reminders/due";
import { sendTestReminder, setReminderHour, turnOffDevice, turnOnDevice } from "./actions";
import { PauseReminders } from "./pause-reminders";

// Settings → Reminders: turn notifications on for this device (a service
// worker, public/sw.js, plus a push subscription saved on the server), pick the
// hour, pause them for a while, and send a test. Each device is turned on separately.

/** This device: still checking, can't do notifications, blocked in the browser, off, or on. */
type DeviceState = "checking" | "unsupported" | "needs-home-screen" | "blocked" | "off" | "on";

const SELECT =
  "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function RemindersSection({
  publicKey,
  reminderHour,
  pausedUntil,
  lastReminder,
  today,
  endpoints,
  preview,
}: {
  /** The server's VAPID public key, which the browser needs to subscribe. */
  publicKey: string;
  reminderHour: number | null;
  /** The day reminders start again, while paused (see PauseReminders); null when they aren't. */
  pausedUntil: CalendarDate | null;
  /** "Last reminder: yesterday." (`lastReminderLine`), shown while reminders are on. */
  lastReminder: string;
  /** Today in the user's timezone. */
  today: CalendarDate;
  /** The push addresses of the devices this account turned on. */
  endpoints: string[];
  /** Today's reminder (ReminderPreview, drawn on the server), shown under the explanation. */
  preview: React.ReactNode;
}) {
  const [device, setDevice] = useState<DeviceState>("checking");
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // What this browser can do, and whether it's one of the account's devices.
  useEffect(() => {
    let cancelled = false;
    deviceState(endpoints).then((state) => !cancelled && setDevice(state));
    return () => {
      cancelled = true;
    };
  }, [endpoints]);

  /** Runs an action; with no problems, shows `done` (or what it returns, read once the action has finished). */
  function run(action: () => Promise<string[] | void>, done?: string | (() => string)) {
    setErrors([]);
    setNotice(null);
    startTransition(async () => {
      try {
        const problems = (await action()) ?? [];
        setErrors(problems);
        if (problems.length === 0 && done) setNotice(typeof done === "function" ? done() : done);
      } catch {
        setErrors(["That didn't work on this device. Please try again."]);
      }
    });
  }

  const turnOn = () =>
    run(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDevice(permission === "denied" ? "blocked" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) }));
      const result = await turnOnDevice(subscription.toJSON());
      if (result.errors.length === 0) setDevice("on");
      return result.errors;
    }, "Notifications are on for this device.");

  const turnOff = () =>
    run(async () => {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const result = await turnOffDevice({ endpoint: subscription.endpoint });
        if (result.errors.length) return result.errors;
        await subscription.unsubscribe();
      }
      setDevice("off");
    }, "Notifications are off for this device.");

  const test = () => {
    let notice = "Test sent. It should appear in a few seconds.";
    run(
      async () => {
        const result = await sendTestReminder();
        if (result.notice) notice = result.notice;
        return result.errors;
      },
      () => notice,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        A notification at the time you pick if habits, follow-ups or to-dos are still left that day. Nothing is sent once
        you&apos;re done. On Sundays, a look at your week instead, and on the 1st, at last month.
      </p>

      {preview}

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">This device</p>
        <DeviceControls device={device} pending={pending} onTurnOn={turnOn} onTurnOff={turnOff} />
      </div>

      <HourForm initial={reminderHour} />
      {reminderHour !== null && <p className="-mt-2 text-xs text-muted-foreground">{lastReminder}</p>}

      {/* Pausing only means something while reminders are on; a pause already set can always be ended. */}
      {(reminderHour !== null || pausedUntil !== null) && <PauseReminders pausedUntil={pausedUntil} today={today} />}

      {endpoints.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" disabled={pending} onClick={test}>
            <Send />
            Send a test
          </Button>
          <p className="text-xs text-muted-foreground">
            On for {endpoints.length === 1 ? "1 device" : `${endpoints.length} devices`}. A test sends today&apos;s reminder.
          </p>
        </div>
      )}

      {errors.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {errors.join(" ")}
        </p>
      )}
      {notice && (
        <p role="status" className="flex items-center gap-1 text-sm text-success">
          <Check className="size-4" />
          {notice}
        </p>
      )}
    </div>
  );
}

function DeviceControls({
  device,
  pending,
  onTurnOn,
  onTurnOff,
}: {
  device: DeviceState;
  pending: boolean;
  onTurnOn: () => void;
  onTurnOff: () => void;
}) {
  switch (device) {
    case "checking":
      return <p className="text-sm text-muted-foreground">Checking this browser…</p>;
    case "needs-home-screen":
      return (
        <p className="text-sm text-muted-foreground">
          On iPhone and iPad, add Compound to your Home Screen first (Share, then Add to Home Screen), and open it from
          there.
        </p>
      );
    case "unsupported":
      return <p className="text-sm text-muted-foreground">This browser can&apos;t show notifications.</p>;
    case "blocked":
      return (
        <p className="text-sm text-muted-foreground">
          Notifications are blocked for Compound in this browser. Allow them in the site settings (the icon next to the
          address), then come back here.
        </p>
      );
    case "on":
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex items-center gap-2 text-sm">
            <Bell className="size-4 text-success" aria-hidden />
            Notifications are on
          </p>
          <Button variant="outline" size="sm" disabled={pending} onClick={onTurnOff}>
            <BellOff />
            Turn off
          </Button>
        </div>
      );
    case "off":
      return (
        <Button variant="outline" className="self-start" disabled={pending} onClick={onTurnOn}>
          <Bell />
          {pending ? "Turning on…" : "Turn on notifications"}
        </Button>
      );
  }
}

function HourForm({ initial }: { initial: number | null }) {
  const [hour, setHour] = useState(initial === null ? "off" : String(initial));
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const current = initial === null ? "off" : String(initial);
  // When the saved hour changes (this form saved it, or turning on a device set 8 PM),
  // show it, keeping any "Saved" message. Adjusted during render, as React's docs suggest.
  const [shown, setShown] = useState(current);
  if (shown !== current) {
    setShown(current);
    setHour(current);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setErrors([]);
        setSaved(false);
        startTransition(async () => {
          const result = await setReminderHour({ hour: hour === "off" ? null : Number(hour) });
          setErrors(result.errors);
          setSaved(result.errors.length === 0);
        });
      }}
      className="flex flex-col gap-2"
    >
      <Label htmlFor="reminder-hour">Remind me at</Label>
      <div className="flex gap-2">
        <select
          id="reminder-hour"
          value={hour}
          onChange={(e) => {
            setHour(e.target.value);
            setSaved(false);
          }}
          className={SELECT}
        >
          <option value="off">Off, on every device</option>
          {REMINDER_HOURS.map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" disabled={pending || hour === current} className="h-10">
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">In your timezone. Turning on the first device sets 8 PM.</p>
      {errors.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {errors.join(" ")}
        </p>
      )}
      {saved && (
        <p role="status" className="flex items-center gap-1 text-sm text-success">
          <Check className="size-4" />
          Saved
        </p>
      )}
    </form>
  );
}

/** Whether this browser can do notifications, and whether it's already on for this account. */
async function deviceState(endpoints: string[]): Promise<DeviceState> {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    // iPhone and iPad only offer notifications to apps added to the Home Screen.
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
    return apple && !window.matchMedia("(display-mode: standalone)").matches ? "needs-home-screen" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  return subscription && endpoints.includes(subscription.endpoint) ? "on" : "off";
}

/** The VAPID public key (base64url text) as the bytes pushManager.subscribe wants. */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = (text + "=".repeat((4 - (text.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}
