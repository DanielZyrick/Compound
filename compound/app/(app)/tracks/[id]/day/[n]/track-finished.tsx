import Link from "next/link";
import { CircleCheck, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export type FinishedTrack = { title: string; totalDays: number; hasHabit: boolean };

/**
 * Shown instead of "Lesson complete" on the day that finished a whole track
 * (finishedTrack in lib/lessons/rules.ts), for lesson and reading tracks.
 */
export function TrackFinished({ track }: { track: FinishedTrack }) {
  return (
    <div className="rounded-2xl border border-success/30 bg-success/10 p-5 text-center">
      <CircleCheck className="mx-auto size-7 text-success" />
      <p className="mt-2 text-lg font-semibold">You finished {track.title}</p>
      <p className="mt-1 text-muted-foreground">{track.totalDays} days, done.</p>
      {track.hasHabit && (
        <p className="mt-2 text-sm text-muted-foreground">
          Its daily habit is retired, with its streak kept under Habits → Archived.
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Link href="/tracks?show=completed" className={buttonVariants({ variant: "outline" })}>
          See your finished tracks
        </Link>
        <Link href="/tracks/new" className={buttonVariants()}>
          <Plus />
          Start a new track
        </Link>
      </div>
    </div>
  );
}
