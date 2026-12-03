import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates/calendar";
import { getRecommendations } from "@/lib/recommendations/queries";
import { filterTracks, TRACK_FILTERS, trackCounts, trackFilterFrom, type TrackFilter } from "@/lib/tracks/filter";
import { getArchivedTracks, getTracks } from "@/lib/tracks/queries";
import { cn } from "@/lib/utils";
import { RestoreTrack } from "./archive-track";
import { Recommendations } from "./recommendations";
import { TrackCard } from "./track-card";

export const metadata: Metadata = { title: "Learn" };

export default function TracksPage({ searchParams }: PageProps<"/tracks">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Learn</h1>
          <p className="mt-1 text-muted-foreground">Short daily lessons that add up.</p>
        </div>
        <Link href="/tracks/new" className={buttonVariants()}>
          <Plus />
          New track
        </Link>
      </div>

      <div className="mt-8">
        <Suspense fallback={<div aria-hidden className="h-48 animate-pulse rounded-2xl bg-muted" />}>
          <TrackList searchParams={searchParams} />
        </Suspense>
      </div>

      <div className="mt-8">
        <Suspense fallback={<div aria-hidden className="h-24 animate-pulse rounded-2xl bg-muted" />}>
          <RecommendedTracks />
        </Suspense>
      </div>
    </main>
  );
}

async function RecommendedTracks() {
  const user = await requireOnboardedUser();
  const [initial, tracks] = await Promise.all([getRecommendations(user.id), getTracks(user.id)]);
  // Ideas you've already started show as Started, so they can't be started twice.
  const started = tracks.map(({ id, topic, type }) => ({ id, topic, type }));
  return <Recommendations initial={initial} started={started} />;
}

/** What a filter says when it has nothing to show (and the user has other tracks). */
const EMPTY: Record<TrackFilter, string> = {
  active: "No active tracks. Start a new one, or pick one of the ideas below.",
  completed: "No finished tracks yet. Finishing a track's last day puts it here.",
  all: "No tracks yet.",
};

async function TrackList({ searchParams }: Pick<PageProps<"/tracks">, "searchParams">) {
  const user = await requireOnboardedUser();
  const filter = trackFilterFrom((await searchParams).show);
  const [loaded, archived] = await Promise.all([getTracks(user.id), getArchivedTracks(user.id)]);
  // A finished track's date: the day its last lesson was done, in the user's timezone.
  const tracks = loaded.map((track) => ({
    ...track,
    finishedOn: track.status === "completed" && track.lastDoneAt ? todayIn(user.timezone, track.lastDoneAt) : null,
  }));
  const counts = trackCounts(tracks);
  const currentYear = todayIn(user.timezone).slice(0, 4);
  const shown = filterTracks(tracks, filter);
  const archivedList = archived.length > 0 && (
    <details className="mt-6">
      <summary className="cursor-pointer font-semibold">
        Archived <span className="font-normal text-muted-foreground">({archived.length})</span>
      </summary>
      <p className="mt-1 text-sm text-muted-foreground">Hidden from Learn and Today. Restoring keeps your progress.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {archived.map((track) => (
          <li key={track.id} className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2">
            <Link href={`/tracks/${track.id}`} className="line-clamp-2 break-words text-muted-foreground hover:underline">
              {track.title}
            </Link>
            <RestoreTrack trackId={track.id} title={track.title} />
          </li>
        ))}
      </ul>
    </details>
  );

  if (tracks.length === 0) {
    return (
      <>
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <p className="font-medium">No learning tracks yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick something you want to get better at, and get a plan for the next few weeks.
          </p>
          <Link href="/tracks/new" className={buttonVariants({ variant: "outline", className: "mt-4" })}>
            Create your first track
          </Link>
        </div>
        {archivedList}
      </>
    );
  }

  return (
    <>
      <nav aria-label="Show" className="mb-4 flex gap-1">
        {TRACK_FILTERS.map((f) => (
          <Link
            key={f.value}
            href={f.value === "active" ? "/tracks" : `/tracks?show=${f.value}`}
            aria-current={f.value === filter ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1 text-sm tabular-nums",
              f.value === filter ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {f.label} ({counts[f.value]})
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">{EMPTY[filter]}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((track) => (
            <li key={track.id}>
              <TrackCard track={track} currentYear={currentYear} />
            </li>
          ))}
        </ul>
      )}
      {archivedList}
    </>
  );
}
