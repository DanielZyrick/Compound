import { expect, test, type Page } from "@playwright/test";
import { sql } from "kysely";
import { addDays, todayIn } from "../lib/dates/calendar";
import { weekStart } from "../lib/habits/week";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

const savedOnToday = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/today"));

async function reload(page: Page) {
  await page.reload();
  await page.waitForLoadState("networkidle");
}

test("a done habit takes a note on Today, shown in Week in review and Progress, and unticking removes it", async ({
  page,
  context,
}) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Run" }] });
  const today = todayIn(TEST_TIMEZONE);
  const run = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();
  const savedNote = () =>
    db.selectFrom("habit_checkins").select("note").where("habit_id", "=", run.id).where("date", "=", today).executeTakeFirst();

  await open(page, "/today");
  const habit = page.getByRole("checkbox", { name: /Run/ });
  const addNote = page.getByRole("button", { name: "Add note for Run" });
  const editNote = page.getByRole("button", { name: "Edit note for Run" });
  const box = page.getByRole("textbox", { name: "Note for Run" });

  // Only a done habit takes a note.
  await expect(addNote).toHaveCount(0);
  let saved = savedOnToday(page);
  await habit.click();
  await saved;

  // Add one: Enter saves it.
  await addNote.click();
  await expect(box).toBeFocused();
  saved = savedOnToday(page);
  await box.fill("  ran   5 km ");
  await box.press("Enter");
  await expect(page.getByText("ran 5 km")).toBeVisible();
  await expect(editNote).toBeFocused();
  await saved;
  await reload(page);
  await expect(page.getByText("ran 5 km")).toBeVisible();
  expect((await savedNote())?.note).toBe("ran 5 km"); // spaces collapsed by the server

  // Escape closes the box without saving.
  await editNote.click();
  await expect(box).toHaveValue("ran 5 km");
  await box.fill("something else");
  await box.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(editNote).toBeFocused();
  await expect(page.getByText("ran 5 km")).toBeVisible();

  // Edit it with the Save button.
  await editNote.click();
  saved = savedOnToday(page);
  await box.fill("ran 6 km in the rain");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("ran 6 km in the rain")).toBeVisible();
  await saved;

  // Week in review lists it under the habit (this week: on a Monday the page would open last week).
  await open(page, `/review?week=${weekStart(today)}`);
  await expect(page.getByRole("list", { name: "Notes on Run" })).toContainText("ran 6 km in the rain");
  // A Progress square shows it on hover.
  await open(page, "/progress");
  await expect(page.locator('[title$=": Done · ran 6 km in the rain"]')).toHaveCount(1);

  // Clearing the box removes the note.
  await open(page, "/today");
  await editNote.click();
  saved = savedOnToday(page);
  await box.fill("");
  await box.press("Enter");
  await expect(page.getByText("ran 6 km in the rain")).toHaveCount(0);
  await expect(addNote).toBeVisible();
  await saved;
  await reload(page);
  await expect(addNote).toBeVisible();
  expect((await savedNote())?.note).toBeNull();

  // Unticking deletes the check-in, and its note with it.
  await addNote.click();
  saved = savedOnToday(page);
  await box.fill("short one");
  await box.press("Enter");
  await expect(page.getByText("short one")).toBeVisible();
  await saved;
  saved = savedOnToday(page);
  await habit.click();
  await expect(habit).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("short one")).toHaveCount(0);
  await expect(addNote).toHaveCount(0);
  await saved;
  expect(await savedNote()).toBeUndefined();

  // Ticked again, it starts without a note.
  saved = savedOnToday(page);
  await habit.click();
  await saved;
  await reload(page);
  await expect(addNote).toBeVisible();
  await expect(page.getByText("short one")).toHaveCount(0);
});

test("a past day filled in on Habits takes a note too, and changing the day removes it", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Run" }] });
  // Started two weeks ago, so the whole last week can be filled in.
  await sql`update habits set created_at = now() - interval '14 days' where user_id = ${user.id}`.execute(db);
  const run = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();
  const twoDaysAgo = addDays(todayIn(TEST_TIMEZONE), -2);
  const savedNote = () =>
    db.selectFrom("habit_checkins").select("note").where("habit_id", "=", run.id).where("date", "=", twoDaysAgo).executeTakeFirst();
  const savedOnHabits = () =>
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/habits"));

  await open(page, "/habits");
  const day = page.getByRole("list", { name: "Run, last 7 days" }).getByRole("button").nth(5); // two days ago
  const addNote = page.getByRole("button", { name: /^Add note for Run on / });
  const editNote = page.getByRole("button", { name: /^Edit note for Run on / });
  const box = page.getByRole("textbox", { name: /^Note for Run on / });
  const notes = page.getByRole("list", { name: "Notes on Run" });

  // "Add note" shows for the day just ticked.
  await expect(addNote).toHaveCount(0);
  let saved = savedOnHabits();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await saved;
  await addNote.click();
  await expect(box).toBeFocused();
  saved = savedOnHabits();
  await box.fill("  ran   5 km ");
  await box.press("Enter");
  await expect(notes).toContainText("ran 5 km");
  await expect(editNote).toBeFocused();
  await expect(addNote).toHaveCount(0);
  await saved;
  await reload(page);
  await expect(notes).toContainText("ran 5 km");
  expect((await savedNote())?.note).toBe("ran 5 km");

  // Escape closes the box without saving; Save saves an edit.
  await editNote.click();
  await box.fill("something else");
  await box.press("Escape");
  await expect(editNote).toBeFocused();
  await expect(notes).toContainText("ran 5 km");
  await editNote.click();
  saved = savedOnHabits();
  await box.fill("ran 6 km in the rain");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(notes).toContainText("ran 6 km in the rain");
  await saved;

  // Week in review shows it like a note written on the day.
  await open(page, `/review?week=${weekStart(twoDaysAgo)}`);
  await expect(page.getByRole("list", { name: "Notes on Run" })).toContainText("ran 6 km in the rain");

  // Tapping the day again makes it a rest day: the check-in goes, and its note with it.
  await open(page, "/habits");
  saved = savedOnHabits();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "false");
  await expect(notes).toHaveCount(0);
  await saved;
  await reload(page);
  await expect(notes).toHaveCount(0);
  expect(await savedNote()).toBeUndefined();
});
