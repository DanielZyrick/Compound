"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AlarmClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Below this, each item's own Snooze menu is enough. */
const MIN_FOR_SNOOZE_ALL = 2;

type State<T> =
  | { kind: "idle"; notice: string | null; error: string | null }
  | { kind: "snoozed"; snoozed: T[]; message: string; error: string | null };

/**
 * "Snooze all to tomorrow", then "2 to-dos snoozed to tomorrow." with Undo: for due
 * to-dos (Notes' Due view, Today's Notes card) and follow-ups (Today). `snoozeAll`
 * returns what it moved with the dates they had; `undo` gets that list back. Put it
 * where it stays mounted once the list it snoozed is empty, or Undo goes with it.
 */
export function SnoozeAll<T>({
  dueCount,
  snoozeAll,
  undo,
  onHoldingUndo,
  className = "mt-4",
}: {
  dueCount: number;
  snoozeAll: () => Promise<{ snoozed: T[]; message: string }>;
  undo: (input: { undo: T[] }) => Promise<{ errors: string[] }>;
  /** Told when Undo starts and stops showing, for a parent that hides once nothing is due. */
  onHoldingUndo?: (holding: boolean) => void;
  /** Spacing, only when something shows. */
  className?: string;
}) {
  const [state, setState] = useState<State<T>>({ kind: "idle", notice: null, error: null });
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

  function runSnoozeAll() {
    startTransition(async () => {
      const result = await snoozeAll();
      if (result.snoozed.length === 0) {
        setState({ kind: "idle", notice: result.message, error: null });
        return;
      }
      setState({ kind: "snoozed", snoozed: result.snoozed, message: result.message, error: null });
      onHoldingUndo?.(true);
      moveFocus.current = true;
    });
  }

  function runUndo(snoozed: T[], message: string) {
    startTransition(async () => {
      const result = await undo({ undo: snoozed });
      if (result.errors.length > 0) {
        setState({ kind: "snoozed", snoozed, message, error: result.errors[0] });
        return;
      }
      setState({ kind: "idle", notice: "Put back on their own dates.", error: null });
      onHoldingUndo?.(false);
      moveFocus.current = true;
    });
  }

  const showButton = state.kind === "idle" && dueCount >= MIN_FOR_SNOOZE_ALL;
  const notice = state.kind === "snoozed" ? state.message : state.notice;
  // The status line is always there (so a screen reader hears it change); the space only when something shows.
  const empty = !showButton && !notice && !state.error;

  return (
    <div className={cn("flex flex-wrap items-center gap-3 text-sm", !empty && className)}>
      {showButton && (
        <Button ref={snoozeRef} variant="outline" size="sm" disabled={pending} onClick={runSnoozeAll}>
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
          onClick={() => runUndo(state.snoozed, state.message)}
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
