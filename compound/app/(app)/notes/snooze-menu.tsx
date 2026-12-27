"use client";

import { AlarmClock } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { SnoozeUntil } from "@/lib/notes/repeat";

/** Snooze on a to-do that's due today or overdue: a small menu, Tomorrow or Next week. */
export function SnoozeMenu({ title, onSnooze }: { title: string; onSnooze: (until: SnoozeUntil) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Snooze ${title}`}
        className="grid size-7 place-items-center rounded-md text-foreground/60 outline-none hover:bg-black/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <AlarmClock className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuItem onClick={() => onSnooze("tomorrow")}>Tomorrow</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSnooze("week")}>Next week</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
