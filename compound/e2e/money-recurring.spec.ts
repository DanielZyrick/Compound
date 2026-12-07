import { expect, test } from "@playwright/test";
import { monthRange, shiftMonth } from "../lib/money/summary";
import { alerts, db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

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
  // This month's is the one just saved.
  const thisMonth = page.getByRole("region", { name: "Repeating this month" });
  await expect(thisMonth.getByRole("listitem", { name: "Rent" })).toContainText("Added");
  await expect(thisMonth).toContainText("All caught up");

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

test("each month, a repeating item is added with one tap, once", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  await open(page, "/money"); // makes the default categories
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TEST_TIMEZONE }).format(new Date());
  const month = today.slice(0, 7);
  const lastDay = monthRange(month).end;
  const lastMonth = shiftMonth(month, -1);
  const category = (name: string) =>
    db.selectFrom("money_categories").select("id").where("user_id", "=", user.id).where("name", "=", name).executeTakeFirstOrThrow();
  const bills = await category("Bills");
  const salary = await category("Salary");

  // Rent on the 1st (always due by now) and pay on the 31st (the month's last
  // day), both started last month.
  await db
    .insertInto("recurring_transactions")
    .values([
      { user_id: user.id, kind: "expense", amount_cents: 800_000, category_id: bills.id, note: "Rent", day_of_month: 1, starts_on: `${lastMonth}-01` },
      { user_id: user.id, kind: "income", amount_cents: 2_500_000, category_id: salary.id, note: "Pay", day_of_month: 31, starts_on: `${lastMonth}-28` },
    ])
    .execute();

  await open(page, "/money");
  const list = page.getByRole("region", { name: "Repeating this month" });
  const rent = list.getByRole("listitem", { name: "Rent" });
  const pay = list.getByRole("listitem", { name: "Pay" });
  await expect(rent).toContainText(`Due ${shortDate(`${month}-01`)}`);
  // Due first; pay is due too on the last day of the month, else coming up.
  await expect(list.getByRole("listitem").first()).toHaveAccessibleName("Rent");
  await expect(list).toContainText(today === lastDay ? "2 to add" : "1 to add");
  if (today !== lastDay) await expect(pay).toContainText(`Coming ${shortDate(lastDay)}`);

  // Today shows what's due, with the same Add. Rent is added from there: it
  // stays, marked added, until tomorrow.
  await open(page, "/today");
  const card = page.getByRole("region", { name: "Money to add" });
  const rentToday = card.getByRole("listitem", { name: "Rent" });
  await expect(rentToday).toContainText(today === `${month}-01` ? "Due today" : `Due ${shortDate(`${month}-01`)}`);
  if (today !== lastDay) await expect(card.getByRole("listitem", { name: "Pay" })).toBeHidden(); // coming up: Money only
  await rentToday.getByRole("button", { name: "Add: Rent" }).click();
  await expect(rentToday).toContainText("Added");

  // It's recorded on its due date, not today, and Money shows it added.
  const added = await db.selectFrom("transactions").select(["occurred_on", "amount_cents"]).where("user_id", "=", user.id).execute();
  expect(added).toEqual([{ occurred_on: `${month}-01`, amount_cents: 800_000 }]);
  await open(page, "/money");
  await expect(rent).toContainText("Added");
  await expect(page.getByRole("button", { name: "Edit Bills ₱8,000.00" })).toBeVisible();

  // Pay, added early (or on its day): dated today.
  await pay.getByRole("button", { name: /^Add( now)?: Pay$/ }).click();
  await expect(pay).toContainText("Added");
  await expect(list).toContainText("All caught up");
  const pays = await db.selectFrom("transactions").select("occurred_on").where("user_id", "=", user.id).where("kind", "=", "income").execute();
  expect(pays).toEqual([{ occurred_on: today }]);

  // Adding again (a second tab, say) can't count it twice.
  const [rentRule] = await db.selectFrom("recurring_transactions").select("id").where("user_id", "=", user.id).where("note", "=", "Rent").execute();
  await expect(
    db.insertInto("transactions").values({ user_id: user.id, kind: "expense", amount_cents: 800_000, category_id: bills.id, occurred_on: today, recurring_id: rentRule.id }).execute(),
  ).rejects.toThrow(/transactions_recurring_month_unique/);
});

/** "Dec 5", as the page writes dates in the current year. */
function shortDate(date: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
