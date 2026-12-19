import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { addDays, todayIn, weekdayOf } from "../lib/dates/calendar";
import { formatMoney } from "../lib/money/amount";
import { formatMonth, monthOf, monthRange, shiftMonth } from "../lib/money/summary";
import { reviewMonthFor } from "../lib/review/month";
import { db, open, openSearchWithKeyboard, seedGoal, signInFreshUser, TEST_TIMEZONE } from "./support";

// Month in review: last month, seeded, so the numbers are the same whatever day the test runs.

test("Month in review sums up a month: habits, a weekly target, what got done and the budget", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read" }, { name: "Gym" }] });
  // Joined 70 days ago: before the start of last month, whatever today is.
  await sql`update users set created_at = now() - interval '70 days' where id = ${user.id}`.execute(db);
  await sql`update habits set created_at = now() - interval '70 days' where user_id = ${user.id}`.execute(db);
  const habits = await db.selectFrom("habits").select(["id", "name"]).where("user_id", "=", user.id).execute();
  const id = (name: string) => habits.find((h) => h.name === name)!.id;
  await db.updateTable("habits").set({ weekly_target: 3 }).where("id", "=", id("Gym")).execute();

  const today = todayIn(TEST_TIMEZONE);
  const month = shiftMonth(monthOf(today), -1);
  const { end } = monthRange(month);
  const daysInMonth = Number(end.slice(8));
  const day = (n: number) => `${month}-${String(n).padStart(2, "0")}`;
  const allDays = Array.from({ length: daysInMonth }, (_, i) => day(i + 1));
  // A week counts in the month its Sunday falls in, Monday and all (which may be last month).
  const sundays = allDays.filter((d) => weekdayOf(d) === 0).length;
  const weekBefore = Array.from({ length: 6 }, (_, i) => addDays(day(1), i - 6));

  await db
    .insertInto("habit_checkins")
    .values([
      ...allDays.slice(0, 10).map((date) => ({ habit_id: id("Read"), date, note: date === day(3) ? "chapter 4" : null })),
      // Gym every day (and the six before, for a week that started last month): every whole
      // week meets its target of 3, and every day counts as showing up.
      ...[...weekBefore, ...allDays].map((date) => ({ habit_id: id("Gym"), date })),
    ])
    .execute();
  await db.insertInto("notes").values({ user_id: user.id, title: "Call the bank", done_at: new Date(`${day(4)}T04:00:00Z`) }).execute();
  const [food] = await db
    .insertInto("money_categories")
    .values({ user_id: user.id, kind: "expense", name: "Food", icon: "food", position: 1, monthly_budget_cents: 50_000 })
    .returning("id")
    .execute();
  const [salary] = await db
    .insertInto("money_categories")
    .values({ user_id: user.id, kind: "income", name: "Salary", icon: "salary", position: 1 })
    .returning("id")
    .execute();
  const monthBefore = shiftMonth(month, -1);
  await db
    .insertInto("transactions")
    .values([
      { user_id: user.id, kind: "expense", amount_cents: 60_000, category_id: food.id, occurred_on: day(5) },
      { user_id: user.id, kind: "income", amount_cents: 200_000, category_id: salary.id, occurred_on: day(1) },
      // The month before, to compare: ₱1,000 in, ₱250 out.
      { user_id: user.id, kind: "income", amount_cents: 100_000, category_id: salary.id, occurred_on: `${monthBefore}-10` },
      { user_id: user.id, kind: "expense", amount_cents: 25_000, category_id: food.id, occurred_on: `${monthBefore}-12` },
    ])
    .execute();

  await open(page, `/review/month?month=${month}`);
  await expect(page.getByRole("heading", { level: 1, name: "Month in review" })).toBeVisible();
  await expect(page.getByText("Last month", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Month" });
  await expect(nav).toContainText(formatMonth(month));

  // The sentence: every day (Gym), every check-in, and the to-do.
  await expect(page.getByRole("region", { name: "Summary" })).toContainText(
    `You showed up every day, checked in ${10 + daysInMonth} times and ticked off 1 to-do.`,
  );
  await expect(page.getByRole("list", { name: "Days you showed up" }).getByRole("listitem")).toHaveCount(daysInMonth);

  // Each habit: set days count due days; a weekly target counts whole weeks.
  const habitsSection = page.locator("section[aria-labelledby=habits-heading]");
  await expect(habitsSection).toContainText(`10 of ${daysInMonth} due days`);
  await expect(habitsSection).toContainText(`Target met ${sundays} of ${sundays} weeks`);
  await expect(page.getByRole("list", { name: "Notes on Read" })).toContainText("chapter 4");

  await expect(page.getByRole("region", { name: "To-dos" })).toContainText("Call the bank");
  const spending = page.locator("section[aria-labelledby=spending-heading]");
  await expect(spending).toContainText(`${formatMoney(10_000, "PHP")} over the ${formatMoney(50_000, "PHP")} budget`);
  // What came in and what was left, against the whole month before (last month is over).
  await expect(spending).toContainText(
    `Earned ${formatMoney(200_000, "PHP")} · Spent ${formatMoney(60_000, "PHP")} · Saved ${formatMoney(140_000, "PHP")} (70% of income)`,
  );
  const monthBeforeName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${monthBefore}-01T00:00:00Z`));
  await expect(spending).toContainText(`${monthBeforeName}: saved ${formatMoney(75_000, "PHP")} (75%)`);

  // Next month is this month; with no ?month= it opens this month (last month on the 1st).
  await nav.getByRole("link", { name: "Next month" }).click();
  await expect(page).toHaveURL(new RegExp(`/review/month\\?month=${monthOf(today)}$`));
  await expect(page.getByText("This month so far", { exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Next month" })).toHaveAttribute("aria-disabled", "true");

  await open(page, "/review/month");
  await expect(nav).toContainText(formatMonth(reviewMonthFor(undefined, today, "2000-01-01")));

  // The month and the week link to each other.
  await open(page, `/review/month?month=${month}`);
  await page.getByRole("link", { name: "Week in review", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/review\\?week=${end}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Week in review" })).toBeVisible();
  await page.getByRole("link", { name: "Month in review", exact: true }).click();
  await expect(page).toHaveURL(/\/review\/month\?month=\d{4}-\d{2}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Month in review" })).toBeVisible();

  // Ctrl+K knows the page.
  const box = await openSearchWithKeyboard(page);
  await box.getByRole("combobox").fill("month in");
  await box.getByRole("combobox").press("Enter");
  await expect(page).toHaveURL(/\/review\/month$/);
});

test("Month in review shows how far each goal got that month", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Joined 70 days ago: before the start of last month, whatever today is.
  await sql`update users set created_at = now() - interval '70 days' where id = ${user.id}`.execute(db);
  const goal = await seedGoal(user.id, {
    title: "Run a 10K",
    startOffset: -70,
    deadlineOffset: 60,
    bufferDays: 5,
    milestones: [
      { title: "Base miles", steps: ["Run 3 km", "Run 5 km"] },
      { title: "Speed", steps: ["Intervals", "Tempo run"] },
    ],
  });
  const month = shiftMonth(monthOf(goal.today), -1);
  const day = (n: number) => `${month}-${String(n).padStart(2, "0")}`;
  // One step before the month, two in it (finishing Base miles), one still to do.
  const done: Record<string, string> = { "Run 3 km": addDays(day(1), -1), "Run 5 km": day(5), Intervals: day(12) };
  for (const [title, date] of Object.entries(done)) {
    await sql`update goal_steps set done_on = ${date} from goal_milestones
      where goal_steps.milestone_id = goal_milestones.id and goal_milestones.goal_id = ${goal.id} and goal_steps.title = ${title}`.execute(db);
  }

  await open(page, `/review/month?month=${month}`);
  const goals = page.locator("section[aria-labelledby=goals-heading]");
  await expect(goals.getByRole("heading", { name: "Goals" })).toBeVisible();
  // Equal weights: half of Base miles before (25%), all of it and half of Speed after (75%).
  await expect(goals.getByRole("progressbar", { name: "Run a 10K: progress" })).toHaveAttribute("aria-valuenow", "75");
  await expect(goals).toContainText("Up from 25% · 2 steps done · Milestone done: Base miles");
  // A past month shows no status: it can't be worked out fairly afterwards.
  await expect(goals).not.toContainText(/On track|Behind|At risk/);

  // This month: nothing done yet, with today's status from the goal page.
  await open(page, `/review/month?month=${monthOf(goal.today)}`);
  await expect(goals).toContainText("No change · No steps done");
  await expect(goals).toContainText(/On track|Behind, using buffer|At risk/);
  await goals.getByRole("link", { name: "Run a 10K" }).click();
  await expect(page).toHaveURL(new RegExp(`/goals/${goal.id}$`));
});
