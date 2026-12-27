"use client";

import { AlarmClock } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { SnoozeUntil } from "@/lib/dates/snooze";

/**
 * Snooze on something due today or overdue: a small menu, Tomorrow or Next week
 * (lib/dates/snooze.ts). A to-do's sticky note shows it as an alarm-clock icon
 * (the default); the follow-ups card passes its own button look and text.
 */
export function SnoozeMenu({
  name,
  onSnooze,
  disabled = false,
  className = "grid size-7 place-items-center rounded-md text-foreground/60 outline-none hover:bg-black/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
  children = <AlarmClock className="size-4" aria-hidden />,
}: {
  /** What's being snoozed, for the button's name: "Snooze Pay rent". */
  name: string;
  onSnooze: (until: SnoozeUntil) => void;
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Snooze ${name}`} disabled={disabled} className={className}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuItem onClick={() => onSnooze("tomorrow")}>Tomorrow</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSnooze("week")}>Next week</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
