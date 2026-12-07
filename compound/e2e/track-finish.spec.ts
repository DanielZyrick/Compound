import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { todayIn } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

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

  // While the track has a lesson left, its habit is due on Today. Only the
  // lesson ticks it: it links to the track, with no checkbox to tick by hand.
  await open(page, "/today");
  const lessonHabit = page.getByRole("link", { name: /^Learn:/ });
  await expect(lessonHabit).toContainText("Ticked when you finish today's lesson");
  await expect(lessonHabit).toHaveAttribute("href", trackUrl);
  await expect(page.getByRole("checkbox", { name: /Learn:/ })).toHaveCount(0);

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

  // The last day celebrates the track, not just the lesson.
  const [track] = await db.selectFrom("tracks").select("title").where("user_id", "=", user.id).execute();
  await expect(page.getByText(`You finished ${track.title}`)).toBeVisible();
  await expect(page.getByText("7 days, done.")).toBeVisible();
  await expect(page.getByText("Its daily habit is retired, with its streak kept under Habits → Archived.")).toBeVisible();
  await expect(page.getByText("Lesson complete. Nice work!")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Start a new track" })).toHaveAttribute("href", "/tracks/new");
  await page.getByRole("link", { name: "See your finished tracks" }).click();
  await expect(page).toHaveURL(/\/tracks\?show=completed$/);
  await expect(page.getByRole("main").getByRole("list").first()).toContainText(track.title);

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
  await expect(page.getByRole("link", { name: /^Learn:/ })).toHaveCount(0);

  // Its history stays: this week's review still shows it, with today done.
  // Asked for by date, so it never depends on the weekday.
  await open(page, `/review?week=${todayIn(TEST_TIMEZONE)}`);
  await expect(page.getByRole("region", { name: "Habits" })).toContainText(habit.name);

  // Habits → Archived shows its record and the track it finished with, and it
  // can't be restored: nothing would tick it.
  await open(page, "/habits");
  await page.locator("summary", { hasText: "Archived" }).click();
  const retired = page.getByRole("listitem").filter({ hasText: habit.name });
  await expect(retired).toContainText("1-day streak · best 1 · 1 day done");
  await expect(retired).toContainText(/Finished with .+/);
  await expect(retired.getByRole("button", { name: /Restore/ })).toHaveCount(0);

  // The track page now opens with a recap instead of a progress bar. Days 1 to
  // 6 were marked done without answers; day 7 had two choices right (the
  // demo's right answer is always the first) and one written answer, not graded.
  await open(page, trackUrl);
  const recap = page.getByRole("region", { name: "Recap" });
  await expect(recap).toContainText(/Finished \w{3} \d+/);
  await expect(recap).toContainText("7 days, from");
  await expect(recap).toContainText("took 1 day");
  await expect(recap.getByRole("definition").nth(0)).toHaveText("3"); // exercises answered
  await expect(recap.getByRole("definition").nth(1)).toHaveText("2"); // right first time
  await expect(recap.getByRole("definition").nth(2)).toHaveText("0"); // no mistakes
  await expect(recap).toContainText(`Its habit, ${habit.name}, is retired.`);
  await expect(recap.getByRole("link", { name: "Start a new track" })).toHaveAttribute("href", "/tracks/new");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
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
  // Finishes a track: every day done (the last one on `on`), then completed.
  const finish = async (topic: string, on: string) => {
    await sql`
      update track_days set completed_at = ${`${on}T12:00:00Z`}::timestamptz
      where track_id in (select id from tracks where user_id = ${user.id} and topic = ${topic})
    `.execute(db);
    await sql`update tracks set status = 'completed' where user_id = ${user.id} and topic = ${topic}`.execute(db);
  };
  // The first one is finished.
  await finish("Spreadsheet formulas", "2026-11-20");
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
  // A finished track says when, and has no progress bar.
  const finished = list.getByRole("listitem").first();
  await expect(finished).toContainText(/Finished Nov 20(, 2026)?/);
  await expect(finished.getByRole("progressbar")).toHaveCount(0);

  await filters.getByRole("link", { name: "All (2)" }).click();
  await expect(page).toHaveURL(/\/tracks\?show=all$/);
  // What you're working on first, then what you've finished.
  await expect(list.getByRole("listitem").nth(0)).toContainText(titleOf("Public speaking"));
  await expect(list.getByRole("listitem").nth(0).getByRole("progressbar")).toHaveCount(1);
  await expect(list.getByRole("listitem").nth(1)).toContainText(titleOf("Spreadsheet formulas"));

  // Finished later, listed first; and a filter with nothing in it says so.
  await finish("Public speaking", "2026-11-25");
  await open(page, "/tracks?show=completed");
  await expect(list.getByRole("listitem").nth(0)).toContainText(titleOf("Public speaking"));
  await expect(list.getByRole("listitem").nth(1)).toContainText(titleOf("Spreadsheet formulas"));
  await open(page, "/tracks");
  await expect(page.getByText("No active tracks. Start a new one, or pick one of the ideas below.")).toBeVisible();
});
