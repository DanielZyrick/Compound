import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { todayIn } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

// "Download CSV" on Money: a month's or a year's transactions as a file,
// only the user's own, with notes that can't run as spreadsheet formulas.

const HEADER = "Date,Type,Category,Amount,Currency,Note,Goal";

test("Money downloads a month or a year as CSV, with only your own transactions", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Opening Money adds the default categories.
  await open(page, "/money");
  await page.getByRole("link", { name: "See the year" }).waitFor();
  // Nothing this month yet, so nothing to download.
  await expect(page.getByRole("link", { name: /^Download CSV/ })).toHaveCount(0);

  const today = todayIn(TEST_TIMEZONE);
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const categories = await db.selectFrom("money_categories").select(["id", "kind", "name"]).where("user_id", "=", user.id).execute();
  const id = (kind: string, name: string) => categories.find((c) => c.kind === kind && c.name === name)!.id;
  // One insert each: rows on the same day come out in the order they were added (created_at), and a
  // single insert gives every row the same time, so their order would be left to chance.
  await db
    .insertInto("transactions")
    .values({ user_id: user.id, kind: "expense", amount_cents: 125050, category_id: id("expense", "Food"), note: 'Lunch, with "Ana"', occurred_on: `${month}-01` })
    .execute();
  await db
    .insertInto("transactions")
    .values([
      { user_id: user.id, kind: "income", amount_cents: 3_000_000, category_id: id("income", "Salary"), note: "=1+1", occurred_on: `${month}-01` },
      // Last year: in neither this month's file nor this year's.
      { user_id: user.id, kind: "expense", amount_cents: 500, category_id: id("expense", "Food"), note: "Old year", occurred_on: `${year - 1}-12-31` },
    ])
    .execute();

  // Someone else's transaction this month never shows up.
  const other = await db
    .insertInto("users")
    .values({ email: `money-export-other-${user.id}@compound.local`, name: "Other", timezone: "UTC" })
    .returning("id")
    .executeTakeFirstOrThrow();
  try {
    const [otherCategory] = await db
      .insertInto("money_categories")
      .values({ user_id: other.id, kind: "expense", name: "Food", icon: "food", position: 1 })
      .returning("id")
      .execute();
    await db
      .insertInto("transactions")
      .values({ user_id: other.id, kind: "expense", amount_cents: 999, category_id: otherCategory.id, note: "Not mine", occurred_on: `${month}-01` })
      .execute();

    // This month, from the Transactions heading.
    await open(page, "/money");
    const monthLink = page.getByRole("link", { name: /^Download CSV of / });
    const monthFile = await download(page, () => monthLink.click());
    expect(monthFile.name).toBe(`compound-money-${month}.csv`);
    expect(monthFile.lines).toEqual([
      HEADER,
      `${month}-01,Expense,Food,1250.50,PHP,"Lunch, with ""Ana""",`,
      `${month}-01,Income,Salary,30000.00,PHP,'=1+1,`,
    ]);

    // This year, from the year view.
    await page.getByRole("link", { name: "See the year" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(String(year));
    const yearFile = await download(page, () => page.getByRole("link", { name: `Download CSV of ${year}` }).click());
    expect(yearFile.name).toBe(`compound-money-${year}.csv`);
    expect(yearFile.lines).toEqual(monthFile.lines);

    // Last year has only last year's.
    const last = await page.request.get(`/api/money/export?year=${year - 1}`);
    expect(last.status()).toBe(200);
    expect((await last.text()).trim().split("\r\n").slice(1)).toEqual([`${year - 1}-12-31,Expense,Food,5.00,PHP,Old year,`]);

    // A bad period is refused; signed out, nothing.
    expect((await page.request.get("/api/money/export?month=2026-13")).status()).toBe(400);
    expect((await page.request.get("/api/money/export")).status()).toBe(400);
    await context.clearCookies();
    expect((await page.request.get(`/api/money/export?month=${month}`)).status()).toBe(401);
  } finally {
    // Transactions first: their category is "on delete restrict".
    await db.deleteFrom("transactions").where("user_id", "=", other.id).execute();
    await db.deleteFrom("users").where("id", "=", other.id).execute();
  }
});

/** Clicks a download link and reads the file: its name and its lines (without the byte-order mark). */
async function download(page: import("@playwright/test").Page, click: () => Promise<void>) {
  const downloading = page.waitForEvent("download");
  await click();
  const file = await downloading;
  const text = await readFile((await file.path())!, "utf8");
  expect(text.startsWith("﻿")).toBe(true);
  expect(text.endsWith("\r\n")).toBe(true);
  return { name: file.suggestedFilename(), lines: text.slice(1, -2).split("\r\n") };
}
