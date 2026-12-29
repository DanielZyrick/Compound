import { expect, test } from "@playwright/test";
import { addDays, todayIn } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

test("write, tick, pin, edit and delete notes", async ({ page, context }) => {
  await signInFreshUser(context);

  // Quick add on Today: type and press Enter.
  await open(page, "/today");
  const card = page.getByRole("region", { name: "Notes" });
  const add = card.getByLabel("New note");
  await add.fill("Call the bank");
  await add.press("Enter");
  await expect(card.getByRole("checkbox", { name: "Call the bank" })).toBeVisible();
  await expect(add).toHaveValue("");
  // Wait for this save too: otherwise the tick below could be matched with
  // this response, and the reload would come before the tick is saved.
  const posted = (r: { request(): { method(): string }; url(): string }) =>
    r.request().method() === "POST" && r.url().endsWith("/today");
  const added = page.waitForResponse(posted);
  await add.fill("Buy running shoes");
  await add.press("Enter");
  await added;

  // Tick one off; it stays ticked after a reload.
  const shoes = card.getByRole("checkbox", { name: "Buy running shoes" });
  const saved = page.waitForResponse(posted);
  await shoes.click();
  await expect(shoes).toHaveAttribute("aria-checked", "true");
  await saved;
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(card.getByRole("checkbox", { name: "Buy running shoes" })).toHaveAttribute("aria-checked", "true");

  // The Notes page shows open notes by default.
  await card.getByRole("link", { name: /See all/ }).click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  await expect(main.getByRole("checkbox", { name: "Call the bank" })).toBeVisible();
  await expect(main.getByRole("checkbox", { name: "Buy running shoes" })).toBeHidden();

  // New notes are yellow sticky notes.
  await expect(main.locator('[data-color="yellow"]').filter({ hasText: "Call the bank" })).toBeVisible();

  // Pin it, then add details and make it pink.
  await main.getByRole("button", { name: "Pin Call the bank" }).click();
  await expect(main.getByRole("button", { name: "Unpin Call the bank" })).toBeVisible();
  await main.getByRole("button", { name: "Edit Call the bank" }).click();
  await main.getByLabel("Details (optional)").fill("Ask about the annual fee.\nAnd the new card.");
  await main.getByRole("radio", { name: "Pink" }).click();
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByText("Ask about the annual fee.")).toBeVisible();
  await expect(main.locator('[data-color="pink"]').filter({ hasText: "Call the bank" })).toBeVisible();

  // Done notes have their own filter.
  await main.getByRole("link", { name: "Done" }).click();
  await expect(page).toHaveURL(/filter=done/);
  await expect(main.getByRole("checkbox", { name: "Buy running shoes" })).toBeVisible();

  // Delete asks first.
  await open(page, "/notes");
  await main.getByRole("button", { name: "Delete Call the bank" }).click();
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(main.getByText("No notes yet. Write one above.")).toBeVisible();
});

test("to-dos with a due date: what's due comes first on Today, and dates can be set and cleared", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = todayIn(TEST_TIMEZONE);
  // Four newer notes without dates, and three older ones with: late, due today, due later.
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  await db
    .insertInto("notes")
    .values([
      ...["One", "Two", "Three", "Four"].map((title, i) => ({ user_id: user.id, title, updated_at: ago(i) })),
      { user_id: user.id, title: "Renew passport", due_on: addDays(today, -1), updated_at: ago(60) },
      { user_id: user.id, title: "Pay rent", due_on: today, updated_at: ago(61) },
      { user_id: user.id, title: "Plan the trip", due_on: addDays(today, 30), updated_at: ago(62) },
    ])
    .execute();

  // Today: the two that are due lead the card, most overdue first, and are counted.
  await open(page, "/today");
  const card = page.getByRole("region", { name: "Notes" });
  await expect(card.getByRole("heading", { level: 2 })).toContainText("2 due");
  const shown = card.getByRole("article");
  await expect(shown.nth(0)).toContainText("Renew passport");
  await expect(shown.nth(0)).toContainText("Overdue · 1 day");
  await expect(shown.nth(1)).toContainText("Pay rent");
  await expect(shown.nth(1)).toContainText("Due today");
  await expect(card.getByText("Plan the trip")).toBeHidden(); // not due yet, and older than the rest
  if (test.info().project.name === "desktop") {
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Notes/ })).toContainText("(needs attention)");
  }

  // Ticking them off clears the count. A ticked note moves to the end of the
  // card once the server answers, so wait for the count (from the server)
  // before the next click: clicking while the list moves can hit another note.
  for (const [title, left] of [["Renew passport", "1 due"], ["Pay rent", null]] as const) {
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/today"));
    await card.getByRole("checkbox", { name: title }).click();
    await saved;
    // Ticked, or gone: a full card can push a ticked note off the end.
    await expect(card.getByRole("checkbox", { name: title, checked: false })).toHaveCount(0);
    if (left) await expect(card.getByRole("heading", { level: 2 })).toContainText(left);
  }
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(card.getByRole("heading", { level: 2 })).not.toContainText("due");

  // Done notes only say when they were due.
  await open(page, "/notes?filter=done");
  const main = page.getByRole("main");
  await expect(main.getByText(/^Was due /)).toHaveCount(2);

  // Notes page: by due date after pinned ones; add one due tomorrow from the quick-add box.
  await open(page, "/notes");
  await expect(main.getByRole("article").first()).toContainText("Plan the trip");
  await main.getByLabel("New note").fill("Send the invoice");
  await main.getByRole("button", { name: "Set a due date" }).click();
  await main.getByRole("button", { name: "Tomorrow" }).click();
  const due = main.getByLabel("Due", { exact: true });
  await expect(due).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await due.fill(addDays(today, 1)); // the same day, whatever this machine's timezone
  await main.getByLabel("New note").press("Enter");
  const invoice = main.getByRole("article").filter({ hasText: "Send the invoice" });
  await expect(invoice).toContainText("Due tomorrow");
  await expect(main.getByRole("article").first()).toContainText("Send the invoice"); // soonest first

  // Clear the date while editing.
  await main.getByRole("button", { name: "Edit Send the invoice" }).click();
  await expect(due).toHaveValue(addDays(today, 1));
  await main.getByRole("button", { name: "Clear" }).click();
  await main.getByRole("button", { name: "Save" }).click();
  await expect(invoice).toBeVisible();
  await expect(invoice).not.toContainText("Due");
});

test("a repeating to-do comes back with its next due date when ticked off, and unticking takes the copy back", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = todayIn(TEST_TIMEZONE);
  const rows = () =>
    db
      .selectFrom("notes")
      .select(["id", "due_on", "repeat", "repeat_day", "repeated_from", "done_at"])
      .where("user_id", "=", user.id)
      .orderBy("created_at")
      .execute();

  // Add a weekly to-do: choosing a repeat with no date fills in a due date.
  await open(page, "/notes");
  const main = page.getByRole("main");
  await main.getByLabel("New note").fill("Water the plants");
  await main.getByRole("button", { name: "Set a due date" }).click();
  await main.getByLabel("Repeat").selectOption({ label: "Every week" });
  const due = main.getByLabel("Due", { exact: true });
  await expect(due).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await due.fill(today); // the same day, whatever this machine's timezone
  await main.getByLabel("New note").press("Enter");
  const plants = main.getByRole("article").filter({ hasText: "Water the plants" });
  await expect(plants).toContainText("Due today");
  await expect(plants).toContainText("Every week");
  const [first] = await rows();
  // A weekly one keeps its weekday, Monday 1 to Sunday 7, so a snooze moves only that one.
  expect(first).toMatchObject({ due_on: today, repeat: "weekly", repeat_day: new Date(`${today}T00:00:00Z`).getUTCDay() || 7 });

  // Ticked off: done, and a fresh copy is due a week later, carrying the repeat on.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/notes"));
  await main.getByRole("checkbox", { name: "Water the plants" }).click();
  await saved;
  await expect(plants).toHaveCount(1);
  await expect(main.getByRole("checkbox", { name: "Water the plants", checked: false })).toBeVisible();
  await expect(plants).not.toContainText("Due today");
  const [done, copy] = await rows();
  expect(done).toMatchObject({ id: first.id, repeat: null, done_at: expect.any(Date) });
  expect(copy).toMatchObject({ due_on: addDays(today, 7), repeat: "weekly", repeated_from: first.id, done_at: null });

  // The done one only says when it was due, without the repeat (the copy has it).
  await open(page, "/notes?filter=done");
  const doneNote = main.getByRole("article").filter({ hasText: "Water the plants" });
  await expect(doneNote).toContainText("Was due");
  await expect(doneNote).not.toContainText("Every week");

  // Unticked by mistake: the copy goes again, and the repeat comes back.
  const reopened = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/notes"));
  await main.getByRole("checkbox", { name: "Water the plants" }).click();
  await reopened;
  await expect.poll(async () => (await rows()).length).toBe(1);
  expect((await rows())[0]).toMatchObject({ id: first.id, due_on: today, repeat: "weekly", done_at: null });
  await open(page, "/notes");
  await expect(main.getByRole("article").filter({ hasText: "Water the plants" })).toContainText("Due today");

  // A monthly one keeps its day of the month; clearing the due date while editing ends the repeat.
  await main.getByRole("button", { name: "Edit Water the plants" }).click();
  await main.getByLabel("Repeat").selectOption({ label: "Every month" });
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByRole("article").filter({ hasText: "Water the plants" })).toContainText("Every month");
  expect((await rows())[0]).toMatchObject({ repeat: "monthly", repeat_day: Number(today.slice(8)) });
  await main.getByRole("button", { name: "Edit Water the plants" }).click();
  await main.getByRole("button", { name: "Clear" }).click();
  await expect(main.getByLabel("Repeat")).toHaveValue("");
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByRole("article").filter({ hasText: "Water the plants" })).not.toContainText("Every");
  expect((await rows())[0]).toMatchObject({ due_on: null, repeat: null, repeat_day: null });
});

test("only open notes count toward the limit, so done ones (a repeating to-do's history) never block a new one", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // 499 open notes, and 20 done ones that don't count.
  const old = new Date(Date.now() - 60 * 60_000);
  await db
    .insertInto("notes")
    .values([
      ...Array.from({ length: 499 }, (_, i) => ({ user_id: user.id, title: `Open ${i + 1}`, updated_at: old })),
      ...Array.from({ length: 20 }, (_, i) => ({ user_id: user.id, title: `Done ${i + 1}`, done_at: old, updated_at: old })),
    ])
    .execute();

  await open(page, "/today");
  const card = page.getByRole("region", { name: "Notes" });
  const add = card.getByLabel("New note");
  // The 500th open note fits.
  await add.fill("Number 500");
  await add.press("Enter");
  await expect(card.getByRole("checkbox", { name: "Number 500" })).toBeVisible();
  await expect(add).toHaveValue("");

  // The 501st doesn't, and says why.
  await add.fill("One too many");
  await add.press("Enter");
  await expect(card.getByRole("alert")).toHaveText("You can have up to 500 open notes. Tick off or delete some you no longer need.");
  await expect(add).toHaveValue("One too many");

  // Ticking one off makes room.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/today"));
  await card.getByRole("checkbox", { name: "Number 500" }).click();
  await saved;
  await add.press("Enter");
  await expect(card.getByRole("checkbox", { name: "One too many" })).toBeVisible();
  await expect(add).toHaveValue("");
});

test("snooze a due to-do to tomorrow or next week; a repeating one still comes back on its weekday", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = todayIn(TEST_TIMEZONE);
  const yesterday = addDays(today, -1);
  const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  await db
    .insertInto("notes")
    .values([
      // A weekly chore, overdue since yesterday (its weekday).
      { user_id: user.id, title: "Water the plants", due_on: yesterday, repeat: "weekly", repeat_day: weekday(yesterday) },
      { user_id: user.id, title: "Pay rent", due_on: today },
      { user_id: user.id, title: "Plan the trip", due_on: addDays(today, 30) },
    ])
    .execute();
  const dueOf = async (title: string) =>
    (await db.selectFrom("notes").select(["due_on", "repeat_day"]).where("user_id", "=", user.id).where("title", "=", title).where("done_at", "is", null).executeTakeFirstOrThrow());

  // Today: both due ones can be snoozed.
  await open(page, "/today");
  const card = page.getByRole("region", { name: "Notes" });
  await expect(card.getByRole("heading", { level: 2 })).toContainText("2 due");
  await expect(card.getByRole("button", { name: "Snooze Pay rent" })).toBeVisible();

  // Snooze the chore to tomorrow: no longer due, and it keeps its weekday.
  await card.getByRole("button", { name: "Snooze Water the plants" }).click();
  await page.getByRole("menuitem", { name: "Tomorrow" }).click();
  await expect(card.getByRole("heading", { level: 2 })).toContainText("1 due");
  await expect(card.getByRole("article").filter({ hasText: "Water the plants" })).toContainText("Due tomorrow");
  await expect(card.getByRole("button", { name: "Snooze Water the plants" })).toHaveCount(0); // not due any more
  await expect(card.getByRole("button", { name: "Snooze all to tomorrow" })).toHaveCount(0); // one due: its own menu is enough
  expect(await dueOf("Water the plants")).toEqual({ due_on: addDays(today, 1), repeat_day: weekday(yesterday) });

  // On Notes: a to-do that isn't due has no Snooze; snooze rent a week.
  await open(page, "/notes");
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: "Snooze Plan the trip" })).toHaveCount(0);
  await main.getByRole("button", { name: "Snooze Pay rent" }).click();
  await page.getByRole("menuitem", { name: "Next week" }).click();
  await expect(main.getByRole("button", { name: "Snooze Pay rent" })).toHaveCount(0);
  await expect.poll(async () => (await dueOf("Pay rent")).due_on).toBe(addDays(today, 7));

  // Ticking the snoozed chore off: the next one falls on its weekday again (a week after yesterday), not a week after tomorrow.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/notes"));
  await main.getByRole("checkbox", { name: "Water the plants" }).click();
  await saved;
  await expect.poll(async () => (await dueOf("Water the plants")).due_on).toBe(addDays(today, 6));
});

test("Today's due count opens the Due view: only open to-dos due today or overdue, until they're dealt with", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = todayIn(TEST_TIMEZONE);
  await db
    .insertInto("notes")
    .values([
      { user_id: user.id, title: "Renew passport", due_on: addDays(today, -2) },
      { user_id: user.id, title: "Plan the trip", due_on: addDays(today, 7) },
      { user_id: user.id, title: "Gift ideas" },
      { user_id: user.id, title: "Paid the bill", due_on: addDays(today, -1), done_at: new Date() },
    ])
    .execute();

  await open(page, "/today");
  await page.getByRole("region", { name: "Notes" }).getByRole("link", { name: "1 due" }).click();
  await expect(page).toHaveURL(/\/notes\?filter=due$/);

  const main = page.getByRole("main");
  // The Due pill counts them; done ones and ones due later don't count.
  const duePill = main.getByRole("navigation", { name: "Show" }).getByRole("link", { name: /^Due/ });
  await expect(duePill).toHaveAttribute("aria-current", "page");
  await expect(duePill).toHaveText("Due 1");
  await expect(main.getByRole("article")).toHaveCount(1);
  await expect(main.getByRole("article")).toContainText("Renew passport");
  await expect(main.getByRole("article")).toContainText("Overdue · 2 days");
  // One due: its own Snooze menu is enough, so no Snooze all.
  await expect(main.getByRole("button", { name: "Snooze all to tomorrow" })).toHaveCount(0);

  // Snoozed, it isn't due any more, so it leaves the view.
  await main.getByRole("button", { name: "Snooze Renew passport" }).click();
  await page.getByRole("menuitem", { name: "Tomorrow" }).click();
  await expect(main.getByText("Nothing due. You're all caught up.")).toBeVisible();
  await expect(main.getByRole("article")).toHaveCount(0);
  await expect(duePill).toHaveText("Due"); // no number once nothing is due
});

test("Snooze all to tomorrow empties the Due view, and Undo puts each to-do back on its own date", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = todayIn(TEST_TIMEZONE);
  await db
    .insertInto("notes")
    .values([
      { user_id: user.id, title: "Renew passport", due_on: addDays(today, -3) },
      { user_id: user.id, title: "Pay rent", due_on: today },
      { user_id: user.id, title: "Plan the trip", due_on: addDays(today, 7) },
    ])
    .execute();
  const dueDates = async () =>
    Object.fromEntries(
      (await db.selectFrom("notes").select(["title", "due_on"]).where("user_id", "=", user.id).execute()).map((n) => [n.title, n.due_on]),
    );

  await open(page, "/notes?filter=due");
  const main = page.getByRole("main");
  const duePill = main.getByRole("navigation", { name: "Show" }).getByRole("link", { name: /^Due/ });
  await expect(duePill).toHaveText("Due 2");

  await main.getByRole("button", { name: "Snooze all to tomorrow" }).click();
  await expect(main.getByRole("status")).toHaveText("2 to-dos snoozed to tomorrow.");
  await expect(main.getByText("Nothing due. You're all caught up.")).toBeVisible();
  await expect(duePill).toHaveText("Due");
  await expect(main.getByRole("button", { name: "Undo" })).toBeFocused(); // the button clicked has gone
  expect(await dueDates()).toEqual({
    "Renew passport": addDays(today, 1),
    "Pay rent": addDays(today, 1),
    "Plan the trip": addDays(today, 7), // not due, so not moved
  });

  // Undo: each back on its own date, and both back in the view.
  await main.getByRole("button", { name: "Undo" }).click();
  await expect(main.getByRole("status")).toHaveText("Put back on their own dates.");
  await expect(main.getByRole("article")).toHaveCount(2);
  await expect(main.getByRole("article").filter({ hasText: "Renew passport" })).toContainText("Overdue · 3 days");
  await expect(duePill).toHaveText("Due 2");
  await expect(main.getByRole("button", { name: "Snooze all to tomorrow" })).toBeFocused();
  expect(await dueDates()).toEqual({
    "Renew passport": addDays(today, -3),
    "Pay rent": today,
    "Plan the trip": addDays(today, 7),
  });
});

test("Today's Notes card can snooze all due to-dos to tomorrow, and Undo puts each back", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = todayIn(TEST_TIMEZONE);
  await db
    .insertInto("notes")
    .values([
      { user_id: user.id, title: "Renew passport", due_on: addDays(today, -2) },
      { user_id: user.id, title: "Pay rent", due_on: today },
    ])
    .execute();
  const dueDates = async () =>
    Object.fromEntries(
      (await db.selectFrom("notes").select(["title", "due_on"]).where("user_id", "=", user.id).execute()).map((n) => [n.title, n.due_on]),
    );

  await open(page, "/today");
  const card = page.getByRole("region", { name: "Notes" });
  await expect(card.getByRole("heading", { level: 2 })).toContainText("2 due");

  await card.getByRole("button", { name: "Snooze all to tomorrow" }).click();
  await expect(card.getByRole("status")).toHaveText("2 to-dos snoozed to tomorrow.");
  await expect(card.getByRole("heading", { level: 2 })).not.toContainText("due");
  // They stay on the card, due tomorrow.
  await expect(card.getByRole("article").filter({ hasText: "Renew passport" })).toContainText("Due tomorrow");
  await expect(card.getByRole("article").filter({ hasText: "Pay rent" })).toContainText("Due tomorrow");
  expect(await dueDates()).toEqual({ "Renew passport": addDays(today, 1), "Pay rent": addDays(today, 1) });

  await card.getByRole("button", { name: "Undo" }).click();
  await expect(card.getByRole("status")).toHaveText("Put back on their own dates.");
  await expect(card.getByRole("heading", { level: 2 })).toContainText("2 due");
  await expect(card.getByRole("article").filter({ hasText: "Renew passport" })).toContainText("Overdue · 2 days");
  expect(await dueDates()).toEqual({ "Renew passport": addDays(today, -2), "Pay rent": today });
});
