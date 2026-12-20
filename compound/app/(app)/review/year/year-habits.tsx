import type { YearHabit } from "@/lib/review/year";

/** Each habit's year: how much of it was done, as a line and a bar. */
export function YearHabits({ habits }: { habits: YearHabit[] }) {
  return (
    <ul className="mt-3 divide-y rounded-xl border">
      {habits.map((habit) => {
        const share = shareOf(habit);
        return (
          <li key={habit.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-medium wrap-break-word">
                {habit.name}
                {habit.archived && <span className="ml-2 text-xs font-normal text-muted-foreground">Archived</span>}
              </p>
              <p className="text-sm tabular-nums text-muted-foreground">{countLine(habit, share)}</p>
            </div>
            {share !== null && (
              <div aria-hidden className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary sm:w-32">
                <div className="h-full rounded-full bg-success" style={{ width: `${share * 100}%` }} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Done out of due (set days), or weeks met (a weekly target); null with nothing to measure yet. */
function shareOf(habit: YearHabit): number | null {
  if (habit.weeks) return habit.weeks.of > 0 ? habit.weeks.met / habit.weeks.of : null;
  return habit.due > 0 ? habit.done / habit.due : null;
}

/** "290 of 320 due days (91%)", or for a weekly target "Target met 40 of 48 weeks". */
function countLine(habit: YearHabit, share: number | null): string {
  if (habit.weeks) {
    return habit.weeks.of > 0
      ? `Target met ${habit.weeks.met} of ${habit.weeks.of} ${habit.weeks.of === 1 ? "week" : "weeks"}`
      : `${habit.done} done, no whole week yet`;
  }
  if (share !== null) return `${habit.done} of ${habit.due} due days (${Math.round(share * 100)}%)`;
  return habit.done > 0 ? `${habit.done} done` : "Nothing due";
}
