"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AlarmClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SnoozedNote } from "@/lib/notes/snooze-due";
import { cn } from "@/lib/utils";
import { snoozeAllDue, undoSnoozeAll } from "./actions";

/** Below this, each note's own Snooze menu is enough. */
const MIN_FOR_SNOOZE_ALL = 2;

type State =
  | { kind: "idle"; notice: string | null; error: string | null }
  | { kind: "snoozed"; snoozed: SnoozedNote[]; message: string; error: string | null };

/**
 * The Due view's "Snooze all to tomorrow", then "2 to-dos snoozed to tomorrow." with
 * Undo. It sits on the page, not the board, so Undo stays once the list is empty.
 */
export function SnoozeAllDue({ dueCount }: { dueCount: number }) {
  const [state, setState] = useState<State>({ kind: "idle", notice: null, error: null });
  const [pending, startTransition] = useTransition();
  // The button that was clicked goes away, so focus moves to the one that replaces it.
  const moveFocus = useRef(false);
  const snoozeRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);

  // Once nothing is pending: a disabled button can't take focus.
  useEffect(() => {
    if (!moveFocus.current || pending) return;
    moveFocus.current = false;
    (state.kind === "snoozed" ? undoRef : snoozeRef).current?.focus();
  }, [state.kind, pending]);

  function snoozeAll() {
    startTransition(async () => {
      const result = await snoozeAllDue();
      if (result.snoozed.length === 0) {
        setState({ kind: "idle", notice: result.message, error: null });
        return;
      }
      setState({ kind: "snoozed", snoozed: result.snoozed, message: result.message, error: null });
      moveFocus.current = true;
    });
  }

  function undo(snoozed: SnoozedNote[], message: string) {
    startTransition(async () => {
      const result = await undoSnoozeAll({ undo: snoozed });
      if (result.errors.length > 0) {
        setState({ kind: "snoozed", snoozed, message, error: result.errors[0] });
        return;
      }
      setState({ kind: "idle", notice: "Put back on their own dates.", error: null });
      moveFocus.current = true;
    });
  }

  const showButton = state.kind === "idle" && dueCount >= MIN_FOR_SNOOZE_ALL;
  const notice = state.kind === "snoozed" ? state.message : state.notice;
  // The status line is always there (so a screen reader hears it change); the space only when something shows.
  const empty = !showButton && !notice && !state.error;

  return (
    <div className={cn("flex flex-wrap items-center gap-3 text-sm", !empty && "mt-4")}>
      {showButton && (
        <Button ref={snoozeRef} variant="outline" size="sm" disabled={pending} onClick={snoozeAll}>
          <AlarmClock aria-hidden />
          Snooze all to tomorrow
        </Button>
      )}
      <p role="status" className="text-muted-foreground empty:hidden">
        {notice}
      </p>
      {state.kind === "snoozed" && (
        <Button
          ref={undoRef}
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => undo(state.snoozed, state.message)}
        >
          Undo
        </Button>
      )}
      {state.error && (
        <p role="alert" className="w-full text-destructive">
          {state.error}
        </p>
      )}
    </div>
  );
}
