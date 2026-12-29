import type { SearchResult } from "./results";

// The pages and quick actions search can open. Matched on the device as you
// type, so they show at once and need no database.

interface PageEntry {
  title: string;
  href: string;
  /** Other words people may type for it. */
  keywords: string;
  /** Shown before anything is typed. */
  suggested?: boolean;
}

export const PAGES: PageEntry[] = [
  { title: "Add expense", href: "/money?add=expense", keywords: "spend spent money buy paid", suggested: true },
  { title: "Add income", href: "/money?add=income", keywords: "salary earned money" },
  { title: "New note", href: "/notes?new=1", keywords: "to-do todo write", suggested: true },
  { title: "New goal", href: "/goals/new", keywords: "plan", suggested: true },
  { title: "New track", href: "/tracks/new", keywords: "learn course study lesson" },
  { title: "Today", href: "/today", keywords: "home dashboard", suggested: true },
  { title: "Schedule", href: "/schedule", keywords: "calendar week events" },
  { title: "Habits", href: "/habits", keywords: "streaks routine" },
  { title: "Learn", href: "/tracks", keywords: "tracks lessons courses" },
  { title: "Goals", href: "/goals", keywords: "plans milestones" },
  { title: "Money", href: "/money", keywords: "expenses spending budget month" },
  { title: "Money this year", href: "/money/year", keywords: "annual spending" },
  { title: "Categories and budgets", href: "/money/categories", keywords: "money budget" },
  { title: "Repeating items", href: "/money/recurring", keywords: "money bills rent salary recurring monthly" },
  { title: "Notes", href: "/notes", keywords: "to-dos todo" },
  { title: "Due to-dos", href: "/notes?filter=due", keywords: "notes todo overdue late snooze" },
  { title: "Contacts", href: "/contacts", keywords: "people networking follow up" },
  { title: "Progress", href: "/progress", keywords: "stats history" },
  { title: "Week in review", href: "/review", keywords: "weekly summary", suggested: true },
  { title: "Month in review", href: "/review/month", keywords: "monthly summary" },
  { title: "Year in review", href: "/review/year", keywords: "yearly annual summary" },
  { title: "About you", href: "/profile", keywords: "profile resume" },
  { title: "Settings", href: "/settings", keywords: "reminders notifications timezone currency account calendar", suggested: true },
];

/**
 * The pages whose name or keywords contain every word typed, names that start
 * with it first. Nothing typed: the suggested ones.
 */
export function matchPages(query: string): SearchResult[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const found =
    words.length === 0
      ? PAGES.filter((p) => p.suggested)
      : PAGES.filter((p) => {
          const text = `${p.title} ${p.keywords}`.toLowerCase();
          return words.every((w) => text.includes(w));
        }).sort((a, b) => Number(b.title.toLowerCase().startsWith(q)) - Number(a.title.toLowerCase().startsWith(q)));
  return found.map((p) => ({ kind: "page", id: p.href, title: p.title, detail: null, href: p.href }));
}
