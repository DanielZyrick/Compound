import { expect, test, type Page } from "@playwright/test";
import { addDays, todayIn } from "../lib/dates/calendar";
import { db, open, openSearchWithKeyboard, seedGoal, signInFreshUser, TEST_TIMEZONE } from "./support";

/** Opens search with the visible Search button (sidebar on desktop, header icon on phones). */
async function openWithButton(page: Page) {
  const box = page.getByRole("dialog", { name: "Search" });
  // A click before React has hydrated the button does nothing: click again.
  await expect(async () => {
    if (!(await box.isVisible())) await page.getByRole("button", { name: /^Search/ }).filter({ visible: true }).first().click();
    await expect(box).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return box;
}

test("search finds your things and pages, from the keyboard or the Search button", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Morning run" }] });
  await db
    .insertInto("notes")
    .values([
      { user_id: user.id, title: "Call the bank", body: "Ask about the annual fee." },
      { user_id: user.id, title: "Portfolio photos" },
    ])
    .execute();
  await db.insertInto("contacts").values({ user_id: user.id, name: "Ana Reyes", company: "Acme", role: "Engineer" }).execute();
  const run = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();
  await db
    .insertInto("habit_checkins")
    .values({ habit_id: run.id, date: addDays(todayIn(TEST_TIMEZONE), -1), note: "ran 5 km in the rain" })
    .execute();
  const goal = await seedGoal(user.id, {
    title: "Launch my portfolio",
    startOffset: -3,
    deadlineOffset: 30,
    bufferDays: 3,
    milestones: [{ title: "Design", steps: ["Sketch the pages"] }],
  });

  await open(page, "/today");

  // Ctrl+K opens it with the cursor in the box; suggestions show before typing.
  const box = await openSearchWithKeyboard(page);
  const input = box.getByRole("combobox", { name: "Search Compound" });
  await expect(input).toBeFocused();
  await expect(box.getByRole("option", { name: "Add expense" })).toBeVisible();

  // A note's text matches too; Enter opens the highlighted result.
  await input.fill("annual fee");
  await expect(box.getByRole("option", { name: "Call the bank" })).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/\/notes$/);
  await expect(box).toBeHidden();

  // A contact by company, opened with a click.
  const again = await openWithButton(page);
  await again.getByRole("combobox").fill("acme");
  await again.getByRole("option", { name: /Ana Reyes/ }).click();
  await expect(page).toHaveURL(/\/contacts\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Ana Reyes" })).toBeVisible();

  // A habit's note, with its habit on the second line, opens that habit's year on Progress.
  await openSearchWithKeyboard(page);
  await input.fill("in the rain");
  await expect(box.getByRole("group", { name: "Habit notes" }).getByRole("option")).toHaveText(/^ran 5 km in the rain.*Morning run · /);
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/progress\\?habit=${run.id}$`));
  await expect(page.getByRole("navigation", { name: "Show the year for" }).getByRole("link", { name: "Morning run" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // The first result is highlighted; arrow keys move through them (goals before notes).
  await openSearchWithKeyboard(page);
  await input.fill("morning");
  await expect(box.getByRole("option", { name: "Morning run" })).toHaveAttribute("aria-selected", "true");
  await input.fill("portfolio");
  const goalOption = box.getByRole("option", { name: "Launch my portfolio" });
  const noteOption = box.getByRole("option", { name: "Portfolio photos" });
  await expect(noteOption).toBeVisible();
  await expect(goalOption).toHaveAttribute("aria-selected", "true");
  await input.press("ArrowDown");
  await expect(noteOption).toHaveAttribute("aria-selected", "true");
  await input.press("ArrowUp");
  await expect(goalOption).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/goals/${goal.id}$`));

  // Pages and actions: "sett" opens Settings.
  await openSearchWithKeyboard(page);
  await input.fill("sett");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/settings$/);

  // Nothing found says so; Escape closes it and gives focus back.
  const button = page.getByRole("button", { name: /^Search/ }).filter({ visible: true }).first();
  await openWithButton(page);
  await input.fill("zzzz nothing");
  await expect(box.getByRole("status")).toHaveText("Nothing matches “zzzz nothing”.");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await expect(button).toBeFocused();
});

test("search only shows your own things", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Someone else's note with the same words.
  const other = await db
    .insertInto("users")
    .values({ email: `search-other-${user.id}@compound.local`, name: "Other", timezone: "UTC" })
    .returning("id")
    .executeTakeFirstOrThrow();
  try {
    await db.insertInto("notes").values({ user_id: other.id, title: "Secret plans for Friday" }).execute();
    // And a note on their habit.
    const [habit] = await db.insertInto("habits").values({ user_id: other.id, name: "Plan" }).returning("id").execute();
    await db.insertInto("habit_checkins").values({ habit_id: habit.id, date: "2026-01-05", note: "Secret plans, step one" }).execute();
    const response = await page.request.get("/api/search?q=secret plans");
    expect(response.status()).toBe(200);
    expect((await response.json()).results).toEqual([]);

    await context.clearCookies();
    expect((await page.request.get("/api/search?q=secret")).status()).toBe(401);
  } finally {
    await db.deleteFrom("users").where("id", "=", other.id).execute();
  }
});
