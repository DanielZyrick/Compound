import { expect, test } from "@playwright/test";
import { alerts, db, open, signInFreshUser } from "./support";

// Repeating money: ticking "Repeats every month" when adding saves the
// transaction and a rule; /money/recurring changes or stops the rule.

test("a repeating expense is set up from quick add, then changed and stopped", async ({ page, context }) => {
  const user = await signInFreshUser(context);

  // Nothing repeating yet.
  await open(page, "/money/recurring");
  await expect(page.getByText("Nothing repeating yet")).toBeVisible();

  // Add rent, ticked to repeat.
  await open(page, "/money");
  await page.getByRole("link", { name: "Repeating" }).waitFor();
  const form = page.locator("#quick-add");
  await form.getByLabel("Amount").fill("8000");
  await form.getByRole("button", { name: "Bills", exact: true }).click();
  await form.getByLabel("Note (optional)").fill("Rent");
  const repeats = form.getByRole("checkbox", { name: /Repeats every month/ });
  await repeats.check();
  await form.getByRole("button", { name: "Add expense" }).click();
  await expect(form.getByRole("status")).toContainText("Saved ₱8,000.00 · Bills · repeats every month");
  await expect(repeats).not.toBeChecked(); // cleared for the next one

  // The transaction points at its rule, on today's day of the month.
  const [rule] = await db.selectFrom("recurring_transactions").selectAll().where("user_id", "=", user.id).execute();
  const [tx] = await db.selectFrom("transactions").selectAll().where("user_id", "=", user.id).execute();
  expect(tx.recurring_id).toBe(rule.id);
  expect(rule.day_of_month).toBe(Number(tx.occurred_on.slice(8)));

  // It's listed on Repeating.
  await page.getByRole("link", { name: "Repeating" }).click();
  await expect(page).toHaveURL(/\/money\/recurring$/);
  const item = page.getByRole("listitem", { name: "Rent" });
  await expect(item).toContainText("₱8,000.00 · Bills · Every month on the");

  // A bad amount is explained; then change the amount and the day.
  await item.getByRole("button", { name: "Edit" }).click();
  await item.getByLabel("Amount").fill("abc");
  await item.getByRole("button", { name: "Save" }).click();
  await expect(alerts(page)).toContainText("Enter an amount like 185");
  await item.getByLabel("Amount").fill("8,500");
  await item.getByLabel("Day of the month").selectOption("31");
  await item.getByRole("button", { name: "Save" }).click();
  await expect(item).toContainText("₱8,500.00 · Bills · Every month on the 31st (or the last day)");

  // Stop it: it's gone from the list, and the rent it added stays in Money.
  await item.getByRole("button", { name: "Stop" }).click();
  await item.getByRole("button", { name: "Stop" }).click(); // confirm
  await expect(page.getByText("Nothing repeating yet")).toBeVisible();
  await open(page, "/money");
  await expect(page.getByRole("button", { name: "Edit Bills ₱8,000.00" })).toBeVisible();
});
