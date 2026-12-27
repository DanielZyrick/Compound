"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOTE_REPEATS, REPEAT_LABELS, type NoteRepeat } from "@/lib/notes/repeat";
import { cn } from "@/lib/utils";
import { MAX_NOTE_TITLE } from "@/lib/validation/limits";
import { saveNote } from "./actions";

/** The date on this device, `days` from now, as YYYY-MM-DD. */
function localDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * One line and Enter: the fastest way to write something down. A due date is optional.
 * `focusFromUrl`: on /notes, `?new=1` (the "New note" home-screen shortcut, app/manifest.ts) puts the cursor here.
 */
export function QuickAddNote({
  placeholder = "Add a note or to-do…",
  focusFromUrl = false,
}: {
  placeholder?: string;
  focusFromUrl?: boolean;
}) {
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [repeat, setRepeat] = useState<NoteRepeat | "">("");
  const [showDue, setShowDue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  // Read from the address in the browser, so the page around it can stay prerendered.
  useEffect(() => {
    if (focusFromUrl && new URLSearchParams(window.location.search).get("new") === "1") input.current?.focus();
  }, [focusFromUrl]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await saveNote({ title, ...(dueOn && { dueOn }), ...(repeat && { repeat }) });
          if (result.errors.length > 0) {
            setError(result.errors[0]);
          } else {
            setTitle("");
            setDueOn("");
            setRepeat("");
            setShowDue(false);
            input.current?.focus();
          }
        });
      }}
    >
      <div className="flex gap-2">
        <Input
          ref={input}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={placeholder}
          aria-label="New note"
          maxLength={MAX_NOTE_TITLE}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Set a due date"
          aria-expanded={showDue}
          onClick={() => setShowDue((shown) => !shown)}
          className={cn((dueOn || repeat) && "border-primary text-primary")}
        >
          <CalendarClock />
        </Button>
        <Button type="submit" variant="outline" size="icon" aria-label="Add note" disabled={pending || title.trim() === ""}>
          <Plus />
        </Button>
      </div>
      {showDue && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2 text-muted-foreground">
            Due
            <input
              type="date"
              value={dueOn}
              onChange={(e) => setDueOn(e.target.value)}
              className="rounded-lg border border-input bg-card px-2 py-1 text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDueOn(localDate(0))}>
            Today
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDueOn(localDate(1))}>
            Tomorrow
          </Button>
          {dueOn && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDueOn("");
                setRepeat(""); // a repeat needs a due date
              }}
            >
              Clear
            </Button>
          )}
          <RepeatSelect
            value={repeat}
            onChange={(next) => {
              setRepeat(next);
              if (next && !dueOn) setDueOn(localDate(0)); // a repeat needs a due date: today
            }}
            className="rounded-lg border border-input bg-card px-2 py-1 text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** "Doesn't repeat", "Every day", "Every week", "Every month": the quick-add box and the note editor. */
export function RepeatSelect({
  value,
  onChange,
  className,
  labelClassName = "text-muted-foreground",
}: {
  value: NoteRepeat | "";
  onChange: (repeat: NoteRepeat | "") => void;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <label className={cn("flex items-center gap-2", labelClassName)}>
      Repeat
      <select value={value} onChange={(e) => onChange(e.target.value as NoteRepeat | "")} className={className}>
        <option value="">Doesn&apos;t repeat</option>
        {NOTE_REPEATS.map((r) => (
          <option key={r} value={r}>
            {REPEAT_LABELS[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
