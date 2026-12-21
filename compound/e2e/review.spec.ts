import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { addDays, todayIn } from "../lib/dates/calendar";
import { weekStart } from "../lib/habits/week";
import { monthCardFor } from "../lib/review/month";
import { reviewCardFor } from "../lib/review/week";
import { yearCardFor } from "../lib/review/year";
import { db, open, seedGoal, signInFreshUser, TEST_TIMEZONE } from "./support";

test("Today shows the week in review card on Sundays and Mondays, the month's on the 1st and the year's in early January", async ({
  page,
  context,
  isMobile,
}) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Drink water" }] });
  const today = todayIn(TEST_TIMEZONE);
  const yearCard = yearCardFor(today);
  const monthCard = monthCardFor(today);
  const yearRegion = page.getByRole("region", { name: "Year in review" });
  const monthRegion = page.getByRole("region", { name: "Month in review" });
  if (yearCard || monthCard) {
    // Joined today, so there's no last year or last month to look back on: the week's card on a Monday or Sunday, or none.
    await open(page, "/today");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(yearRegion).toHaveCount(0);
    await expect(monthRegion).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Week in review" })).toHaveCount(reviewCardFor(today) ? 1 : 0);
  }

  // Joined 40 days ago, so there's a last month (and, in early January, a last year).
  await sql`update users set created_at = now() - interval '40 days' where id = ${user.id}`.execute(db);
  await open(page, "/today");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // In the first week of January the year's card takes the place of the month's and the week's.
  if (yearCard) {
    await expect(monthRegion).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Week in review" })).toHaveCount(0);
    await expect(yearRegion).toContainText(yearCard.title);
    // A to-do done on December 31: a day showed up last year, so there's a year to share.
    await db.insertInto("notes").values({ user_id: user.id, title: "Plan the new year", done_at: new Date(`${yearCard.year}-12-31T04:00:00Z`) }).execute();
    await open(page, "/today");
    const share = yearRegion.getByRole("button", { name: "Share your year" });
    await expect(share).toBeVisible();
    if (!isMobile) {
      const [download] = await Promise.all([page.waitForEvent("download"), share.click()]);
      expect(download.suggestedFilename()).toBe(`compound-${yearCard.year}.png`);
    }
    await yearRegion.getByRole("link", { name: "Year in review" }).click();
    await expect(page).toHaveURL(new RegExp(`/review/year\\?year=${yearCard.year}$`));
    return;
  }
  await expect(yearRegion).toHaveCount(0);

  // On the 1st the month's card takes the place of the week's.
  if (monthCard) {
    await expect(page.getByRole("region", { name: "Week in review" })).toHaveCount(0);
    await expect(monthRegion).toContainText(monthCard.title);
    // A to-do done on the 28th: a day showed up last month, so there's a month to share.
    await db.insertInto("notes").values({ user_id: user.id, title: "Pay the bills", done_at: new Date(`${monthCard.month}-28T04:00:00Z`) }).execute();
    await open(page, "/today");
    const share = monthRegion.getByRole("button", { name: "Share your month" });
    await expect(share).toBeVisible();
    if (!isMobile) {
      const [download] = await Promise.all([page.waitForEvent("download"), share.click()]);
      expect(download.suggestedFilename()).toBe(`compound-${monthCard.month}.png`);
    }
    await monthRegion.getByRole("link", { name: "Month in review" }).click();
    await expect(page).toHaveURL(new RegExp(`/review/month\\?month=${monthCard.month}$`));
    return;
  }
  await expect(monthRegion).toHaveCount(0);

  const card = reviewCardFor(today);
  const region = page.getByRole("region", { name: "Week in review" });
  if (!card) {
    await expect(region).toHaveCount(0);
    return;
  }
  await expect(region).toContainText(card.title);
  // Nothing done that week: once the sentence is in, the card has no Share button.
  await expect(region).toContainText(/Nothing logged yet this week|A quiet week/);
  const share = region.getByRole("button", { name: "Share your week" });
  await expect(share).toHaveCount(0);
  // A to-do done on the Monday: a day showed up, so there's a week to share.
  await db.insertInto("notes").values({ user_id: user.id, title: "Plan the week", done_at: new Date(`${card.week}T04:00:00Z`) }).execute();
  await open(page, "/today");
  await expect(share).toBeVisible();
  if (!isMobile) {
    const [download] = await Promise.all([page.waitForEvent("download"), share.click()]);
    expect(download.suggestedFilename()).toBe(`compound-week-${card.week}.png`);
  }
  await region.getByRole("link", { name: "Week in review" }).click();
  await expect(page).toHaveURL(new RegExp(`/review\\?week=${card.week}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Week in review" })).toBeVisible();
});

// Week in review: one week across habits, goals, to-dos and money, with the
// week before one click away.

test("the week in review sums up this week and opens last week", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Drink water" }] });
  // Joined two weeks ago, so there is a last week to look back on.
  await sql`update users set created_at = now() - interval '14 days' where id = ${user.id}`.execute(db);
  await sql`update habits set created_at = now() - interval '14 days' where user_id = ${user.id}`.execute(db);

  const goal = await seedGoal(user.id, {
    title: "Launch my portfolio",
    startOffset: -14,
    deadlineOffset: 30,
    bufferDays: 3,
    milestones: [{ title: "Plan", steps: ["Pick a domain", "Write the about page"] }],
  });
  const { today } = goal;
  const monday = weekStart(today);
  await db
    .updateTable("goal_steps")
    .set({ done_on: today })
    .where("title", "=", "Pick a domain")
    .where("milestone_id", "in", db.selectFrom("goal_milestones").select("id").where("goal_id", "=", goal.id))
    .execute();

  const [habitRow] = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).execute();
  await db
    .insertInto("habit_checkins")
    .values([
      { habit_id: habitRow.id, date: today },
      { habit_id: habitRow.id, date: addDays(monday, -7) },
    ])
    .execute();
  await db.insertInto("notes").values({ user_id: user.id, title: "Call the bank", done_at: new Date() }).execute();
  const category = await db
    .insertInto("money_categories")
    .values({ user_id: user.id, kind: "expense", name: "Food", icon: "food", position: 1 })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("transactions")
    .values({ user_id: user.id, kind: "expense", amount_cents: 25000, category_id: category.id, occurred_on: today })
    .execute();

  // Progress links here. The link opens this week, or last week on a Monday,
  // so the test asks for this week by date.
  await open(page, "/progress");
  await page.getByRole("link", { name: "Week in review" }).click();
  await expect(page).toHaveURL(/\/review$/);
  await open(page, `/review?week=${today}`);
  await expect(page).toHaveTitle("Week in review · Compound");

  await expect(page.getByRole("region", { name: "Summary" })).toContainText(/You showed up (today|every day|1 of \d days)/);
  await expect(page.getByText("Drink water", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Pick a domain/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Call the bank/ })).toBeVisible();
  const spending = page.getByRole("region", { name: "Where the money went" });
  await expect(spending).toContainText("Food");
  await expect(spending).toContainText("₱250.00");
  await expect(page.getByRole("link", { name: "Next week" })).toHaveAttribute("aria-disabled", "true");

  // The page fits a phone: the week switcher and tiles wrap instead of widening it.
  const { width, screen } = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    screen: document.documentElement.clientWidth,
  }));
  expect(width).toBeLessThanOrEqual(screen);

  // Last week: one check-in, and none of this week's wins.
  await page.getByRole("link", { name: "Previous week" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${addDays(monday, -7)}`));
  await expect(page.getByText("Last week", { exact: true })).toBeVisible();
  await expect(page.getByText("Drink water: done on 1 of 7 due days this week.")).toBeAttached();
  await expect(page.getByRole("link", { name: /Pick a domain/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Summary" })).toContainText("You showed up 1 of 7 days, checked in 1 time.");
});
