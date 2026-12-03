import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { db, open, signInFreshUser } from "./support";

// Finishing a track's last day retires its "Learn: …" habit: no lesson is
// left to tick it, so it must not stay due (and break its streak) forever.

test("finishing a track's last day ticks its habit, then retires it", async ({ page, context }) => {
  test.setTimeout(60_000);
  const user = await signInFreshUser(context);
  await open(page, "/tracks/new");
  await page.getByText("Skill", { exact: true }).click();
  await page.getByLabel("What do you want to learn?").fill("Spreadsheet formulas");
  await page.getByText("Beginner", { exact: true }).click();
  await page.getByText("7 days", { exact: true }).click();
  await page.getByRole("button", { name: "Create track" }).click();
  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  const trackUrl = new URL(page.url()).pathname;

  // Days 1 to 6 are already done, so day 7 (the last) is open.
  await sql`
    update track_days set completed_at = now() - interval '1 day'
    where day_number < 7
      and track_id in (select id from tracks where user_id = ${user.id})
  `.execute(db);

  // While the track has a lesson left, its habit is due on Today.
  await open(page, "/today");
  await expect(page.getByRole("checkbox", { name: /Learn:/ })).toBeVisible();

  // Finish day 7.
  await open(page, `${trackUrl}/day/7`);
  await page.getByRole("button", { name: "Start lesson" }).click();
  await expect(page.getByRole("heading", { name: "Practice" })).toBeVisible();
  for (const name of ["Exercise 1", "Exercise 2"]) {
    const exercise = page.locator("section").filter({ hasText: name });
    await exercise.locator("label").first().click();
    await exercise.getByRole("button", { name: "Check answer" }).click();
    await expect(exercise.getByText(/^(Correct|Not quite)$/)).toBeVisible();
  }
  const written = page.locator("section").filter({ hasText: "Exercise 3" });
  await written.getByRole("textbox").fill("I would use it on my monthly report.");
  await written.getByRole("button", { name: "Get feedback" }).click();
  await expect(written.getByText("Not graded")).toBeVisible();
  await page.getByRole("button", { name: "Complete lesson" }).click();
  await expect(page.getByText("Lesson complete. Nice work!")).toBeVisible();

  // The habit was ticked for today, then retired: it's no longer due anywhere.
  const [habit] = await db
    .selectFrom("habits")
    .select(["id", "name", "archived_at"])
    .where("user_id", "=", user.id)
    .where("name", "like", "Learn:%")
    .execute();
  expect(habit.archived_at).not.toBeNull();
  const checkins = await db.selectFrom("habit_checkins").select("date").where("habit_id", "=", habit.id).execute();
  expect(checkins).toHaveLength(1);

  await open(page, "/today");
  await expect(page.getByRole("heading", { name: "Today's learning" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Learn:/ })).toHaveCount(0);

  // Its history stays: this week's review still shows it, with today done.
  await open(page, "/review");
  await expect(page.getByRole("region", { name: "Habits" })).toContainText(habit.name);
});

test("Learn shows active tracks by default, with Completed and All a tap away", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  for (const topic of ["Spreadsheet formulas", "Public speaking"]) {
    await open(page, "/tracks/new");
    await page.getByText("Skill", { exact: true }).click();
    await page.getByLabel("What do you want to learn?").fill(topic);
    await page.getByText("Beginner", { exact: true }).click();
    await page.getByText("7 days", { exact: true }).click();
    await page.getByRole("button", { name: "Create track" }).click();
    await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  }
  // The first one is finished.
  await sql`
    update tracks set status = 'completed'
    where user_id = ${user.id} and topic = 'Spreadsheet formulas'
  `.execute(db);
  const titles = await db.selectFrom("tracks").select(["topic", "title"]).where("user_id", "=", user.id).execute();
  const titleOf = (topic: string) => titles.find((t) => t.topic === topic)!.title;

  await open(page, "/tracks");
  const filters = page.getByRole("navigation", { name: "Show" });
  const list = page.getByRole("main").getByRole("list").first();
  await expect(filters.getByRole("link", { name: "Active (1)" })).toHaveAttribute("aria-current", "page");
  await expect(list).toContainText(titleOf("Public speaking"));
  await expect(list).not.toContainText(titleOf("Spreadsheet formulas"));

  await filters.getByRole("link", { name: "Completed (1)" }).click();
  await expect(page).toHaveURL(/\/tracks\?show=completed$/);
  await expect(list).toContainText(titleOf("Spreadsheet formulas"));
  await expect(list).not.toContainText(titleOf("Public speaking"));

  await filters.getByRole("link", { name: "All (2)" }).click();
  await expect(page).toHaveURL(/\/tracks\?show=all$/);
  await expect(list).toContainText(titleOf("Spreadsheet formulas"));
  await expect(list).toContainText(titleOf("Public speaking"));

  // A filter with nothing in it says so.
  await sql`update tracks set status = 'completed' where user_id = ${user.id}`.execute(db);
  await open(page, "/tracks");
  await expect(page.getByText("No active tracks. Start a new one, or pick one of the ideas below.")).toBeVisible();
});
