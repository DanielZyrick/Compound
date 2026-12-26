"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, formatLongDate } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";
import { DEFAULT_PAUSE_DAYS, MAX_PAUSE_DAYS } from "@/lib/validation/limits";
import { pauseReminders, resumeReminders } from "./actions";

// Settings → Reminders → Pause reminders: none until a day the user picks (a
// holiday, a sick week), then they start again on their own. The server stores
// that day (users.reminders_resume_on) and the hourly check skips the days
// before it (`isPaused`, lib/reminders/due.ts).

export function PauseReminders({
  pausedUntil,
  today,
}: {
  /** The day reminders start again, while paused; null when they aren't. */
  pausedUntil: CalendarDate | null;
  /** Today in the user's timezone, for the date box's limits. */
  today: CalendarDate;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => addDays(today, DEFAULT_PAUSE_DAYS));
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Where focus goes once the buttons it was on are gone (the form closed, paused or resumed).
  const pauseButton = useRef<HTMLButtonElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"pause" | "resume" | null>(null);
  useEffect(() => {
    const target = focusNext.current === "pause" ? pauseButton.current : focusNext.current === "resume" ? resumeButton.current : null;
    if (target) {
      target.focus();
      focusNext.current = null;
    }
  });

  function run(action: () => Promise<{ errors: string[] }>, after: () => void) {
    setErrors([]);
    setNotice(null);
    startTransition(async () => {
      const result = await action();
      setErrors(result.errors);
      if (result.errors.length === 0) after();
    });
  }

  if (pausedUntil) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex items-center gap-2 text-sm">
            <Pause className="size-4 text-muted-foreground" aria-hidden />
            Paused. Reminders start again on {formatLongDate(pausedUntil)}.
          </p>
          <Button
            ref={resumeButton}
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              run(resumeReminders, () => {
                setNotice("Reminders are back on.");
                setOpen(false);
                focusNext.current = "pause";
              })
            }
          >
            <Play />
            Resume now
          </Button>
        </div>
        <Problems errors={errors} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => pauseReminders({ resumeOn: date }),
              () => {
                focusNext.current = "resume";
              },
            );
          }}
          className="flex flex-col gap-2"
        >
          <Label htmlFor="reminders-resume-on">Start again on</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="reminders-resume-on"
              type="date"
              required
              autoFocus
              value={date}
              min={addDays(today, 1)}
              max={addDays(today, MAX_PAUSE_DAYS)}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 w-auto"
            />
            <Button type="submit" variant="outline" disabled={pending} className="h-10">
              {pending ? "Pausing…" : "Pause"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              className="h-10"
              onClick={() => {
                setOpen(false);
                setErrors([]);
                focusNext.current = "pause";
              }}
            >
              Cancel
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            No reminders until then, on any device. Up to {MAX_PAUSE_DAYS} days.
          </p>
        </form>
      ) : (
        <Button
          ref={pauseButton}
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => {
            setNotice(null);
            setOpen(true);
          }}
        >
          <Pause />
          Pause reminders
        </Button>
      )}
      <Problems errors={errors} />
      {notice && (
        <p role="status" className="flex items-center gap-1 text-sm text-success">
          <Check className="size-4" />
          {notice}
        </p>
      )}
    </div>
  );
}

function Problems({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {errors.join(" ")}
    </p>
  );
}
