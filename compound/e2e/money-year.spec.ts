import { expect, test } from "@playwright/test";
import { todayIn } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

// The year view on Money: twelve months side by side, the year's totals and
// where the money went, compared with the year before. Seeded in last year
// (every month has gone by) and a little in the year before it.

test("the year view adds up last year, month by month, and opens a month", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Opening Money adds the default categories.
  await open(page, "/money");
  await page.getByRole("link", { name: "See the year" }).waitFor();

  const last = Number(todayIn(TEST_TIMEZONE).slice(0, 4)) - 1;
  const categories = await db.selectFrom("money_categories").select(["id", "kind", "name"]).where("user_id", "=", user.id).execute();
  const id = (kind: string, name: string) => categories.find((c) => c.kind === kind && c.name === name)!.id;
  const tx = (month: string, kind: "expense" | "income", name: string, amount_cents: number, year = last) => ({
    user_id: user.id,
    kind,
    amount_cents,
    category_id: id(kind, name),
    occurred_on: `${year}-${month}-10`,
  });
  await db
    .insertInto("transactions")
    .values([
      tx("03", "expense", "Food", 400_000),
      tx("03", "expense", "Bills", 800_000),
      tx("03", "income", "Salary", 3_000_000),
      tx("10", "expense", "Food", 1_500_000),
      tx("03", "expense", "Food", 300_000, last - 1),
    ])
    .execute();

  // From this year's view (nothing recorded yet), go back a year.
  await page.getByRole("link", { name: "See the year" }).click();
  await expect(page).toHaveURL(/\/money\/year\?year=\d{4}$/);
  await expect(page.getByText(/^Nothing recorded in \d{4}\.$/)).toBeVisible();
  await page.getByRole("link", { name: "Previous year" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(String(last));

  const totals = page.getByRole("region", { name: "Year totals" });
  await expect(totals).toContainText("₱27,000.00"); // spent
  await expect(totals).toContainText("about ₱2,250.00 a month");
  await expect(totals).toContainText("₱30,000.00"); // earned
  await expect(totals).toContainText("Left over₱3,000.00");
  await expect(totals).toContainText("Your biggest month was October (₱15,000.00 spent).");
  // Against the whole year before: ₱3,000 spent and nothing earned then.
  await expect(totals).toContainText(`₱24,000.00 more than ${last - 1}`);
  await expect(totals).toContainText(`₱30,000.00 more than ${last - 1}`);

  const where = page.getByRole("region", { name: "Where the money went" });
  await expect(where.getByRole("listitem", { name: "Food" })).toContainText("₱19,000.00 · 70%");
  await expect(where.getByRole("listitem", { name: "Bills" })).toContainText("₱8,000.00 · 30%");

  // March: spent 12,000, earned 30,000, 18,000 left, against 3,000 spent the March before.
  // It opens that month on Money.
  const march = page.getByRole("link", { name: "March: spent ₱12,000.00, earned ₱30,000.00, spent ₱3,000.00 last year" });
  await expect(march).toContainText("₱18,000.00");
  await march.click();
  await expect(page).toHaveURL(new RegExp(`/money\\?month=${last}-03$`));
  await expect(page.getByRole("heading", { name: `March ${last}` })).toBeVisible();

  // The year before: the first with money, so no going back further, and nothing to compare with.
  await open(page, `/money/year?year=${last - 1}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(String(last - 1));
  await expect(page.getByRole("link", { name: "Previous year" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Year totals" })).not.toContainText("than");
});
