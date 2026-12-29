import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Plus, UserRound } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { formatLongDate, todayIn } from "@/lib/dates/calendar";
import { firstName, greetingFor, hourIn } from "@/lib/dates/greeting";
import { getGoals, stepsDoneSince } from "@/lib/goals/queries";
import { getHabitWeek, getTodayHabits } from "@/lib/habits/queries";
import { weekStart } from "@/lib/habits/week";
import { getTodayLessons } from "@/lib/lessons/queries";
import { getDueFollowUps } from "@/lib/contacts/queries";
import { getTodayNotes } from "@/lib/notes/queries";
import { getBudgetOverview, spentOn } from "@/lib/money/queries";
import { getPrinciple } from "@/lib/principles/queries";
import { isProfileEmpty } from "@/lib/profile/context";
import { getProfile } from "@/lib/profile/queries";
import { GoalsTable, type GoalRow } from "./goals-table";
import { FollowUpsCard } from "./follow-ups-card";
import { HabitChecklist } from "./habit-checklist";
import { MistakesToReview } from "./mistakes-to-review";
import { MoneyDueCard } from "./money-due-card";
import { NotesCard } from "./notes-card";
import { PrincipleCard } from "./principle-card";
import { ScheduleCard } from "./schedule-card";
import { StatsPill } from "./stats-pill";
import { TodayLessons } from "./today-lessons";
import { WeekReviewCard } from "./week-review-card";

export const metadata: Metadata = { title: "Today" };

/** How many goals the Goals card lists before "See all". */
const GOALS_SHOWN = 5;

export default function TodayPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <Suspense fallback={<TodaySkeleton />}>
        <TodayContent />
      </Suspense>
    </main>
  );
}

async function TodayContent() {
  const user = await requireOnboardedUser();
  // The date in the user's timezone decides which habits are due and which
  // check-ins count as today.
  const today = todayIn(user.timezone);
  const [{ habits, activeCount }, week, lessons, principle, goals, stepsThisWeek, spentToday, notes, profile, followUps, budget] = await Promise.all([
    getTodayHabits(user.id, today),
    getHabitWeek(user, today),
    getTodayLessons(user, today),
    getPrinciple(user.id, today), // only reads; the card writes it once if missing
    getGoals(user.id, today),
    stepsDoneSince(user.id, weekStart(today)),
    spentOn(user.id, today),
    getTodayNotes(user, today),
    getProfile(user.id),
    getDueFollowUps(user.id, today),
    getBudgetOverview(user.id, today),
  ]);

  const active = goals.filter((g) => g.status === "active");
  const goalRows: GoalRow[] = active.slice(0, GOALS_SHOWN).map((g) => ({
    goalId: g.id,
    title: g.title,
    status: g.schedule.status,
    progress: g.schedule.progress,
    daysLeft: g.schedule.daysLeft,
    step: g.nextStep ? { id: g.nextStep.id, title: g.nextStep.title } : null,
  }));
  const name = firstName(user.name);
  const todo = lessons.find((lesson) => !lesson.done);
  const nextLesson = todo ? { href: `/tracks/${todo.trackId}/day/${todo.dayNumber}` } : null;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {/* Written like the date at the top of a notebook page. */}
          <p className="font-hand text-xl leading-none text-primary">{formatLongDate(today)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {greetingFor(hourIn(user.timezone))}
            {name ? `, ${name}` : ""}
          </h1>
        </div>
        <Link href="/money?add=expense#quick-add" className={buttonVariants({ variant: "outline" })}>
          <Plus />
          Expense
        </Link>
      </header>

      <div className="mt-6">
        <StatsPill
          streak={Math.max(0, ...habits.filter((h) => h.streakUnit === "day").map((h) => h.streak))}
          habitsDone={habits.filter((h) => h.dueToday && h.doneToday).length}
          habitsDue={habits.filter((h) => h.dueToday).length}
          stepsThisWeek={stepsThisWeek}
          spentCents={spentToday}
          currency={user.currency}
          budget={budget}
        />
      </div>

      <div className="mt-6 flex flex-col gap-6">
        {/* Sundays, Mondays and the 1st only. Its sentence streams in on its own so it never holds up the page. */}
        <WeekReviewCard user={user} today={today} />
        {isProfileEmpty(profile) && (
          <section
            aria-label="About you"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed p-4"
          >
            <p className="text-sm">
              <span className="font-medium">Tell Compound about yourself</span>{" "}
              <span className="text-muted-foreground">so principles, tracks and goal plans fit you.</span>
            </p>
            <Link href="/profile" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <UserRound />
              Fill in About you
            </Link>
          </section>
        )}
        <GoalsTable rows={goalRows} total={active.length} />

        {/* grid-cols-1 and min-w-0: a long word (a pasted link) wraps instead of widening the page. */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            {habits.length > 0 ? (
              <HabitChecklist habits={habits} week={week} today={today} />
            ) : (
              <div className="rounded-2xl border border-dashed p-8 text-center">
                <p className="font-medium">
                  {activeCount > 0 ? "No habits scheduled today." : "You don't have any habits yet."}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {activeCount > 0
                    ? "Enjoy the rest day. Your streaks are safe."
                    : "Habits you add will show up here."}
                </p>
                <Link href="/habits" className={buttonVariants({ variant: "outline", className: "mt-4" })}>
                  {activeCount > 0 ? "Manage habits" : "Add a habit"}
                </Link>
              </div>
            )}
            <NotesCard notes={notes.notes} openCount={notes.openCount} dueCount={notes.dueCount} today={today} />
          </div>

          <div className="flex min-w-0 flex-col gap-6">
            {/* Streams in on its own, so a slow Google Calendar never holds up the page. */}
            <Suspense fallback={null}>
              <ScheduleCard user={user} today={today} lesson={nextLesson} />
            </Suspense>
            <TodayLessons
              lessons={lessons}
              mistakes={
                <Suspense fallback={null}>
                  <MistakesToReview user={user} />
                </Suspense>
              }
            />
            {/* Always rendered: it hides itself while nothing is due, but keeps Snooze all's Undo. */}
            <FollowUpsCard contacts={followUps.contacts} total={followUps.total} today={today} />
            {/* Repeating bills and income that are due: streamed in on its own. */}
            <Suspense fallback={null}>
              <MoneyDueCard user={user} today={today} />
            </Suspense>
            <PrincipleCard initial={principle} />
          </div>
        </div>
      </div>
    </>
  );
}

function TodaySkeleton() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="h-4 w-40 rounded bg-muted" />
      <div className="mt-2 h-8 w-64 rounded bg-muted" />
      <div className="mt-6 h-11 rounded-2xl bg-muted lg:w-2/3 lg:rounded-full" />
      <div className="mt-6 h-48 rounded-2xl bg-muted" />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="h-72 rounded-2xl bg-muted" />
        <div className="h-72 rounded-2xl bg-muted" />
      </div>
    </div>
  );
}
