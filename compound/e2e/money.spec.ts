import { expect, test, type Page } from "@playwright/test";
import { alerts, changeUntilEnabled, open, seedGoal, signInFreshUser } from "./support";

/** Fills the add form and submits it; waits for the "Saved" confirmation. */
async function add(page: Page, amount: string, category: string, note?: string) {
  const form = page.locator("#quick-add");
  await form.getByLabel("Amount").fill(amount);
  await form.getByRole("button", { name: category, exact: true }).click();
  if (note) await form.getByLabel("Note (optional)").fill(note);
  await form.getByRole("button", { name: /^Add (expense|income)$/ }).click();
  await expect(form.getByRole("status")).toContainText("Saved");
}

test("record expenses and income, then edit and delete them", async ({ page, context }) => {
  await signInFreshUser(context);

  // From Today, one tap opens the add form.
  await open(page, "/today");
  await expect(page.getByRole("region", { name: "Today at a glance" })).toContainText("spent today");
  await page.getByRole("link", { name: "Expense" }).click();
  await expect(page).toHaveURL(/\/money\?add=expense/);
  await page.waitForLoadState("networkidle");

  // A bad amount is explained, not saved.
  const form = page.locator("#quick-add");
  await form.getByLabel("Amount").fill("abc");
  await form.getByRole("button", { name: "Food", exact: true }).click();
  await form.getByRole("button", { name: "Add expense" }).click();
  await expect(alerts(page)).toContainText("Enter an amount like 185");

  // Several in a row: the form clears after each one.
  await add(page, "185", "Food", "Lunch with the team");
  await expect(form.getByLabel("Amount")).toHaveValue("");
  await add(page, "1,250.50", "Transport");
  await form.getByRole("radio", { name: "Income" }).click();
  await add(page, "20000", "Salary");

  // Month totals and categories.
  const tiles = page.locator("dl");
  await expect(tiles).toContainText("₱1,435.50"); // spent
  await expect(tiles).toContainText("₱20,000.00"); // income
  await expect(tiles).toContainText("₱18,564.50"); // left
  await expect(page.getByText("Spending by category")).toBeVisible();

  // Edit the lunch: 185 → 200.
  await page.getByRole("button", { name: "Edit Food ₱185.00" }).click();
  const editor = page.locator("form").filter({ has: page.getByRole("button", { name: "Delete" }) });
  await editor.getByLabel("Amount").fill("200");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Edit Food ₱200.00" })).toBeVisible();

  // Delete the transport expense.
  await page.getByRole("button", { name: "Edit Transport ₱1,250.50" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: /Edit Transport/ })).toBeHidden();
  await expect(tiles).toContainText("₱200.00");

  // Today shows what was spent.
  await open(page, "/today");
  await expect(page.getByRole("region", { name: "Today at a glance" })).toContainText("₱200.00 spent today");

  // The previous month is empty.
  await open(page, "/money");
  await page.getByRole("link", { name: "Previous month" }).click();
  await expect(page.getByText("Nothing recorded this month yet.")).toBeVisible();
});

test("add, rename, archive and restore a category", async ({ page, context }) => {
  await signInFreshUser(context);

  // Add "Coffee" from the Money page's link.
  await open(page, "/money");
  await page.getByRole("link", { name: "Manage categories" }).click();
  await expect(page).toHaveURL(/\/money\/categories/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add an expense category" }).click();
  await page.getByLabel("Category name").fill("Coffee");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename Coffee" })).toBeVisible();

  // A duplicate name is explained.
  await page.getByRole("button", { name: "Add an expense category" }).click();
  await page.getByLabel("Category name").fill("food");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(alerts(page)).toContainText('You already have a category called "food"');
  await page.getByRole("button", { name: "Cancel" }).click();

  // The add form offers it.
  await open(page, "/money");
  await add(page, "120", "Coffee");

  // Rename it; the transaction follows.
  await open(page, "/money/categories");
  await expect(page.getByText("1 transaction", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Rename Coffee" }).click();
  await page.getByLabel("Category name").fill("Coffee & tea");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Rename Coffee & tea" })).toBeVisible();

  // Archive it: no longer offered, but the old transaction keeps it.
  await page.getByRole("button", { name: "Archive Coffee & tea" }).click();
  await expect(page.getByText("Archived (1)")).toBeVisible();
  await open(page, "/money");
  await expect(page.locator("#quick-add").getByRole("button", { name: "Coffee & tea", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit Coffee & tea ₱120.00" })).toBeVisible();

  // Restore it.
  await open(page, "/money/categories");
  await page.getByText("Archived (1)").click();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("button", { name: "Archive Coffee & tea" })).toBeVisible();
  await open(page, "/money");
  await expect(page.locator("#quick-add").getByRole("button", { name: "Coffee & tea", exact: true })).toBeVisible();
});

test("save toward a goal, and change the currency", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const { id: goalId } = await seedGoal(user.id, {
    title: "Emergency fund",
    startOffset: 0,
    deadlineOffset: 90,
    bufferDays: 10,
    milestones: [{ title: "Save the first half", steps: ["Open a savings account", "Set up a monthly transfer"] }],
  });

  // Give the goal a savings target.
  await open(page, `/goals/${goalId}`);
  await page.getByRole("button", { name: "Add savings target" }).click();
  await page.getByLabel("Savings target").fill("50,000");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("of ₱50,000.00 saved")).toBeVisible();

  // Income put toward it.
  await open(page, "/money?add=income");
  const form = page.locator("#quick-add");
  await expect(form.getByRole("radio", { name: "Income" })).toHaveAttribute("aria-checked", "true");
  await form.getByLabel("Amount").fill("5000");
  await form.getByRole("button", { name: "Salary", exact: true }).click();
  await form.getByLabel("Put toward a goal (optional)").selectOption({ label: "Emergency fund" });
  await form.getByRole("button", { name: "Add income" }).click();
  await expect(form.getByRole("status")).toContainText("Saved");
  await expect(page.getByText("Saved toward Emergency fund")).toBeVisible();

  // The goal shows it.
  await open(page, `/goals/${goalId}`);
  await expect(page.getByText("₱5,000.00", { exact: true })).toBeVisible();
  await expect(page.getByText("₱45,000.00 to go")).toBeVisible();

  // A different currency changes how amounts are shown.
  await open(page, "/settings");
  const saveCurrency = page.locator("form").filter({ has: page.getByLabel("Currency") }).getByRole("button", { name: "Save" });
  await changeUntilEnabled(async () => {
    await page.getByLabel("Currency").selectOption("USD");
  }, saveCurrency);
  await saveCurrency.click();
  await expect(page.getByRole("status")).toContainText("Saved");
  await open(page, "/money");
  await expect(page.locator("dl")).toContainText("$5,000.00");
});

test("set a monthly budget and watch it fill up, then go over", async ({ page, context }) => {
  await signInFreshUser(context);

  // Set a Food budget on the categories page.
  await open(page, "/money/categories");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Budget for Food" }).click();
  await main.getByLabel("Food budget a month").fill("abc");
  await main.getByRole("button", { name: "Save" }).click();
  await expect(alerts(page)).toContainText("Enter a budget like 8000");
  await main.getByLabel("Food budget a month").fill("1,000");
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByText("Budget ₱1,000.00 a month")).toBeVisible();

  // On Money, the budget shows before anything is spent.
  await open(page, "/money");
  const food = page.getByRole("listitem", { name: "Food" });
  await expect(food).toContainText("₱0.00 of ₱1,000.00");
  await expect(food).toContainText("₱1,000.00 left");
  const budget = page.getByRole("region", { name: "Budget" });
  await expect(budget).toContainText("₱1,000.00 left");

  // Past 80%: almost there. Then over.
  const form = page.locator("#quick-add");
  await add(page, "850", "Food", "Groceries");
  await expect(form.getByRole("status")).toContainText("₱150.00 left in Food this month");
  await expect(food).toContainText("₱150.00 left · almost there");

  // Today: what's left this month, under spent today.
  await open(page, "/today");
  await expect(page.getByRole("region", { name: "Today at a glance" })).toContainText("₱150.00 left this month");
  await open(page, "/money");

  await add(page, "300", "Food", "Dinner out");
  await expect(form.getByRole("status")).toContainText("₱150.00 over your Food budget this month");
  await expect(food).toContainText("₱150.00 over");
  await expect(budget).toContainText("₱150.00 over");
  await expect(budget).toContainText("Over budget");
  await open(page, "/today");
  await expect(page.getByRole("region", { name: "Today at a glance" })).toContainText("₱150.00 over budget this month");

  // Removing the budget brings back the plain share of spending.
  await open(page, "/money/categories");
  await main.getByRole("button", { name: "Budget for Food" }).click();
  await main.getByRole("button", { name: "Remove" }).click();
  // The box closes only once the save is done. (The budget line is hidden while it's open, so checking that alone
  // passed at once, and Money could load before the save landed: flaky on CI.)
  await expect(main.getByLabel("Food budget a month")).toBeHidden();
  await expect(main.getByText(/Budget ₱/)).toBeHidden();
  await open(page, "/money");
  await expect(page.getByRole("region", { name: "Budget" })).toBeHidden();
  await expect(page.getByRole("listitem", { name: "Food" })).toContainText("₱1,150.00 · 100%");
});
