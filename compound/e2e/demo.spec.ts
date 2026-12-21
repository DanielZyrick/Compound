import { expect, test } from "@playwright/test";
import { db, open, signedInUserId } from "./support";

// "Try the demo": a visitor with no account opens a sample account from the
// landing page, looks around, then leaves it, which deletes the account.

// Other tests start demos at the same time, so this one finds its own
// account from the session instead of counting demo accounts.
const findUser = (id: string) => db.selectFrom("users").select(["id", "is_demo"]).where("id", "=", id).executeTakeFirst();

test("try the demo from the landing page, then leave it", async ({ page, context }) => {
  await open(page, "/");
  await page.getByRole("button", { name: "Try the demo" }).first().click();

  // A new demo account, signed in and already full of sample data.
  await expect(page).toHaveURL(/\/today$/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status").filter({ hasText: "You're exploring a demo" })).toBeVisible();
  // "Read 10 pages" is due every day (the gym habit is 3 times a week, so it may be done for the week).
  await expect(page.getByRole("checkbox", { name: /Read 10 pages .* 8-day streak/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Launch my portfolio website/ }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Follow up" }).getByRole("link", { name: /Ana Reyes/ })).toBeVisible();

  const demoId = await signedInUserId(context);
  expect(demoId).not.toBeNull();
  expect(await findUser(demoId!)).toEqual({ id: demoId, is_demo: true });

  // The sample track: four days done, day 5 up next.
  await open(page, "/tracks");
  await page.getByText(/Python for automating everyday tasks/).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Python for automating everyday tasks/);
  await expect(page.getByRole("link", { name: "Continue with day 5" })).toBeVisible();

  // Two mistakes: day 4's to review, day 2's fixed in practice yesterday (back in a week for its check-back).
  await page.getByRole("link", { name: "Mistakes to review · 1" }).click();
  await expect(page).toHaveURL(/\/mistakes$/);
  const mistakes = page.getByRole("main").getByRole("article");
  await expect(mistakes).toHaveCount(1);
  await expect(mistakes.first()).toContainText("Day 4");
  await page.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "All" }).click();
  await expect(mistakes).toHaveCount(2);
  await expect(mistakes.filter({ hasText: "Day 2" })).toContainText(/Fixed in practice · back \w{3} \d+/);

  // An earlier track, finished: not among the active ones, but under Completed,
  // opening on its recap (7 days, each with one graded choice and two written
  // answers; one choice wrong, fixed in practice, then right on its check-back).
  await open(page, "/tracks");
  await expect(page.getByText(/Problem solving for developers/)).toHaveCount(0);
  await open(page, "/tracks?show=completed");
  await page.getByText(/Problem solving for developers/).first().click();
  const recap = page.getByRole("region", { name: "Recap" });
  await expect(recap).toContainText(/Finished \w{3} \d+/);
  await expect(recap).toContainText("7 days, from");
  await expect(recap.getByRole("definition").nth(0)).toHaveText("21"); // exercises answered
  await expect(recap.getByRole("definition").nth(1)).toHaveText("6"); // right first time
  await expect(recap.getByRole("definition").nth(2)).toHaveText("1 of 1"); // mistakes fixed
  await expect(recap).toContainText("Its habit, Learn: Problem solving for developers in 7 days, is retired.");
  await page.getByRole("link", { name: "Mistakes: all fixed" }).click();
  await expect(mistakes).toHaveCount(1);
  await expect(mistakes.first()).toContainText("Learned");

  // Its habit is under Habits → Archived, with its record and the track it finished with.
  await open(page, "/habits");
  await page.locator("summary", { hasText: "Archived" }).click();
  const retired = page.getByRole("listitem").filter({ hasText: "Learn: Problem solving for developers in 7 days" });
  await expect(retired).toContainText("7-day streak · best 7 · 7 days done");
  await expect(retired).toContainText("Finished with Problem solving for developers in 7 days");

  // Progress counts every lesson and the one reading, each word fitting its number.
  await open(page, "/progress");
  await expect(page.getByText("11 lessons · 1 reading", { exact: true })).toBeVisible();

  // Money lists the repeating items: pay and the internet bill, plus a music
  // subscription still to add (due, or coming up early in the month).
  await open(page, "/money");
  const repeating = page.getByRole("region", { name: "Repeating this month" });
  await expect(repeating.getByRole("listitem")).toHaveCount(3);
  await expect(repeating.getByRole("listitem", { name: "Music subscription" }).getByRole("button")).toBeVisible();

  // Leaving signs out and deletes the account straight away.
  await page.getByRole("button", { name: "Sign in to start your own" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await findUser(demoId!)).toBeUndefined();
});
