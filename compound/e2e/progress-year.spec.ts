import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { addDays, formatLongDate, todayIn, weekdayOf } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

test("Your year on Progress adds up every habit, and shows one habit with its notes", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read" }, { name: "Gym" }] });
  const today = todayIn(TEST_TIMEZONE);
  const ago = (n: number) => addDays(today, -n);
  const habits = await db.selectFrom("habits").select(["id", "name"]).where("user_id", "=", user.id).execute();
  const id = (name: string) => habits.find((h) => h.name === name)!.id;
  // Both made 5 days ago, every day: 10 due days before today.
  await sql`update habits set created_at = now() - interval '5 days' where user_id = ${user.id}`.execute(db);
  await db
    .insertInto("habit_checkins")
    .values([
      { habit_id: id("Read"), date: ago(3) },
      { habit_id: id("Read"), date: ago(2) },
      { habit_id: id("Read"), date: ago(1), note: "finished the book" },
      { habit_id: id("Gym"), date: ago(1) },
    ])
    .execute();

  await open(page, "/progress");
  const section = page.locator("section[aria-labelledby=year-heading]");
  await expect(section.getByRole("heading", { name: "Your year" })).toBeVisible();
  // 4 check-ins; yesterday had both done; 4 of 10 due (today is still open, so it doesn't count yet).
  await expect(section).toContainText("4 check-ins · 1 day with everything done · 40% of due habits done");
  await expect(page.getByRole("region", { name: "Your year, day by day" })).toBeVisible();
  await expect(section.locator(`[title="${formatLongDate(ago(1))}: 2 of 2 done"]`)).toHaveCount(1);
  await expect(section.locator(`[title="${formatLongDate(ago(3))}: 1 of 2 done"]`)).toHaveCount(1);
  await expect(section.locator(`[title="${formatLongDate(ago(5))}: 0 of 2 done"]`)).toHaveCount(1);
  await expect(section.locator(`[title="${formatLongDate(today)}: today, 0 of 2 done so far"]`)).toHaveCount(1);
  await expect(section.locator(`[title="${formatLongDate(ago(6))}: Nothing due"]`)).toHaveCount(1);
  // On a phone the year scrolls sideways; it opens on the latest weeks, so today is in view.
  const region = (await page.getByRole("region", { name: "Your year, day by day" }).boundingBox())!;
  const todaySquare = (await section.locator(`[title^="${formatLongDate(today)}:"]`).boundingBox())!;
  expect(todaySquare.x).toBeGreaterThanOrEqual(region.x);
  expect(todaySquare.x + todaySquare.width).toBeLessThanOrEqual(region.x + region.width);

  // One habit: the 30-day grid's squares over the year, with its note.
  const picker = page.getByRole("navigation", { name: "Show the year for" });
  await expect(picker.getByRole("link", { name: "All habits" })).toHaveAttribute("aria-current", "page");
  await picker.getByRole("link", { name: "Read", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/progress\\?habit=${id("Read")}$`));
  await expect(picker.getByRole("link", { name: "Read", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(section).toContainText("Read: done on 3 of 5 due days");
  await expect(section.locator(`[title="${formatLongDate(ago(1))}: Done · finished the book"]`)).toHaveCount(1);
  await expect(section.locator(`[title="${formatLongDate(ago(4))}: Missed"]`)).toHaveCount(1);

  // Back to all of them.
  await picker.getByRole("link", { name: "All habits" }).click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(section).toContainText("4 check-ins");

  // Someone else's habit id (or nonsense) just shows all habits.
  await open(page, "/progress?habit=nope");
  await expect(section).toContainText("4 check-ins");
});

test("Your patterns names the best and worst weekday and the steadiest habit", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read" }, { name: "Stretch" }] });
  const today = todayIn(TEST_TIMEZONE);
  // Both made 40 days ago. Read is done every day but Fridays; Stretch never.
  await sql`update habits set created_at = now() - interval '40 days' where user_id = ${user.id}`.execute(db);
  const read = await db
    .selectFrom("habits")
    .select("id")
    .where("user_id", "=", user.id)
    .where("name", "=", "Read")
    .executeTakeFirstOrThrow();
  const days = Array.from({ length: 40 }, (_, i) => addDays(today, -(i + 1)));
  const readDays = days.filter((d) => weekdayOf(d) !== 5);
  await db
    .insertInto("habit_checkins")
    .values(readDays.map((date) => ({ habit_id: read.id, date })))
    .execute();
  const readPercent = Math.round((readDays.length / days.length) * 100);

  await open(page, "/progress");
  const section = page.locator("section[aria-labelledby=patterns-heading]");
  await expect(section.getByRole("heading", { name: "Your patterns" })).toBeVisible();
  await expect(section).toContainText("You do best on Mondays (50%) and miss Fridays most (0%).");
  await expect(section).toContainText(`Read is your steadiest habit (${readPercent}%). Stretch slips most (0%).`);
  await expect(section).toContainText("After a missed day, you're back on it the next time");

  // Picking one habit for the year doesn't change the patterns.
  await page.getByRole("navigation", { name: "Show the year for" }).getByRole("link", { name: "Stretch" }).click();
  await expect(page).toHaveURL(/\?habit=/);
  await expect(section).toContainText("You do best on Mondays (50%)");
});
