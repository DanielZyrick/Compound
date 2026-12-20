import Link from "next/link";
import { BookOpen, Flag, ListChecks } from "lucide-react";
import type { YearDone as Done } from "@/lib/review/year";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Row = { key: string; href: string; title: string; count: string };

/**
 * What got done in the year, counted: steps per goal, lessons per track, then
 * to-dos, people and mistakes. A year has too much to list item by item.
 */
export function YearDone({ done }: { done: Done }) {
  const groups = [
    {
      label: "Goal steps",
      icon: Flag,
      total: done.goals.reduce((sum, g) => sum + g.count, 0),
      rows: done.goals.map((g): Row => ({ key: g.goalId, href: `/goals/${g.goalId}`, title: g.title, count: plural(g.count, "step", "steps") })),
    },
    {
      label: "Lessons and readings",
      icon: BookOpen,
      total: done.tracks.reduce((sum, t) => sum + t.count, 0),
      rows: done.tracks.map(
        (t): Row => ({
          key: t.trackId,
          href: `/tracks/${t.trackId}`,
          title: t.title,
          count: t.type === "reading" ? plural(t.count, "day read", "days read") : plural(t.count, "lesson", "lessons"),
        }),
      ),
    },
    {
      label: "Also done",
      icon: ListChecks,
      total: null,
      rows: [
        done.todos > 0 && { key: "todos", href: "/notes?filter=done", title: "To-dos ticked off", count: String(done.todos) },
        done.touchpoints > 0 && {
          key: "people",
          href: "/contacts",
          title: `Kept in touch with ${plural(done.people, "person", "people")}`,
          count: plural(done.touchpoints, "time", "times"),
        },
        done.fixes > 0 && { key: "fixes", href: "/tracks", title: "Mistakes fixed in practice", count: String(done.fixes) },
        done.learned > 0 && { key: "learned", href: "/tracks", title: "Mistakes learned for good", count: String(done.learned) },
      ].filter((row): row is Row => Boolean(row)),
    },
  ].filter((group) => group.rows.length > 0);

  if (groups.length === 0) {
    return (
      <p className="mt-3 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        Nothing ticked off this year yet. Goal steps, lessons, to-dos and people you keep in touch with show up here.
      </p>
    );
  }

  return (
    <div className="mt-3 grid gap-4 sm:grid-cols-2">
      {groups.map(({ label, icon: Icon, total, rows }) => (
        <section key={label} aria-label={label} className="min-w-0 rounded-xl border">
          <h3 className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-medium">
            <Icon className="size-4 text-muted-foreground" aria-hidden />
            {label}
            {total !== null && <span className="ml-auto tabular-nums text-muted-foreground">{total}</span>}
          </h3>
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.key}>
                <Link href={row.href} className="flex items-baseline gap-3 px-4 py-2 text-sm outline-none hover:bg-muted focus-visible:bg-muted">
                  <span className="min-w-0 flex-1 wrap-break-word">{row.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{row.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
