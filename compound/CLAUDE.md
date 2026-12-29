@AGENTS.md

# Project: Compound

Tagline: Small daily steps, compounding growth.

Compound is a web app for getting 1% better every day. It has three modules:
1. **Learning & Habits** — daily habits with streaks, AI-generated learning tracks
   (e.g., English, Python, Bible reading, business, thinking skills) with daily lessons,
   typed exercises and AI feedback, and a daily thinking or business principle.
2. **Goals** — the AI drafts a plan (milestones and steps) the user can edit. Each goal
   has a deadline with buffer days, and a schedule that adjusts itself when the user
   falls behind. In-app reminders only.
3. **Money** — record every expense and income. Monthly view, user-managed categories,
   and income that can go toward a goal's savings target.

This is my portfolio project. I am the developer; you are my pair programmer.

## Tech stack
- Next.js 16 (App Router, `cacheComponents`), React 19, TypeScript (strict), Tailwind CSS 4,
  shadcn/ui on Base UI
- PostgreSQL on Neon with Kysely (typed queries, migrations with Kysely's migrator)
- Auth.js (NextAuth) with Google and GitHub sign-in. Users are matched by email, so only
  provider-verified emails are accepted (`auth.ts`, `lib/auth/verified-email.ts`).
- Claude API via @anthropic-ai/sdk, called ONLY from server code (route handlers / server actions)
- Zod 4 for validating all AI JSON output and form input
- Vitest for unit tests, Playwright for end-to-end tests
- Deployed on Vercel (root directory `compound`)

## Database tables
Types live in `lib/db/types.ts`; migrations in `db/migrations/` (listed in `index.ts`).
- users (id, email, name, image, timezone, currency, created_at, onboarded_at, is_demo, reminder_hour, reminded_on, reminders_resume_on)
  — is_demo: a "Try the demo" account (see Pages: Try the demo). reminder_hour: 0-23 in the user's timezone, null = off;
  reminded_on: the local date of the last reminder; reminders_resume_on: the local date reminders start again after a
  pause, null = not paused (see Reminders: pausing)
- push_subscriptions (id, user_id, endpoint unique, p256dh, auth, created_at) — a device that turned notifications on;
  one owner per endpoint, at most 10 per user (`MAX_DEVICES`), dropped when the push service says 404/410
- scheduler_checks (job PK, checked_at) — when a scheduled job last called; one row, "reminders" (see Reminders: the alarm).
  Not about any user, so not in the data export or account deletion
- focus_areas (id, user_id, goal, custom_label, description, created_at) — chosen during
  onboarding: career, business, faith, health, or custom
- habits (id, user_id, name, schedule, weekly_target nullable, created_at, archived_at) — weekly_target: "N times a week,
  any days" (1-6); its schedule is then every day. Null: set days. Never on a track's habit (saveHabit refuses)
- habit_checkins (id, habit_id, date, note nullable, created_at) — unique (habit_id, date); note: one line on the day (see Rules)
- habit_rest_days (id, habit_id, date, created_at) — unique (habit_id, date); a planned day off for a set-days habit (see Rules)
- tracks (id, user_id, title, topic, type: skill | reading | thinking, level, reading_plan,
  total_days, start_date, habit_id nullable, status, plan_source, details nullable)
  — details: the learner's optional specifics (≤ 500 chars, from "Anything specific?"),
  passed in <details> tags to the plan prompt and every lesson prompt; shown on the track page
- track_days (id, track_id, day_number, title, summary, completed_at)
- lessons (id, track_day_id, content, source, created_at)
- attempts (id, lesson_id, user_id, exercise_index, answer, is_correct, feedback,
  better_version, source, created_at)
- practice_exercises (id, user_id, lesson_id, exercise_index, content, source, answer, is_correct, feedback,
  better_version, answered_at, created_at) — a fresh exercise the AI wrote for a mistake; at most one unanswered per
  mistake (partial unique index), 3 per mistake (`MAX_PRACTICE_PER_MISTAKE`)
- reflections (id, user_id, track_day_id, text, created_at, updated_at)
- daily_principles (id, user_id, date, content, source, reflection, created_at)
  — one principle per user per day, generated once and cached
- ai_calls (id, user_id, day, purpose, model, ok, input_tokens, output_tokens, created_at)
  — for the daily limit and cost tracking
- goals (id, user_id, title, why, details nullable, start_date, deadline, original_deadline nullable, buffer_days, status,
  plan_source, guide, target_cents, created_at, completed_at) — details: optional specifics
  (≤ 500 chars: what done looks like, what they have, limits), passed in <details> tags to
  the goal plan prompt; shown on the goal page. original_deadline: the first deadline, saved by the first
  "Extend deadline" (coalesce) and never changed after; null means never extended. The goal page says "extended from …"
- goal_milestones (id, goal_id, position, title, description, weight, planned_due)
- goal_steps (id, milestone_id, position, title, done_on, created_at)
- money_categories (id, user_id, kind: expense | income, name, icon, position, monthly_budget_cents (expense only, applies every month), archived_at) — budget left, over and pace in lib/money/budget.ts
  — unique per (user_id, kind, lower(name)); defaults are seeded on first use
- transactions (id, user_id, kind, amount_cents, category_id, note, occurred_on, goal_id, recurring_id) — recurring_id: the
  repeating item it was added from (set null if that goes); at most one per item per month (unique index)
- recurring_transactions (id, user_id, kind, amount_cents, category_id cascade, note, day_of_month 1-31, starts_on, stopped_at,
  created_at) — rent, bills, salary. Never added on their own: Money lists them for the user to add (lib/money/recurring.ts:
  day 29-31 falls on a shorter month's last day). Stopping keeps what they added. At most 50 going (`MAX_RECURRING`)
- notes (id, user_id, title, body, pinned, color, done_at, due_on, repeat, repeat_day, repeated_from, created_at, updated_at) — quick notes
  and to-dos shown as sticky notes; color is the paper (lib/notes/colors.ts); done_at set when ticked off; due_on is an optional due date (labels and "is it due" in lib/notes/due.ts);
  repeat: daily | weekly | monthly or null (needs due_on, a check), repeat_day: the day it keeps, 1-7 (Monday first) when
  weekly (or null: the old code saved none while migration 033 ran; the due date's weekday is used), 1-31 when monthly,
  null otherwise (a check), repeated_from: the done note a copy came from (set null on delete). See Rules: repeating to-dos
- profiles (user_id PK, role, improve, skills, interests, daily_minutes 10|20|30|60, recommendations jsonb, recommended_at, updated_at) — "About you"; every field optional
- contacts (id, user_id, name, company, role, where_met, email, phone, linkedin https only, notes, follow_up_on, goal_id set null on goal delete, created_at, updated_at) — never sent to the AI
- contact_touchpoints (id, contact_id, happened_on, note <= 280, created_at) — "last contacted" is the newest happened_on, never stored
- calendar_connections (user_id PK, google_email, refresh_token and access_token encrypted with CALENDAR_TOKEN_KEY, access_expires_at, connected_at) — Google Calendar read-only; events are fetched live, never stored or sent to the AI

Rules:
- Streaks are calculated from habit_checkins, never stored. All go through `habitStreaks` (lib/habits/streaks.ts): days for
  set days, weeks (Monday to Sunday) for a weekly target (lib/habits/weekly.ts: `weekProgress`, `weeklyStreak`, `dueToday`).
  A weekly habit is never missed on a single day: the week strip, the Progress grid and Week in review show its days without a
  check-in as off; this week only breaks its streak once it's over. The habit form offers "On set days | Times a week" (1-6; not on a track's
  habit). Today and Habits show "2 of 3 this week" or "Done for the week" (`describeWeek`); Today's "N of M done" counts a
  weekly habit only while `dueToday`, and `applyTick` is its optimistic update. Streaks in weeks show "wk" (`StreakBadge`,
  components/streak-badge.tsx; `streakLabel` for screen readers); Progress's longest-streak tile counts day streaks only.
  The demo's gym habit is 3 times a week.
- Goal schedules (status, adjusted dates, buffer used) are calculated by pure functions in
  `lib/goals/schedule.ts`, never stored. The pace comes from the ORIGINAL plan's last
  planned_due, so extending a deadline really helps.
- A track day opens on its own date OR as soon as the previous day is done (own pace, in
  order; `isDayOpen` in `lib/lessons/rules.ts`). Server actions enforce the same rule.
- Completing a lesson in a track with a habit_id auto-checks that habit for the day. Finishing the last day (or
  archiving the track) archives that habit, unless an active track still uses it (`retireTrackHabit`, lib/tracks/complete.ts;
  restoring a finished track doesn't bring it back). Check-ins are kept, so streaks and Week in review keep the history.
- Rest days (lib/habits/rest.ts, pure and tested: `restRefusal`, `restDaysLeft`): a set-days habit due that day can take one, at most
  2 a calendar month (`MAX_REST_DAYS_PER_MONTH`). Never a weekly-target habit or a track's habit. Streaks skip them like unscheduled
  days (neither add nor break), and a habit resting today isn't `dueToday`, so Today's count, reminders and Mark done leave it out.
  Rest and done exclude each other: ticking it done deletes the rest (`setHabitDoneToday`), and a done day can't be rested.
  `setHabitRestDay` (lib/habits/checkin.ts) locks the habit's row while it counts the month, so two taps can't take a third.
  On Today (`setRestToday`): a Rest button beside a set-days habit not done yet, then "Resting today" with Undo (today only).
  Today loads the whole month's rest days (`restDatesFor`) so its "left" count matches the server's. `e2e/rest-days.spec.ts`.
  On /habits a tap on a past day cycles missed → done → rest day → missed (`nextState`, lib/habits/fill-in.ts; the rest step is
  skipped when `canRest` is false); `setPastHabitDay` (lib/habits/checkin.ts) sets a day's state in one locked transaction.
  Shown as "rest": the week strip leaves a resting habit out of that day (a day where every habit rested is "rest"), the
  Progress grid and Week in review squares draw a short bar ("Rest day"), never counted as due or missed. In the data export
  (`restDays` per habit) and the demo (Read 10 pages has one).
- Habit notes: one line on a check-in ("ran 5 km"), habit_checkins.note, 1-140 characters (`MAX_HABIT_NOTE`, lib/validation/limits.ts;
  a check in the database too). `habitNoteSchema` collapses spaces and makes an empty note null (removed). The one-line box is
  `HabitNoteEditor` (components/habit-note-editor.tsx: Enter or Save saves, Escape or Cancel closes, focus goes back to the
  button that opened it). Today: a done habit (not a track's) shows "Add note" / "Edit note" where Rest would be, opening the
  box under it; the note shows in grey under the habit (`setNoteToday`). Habits, the last 7 days (`PastDays`, `setPastNote`;
  `canNoteOn` in lib/habits/fill-in.ts): the day just tapped done gets "Add note for Tue 9", and the week's notes are listed
  under the days ("Notes on Run"), each with Edit. Both go through `setHabitNote` (lib/habits/checkin.ts), which updates only
  that day's check-in of the user's own active habit, so a day that isn't done is refused. Unticking (or making it a rest
  day) deletes the check-in and its note. Week in review lists a habit's notes under its squares ("Tue · ran 5 km"), Progress
  grid squares show it on hover, the data export has `notes` per habit (`checkins` stays a list of dates), and the demo's
  Read 10 pages has three. Ctrl+K search finds them (see Search). Not on the reminder. `e2e/habit-notes.spec.ts`.
- Missed days can be filled in on /habits for the last 7 days (only days the habit was due, after it was created). Habits linked to a track are not; finishing lessons checks those, and only that: on Today they are a link to the track (`LessonHabitRow`), not a checkbox, and `setCheckin` refuses them.
- All dates use the user's timezone (`lib/dates/calendar.ts`).
- What the AI knows about the user comes from `getLearnerContext` (`lib/profile`): focus areas plus "About you". Principles, track plans and goal plans pass it inside tags and treat it only as a description.
- "Fill in from your resume" (`lib/profile/resume.ts`): a PDF under 4 MB is checked by its bytes, sent to Claude once as a document, and never stored. It only drafts the About you answers (no contact details); the user saves them. Server actions allow 5 MB bodies for this (next.config.ts).
- Repeating to-dos (lib/notes/repeat.ts, pure and tested): `setNoteDone` (app/(app)/notes/actions.ts) locks the note, marks it
  done, hands its repeat to a fresh copy (title, body, colour, pin) due on `nextDue`: the first day its rule falls on after the
  due date (not the day ticked), then on until after today, so a to-do weeks behind comes back once; weekly keeps its weekday,
  monthly its day (repeat_day, from `repeatDayFor`; `dueDateIn` from lib/money/recurring.ts: 29-31 is a shorter month's last
  day). Saving a due date in the editor moves repeat_day; Snooze doesn't, so a snoozed one's next copy keeps the day. Unticking the done one deletes its copy if still
  open and takes the repeat back. A done copy shows no repeat. The Repeat choice (`RepeatSelect`, notes/quick-add.tsx) is in quick
  add and the editor; choosing one with no date fills in today, clearing the date clears it. The demo's "Water the plants" is
  weekly; the data export has `repeat`. `e2e/notes.spec.ts`. Only open notes count toward the limit (`MAX_OPEN_NOTES`, 500, in
  notes/actions.ts), so that history never blocks a new note; `MAX_NOTES_KEPT` (10,000, done included) stops runaway scripts.
  A copy made by ticking off is never refused (it replaces an open one).
- Snooze (`SnoozeMenu`, components/snooze-menu.tsx, a dropdown: Tomorrow | Next week, `SNOOZE_DAYS` in lib/dates/snooze.ts; also
  on Today's follow-ups, see /contacts): on a sticky
  note that's open and due today or overdue (`isDue`), on Today's card and the Notes board. `snoozeNote` (notes/actions.ts)
  sets due_on to that many days from the user's today, only on an open note with a due date; `useNotes` shows the new date at
  once. Today's count, the sidebar dot and the reminder follow due_on. `e2e/notes.spec.ts`.
- Money is stored in integer cents (`lib/money/amount.ts`), never floats. One currency per
  user, PHP by default.
- Archived categories stay on old transactions but aren't offered for new ones. Only income
  can go toward a goal, and only a goal with a savings target.

## Pages
- /onboarding — step form: focus areas with a description, first habits, timezone
- /today — habits, today's lessons, goal steps due, spent today, principle of the day. "Money to add" (app/(app)/today/money-due-card.tsx, own Suspense; `todayMoneyCard` in lib/money/recurring.ts): repeating items due and not added (3 at most, then See all), with the same Add as Money (`RepeatingRows`); ones added today stay, marked added, until tomorrow
- /habits — manage habits, see streaks, fill in missed days from the last week. Archived habits show their record
  (streak when archived, best, days done; lib/habits/archived.ts); one a finished track retired says "Finished with …"
  and can't be restored (`finishedWith`; setArchived refuses it too).
- /tracks, /tracks/new, /tracks/[id], /tracks/[id]/day/[n] — learning tracks and lessons. Learn filters with `?show=active|completed|all` (Active by default; lib/tracks/filter.ts), with archived tracks in a folded list below. One active track per topic and type (lib/tracks/duplicate.ts; checked before the AI call and again under a per-user advisory lock when saving). Tracks can be archived from the track page or the ⋯ menu on a Learn card (their habit too, unless shared) and restored from Learn's Archived list.
  A finished track's page opens with a recap instead of the progress bar (`trackRecap`, lib/tracks/recap.ts; data from `getTrackRecapData`): finish date, exercises answered, right first time, mistakes fixed; for reading, days with a reflection and the reflections, folded. Its habit line shows only if finishing retired it.
  /tracks/[id]/mistakes lists mistakes to review (`?show=all`): exercises whose first answer was wrong, worked out from attempts and never stored (`collectMistakes` in lib/mistakes/collect.ts; a later right try marks one "fixed later"; ungraded demo answers never count). The track page shows a count card once there is one.
  "Practice this" (app/(app)/tracks/[id]/mistakes/actions.ts, lib/mistakes/practice.ts): the fast model writes one fresh exercise of the same type on the same idea; a right answer marks the mistake "fixed in practice" (it stays on To review until tomorrow so the result shows, but stops counting). Lessons and practice share the exercise components in app/(app)/tracks/exercises.tsx.
  Check-backs (`reviewStage`, lib/mistakes/review.ts, pure and tested; never stored): 7 days (`CHECK_AFTER_DAYS`, user's dates) after a fix (in practice, or a later right try in the lesson: `fixedLaterAt`) a mistake comes back once. The practice exercise written after a fix is its check-back: right → learned for good; wrong → back to review with a fresh set of 3; ungraded (demo) → still due. `needsReview` (to review, check-back due, checking) drives every count; startPractice asks the stage what's allowed. getTrackMistakes, getMistakeCounts and getMistake take the user (for the timezone) and return each mistake's `stage`.
  Today lists "N mistakes to review" per active track under Today's learning, in its own Suspense (`getMistakeCounts`, which only loads lessons with a wrong answer).
- /goals, /goals/new, /goals/[id] — goals, the AI plan, step editing, savings. Once every step is done, a recap replaces the progress
  bar and status (`goalRecap`, lib/goals/recap.ts, pure and tested): finish date against the deadline, days it took, buffer used, steps,
  savings, and "Set a new goal". It measures against the current deadline; after an extension it adds a line measuring
  against the first one (`extension`).
- /money — quick add (`?add=expense|income`; after a budgeted expense it says what's left in that category), month view (`?month=YYYY-MM`) with a Budget summary and budget bars. "Repeating this month" (always the current month; `monthList` in lib/money/recurring.ts) lists each repeating item as due (Add), coming up (Add now, dated today) or added; Add dates it on its due day (`addRecurring`) and says what's left of a budget. Today's stats pill shows what's left this month.
- /money/year — the year view (`?year=YYYY`, from the first transaction's year to this one; "See the year" under the month title): spent,
  earned and left over with the average spent a month so far, the biggest month, twelve month rows (two bars, linking to that month),
  and the top 5 categories. One grouped query (`getYear`); pure `yearSummary` and `pickYear` in lib/money/year.ts.
  Compared with the year before (`yearComparison`): whole months only (January to last month this year, all 12 for a past
  year), a "₱X more/less than Jan–Nov 2025" line per tile, and a tick on each month's spent bar at last year's spending.
- Download CSV (`CsvLink`, app/(app)/money/csv-link.tsx: by the month's Transactions heading when it has any, under the year's
  totals): GET /api/money/export?month=YYYY-MM or ?year=YYYY (400 otherwise, 401 signed out; `exportTransactions` by user_id,
  oldest first). Pure `toCsv` in lib/money/csv.ts: Date, Type, Category, Amount (cents written as 1250.50, no floats),
  Currency, Note, Goal; RFC 4180 quoting, CRLF, a UTF-8 byte-order mark for Excel, and text starting with = + - @ tab or CR
  gets a leading apostrophe so it can't run as a spreadsheet formula. `e2e/money-export.spec.ts`.
- /money/recurring — repeating items (set up with "Repeats every month" on quick add): change amount, day, category, note; stop
- /money/categories — add, rename, change icon, set a monthly budget (expenses), archive, restore categories
- /notes — quick notes and to-dos (`?filter=open|due|done|all`, `noteFilterFrom` and `notesHref` in lib/notes/filter.ts), with an optional due date; open notes sort pinned first, then by due date. Due is open to-dos due today or overdue, the longest overdue first (`getNotes` takes the user for their today); one snoozed or ticked off leaves it on the refresh. Ctrl+K's "Due to-dos" opens it. The Due pill counts them (`countDueNotes`; `dueBadge`: none at 0, 99+ past 99). With 2 or more due, "Snooze all to tomorrow" (`SnoozeAll`, components/snooze-all.tsx, shared with Today's Follow up card and given its two actions; on the page, not the board, so its Undo stays once the list is empty; `snoozeAllDue` / `undoSnoozeAll` in notes/actions.ts) moves them with the reminder's `snoozeDueNotes`, says `snoozedMessage`'s title, and Undo puts each back (`unsnoozeNotes`; `snoozedNotesSchema` in lib/validation/notes.ts, shared with the reminder route). Today's Notes card puts overdue and due-today notes first with a "2 due" count that links to Due, and the same Snooze all under its quick add (snoozed ones stay on the card, due tomorrow), and the sidebar shows an attention dot on Notes (its link stays /notes).
- /contacts — networking contacts (`?filter=all|due|goal`, `?q=` search); /contacts/[id] shows, edits and deletes one. Sidebar only; on phones, sidebar-only pages are in the account menu.
  A contact page logs touchpoints and sets the next follow-up (lib/contacts/follow-up.ts). Today shows a Follow up card (Done logs a touchpoint; Snooze is the to-dos' menu, Tomorrow or Next week: `snoozeFollowUp`); the goal page lists linked contacts.
  With 2 or more due, the card has the to-dos' `SnoozeAll` (`snoozeAllFollowUps` / `undoSnoozeAllFollowUps` in contacts/actions.ts,
  `snoozeDueFollowUps` / `unsnoozeFollowUps` in lib/contacts/snooze-due.ts, `snoozedFollowUpsMessage`). Today always renders the
  card: it's `hidden` (not removed, so Snooze all keeps its state while Undo's refresh arrives) while nothing is due, unless
  Undo is showing (`onHoldingUndo`), as Snooze all empties it. `e2e/contacts.spec.ts`.
  In the desktop sidebar only; phones reach it from the Today card
- /progress — overall stats and habit history; links to /review. "Your year" (app/(app)/progress/year-view.tsx; pure logic in
  lib/progress/year.ts, loaded by `getYear`): the last 53 weeks, a column per week (Monday on top), every habit, archived ones
  for the time they were active. All habits: each day shaded by the share of due habits done (`shareLevel`, 0-4; none done is
  outlined like a miss; today is pending until something's done; rest-only days and days with nothing due aren't shares), with
  "N check-ins · N days with everything done · N% of due habits done" (`yearSummary`: today counts only what's done).
  `?habit=<id>` (an active habit; anything else shows all) draws that habit like the 30-day grid (`habitYearDays`), notes on
  hover. On a phone it scrolls sideways and opens on the latest weeks (flex-row-reverse, no script). `e2e/progress-year.spec.ts`.
  "Your patterns" under it (app/(app)/progress/patterns-view.tsx; `patterns` in lib/progress/patterns.ts, pure and tested;
  from getYear's rows, always all habits): up to 4 sentences by code (no AI) about the last 12 weeks (yesterday back; today and
  rest days never count): best and worst weekday (set days; 4+ due each, 10+ points apart), steadiest and slipping active habit
  (15+ points apart; a weekly target scores whole weeks met), this month against the same days of last month (from the 8th),
  and how often the next due day after a miss was done (3+ misses). Each shows only past its threshold; none: "Patterns show up
  after a few weeks of check-ins."
- /review — Week in review (`?week=YYYY-MM-DD`, Monday to Sunday, kept between the first week and this one; with no value it opens this week, or last week on a Monday). A sentence written by code (no AI), days showed up (habits, lessons, goal steps, to-dos, touchpoints, practice answers; spending doesn't count), mistakes fixed in practice and mistakes learned (right on a check-back: `checkBackIds` in lib/mistakes/queries.ts) in what got done, "Mistakes to review" per track on this week and last, tiles compared with the same days of the week before, habit squares, what got done, spending by category, and "Coming up" (next 7 days) on this week and last. Pure logic in lib/review/week.ts; one load of two weeks in lib/review/queries.ts. On Sundays (this week) and Mondays (last week) Today shows the sentence in its own Suspense with a link and Share your week (`reviewCardFor`, app/(app)/today/week-review-card.tsx)
- First days: every review counts from the user's first day (`firstDay` in ReviewRows, from `firstDayOf`: sign-up, or the
  oldest habit for the demo). `reviewPeriod` marks earlier days `before` and counts `daysCounted` (days started, on or after
  the first day), which the sentence uses ("You showed up today", "1 of 3 days", "on your first day" for a past period
  joined on its last day) and the year's month rows; `daysElapsed` still decides "so far" and what's compared. The week's
  dots and the month's calendar draw those days quietly ("before you started").
  The tiles compare only once the days compared with reach the first day (`noComparison`, set by `reviewPeriod`):
  "first" (started during this period) shows "Your first week/month/year" on every tile, "not yet" (started in the
  period before, after the point compared with) "Nothing to compare yet"; either hides the money line's period before.
- /review/month — Month in review (`?month=YYYY-MM`, kept between the first month and this one; with no value it opens this
  month, or last month on the 1st: `reviewMonthFor`). The week's pieces for a calendar month: the sentence (`periodSentence`),
  a Monday-first calendar of days showed up, tiles against the same days of last month (`sameDayLastMonth`; a finished month
  against the whole month before), each habit's month as a small calendar ("22 of 28 due days"; a weekly target counts whole
  weeks, Monday to Sunday, whose Sunday falls in the month and has passed: `weeksMet`, "Target met 3 of 4 weeks") with its
  notes (folded past 3), Goals (`monthGoals`, month-goals.tsx): each goal going that month (started by its end, not finished
  before it; not archived) with progress by effort at the start and end (steps done by that day; the bar's light part is the
  start), steps and milestones done in it, "Finished Dec 9", and today's status on this month only (a past month's can't be
  worked out: deadline changes and added steps aren't kept by date), what got done (`DoneList period="month"`: dates, 8
  per group then "and N more"), and spending by
  category against each monthly budget (budgeted categories with nothing spent too), under a money line when anything came
  in: "Earned · Spent · Saved ₱X (28% of income)" (or "₱X more than you earned"), then last month the same way, the same days
  of it while this month is going (`moneyPeriod`, `review.money`; income put toward a goal counts; `getMonthReview` loads
  income). The section shows with income and no spending too. Pure logic in lib/review/month.ts
  (`reviewMonth`) on top of the week's `reviewPeriod` (lib/review/week.ts: days, totals, done, categories for any range;
  `reviewWeek` is a thin wrapper), loaded by `getMonthReview` (lib/review/queries.ts; `loadReviewRows` is shared with the
  week: this month and last, plus budgets). The two pages link to each other in their subtitle (the week to its Monday's month;
  the month to its last week, or this week). On the 1st, Today's review card is last month's instead of the week's
  (`monthCardFor`, same frame in app/(app)/today/week-review-card.tsx; drawn at once as the month's card, then the week's
  or none for someone who started this month, as the reminder does). In Ctrl+K's pages. `e2e/review-month.spec.ts`.
- /review/year — Year in review (`?year=YYYY`, kept between the first year and this one; with no value it opens this year,
  or last year from January 1 to 7: `reviewYearFor`, `LOOK_BACK_DAYS`). Summed up, not listed: the sentence (`periodSentence`
  with "year"), tiles against the same days of last year (`sameDayLastYear`; a finished year against the whole year before),
  "Month by month" (days showed up per month as a bar, each linking to its month; the months before the first one fold
  into one "January to November · Before you started" row, so a new account or the demo isn't a list of empty months;
  "Still to come" after today; `bestMonth`, the earlier on a tie, once two months have any), each habit's year ("290
  of 320 due days (91%)", or weeks met for a weekly target; archived ones marked), Goals (`goalsBetween`, the month's
  `monthGoals` for any range; today's status on this year only; the month's MonthGoals component), what got done as counts
  (`YearDone`: steps per goal, lessons per track, to-dos, touchpoints and people, mistakes fixed and learned), and money: the
  shared `MoneyLines` (app/(app)/review/money-lines.tsx, also the month's) and the top 5 categories (`YEAR_TOP_CATEGORIES`)
  with their share, linking to /money/year. Pure logic in lib/review/year.ts (`reviewYear` on `reviewPeriod`), loaded by
  `getYearReview` (this year and last in `loadReviewRows`, goals, income via the shared `loadIncome`). Linked from Month in
  review's subtitle (and back), Progress's header and Ctrl+K. `e2e/review-year.spec.ts`. January 1 to 7, Today's review card
  is last year's (`yearCardFor`, "2026, looking back"; `YearCard` in app/(app)/today/week-review-card.tsx, drawn at once,
  sentence streamed), instead of the month's or the week's; someone who started this year gets those (`MonthOrWeekCard`).
  "Share your year", "Share your month" and "Share your week" (`ShareReviewButton period="2026" | "2026-12" | "2026-12-14"`
  (the week's Monday), components/share-review-button.tsx; `sharePeriod` in lib/review/share.ts turns the period into
  the route, the share sheet's title and the file name): under the review page's tiles once a day showed up (`canShare`),
  and on Today's January, 1st-of-month and Sunday/Monday cards beside their link (`CardFrame`'s `action`; each card's
  fallback draws it at once, and the card that streams in drops it if there's nothing to share). GET
  /api/review/year/image?year=YYYY, /api/review/month/image?month=YYYY-MM and /api/review/week/image?week=YYYY-MM-DD (any
  day of the week) (401 signed out, 400 without a valid period; the page's own `getYearReview` / `getMonthReview` /
  `getWeekReview`, so they can't disagree) draw a 1080×1350 PNG with next/og (`shareImage`, lib/review/share-image.tsx:
  `ImageResponse`, flexbox only), no-store, nothing saved. What's on it is pure and tested (`yearShareCard`,
  `monthShareCard`, `weekShareCard`, lib/review/share.ts): the sentence, up to 3 numbers, and a bar per month, the
  month's Monday-first calendar or the week's seven days, marked like the page's; never money or names. The privacy page ("Share pictures") promises exactly this: change both together. The week's title
  is the week page's own `weekLabel` ("Dec 14 – 20, 2026"), drawn smaller when it spans two months. Fonts are TTF copies
  of the site's in assets/fonts (OFL; the renderer can't read WOFF2), colours copied from the light theme (both in lib/images/brand.tsx, with the logo and the paper). On a touch
  screen that can share files it opens the share sheet, otherwise it downloads (compound-2026.png, compound-2026-12.png,
  compound-week-2026-12-14.png). `e2e/review-share.spec.ts`, `e2e/review-share-month.spec.ts`,
  `e2e/review-share-week.spec.ts`.
- /profile — "About you" form; Today shows a prompt until it has an answer. Learn shows "Recommended for you" (3 AI track ideas saved in profiles.recommendations, rewritten when the profile changes or on "Suggest others"; "Start this" opens /tracks/new filled in)
- /schedule — a Monday–Sunday week grid from Google Calendar (`?week=YYYY-MM-DD`; primary calendar, read-only, fetched live by lib/calendar/queries.ts). Positions, overlaps, visible hours and colours come from lib/calendar/week.ts; phones get a day view. Today shows a Schedule card (a list) in its own Suspense once connected; both point out the longest free block left today (lib/calendar/free.ts: from now to 9 PM, at least 30 minutes, only on days with events), and Today links it to the first lesson not done; errors become a status (revoked → Reconnect), never a broken page.
- Try the demo — a button on the landing page, header and /login (components/try-demo-button.tsx). The Auth.js
  "demo" Credentials provider (auth.ts) creates a brand-new demo user per click (lib/demo/create.ts) filled with
  twelve weeks of sample data (`DEMO_HISTORY_DAYS`, the window Your patterns looks at; lib/demo/data.ts, pure and tested:
  Read skips most Saturdays, the gym falls short some weeks, a finished "Run my first 5K" goal, a finished
  7-day thinking track whose habit was retired that day (`finishedTrack`, saved by `saveLessonTrack` like the Python one), mistakes
  at every stage (`practice` per track, multiple choice so graded: one fixed in practice yesterday and back in a week, one to
  review, and the finished track's right on its check-back: learned), three months of money), in
  the browser's timezone. Each habit starts on its own day (`startedDaysAgo`: the track's habit with the track). Demo users never call
  the AI (runAiTask) or Google (lib/calendar); old demos (24 h) are deleted whenever a demo starts, at most 50 start
  per hour (?error=CredentialsSignin&code=demo_busy), and a strip at the bottom of every page (components/demo-banner.tsx) offers "Sign in to start your
  own", which deletes the demo account at once.
- /settings — display name, About you link, Reminders after Google Calendar (see Reminders), Google Calendar connect/disconnect (/api/calendar/connect and /callback, state cookie, lib/calendar), timezone, currency, sign out. CALENDAR_DEMO_MODE=1 (e2e) never calls Google.
  "Your data" (hidden for demo users): "Download my data" (GET /api/account/export: one JSON file; rows from
  `loadExportRows` in lib/account/queries.ts with every column listed so tokens never leak, shaped by the pure
  `buildExport` in lib/account/export.ts: no internal ids, money as amount + cents; `reminders` has the time, the last
  reminder's date and each device as its push service only (`pushServiceOf`, lib/validation/reminders.ts), never its endpoint
  or keys) and "Delete my account" (type
  "delete"; revokes Google Calendar, then `deleteUserData`, then signs out to /login?deleted=1).
  Deleting a user always goes through `deleteUserData` (or the same order): transactions first, because
  transactions.category_id is `on delete restrict`; everything else cascades from users.
- Search (Ctrl+K / ⌘K anywhere, the sidebar's Search button, the phone header's icon): `SearchProvider` (components/app-shell/search.tsx, wraps the (app) layout) holds one native `<dialog>` (showModal: focus kept inside, Escape closes, focus returns). Pages and actions match on the device (`matchPages`, lib/search/pages.ts); from 2 characters GET /api/search returns the user's habits, habit notes (newest first: the note, then "Run · Tue, Dec 9", the year only when it isn't this year, `noteDay`; opens `/progress?habit=<id>`, or /habits for an archived habit), goals, tracks, lesson titles (not archived tracks), notes (title and text) and contacts (name, role, company), 5 per kind, names starting with the search first (`searchUserData(user, query)`, lib/search/queries.ts, every query by user_id; habit notes through their habit's user_id). Links, second lines and group order are pure (`toResults`, `orderGroups`, lib/search/results.ts). The input is an ARIA combobox (aria-activedescendant). `e2e/search.spec.ts`.
- There is no /explore page: AI-recommended tracks are "Recommended for you" on Learn (see /profile above).

## Link preview
- `app/opengraph-image.tsx`: the picture shown when a Compound link is pasted into LinkedIn, Messenger, Slack, X or email
  (1200×630, drawn with next/og from lib/images/brand.tsx, the share pictures' fonts and colours; built once, no user data).
  Its text is `openGraph` and `twitter` (summary_large_image) in app/layout.tsx; `metadataBase` is the Vercel production
  domain (VERCEL_PROJECT_PRODUCTION_URL), localhost elsewhere, which is Next.js's own fallback, set so builds don't warn.
  The crawlers are signed out: `/opengraph-image` has no dot, so proxy.ts lists it in PUBLIC_PATHS (without it, a 307 to
  /login). A new public picture or file without a dot needs the same. `e2e/link-preview.spec.ts` checks the tags on / and
  /login and fetches the picture signed out.

## Installing (PWA)
- Compound can be installed ("Add to Home Screen" / Install app) and opens full screen on Today. `app/manifest.ts`
  (served at /manifest.webmanifest; public because the proxy skips paths with a dot), icons in `public/icon-192.png`,
  `icon-512.png`, `icon-maskable-512.png` and `app/apple-icon.png` (the logo mark on the paper colour, drawn once with
  sharp; redraw them if the logo changes), `appleWebApp` and `viewport.themeColor` in `app/layout.tsx`. `e2e/install.spec.ts` checks the manifest, icons and head tags.
- Shortcuts (long-press the icon; Android and desktop, not iPhone) in the manifest: Add expense (`/money?add=expense`), New note
  (`/notes?new=1`: `QuickAddNote focusFromUrl` focuses the box from the browser, so /notes stays prerendered), Week in review.
- Offline Today: `public/sw.js` is registered on every signed-in page in production (`ServiceWorkerSetup`,
  components/offline/service-worker.tsx; never in dev). Each online load of /today saves a copy, plus the /_next/static/ files
  its HTML names (older ones are dropped), in the cache `compound-offline-v1`. Network first always: the copy and
  `public/offline.html` (any other page) are used only when a request fails. `OfflineNotice` (same file) shows a strip while
  `navigator.onLine` is false. `ForgetSavedToday` (components/offline/forget-saved-today.tsx) deletes the saved Today on / and
  /login, where every sign-out ends; keep its cache name in step with sw.js. The privacy page mentions it.
  `e2e/offline.spec.ts`.

## Reminders (notifications)
- Settings → Reminders (app/(app)/settings/reminders-section.tsx): "Turn on notifications" registers
  `public/sw.js` (shows the message, opens a same-site page on tap; also Offline Today, see Installing) and saves the browser's push subscription
  (`turnOnDevice`; the first device sets 8 PM if no hour is set). "Remind me at" (5 AM-11 PM or Off), "Send a test"
  (`sendTestReminder`): today's reminder, the preview's, or `TEST_REMINDER` when nothing would be sent (`testReminder`,
  lib/reminders/due.ts, whose `notice` names what went out). It never sets reminded_on, so the real one still comes.
  iPhone/iPad need the app on the Home Screen first; the section says so.
- "Last reminder: yesterday." under Remind me at, while an hour is set (`lastReminderLine`, lib/reminders/due.ts, pure and
  tested: today, yesterday, "Tue, Dec 22", or "No reminder sent yet."), from reminded_on, which only the hourly check sets: a
  quick sign the scheduler still calls.
- Pausing (app/(app)/settings/pause-reminders.tsx, `pauseReminders` / `resumeReminders` in settings/actions.ts): "Pause
  reminders" opens "Start again on" (a week ahead suggested, `DEFAULT_PAUSE_DAYS`; tomorrow to 90 days, `MAX_PAUSE_DAYS`,
  lib/validation/limits.ts; `pauseRefusal` checks it on the server). Stored as the day they start again, never the last day
  off. `isPaused` (lib/reminders/due.ts, pure and tested: before that day, not on it) is checked inside `reminderDue`, so the
  week, month and year messages pause too; a passed date is simply over (nothing clears it). Shown while on, or while paused:
  "Paused. Reminders start again on Saturday, January 3." with Resume now (clears it); the preview adds that it won't be sent.
  Send a test still works. In the data export as `reminders.resumesOn` and on the privacy page.
- "Today's reminder" (app/(app)/settings/reminder-preview.tsx, a group named by its heading): the message drawn like a
  notification, from `todaysReminder` (lib/reminders/send.ts), the function the hourly check sends, so they can't
  disagree; with the Mark done button as a label, or "Everything's done for today" when nothing would be sent. Demo accounts
  and servers without keys get only a sentence and the preview (no Turn on, no hour). `e2e/reminders.spec.ts`.
- The privacy page's "Reminders" section describes what's stored, what a message says, the push services (the hosts
  `isPushServiceUrl` allows), encryption, the 4-hour TTL and how devices are removed: change it with any of those.
- Sending: `web-push` 4 (ESM, no types of its own: `types/web-push.d.ts`), keys VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY /
  VAPID_SUBJECT (`pushKeys`, lib/reminders/push.ts; without them Settings says "not set up"). PUSH_DEMO_MODE=1 (e2e, CI)
  sends nothing. The endpoint must be a browser push service (`isPushServiceUrl`, lib/validation/reminders.ts), so the
  server can't be made to send requests elsewhere. `sendToUser` (lib/reminders/queries.ts) forgets devices that are gone.
- When and what: `reminderDue` and `reminderMessage` (lib/reminders/due.ts, pure and tested): once a day from the chosen
  hour, up to 3 hours late (`REMINDER_WINDOW_HOURS`), only if something is left: habits due today and not done, follow-ups
  due (`getDueFollowUps`) or to-dos due (`getDueNotes`, lib/notes/queries.ts). Title counts ("2 habits left and 1 follow-up
  today"), body names up to 3 of each ("Read and Gym · Follow up with Ana · To-do: Pay rent"). Tapping it opens Today, or
  the Notes page's Due view (/notes?filter=due) when to-dos are all that's left (`reminderUrl`, pure and tested).
- "Mark done" (`markDoneFor`, lib/reminders/due.ts): only when exactly one habit is left and it isn't a track's habit, the message carries `markDone` { habitId, name, date, then } and sw.js adds a "Mark Gym done" action. Tapping it POSTs { habitId, date } as JSON to `/api/reminders/done` with the session cookie (Origin must be this site, JSON only, onboarded user, date must be the user's today: 409 otherwise), which ticks it through `setHabitDoneToday` (lib/habits/checkin.ts, shared with Today's `setCheckin`). Then sw.js shows a quiet notification (same tag) with `then` (what's still left, with its own `url` from `reminderUrl`) or "Gym done for today", and an Undo action: it POSTs { habitId, date, done: false } to the same route (same checks; `markDoneSchema`'s `done` defaults to true), which unticks it, and re-shows the original reminder (kept in the notification's data as `reminder`) with its Mark done button. On any failure it opens Today. In sw.js, `openPage` is the page loader (offline); the notification's helper is `showPage`.
- "Snooze to tomorrow" (`snoozeFor`, lib/reminders/snooze.ts, pure and tested): when to-dos are all that's left
  (`onlyToDosLeft`, which `reminderUrl` uses too; never with Mark done, which needs a habit left), the message carries
  `snooze` { date } and sw.js adds the button; Settings' preview shows it as a label. Tapping it POSTs { date } to
  `/api/reminders/snooze` (the same checks as Mark done: `refuseButtonRequest` in lib/reminders/same-site.ts, shared by both
  routes; onboarded; the user's today or 409), which moves every open to-do due today or overdue to tomorrow
  (`snoozeDueNotes`, lib/notes/snooze-due.ts, locked; repeat_day stays, like the Snooze menu) and answers with the dates they
  had and `snoozedMessage` ("2 to-dos snoozed to tomorrow"). sw.js shows that quietly with Undo, which keeps those dates and
  POSTs { date, undo } (at most 500): `unsnoozeNotes` puts each back, only the user's own, still open, still due tomorrow
  and never to a date after today, then sw.js re-shows the reminder. On any failure it opens the reminder's page.
  `e2e/reminders.spec.ts` tests the route; the button itself can't be clicked in Playwright.
- Sundays (`isWeekDay`): the day's one notification is "Your week so far" instead (`weekMessage`): Week in review's sentence
  (`getWeekReview`) plus "Still today: …" if anything's left, opening /review. Sent even when nothing is left.
- January 1 (`yearCardFor` and the date, so once, though Today's card shows all week): "2026, looking back" instead
  (`yearMessage`): Year in review's sentence for last year (`getYearReview`) plus "Still today: …", opening
  /review/year?year=YYYY. It wins over the month; someone who started this year gets the month, week or usual reminder.
- The 1st (`monthCardFor`, the rule Today's card uses, so it wins over a Sunday): "November, looking back" instead
  (`monthMessage`): Month in review's sentence for last month (`getMonthReview`) plus "Still today: …", opening
  /review/month?month=YYYY-MM, sent even when nothing is left. Someone who started this month has no last month, so they
  get the week (on a Sunday) or the usual reminder (`lookBack` in lib/reminders/send.ts).
- The hourly check: a POST to `/api/reminders/send` with `Authorization: Bearer <CRON_SECRET>` (compared in constant
  time; no CRON_SECRET → 503). cron-job.org sends it every hour at :00 (set up in its dashboard, not in this repo; its
  saved responses are off). Its header is one row, Key `Authorization`, Value `Bearer <CRON_SECRET>`: a 401 in its
  history means the Value lacks "Bearer " or the secret differs from Vercel's. `.github/workflows/reminders.yml` sends the same: "Run workflow" by hand, plus a backup
  schedule. GitHub's schedule alone wasn't enough: it ran about every 5 to 9 hours, not hourly. Vercel's free plan only
  schedules once a day. `sendDueReminders` (lib/reminders/send.ts) claims each
  user's day (`reminded_on`, updated only if different) before sending, so overlapping runs can't send twice. Skips demo
  and un-onboarded users and users with no device. The workflow never prints the response (public logs). In demo mode only,
  `?user=<id>` limits the check to one account (the e2e tests run side by side).
- The alarm: each hourly call is noted (`recordHourlyCheck`, lib/reminders/queries.ts: scheduler_checks "reminders"), except the
  GitHub backup's, which carry `?from=backup` so they can't hide a stopped cron-job.org. GET /api/reminders/health (same secret,
  `refuseCron` in lib/reminders/cron-auth.ts, shared with the send route) answers 200, or 503 when no hourly call came in the
  last 2 hours (`checkIsLate`, lib/reminders/health.ts, pure and tested: two missed calls in a row). The workflow asks it after
  sending and fails on a 503, so GitHub emails the owner. The e2e test checks only the 200 and the secret: the row is shared
  by tests running side by side, so "late" is unit tested.

## Track types
- skill — lessons with exercises that have right or better answers
  (e.g., English, Python). AI feedback checks correctness and explains mistakes.
- reading — a fixed reading plan with a reflection journal (e.g., Bible).
  No AI-generated reading content.
- thinking — lessons built on real-life scenarios (e.g., business, decision-making,
  mental models). The user types their reasoning; AI feedback evaluates the
  reasoning, not just correctness.

## AI features
1. Track plan: from a topic, duration, and level, return JSON
   { title, days: [{ day, title, summary }] }. Validate and save to track_days.
2. Lesson: the first time a day is opened, generate the lesson and exercises as JSON (code goes in each section's `blocks`: language, optional file name, and either the exact printed `output` or a one-line `result`; shown by `components/code-block.tsx` with Shiki, labelled "Expected output" because the server never runs it (the learner can: see Running code); an exercise can carry `code` the question is about, without output; text may hold `inline code` and fenced blocks, parsed by `lib/lessons/rich-text.ts` and shown by `InlineText` / `RichText`, never as HTML) and
   save to lessons. Load from the database after that.
3. Feedback: from the exercise and the user's answer, return JSON
   { isCorrect, feedback, betterVersion }. Save to attempts.
4. Principle of the day: one short principle with an example and one reflection question,
   based on the user's focus areas. Cached per user per day.
5. Goal plan: from a goal, why and deadline, return milestones with weights and steps,
   plus an execution guide. The user can edit it before and after saving.
6. Recommendations (version 2): suggest 3 tracks based on focus areas and tracks.
7. Practice: from a mistake (the original exercise, the right answer and the learner's wrong one, in tags), one
   fresh exercise of the same type, validated by `practiceSchema` (no repeat of the original or earlier practice).

## AI rules
- Never expose the API key to the browser. Read it from env (ANTHROPIC_API_KEY).
- Model names come from env vars (MODEL_FAST, MODEL_SMART), never hardcoded.
  Use the fast model for feedback and the smart model for plan generation.
- Every AI response must be JSON, validated with a Zod schema. On invalid output,
  retry once, then show a clear error.
- Never regenerate content that is already cached (lessons, daily principles). Lessons saved in the older shape (one plain `code` string per section) are upgraded on read by `upgradeLesson` in `lib/lessons/schema.ts`.
- New lessons must pass `generatedLessonSchema` (lessonSchema plus `lib/lessons/choices.ts`): no two choices that
  look the same once shown (spaces collapse, backticks drop), and at most one code block in a sampleAnswer (one
  code box). Saved lessons are read with `lessonSchema` only, so old ones still open; a pick that looks exactly like
  the right answer counts as right (`isCorrectChoice`, used when grading and when showing the result).
- Feedback on a code answer: `feedbackPrompt` tells the reviewer "The learner answered in a single <language> code box"
  whenever the sample answer holds code (`answerLanguage`, the same test the page uses for showing the box), so an old
  sample with two files or a sentence about the output is never required in full. Under the box, `fileMarker` adds a
  note on such old lessons: put every file in the box, each starting with a comment such as `# main.py`.
- A per-user daily limit on AI calls (`lib/ai/config.ts`), logged in ai_calls.
- Demo mode: with no ANTHROPIC_API_KEY, or AI_DEMO_MODE=1, or for a demo user (users.is_demo), use labelled example content
  instead of calling Claude. The e2e tests always run in demo mode.
- The user's focus text is context for examples only; it must not pull a plan off-topic.
- For Bible reading, never let the AI generate scripture text. Use a fixed reading
  plan and link to or fetch a real translation.

## Code conventions
- Light and dark follow the device (`prefers-color-scheme`, app/globals.css: no switch, no script). Use the theme colours
  (text-foreground, bg-card, text-success-foreground on bg-success...), never white, black or a hex; `dark:` is the media query.
  A part that stays light (sticky notes) gets `theme-light`. Schedule inks are `--ink-*`. Code boxes are dark in both themes.
  The browser bar colour (`viewport.themeColor`) has a light and a dark value.
- Read the Next.js docs in `node_modules/next/dist/docs/` before using an API (see AGENTS.md).
- Anything that reads the session goes inside `<Suspense>`; pages call
  `requireUser()` / `requireOnboardedUser()` from `lib/auth/dal.ts`, and so does every
  server action before touching data.
- Server actions validate input with Zod, check ownership in the query, then call
  `refresh()`. Call `revalidatePath` before `redirect`.
- Form actions return `{ errors: string[] }` with messages written for the user.
- Batch inserts where possible; avoid one round trip per row.
- Unit tests sit next to the code (`*.test.ts`). E2E tests live in `e2e/`.
- A link styled as a button uses `className={buttonVariants(...)}` (components/ui/button.tsx). `buttonVariants` returns merged
  classes (`cn`), so a variant's or size's border and radius win over the base's; before that, outline links showed no
  border in light mode. `components/ui/button.test.ts` guards it.
- The `shadcn` package is not installed: its base styles are copied into `app/shadcn.css` (from 4.22.1), and components are added with `npx shadcn@<version> add`. `package.json` overrides `minimatch` to 11 for the ESLint TypeScript tooling (an audit fix); remove the override once typescript-eslint asks for 11 itself.

## Accessibility
- `e2e/accessibility.spec.ts` scans every main page with axe (`@axe-core/playwright`, a pinned dev dependency) in a
  demo account, on desktop and phone, in light and dark mode (`expectAccessible` emulates each): WCAG 2.1 A and AA; serious and critical issues fail (`expectAccessible` in
  e2e/support.ts), minor ones are printed. Only what's on screen is checked (not closed menus or dialogs).
- An `aria-label` must start with (or contain) the visible text, for voice control. Where the visible text is a short form
  ("Mon 7", "Mar"), put the full name in an `sr-only` span and mark the visible text `aria-hidden` instead. Don't fade
  text with opacity, and keep `text-subtle` for large text only.
- Page titles after an in-app navigation: when the page wasn't prefetched (a server action's redirect, such as signing in
  or leaving the demo, or a link clicked before its prefetch arrived), Next.js shows the page first and adds its `<title>`
  a moment later (streaming metadata: milliseconds, a few hundred under load). Not our code: every page's metadata is
  static. The only switch (`htmlLimitedBots: /.*/`) would give every visitor the bot path, losing the prerendered shell.
  Next's route announcer reads the page's `<h1>` when there's no title yet, so every page keeps an `<h1>`. A test that
  scans or checks the title after such a navigation waits for it first (`toHaveTitle`), like the accessibility test.
- A link inside a sentence uses `inlineLink` (lib/utils.ts: underlined, WCAG 1.4.1); a link that stands alone needn't.
- The only dialog is Search (a native `<dialog>`, scanned open in the keyboard test). "Are you sure?" is inline, replacing the button that asked. `useInlineConfirm`
  (components/use-inline-confirm.ts) moves focus to Cancel when it opens and back to that button when it's cancelled; use
  it for any new one. A second test opens menus and these questions from the keyboard, scans them open, and checks focus.

## Security headers
- `lib/security/headers.ts` builds them; `next.config.ts` sends them on every response (`poweredByHeader: false` too).
  The CSP has no nonce: Partial Prerendering (cacheComponents) can't carry one, so inline scripts and styles are
  allowed and everything else is 'self'. A new outside source (an image host, a browser-side fetch, a sign-in
  provider) must be added there, or the browser blocks it. `e2e/security.spec.ts` fails on any CSP console error.

## Running code (in the browser)
- A Run button on JavaScript, TypeScript, Python and SQL lesson examples (`CodeBlock runnable`, lesson sections only: never a
  question's code) and code-box answers. `lib/runner/run.ts` (`RUNNERS`, `runnerFor`, `runCode`) starts a Web Worker, waits for its
  "ready" message, then gives the code 3 seconds. Example output is checked against "Expected output" (`sameOutput`,
  lib/runner/output.ts).
- JavaScript: `public/runner/javascript.js`, a fresh worker per run; prints like Node's console.log
  (`public/runner/format.js`, a port of util.inspect/util.format: 80-column breaks, grouped arrays, class names, Node's
  quotes, %s/%d; lib/runner/format.test.ts checks each case against Node's own util.format) and waits for timers. Its CSP
  (`runnerContentSecurityPolicy`, the second rule in next.config.ts, which must stay last) allows 'unsafe-eval' and
  `connect-src 'none'`.
- TypeScript (`typescript`, `ts`; not `tsx`): `stripTypes` (lib/runner/typescript.ts) removes the types with sucrase
  (pinned, loaded only on a TypeScript Run) on the page, then the JavaScript worker runs it. No new worker or policy.
  Types aren't checked (the Run bar says so: `note` in `RUNNERS`).
- Runtimes: `scripts/copy-runtimes.mjs` (postinstall) copies Pyodide's and sql.js's files from node_modules to
  `public/runner/pyodide/` and `public/runner/sqljs/` (gitignored, ignored by ESLint). Both packages are pinned exactly.
- Python: Pyodide. The worker's first script is the route `app/runner/python`,
  which only imports `public/runner/python-worker.js` and sends `pythonRunnerContentSecurityPolicy(origin)`:
  'wasm-unsafe-eval' and `connect-src <origin>/runner/pyodide/` only (a path needs the full address, hence a route; a
  worker follows its first script's policy). next.config.ts's rules skip that path. The worker stays loaded between runs
  (fresh globals each time, `jsglobals: {}`), is thrown away after a time-out, and shortens tracebacks to the learner's
  own lines (`public/runner/python-errors.js`). Standard library only; `input()` explains it isn't available.
- About 13 MB downloads on the first Python run (then cached); the button says "Loading Python…".
- SQL: sql.js (SQLite, about 0.7 MB). `public/runner/sql.js` is a classic worker (sql.js sets a global) under the strict
  runner policy (`connect-src 'none'`): the page fetches the .wasm and hands it over (`preload` in `RUNNERS`). Each run is a
  fresh in-memory database: the sample tables, then the query. `public/runner/sql-run.js` (shared with the eval's
  evals/run-sql.ts, so they can't drift) runs each statement and keeps the last one that returns rows, with its columns
  even when it found none; decimals print to 15 significant digits. The result is shown as a table (200 rows at most),
  checked against an example's output written as SQLite's command line prints rows (`a|b`, `sameTable` in
  lib/runner/output.ts; numbers equal as numbers match, so a REAL printed as 20.0 matches 20).
  Lesson examples carry their tables in `setup` (`exampleBlockSchema`; `upgradeLesson` gives saved ones `setup: null`,
  so they show no Run). An SQL code-box task's tables are its question's `code` (`sqlSetupFrom`, only if it has CREATE
  TABLE). The lesson prompt asks for SQL that works in SQLite and Postgres; the lesson eval's "sql" check runs each SQL
  example in sql.js under Node (evals/run-sql.ts, unit tested there).

## Error tracking (Sentry)
- `@sentry/nextjs` v11. Off unless NEXT_PUBLIC_SENTRY_DSN is set (dev, e2e and CI send nothing). Errors only: no
  tracing, no replay. Shared options and the privacy scrubbing (`scrubEvent`, `scrubBreadcrumb`) are in
  `lib/monitoring/options.ts`; only the user's internal id and a `demo` tag are attached (`getCurrentUser` in dal.ts).
- Server: `instrumentation.ts` (`onRequestError`). Browser: `instrumentation-client.ts` starts it once the page is idle
  (`lib/monitoring/browser.ts`: `startSentryWhenIdle`, `reportError`; the SDK comes from `lib/monitoring/sentry-sdk.ts`
  by import(), never with the page; browser code never imports `@sentry/nextjs` itself), sending through
  `/api/monitoring` (so the CSP stays 'self'); error pages report only errors without a digest (server ones were
  already reported). `withSentryConfig` comes from `@sentry/nextjs/config` (not the main entry in v11) and uploads
  source maps when SENTRY_AUTH_TOKEN/ORG/PROJECT are set. `/api/monitoring-check` throws a test error in dev only.
- Errors the app handles itself (AiError, form errors) are not reported. Never attach emails, names or user text.

## Performance
- Measured with Lighthouse (phone profile, a demo account) and `npx next analyze` (Turbopack's bundle graph: which file
  pulls a package into the browser). Locally the signed-in pages wait on the faraway dev database, so judge load times
  on the live site; JavaScript size and layout shift can be judged locally.
- Nothing that streams in may sit above content that's already shown with `fallback={null}`: it pushes the page down
  (layout shift). Give it a placeholder of the same size (Today's review card draws the same card at once, with a
  placeholder for the sentence, and swaps in the full card), or put it after the content (the demo strip is sticky at the bottom, after the page).
- Browser code imports limits from `lib/validation/limits.ts` (no imports), never from a Zod schema file, which would
  pull Zod (about 33 KiB) into the page. Pages that validate in the browser (onboarding, new goal, new track, habits)
  still load Zod.
- Sentry loads after the page (see Error tracking), about 80 KiB kept out of every page's first download.
- Fonts (app/layout.tsx): only Instrument Sans and Fraunces are preloaded (147 KiB). Caveat (`font-hand`) and Fraunces italic
  (`font-heading-italic`, one word on the landing page) are `preload: false`, so pages that don't use them never download
  them (219 KiB). A new font, or a new weight or style, is `preload: false` unless most pages show it.

## Database and deploy safety
- `.env.local` points BOTH DATABASE_URL and DATABASE_URL_UNPOOLED at the Neon `dev`
  branch. Production is the `main` branch. `db/migrate.ts` prints the host it uses: check it.
- Don't run `vercel env pull` (it overwrites `.env.local`).
- Production migrations run automatically at the start of each production Vercel build
  (`vercel.json` → `npm run build:vercel` → `db/migrate-deploy.ts`, only when
  VERCEL_ENV=production); a failed migration fails the build. No manual step. A migration that
  renames or drops something still needs its own deploy plan (old code runs during the build).
- CI (`.github/workflows/ci.yml`, repo root) runs typecheck, lint, unit tests and e2e on every
  push and PR, e2e against a throwaway Postgres service with dummy secrets (E2E_DB_HOST=localhost).
  It never touches Neon. `npm run typecheck` runs `next typegen` first, so route types exist.
  On CI, Playwright's `github` reporter also runs (playwright.config.ts): each failing test becomes an annotation with
  its name and error, readable without signing in (GitHub API: check-runs/<id>/annotations), unlike the job's log.
  One retry on CI (`retries`, none locally): a test that fails twice fails the run; one that passes on the retry is
  "flaky" and the run stays green, but its failed try is still an annotation and the summary note counts it ("1 flaky"),
  so read the annotations after a green run too, and fix what's flaky rather than leaning on the retry.
- Never print secret values. When inspecting env files, show variable names and hostnames only.
- E2E tests refuse to run unless DATABASE_URL's host equals E2E_DB_HOST (the dev host, or localhost).
- Locally, e2e tests use a local Postgres when `compound/.env.e2e` exists (gitignored; `playwright.config.ts` loads it
  before .env.local): PostgreSQL 17 in C:\laragon\bin\postgresql\postgresql-17.12, data in
  C:\laragon\data\postgresql-17, database compound_e2e, trust auth. Start it with Laragon or `pg_ctl start`; after a
  new migration run `npm run db:migrate:e2e`. Without the file they use the Neon dev branch (slow from the laptop).
- E2E tests run in parallel (`fullyParallel`; 4 workers with a local database or on CI, 2 against Neon, where latency and the pool of 5 limit it). Each worker has its own user, `TEST_EMAIL` =
  e2e-test-<TEST_PARALLEL_INDEX>@compound.local (e2e/support.ts). A test must only touch its own user's data;
  to find an account it didn't create itself (e.g. a demo), read the session with `signedInUserId`.
- After an in-app navigation (a link, or a form that redirects), Next.js keeps the page just left in the DOM, hidden
  (React Activity: node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md). `getByRole` skips hidden elements,
  and so does anything scoped inside one (`main.getByText`), but `page.getByText`, `getByLabel` and `locator` don't: text typed
  into the form just left matches too, and two matches fail in strict mode, only now and then (it hit "create a goal" on CI).
  Match a line only the new page has (`/^Details: …$/`), scope to `page.getByRole("main")`, or add `.filter({ visible: true })`.
  `open()` is a full load, which clears them.

## How to work with me
- Work in small steps. Before writing code for a new feature, briefly explain your
  plan and wait for my OK.
- After each step, explain what you changed and why in simple English, so I fully
  understand my own codebase.
- Keep components small and readable. Prefer clear code over clever code.
- Ask before adding a new library. Keep the app deployable after every step.
- Write tests for important logic (streaks, goal schedules, money amounts, AI output
  validation, dates and timezones), and an e2e test for each main flow.
- Before suggesting a commit, run typecheck, lint, unit tests and `npm run test:e2e`.
- Never commit secrets. Keep .env.local out of git and maintain an .env.example.
- Suggest a git commit message after each completed step. Commit only when I say
  "commit". I push myself.
- If something is unclear, ask me instead of guessing.

## Milestones
1. ✅ Setup, auth, database, onboarding, habits, check-ins, Today page. Deployed to Vercel.
2. ✅ Learning tracks with AI plan generation.
3. ✅ Daily lessons, exercises, and AI feedback (skill and thinking track types).
4. ✅ Bible reading track, reflections, principle of the day, progress page.
5. ✅ Polish: mobile layout, loading and error states, settings, tests.
6. ✅ Goals module.
7. ✅ Money module.
8. README (✅), portfolio write-up (✅, docs/WRITEUP.md), demo video (on hold; the shot list is ready in
   docs/demo-shot-list.md).

## Version 2
- ✅ AI-recommended tracks: "Recommended for you" on Learn (instead of a separate /explore page)
- ✅ Monthly budgets per category
- ✅ Run code in the browser: JavaScript, Python (Pyodide) and SQL (sql.js) (see Running code)
- ✅ Mistake tracking and practice exercises (see /tracks/[id]/mistakes)
- ✅ Evals for lessons, feedback, track suggestions and practice (`npm run eval:*`, README "AI evals")
- On hold: email reminders, and a custom domain (also needed for Google to verify the Calendar connection)
