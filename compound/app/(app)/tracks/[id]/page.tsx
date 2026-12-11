import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Lock } from "lucide-react";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { isDayOpen } from "@/lib/lessons/rules";
import type { Mistake } from "@/lib/mistakes/collect";
import { getTrackMistakes } from "@/lib/mistakes/queries";
import { needsReview } from "@/lib/mistakes/review";
import { getTrack, getTrackRecapData } from "@/lib/tracks/queries";
import { trackRecap } from "@/lib/tracks/recap";
import { cn } from "@/lib/utils";
import { ArchiveTrack, RestoreTrack } from "../archive-track";
import { TrackBadges } from "../track-badges";
import { TrackRecap } from "./track-recap";

export const metadata: Metadata = { title: "Learning track" };

export default function TrackPage({ params }: PageProps<"/tracks/[id]">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <Link href="/tracks" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Tracks
      </Link>

      <Suspense fallback={<div aria-hidden className="mt-6 h-96 animate-pulse rounded-2xl bg-muted" />}>
        <TrackPlan params={params} />
      </Suspense>
    </main>
  );
}

async function TrackPlan({ params }: Pick<PageProps<"/tracks/[id]">, "params">) {
  const { id } = await params;
  // Anything that isn't a UUID can't be a track; don't send it to the database.
  if (!z.uuid().safeParse(id).success) notFound();

  const user = await requireOnboardedUser();
  const [track, mistakes] = await Promise.all([
    getTrack(user.id, id, todayIn(user.timezone)),
    getTrackMistakes(user, id),
  ]);
  if (!track) notFound();
  const archived = track.status === "archived";
  const recap = await finishedRecap(user, track, mistakes?.mistakes ?? []);

  return (
    <>
      {archived && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
          <p>This track is archived. It doesn&apos;t show on Learn or Today.</p>
          <RestoreTrack trackId={track.id} title={track.title} />
        </div>
      )}
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{track.title}</h1>
      <p className="mt-1 text-muted-foreground tabular-nums">
        {track.completedDays.size} of {track.total_days} done
        {track.habit_name && <> · Habit: {track.habit_name}</>}
      </p>
      {track.details && (
        <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">
          <span className="font-medium text-foreground">Your focus:</span> {track.details}
        </p>
      )}
      {recap ? (
        <TrackRecap
          recap={recap.recap}
          reflections={recap.reflections}
          retiredHabit={track.habit_archived_at ? track.habit_name : null}
          currentYear={recap.currentYear}
        />
      ) : (
        <div
          role="progressbar"
          aria-label="Days done"
          aria-valuemin={0}
          aria-valuemax={track.total_days}
          aria-valuenow={track.completedDays.size}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${(track.completedDays.size / track.total_days) * 100}%` }}
          />
        </div>
      )}
      {track.nextDay && !archived && (
        <Link
          href={`/tracks/${track.id}/day/${track.nextDay}`}
          className={buttonVariants({ className: "mt-4" })}
        >
          {track.completedDays.size === 0 ? "Start day 1" : `Continue with day ${track.nextDay}`}
          <ArrowRight />
        </Link>
      )}
      <div className="mt-3">
        <TrackBadges type={track.type} level={track.level} planSource={track.plan_source} />
      </div>
      {track.plan_source === "demo" && (
        <p className="mt-4 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
          This is an example plan, made without AI because no API key is set. Tracks created after
          AI is connected get a plan written for your topic and goal.
        </p>
      )}

      {mistakes && mistakes.mistakes.length > 0 && (
        <MistakesLink trackId={track.id} total={mistakes.mistakes.length} toReview={mistakes.mistakes.filter((m) => needsReview(m.stage)).length} />
      )}

      <ol className="mt-8 flex flex-col gap-2">
        {track.days.map((day) => {
          const isNext = day.day_number === track.nextDay;
          const open = isDayOpen(day.day_number, track.calendarDay, track.completedDays);
          const done = day.completed_at !== null;
          const content = (
            <>
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full text-sm font-medium tabular-nums",
                  done && "bg-success text-success-foreground",
                  !done && isNext && "bg-primary text-primary-foreground",
                  !done && !isNext && "bg-secondary text-muted-foreground",
                )}
              >
                {done ? <Check className="size-4" aria-label="Done" /> : open ? day.day_number : <Lock className="size-3.5" aria-label="Locked" />}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">
                  {day.title}
                  {isNext && <span className="ml-2 text-xs font-normal text-primary">Up next</span>}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{day.summary}</span>
              </span>
            </>
          );
          const className = cn(
            "flex gap-4 rounded-xl border p-4",
            isNext && "border-primary bg-primary/5",
            !open && "border-dashed text-muted-foreground",
          );
          return (
            <li key={day.day_number} aria-current={isNext ? "step" : undefined}>
              {open ? (
                <Link
                  href={`/tracks/${track.id}/day/${day.day_number}`}
                  className={cn(className, "outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}
                >
                  {content}
                </Link>
              ) : (
                <div className={className}>{content}</div>
              )}
            </li>
          );
        })}
      </ol>

      {!archived && (
        <div className="mt-8 border-t pt-4">
          <ArchiveTrack trackId={track.id} title={track.title} />
        </div>
      )}
    </>
  );
}

/**
 * A finished track's recap, or null for any other track. The finish date is
 * when its last day was done, in the user's timezone.
 */
async function finishedRecap(
  user: { id: string; timezone: string },
  track: NonNullable<Awaited<ReturnType<typeof getTrack>>>,
  mistakes: Mistake[],
) {
  if (track.status !== "completed") return null;
  const lastDone = track.days.reduce<Date | null>(
    (last, d) => (d.completed_at && (!last || d.completed_at > last) ? d.completed_at : last),
    null,
  );
  if (!lastDone) return null;
  const { firstAnswers, reflections } = await getTrackRecapData(user.id, track.id);
  return {
    recap: trackRecap({
      type: track.type,
      startDate: track.start_date,
      finishedOn: todayIn(user.timezone, lastDone),
      totalDays: track.total_days,
      firstAnswers,
      mistakes,
      reflections: reflections.length,
    }),
    reflections,
    currentYear: todayIn(user.timezone).slice(0, 4),
  };
}

/** Shown once the track has a mistake: how many are left to review. */
function MistakesLink({ trackId, total, toReview }: { trackId: string; total: number; toReview: number }) {
  return (
    <Link
      href={toReview > 0 ? `/tracks/${trackId}/mistakes` : `/tracks/${trackId}/mistakes?show=all`}
      className="mt-6 flex items-center gap-3 rounded-xl border p-4 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <CircleAlert className="size-5 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium tabular-nums">
          {toReview > 0 ? `Mistakes to review · ${toReview}` : "Mistakes: all fixed"}
        </span>
        <span className="block text-sm text-muted-foreground">
          {toReview > 0
            ? "Questions you got wrong the first time, with the right answer and why."
            : `You fixed all ${total} on a later try. See them again any time.`}
        </span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
