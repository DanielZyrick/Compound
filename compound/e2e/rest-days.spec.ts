import { expect, test, type Page } from "@playwright/test";
import { sql } from "kysely";
import { addDays, todayIn } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

const savedOnToday = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/today"));

async function reload(page: Page) {
  await page.reload();
  await page.waitForLoadState("networkidle");
}

test("a rest day on Today keeps the streak, can be undone, and ends when the habit is ticked", async ({
  page,
  context,
}) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read 10 pages" }, { name: "Stretch" }] });
  const today = todayIn(TEST_TIMEZONE);
  const read = await db
    .selectFrom("habits")
    .select("id")
    .where("user_id", "=", user.id)
    .where("name", "=", "Read 10 pages")
    .executeTakeFirstOrThrow();
  // Done the two days before today: a 2-day streak.
  await db
    .insertInto("habit_checkins")
    .values([1, 2].map((n) => ({ habit_id: read.id, date: addDays(today, -n) })))
    .execute();

  await open(page, "/today");
  const habit = page.getByRole("checkbox", { name: /Read 10 pages/ });
  await expect(habit).toContainText("2-day streak");
  await expect(page.getByText("0 of 2 done")).toBeVisible();

  // Rest: the habit isn't left any more, and the streak holds.
  let saved = savedOnToday(page);
  await page.getByRole("button", { name: "Rest day for Read 10 pages" }).click();
  await expect(habit).toContainText("Resting today · 1 rest day left this month");
  await expect(page.getByText("0 of 1 done")).toBeVisible();
  await saved;
  await reload(page);
  await expect(habit).toContainText("Resting today · 1 rest day left this month");
  await expect(habit).toContainText("2-day streak");
  await expect(page.getByText("0 of 1 done")).toBeVisible();

  // Undo gives the rest day back.
  saved = savedOnToday(page);
  await page.getByRole("button", { name: "Undo rest day for Read 10 pages" }).click();
  await expect(page.getByText("0 of 2 done")).toBeVisible();
  await saved;
  await reload(page);
  await expect(habit).not.toContainText("Resting today");
  await expect(page.getByRole("button", { name: "Rest day for Read 10 pages" })).toBeVisible();

  // Resting, then doing it after all: ticking ends the rest.
  saved = savedOnToday(page);
  await page.getByRole("button", { name: "Rest day for Read 10 pages" }).click();
  await expect(habit).toContainText("Resting today");
  await saved;
  saved = savedOnToday(page);
  await habit.click();
  await expect(habit).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("1 of 2 done")).toBeVisible();
  await saved;
  await reload(page);
  await expect(habit).toHaveAttribute("aria-checked", "true");
  await expect(habit).toContainText("3-day streak");
  await expect(habit).not.toContainText("Resting today");
  // A done habit has no Rest button.
  await expect(page.getByRole("button", { name: "Rest day for Read 10 pages" })).toHaveCount(0);
  const rests = await db.selectFrom("habit_rest_days").select("id").where("habit_id", "=", read.id).execute();
  expect(rests).toHaveLength(0);
});

test("rest days stop at 2 a month, and aren't offered for times-a-week or lesson habits", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read 10 pages" }, { name: "Stretch" }] });
  const today = todayIn(TEST_TIMEZONE);
  const habits = await db.selectFrom("habits").select(["id", "name"]).where("user_id", "=", user.id).execute();
  const read = habits.find((h) => h.name === "Read 10 pages")!;
  // Two rest days already taken this month (any two days but today).
  const month = today.slice(0, 7);
  const taken = ["01", "02", "03"].map((d) => `${month}-${d}`).filter((d) => d !== today).slice(0, 2);
  await db
    .insertInto("habit_rest_days")
    .values(taken.map((date) => ({ habit_id: read.id, date })))
    .execute();
  await db
    .insertInto("habits")
    .values([
      { user_id: user.id, name: "Gym", schedule: [0, 1, 2, 3, 4, 5, 6], weekly_target: 3 },
      { user_id: user.id, name: "Learn: Python Foundations", schedule: [0, 1, 2, 3, 4, 5, 6] },
    ])
    .execute();
  const learn = await db
    .selectFrom("habits")
    .select("id")
    .where("user_id", "=", user.id)
    .where("name", "=", "Learn: Python Foundations")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("tracks")
    .values({
      user_id: user.id,
      title: "Python Foundations",
      topic: "Python",
      type: "skill",
      level: "beginner",
      reading_plan: null,
      total_days: 7,
      start_date: today,
      habit_id: learn.id,
      plan_source: "demo",
    })
    .execute();

  await open(page, "/today");
  await expect(page.getByRole("checkbox", { name: /Read 10 pages/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Learn: Python Foundations/ })).toBeVisible();
  // Stretch still has its own two; the rest have none to offer.
  await expect(page.getByRole("button", { name: "Rest day for Stretch" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rest day for Read 10 pages" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rest day for Gym" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Rest day for Learn/ })).toHaveCount(0);
});

test("a missed day can be made a rest day on the Habits page, and Progress and Week in review show it", async ({
  page,
  context,
}) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read 10 pages" }] });
  await db
    .updateTable("habits")
    .set({ created_at: sql`now() - interval '14 days'` })
    .where("user_id", "=", user.id)
    .execute();
  const read = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();
  const yesterday = addDays(todayIn(TEST_TIMEZONE), -1);

  await open(page, "/habits");
  await expect(page.getByText(/Tap again for a rest day \(2 a month\)/)).toBeVisible();
  const day = page.getByRole("list", { name: "Read 10 pages, last 7 days" }).getByRole("button").last();
  const savedOnHabits = () =>
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/habits"));

  // First tap: done. Second tap: a rest day instead.
  let saved = savedOnHabits();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await saved;
  saved = savedOnHabits();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "false");
  await expect(day).toHaveAccessibleName(/, rest day$/);
  await saved;
  await reload(page);
  await expect(page.getByRole("list", { name: "Read 10 pages, last 7 days" }).getByRole("button").last()).toHaveAccessibleName(
    /, rest day$/,
  );
  const rows = await db.selectFrom("habit_rest_days").select("date").where("habit_id", "=", read.id).execute();
  expect(rows.map((r) => r.date)).toEqual([yesterday]);
  const checkins = await db.selectFrom("habit_checkins").select("id").where("habit_id", "=", read.id).execute();
  expect(checkins).toHaveLength(0);

  // The squares show it as a rest day, not a miss. Week in review opens on the
  // week holding yesterday (last week on a Monday).
  await open(page, "/progress");
  // Once in the habit's 30-day grid, once in Your year.
  await expect(page.locator('li[title$=": Rest day"]')).toHaveCount(1);
  await expect(page.locator('section[aria-labelledby=year-heading] [title$=": Rest day"]')).toHaveCount(1);
  await open(page, "/review");
  await expect(page.locator('[title$=": Rest day"]')).toHaveCount(1);

  // A third tap clears it.
  await open(page, "/habits");
  saved = savedOnHabits();
  await page.getByRole("list", { name: "Read 10 pages, last 7 days" }).getByRole("button").last().click();
  await saved;
  await reload(page);
  await expect(page.getByRole("list", { name: "Read 10 pages, last 7 days" }).getByRole("button").last()).not.toHaveAccessibleName(
    /rest day/,
  );
});
