import { Flame } from "lucide-react";
import { streakLabel, type StreakUnit } from "@/lib/habits/streaks";

/**
 * A flame and the streak: "4", or "2 wk" for a weekly habit. Screen readers
 * hear "4-day streak" or "2-week streak". `showZero` keeps a 0 (greyed) in place.
 */
export function StreakBadge({ count, unit, showZero = false }: { count: number; unit: StreakUnit; showZero?: boolean }) {
  if (count === 0 && !showZero) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-sm font-medium tabular-nums">
      <span className="sr-only">{streakLabel(count, unit)}</span>
      <Flame aria-hidden className={count > 0 ? "size-4 fill-orange-400 text-orange-500" : "size-4 text-subtle"} />
      <span aria-hidden>
        {count}
        {unit === "week" && <span className="text-xs font-normal text-muted-foreground"> wk</span>}
      </span>
    </span>
  );
}
