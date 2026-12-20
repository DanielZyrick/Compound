import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { formatShortDate, todayIn } from "../lib/dates/calendar";
import { formatMoney } from "../lib/money/amount";
import { monthRange } from "../lib/money/summary";
import { reviewYearFor } from "../lib/review/year";
import { db, open, openSearchWithKeyboard, seedGoal, signInFreshUser, TEST_TIMEZONE } from "./support";

// Year in review: last year, seeded, so the numbers are the same whatever day the test runs.

test("Year in review sums up a year: months, habits, goals, what got done and the money", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read" }] });
  const today = todayIn(TEST_TIMEZONE);
  const year = Number(today.slice(0, 4)) - 1;
  const daysInYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  // Joined at the start of the year before last: last year is whole, and has a year to compare with.
  const joined = `${year - 1}-01-01T00:00:00Z`;
  await sql`update users set created_at = ${joined}::timestamptz where id = ${user.id}`.execute(db);
  await sql`update habits set created_at = ${joined}::timestamptz where user_id = ${user.id}`.execute(db);
  const read = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();

  const days = (month: string, from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => `${year}-${month}-${String(from + i).padStart(2, "0")}`);
  // Read on 10 days in March and 20 in May: May is the best month.
  await db
    .insertInto("habit_checkins")
    .values([...days("03", 1, 10), ...days("05", 1, 20)].map((date) => ({ habit_id: read.id, date })))
    .execute();
  // A to-do in July: one more day showed up.
  await db.insertInto("notes").values({ user_id: user.id, title: "Call the bank", done_at: new Date(`${year}-07-04T04:00:00Z`) }).execute();
  // A goal finished during the year, on days already counted.
  const goal = await seedGoal(user.id, {
    title: "Run a 10K",
    startOffset: -400,
    deadlineOffset: 60,
    bufferDays: 5,
    milestones: [{ title: "Base miles", steps: ["Run 3 km", "Run 5 km"] }],
  });
  const stepDone = { "Run 3 km": `${year}-03-02`, "Run 5 km": `${year}-05-03` };
  for (const [title, date] of Object.entries(stepDone)) {
    await sql`update goal_steps set done_on = ${date} from goal_milestones
      where goal_steps.milestone_id = goal_milestones.id and goal_milestones.goal_id = ${goal.id} and goal_steps.title = ${title}`.execute(db);
  }
  const [food] = await db
    .insertInto("money_categories")
    .values({ user_id: user.id, kind: "expense", name: "Food", icon: "food", position: 1 })
    .returning("id")
    .execute();
  const [salary] = await db
    .insertInto("money_categories")
    .values({ user_id: user.id, kind: "income", name: "Salary", icon: "salary", position: 1 })
    .returning("id")
    .execute();
  await db
    .insertInto("transactions")
    .values([
      { user_id: user.id, kind: "income", amount_cents: 200_000, category_id: salary.id, occurred_on: `${year}-06-01` },
      { user_id: user.id, kind: "expense", amount_cents: 50_000, category_id: food.id, occurred_on: `${year}-06-05` },
      // The year before, to compare: ₱1,000 in, ₱250 out.
      { user_id: user.id, kind: "income", amount_cents: 100_000, category_id: salary.id, occurred_on: `${year - 1}-06-01` },
      { user_id: user.id, kind: "expense", amount_cents: 25_000, category_id: food.id, occurred_on: `${year - 1}-06-05` },
    ])
    .execute();

  await open(page, `/review/year?year=${year}`);
  await expect(page.getByRole("heading", { level: 1, name: "Year in review" })).toBeVisible();
  await expect(page.getByText("Last year", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Year" });
  await expect(nav).toContainText(String(year));

  // The sentence: 31 days (30 check-ins and the to-do), the two steps first.
  await expect(page.getByRole("region", { name: "Summary" })).toContainText(
    `You showed up 31 of ${daysInYear} days, finished 2 goal steps and checked in 30 times.`,
  );

  // Month by month, with the best one named.
  const months = page.getByRole("list", { name: "Days you showed up, by month" }).getByRole("listitem");
  await expect(months).toHaveCount(12);
  await expect(months.nth(2)).toContainText("10 of 31 days");
  await expect(months.nth(4)).toContainText("20 of 31 days");
  await expect(months.nth(6)).toContainText("1 of 31 days");
  await expect(page.getByText("Your best month: May, 20 days showed up.")).toBeVisible();

  await expect(page.locator("section[aria-labelledby=habits-heading]")).toContainText(`30 of ${daysInYear} due days (8%)`);

  const goals = page.locator("section[aria-labelledby=goals-heading]");
  await expect(goals.getByRole("progressbar", { name: "Run a 10K: progress" })).toHaveAttribute("aria-valuenow", "100");
  await expect(goals).toContainText(`Finished ${formatShortDate(`${year}-05-03`)}`);
  await expect(goals).toContainText("Up from 0% · 2 steps done · Milestone done: Base miles");

  await expect(page.getByRole("region", { name: "Goal steps" })).toContainText("Run a 10K2 steps");
  await expect(page.getByRole("region", { name: "Also done" })).toContainText("To-dos ticked off1");

  // The money, against the whole year before (last year is over).
  const spending = page.locator("section[aria-labelledby=spending-heading]");
  await expect(spending).toContainText(
    `Earned ${formatMoney(200_000, "PHP")} · Spent ${formatMoney(50_000, "PHP")} · Saved ${formatMoney(150_000, "PHP")} (75% of income)`,
  );
  await expect(spending).toContainText(`${year - 1}: saved ${formatMoney(75_000, "PHP")} (75%)`);
  await expect(page.getByRole("list", { name: "Top categories" })).toContainText("Food100%");

  // A month opens its own review.
  await months.nth(4).getByRole("link", { name: "May" }).click();
  await expect(page).toHaveURL(new RegExp(`/review/month\\?month=${year}-05$`));

  // Next year is this year; with no ?year= it opens this year (last year in the first week of January).
  await open(page, `/review/year?year=${year}`);
  await nav.getByRole("link", { name: "Next year" }).click();
  await expect(page).toHaveURL(new RegExp(`/review/year\\?year=${year + 1}$`));
  await expect(page.getByText("This year so far", { exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Next year" })).toHaveAttribute("aria-disabled", "true");
  await open(page, "/review/year");
  await expect(nav).toContainText(String(reviewYearFor(undefined, today, "2000-01-01")));

  // The year and the month link to each other.
  await open(page, `/review/year?year=${year}`);
  await page.getByRole("link", { name: "Month in review", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/review/month\\?month=${year}-12$`));
  await page.getByRole("link", { name: "Year in review", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/review/year\\?year=${year}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Year in review" })).toBeVisible();

  // Progress links to it, and Ctrl+K knows the page.
  await open(page, "/progress");
  await page.getByRole("link", { name: "Year in review" }).click();
  await expect(page).toHaveURL(/\/review\/year$/);
  await open(page, "/progress");
  const box = await openSearchWithKeyboard(page);
  await box.getByRole("combobox").fill("year in");
  await box.getByRole("combobox").press("Enter");
  await expect(page).toHaveURL(/\/review\/year$/);
});

test("a new account's reviews count from its first day, and the year folds the months before it", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read" }] });
  const today = todayIn(TEST_TIMEZONE);
  const habit = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();
  await db.insertInto("habit_checkins").values({ habit_id: habit.id, date: today }).execute();
  const month = Number(today.slice(5, 7));
  const name = (m: number) => new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, m - 1, 1)));

  // Joined today: the days before it in this week, month and year don't count as days not shown up,
  // and there's no period before to compare the tiles with.
  for (const [path, unit] of [["/review", "week"], ["/review/month", "month"], ["/review/year", "year"]]) {
    await open(page, path);
    await expect(page.getByRole("region", { name: "Summary" })).toContainText("You showed up today, checked in 1 time.");
    await expect(page.getByText(`Your first ${unit}`, { exact: true })).toHaveCount(4);
  }

  const rows = page.getByRole("list", { name: "Days you showed up, by month" }).getByRole("listitem");
  const soFar = monthRange(today.slice(0, 7)).end === today ? "" : " so far";
  // This month and the rest of the year, after one row for the months before it (none in January).
  if (month === 1) {
    await expect(rows).toHaveCount(12);
    await expect(page.getByText("Before you started")).toHaveCount(0);
    await expect(rows.first()).toContainText(`1 of 1 day${soFar}`);
    return;
  }
  await expect(rows).toHaveCount(1 + 13 - month);
  await expect(rows.first()).toHaveText(`${month === 2 ? "January" : `January to ${name(month - 1)}`}Before you started`);
  await expect(rows.nth(1)).toContainText(name(month));
  await expect(rows.nth(1)).toContainText(`1 of 1 day${soFar}`);
});
