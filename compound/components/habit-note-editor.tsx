"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MAX_HABIT_NOTE } from "@/lib/validation/limits";

/**
 * A one-line box for a habit's note on a day (Today, and past days on Habits):
 * Enter (or Save) saves, Escape (or Cancel) closes it. Empty removes the note.
 * `label` names the box for screen readers, e.g. "Note for Read".
 */
export function HabitNoteEditor({
  id,
  label,
  note,
  onSave,
  onCancel,
  className,
}: {
  id: string;
  label: string;
  note: string | null;
  onSave: (note: string) => void;
  onCancel: () => void;
  className?: string;
}) {
  const [text, setText] = useState(note ?? "");
  return (
    <form
      id={id}
      className={cn("flex items-center gap-1", className)}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(text);
      }}
    >
      <Input
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        maxLength={MAX_HABIT_NOTE}
        placeholder="How did it go?"
        aria-label={label}
        enterKeyHint="done"
      />
      <Button type="submit" size="sm" className="shrink-0">
        Save
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel} className="shrink-0">
        Cancel
      </Button>
    </form>
  );
}
