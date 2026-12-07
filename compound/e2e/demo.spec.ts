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
