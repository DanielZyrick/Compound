import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatLongDate } from "@/lib/dates/calendar";
import { gridSummary, type GridDay } from "@/lib/progress/grid";
import type { Year } from "@/lib/progress/queries";
import { monthLabels, toWeeks, type YearDay } from "@/lib/progress/year";
import { cn } from "@/lib/utils";
import { CELL, GridLegend, STATUS_LABELS } from "./checkin-grid";

// Five steps of green for how much of a day got done; none done is outlined
// like a missed day, so it never looks like a day off.
const SHADES = [CELL.missed, "bg-success/25", "bg-success/50", "bg-success/75", "bg-success"] as const;
const NOTHING_DUE = "bg-muted";

const CELL_PX = 10;
const GAP_PX = 2;

/** "Your year" on Progress: the last 53 weeks, for all habits or one picked with ?habit=. */
export function YearView({ year }: { year: Year }) {
  const weeks = toWeeks<YearDay | GridDay | null>(year.days);
  const months = monthLabels(year.start, weeks.length);

  return (
    <section aria-labelledby="year-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="year-heading" className="text-lg font-semibold">
          Your year
        </h2>
        <span className="text-sm text-muted-foreground">Last 12 months</span>
      </div>

      {year.active.length > 0 && <HabitPicker year={year} />}

      <p className="mt-3 text-sm text-muted-foreground">
        {year.habit ? habitLine(year.habit.name, year.days) : allLine(year.summary)}
      </p>

      {/* Wider than a phone: it scrolls sideways, opening on the latest weeks (row-reverse starts at the right;
          mr-auto keeps it on the left when it fits). */}
      <div
        role="region"
        aria-label="Your year, day by day"
        tabIndex={0}
        className="mt-3 flex flex-row-reverse overflow-x-auto rounded-lg pb-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div aria-hidden className="mr-auto flex shrink-0 gap-1.5 text-[10px] leading-none text-muted-foreground">
          <div className="grid pt-4" style={{ gridTemplateRows: `repeat(7, ${CELL_PX}px)`, rowGap: GAP_PX }}>
            {["Mon", "", "Wed", "", "Fri", "", ""].map((label, i) => (
              <span key={i} className="self-center">
                {label}
              </span>
            ))}
          </div>
          <div>
            <div className="relative h-4">
              {months.map(({ week, label }) => (
                <span key={week} className="absolute top-0" style={{ left: week * (CELL_PX + GAP_PX) }}>
                  {label}
                </span>
              ))}
            </div>
            <div
              className="grid grid-flow-col"
              style={{
                gridTemplateRows: `repeat(7, ${CELL_PX}px)`,
                gridAutoColumns: `${CELL_PX}px`,
                gap: GAP_PX,
              }}
            >
              {weeks.flat().map((day, i) => (
                <Square key={day?.date ?? `future-${i}`} day={day} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2">{year.habit ? <GridLegend /> : <ShareLegend />}</div>
    </section>
  );
}

/** All habits, then each active habit: links, so the page stays a server page. */
function HabitPicker({ year }: { year: Year }) {
  const options = [{ id: null, name: "All habits" }, ...year.active];
  return (
    <nav aria-label="Show the year for" className="mt-3">
      <ul className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const current = (year.habit?.id ?? null) === option.id;
          return (
            <li key={option.id ?? "all"} className="min-w-0">
              <Link
                href={option.id ? `/progress?habit=${option.id}` : "/progress"}
                scroll={false}
                aria-current={current ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: current ? "secondary" : "ghost", size: "sm" }),
                  "max-w-56 truncate",
                  !current && "text-muted-foreground",
                )}
              >
                <span className="truncate">{option.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Square({ day }: { day: YearDay | GridDay | null }) {
  if (!day || ("kind" in day && day.kind === "future")) return <div />;
  const { className, label } = "kind" in day ? shareLook(day) : habitLook(day);
  return <div title={`${formatLongDate(day.date)}: ${label}`} className={cn("relative rounded-[2px]", className)} />;
}

function shareLook(day: Exclude<YearDay, { kind: "future" }>): { className: string; label: string } {
  switch (day.kind) {
    case "share":
      return { className: SHADES[day.level], label: `${day.done} of ${day.due} done` };
    case "pending":
      return { className: CELL.pending, label: `today, 0 of ${day.due} done so far` };
    case "rest":
      return { className: CELL.rest, label: STATUS_LABELS.rest };
    default: // "none"
      return { className: NOTHING_DUE, label: "Nothing due" };
  }
}

function habitLook(day: GridDay): { className: string; label: string } {
  return { className: CELL[day.status], label: STATUS_LABELS[day.status] + (day.note ? ` · ${day.note}` : "") };
}

function allLine(summary: Extract<Year, { habit: null }>["summary"]) {
  const { checkins, perfectDays, percent } = summary;
  if (percent === null) return "Nothing was due in the last 12 months yet.";
  return [
    `${checkins} ${checkins === 1 ? "check-in" : "check-ins"}`,
    `${perfectDays} ${perfectDays === 1 ? "day" : "days"} with everything done`,
    `${percent}% of due habits done`,
  ].join(" · ");
}

function habitLine(name: string, days: (YearDay | GridDay | null)[]) {
  const grid = days.filter((d): d is GridDay => d !== null && "status" in d);
  const { done, scheduled } = gridSummary(grid);
  return scheduled > 0 ? `${name}: done on ${done} of ${scheduled} due days` : `${name}: ${done} ${done === 1 ? "check-in" : "check-ins"}`;
}

/** Less to more, then the two squares that aren't a share. */
function ShareLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        None done
        {SHADES.map((shade, i) => (
          <span key={i} aria-hidden className={cn("relative inline-block size-3 rounded-[3px]", shade)} />
        ))}
        All done
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden className={cn("relative inline-block size-3 rounded-[3px]", CELL.rest)} />
        {STATUS_LABELS.rest}
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden className={cn("relative inline-block size-3 rounded-[3px]", NOTHING_DUE)} />
        Nothing due
      </li>
    </ul>
  );
}
