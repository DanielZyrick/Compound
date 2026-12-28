import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { addDays, formatLongDate, todayIn } from "../lib/dates/calendar";
import { alerts, changeUntilEnabled, db, open, signedInUserId, signInFreshUser, TEST_TIMEZONE } from "./support";

/** The test server's CRON_SECRET (playwright.config.ts), a dummy. */
const CRON_SECRET = "e2e-cron-secret";

// Settings → Reminders. The test server runs with PUSH_DEMO_MODE=1, so nothing
// is really sent. A real push subscription needs the browser's push service,
// which a headless browser doesn't have, so the device is saved directly.

test("reminders: pick the hour, see your devices, send a test", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Joined 40 days ago, so on the 1st there's a last month to look back on (see lookBackTitle).
  await db.updateTable("users").set({ created_at: sql`now() - interval '40 days'` }).where("id", "=", user.id).execute();
  // Without permission a headless browser reports notifications as blocked.
  await context.grantPermissions(["notifications"]);
  await open(page, "/settings");

  const section = page.getByRole("region", { name: "Reminders" });
  await expect(section.getByRole("button", { name: "Turn on notifications" })).toBeVisible();
  // No device yet: no test button.
  await expect(section.getByRole("button", { name: "Send a test" })).toHaveCount(0);

  // Pick 7 PM, and it's kept.
  const hour = section.getByLabel("Remind me at");
  const save = section.getByRole("button", { name: "Save" });
  await changeUntilEnabled(async () => void (await hour.selectOption({ label: "7 PM" })), save);
  await save.click();
  await expect(section.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(section.getByLabel("Remind me at")).toHaveValue("19");
  const saved = await db.selectFrom("users").select("reminder_hour").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(saved.reminder_hour).toBe(19);

  // A device this account turned on (as the browser would have saved it).
  await db
    .insertInto("push_subscriptions")
    .values({ user_id: user.id, endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${user.id}`, p256dh: "B".repeat(87), auth: "A".repeat(22) })
    .execute();
  await open(page, "/settings");
  await expect(section.getByText("On for 1 device.")).toBeVisible();
  // This browser isn't that device, so it can still be turned on here.
  await expect(section.getByRole("button", { name: "Turn on notifications" })).toBeVisible();

  // A test is today's reminder, the one the preview shows. Nothing's left (no habits): a fixed test, except on a
  // look-back day, which is sent anyway.
  const lookBack = lookBackTitle(todayIn(TEST_TIMEZONE));
  await section.getByRole("button", { name: "Send a test" }).click();
  await expect(section.getByRole("status")).toHaveText(
    lookBack ? `Sent today's reminder, “${lookBack}”. It should appear in a few seconds.` : "Nothing's left today, so a test was sent. It should appear in a few seconds.",
  );
  await expect(alerts(page)).toHaveCount(0);
  // With a habit left, the test names it, as the real one would.
  await db.insertInto("habits").values({ user_id: user.id, name: "Read 10 pages", schedule: [0, 1, 2, 3, 4, 5, 6] }).execute();
  await section.getByRole("button", { name: "Send a test" }).click();
  await expect(section.getByRole("status")).toContainText(`Sent today's reminder, “${lookBack ?? "1 habit left today"}”`);
  // A test isn't the day's reminder: the real one still comes at the hour.
  const tested = await db.selectFrom("users").select("reminded_on").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(tested.reminded_on).toBeNull();

  // Off, on every device.
  await changeUntilEnabled(async () => void (await section.getByLabel("Remind me at").selectOption({ label: "Off, on every device" })), save);
  await save.click();
  // The test's notice is still showing too.
  await expect(section.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  const off = await db.selectFrom("users").select("reminder_hour").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(off.reminder_hour).toBeNull();
});

/**
 * The look back that replaces the day's reminder (lib/reminders/send.ts), for someone with a last year and month:
 * January 1 last year, the 1st last month, Sundays the week so far. Null on other days.
 */
function lookBackTitle(today: string): string | null {
  if (today.endsWith("-01-01")) return `${Number(today.slice(0, 4)) - 1}, looking back`;
  if (today.endsWith("-01")) {
    const lastMonth = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1);
    return `${lastMonth.toLocaleString("en-US", { month: "long", timeZone: "UTC" })}, looking back`;
  }
  return new Date(`${today}T00:00:00Z`).getUTCDay() === 0 ? "Your week so far" : null;
}

test("Settings previews today's reminder, as the hourly check would send it", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read 10 pages" }, { name: "Walk" }] });
  const today = todayIn(TEST_TIMEZONE);
  // Joined 40 days ago (so there's a last month to look back on), reminders at 7 PM, Walk done today.
  await db.updateTable("users").set({ reminder_hour: 19, created_at: sql`now() - interval '40 days'` }).where("id", "=", user.id).execute();
  const walk = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).where("name", "=", "Walk").executeTakeFirstOrThrow();
  await db.insertInto("habit_checkins").values({ habit_id: walk.id, date: today }).execute();

  await open(page, "/settings");
  const preview = page.getByRole("region", { name: "Reminders" }).getByRole("group", { name: "Today's reminder" });
  const lookBack = lookBackTitle(today);
  await expect(preview).toContainText("Compound · 7 PM");
  await expect(preview).toContainText(lookBack ?? "1 habit left today");
  await expect(preview).toContainText(lookBack ? "Still today: 1 habit left." : "Read 10 pages");
  // One habit left that can be ticked by hand: the notification's Mark done button, shown as a label.
  await expect(preview).toContainText("Mark Read 10 pages done");
  // Reminders are on, but the hourly check hasn't sent one yet.
  await expect(page.getByRole("region", { name: "Reminders" })).toContainText("No reminder sent yet.");

  // All done: on an ordinary day there's nothing to send; a look back is sent anyway, with nothing still to do.
  const read = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).where("name", "=", "Read 10 pages").executeTakeFirstOrThrow();
  await db.insertInto("habit_checkins").values({ habit_id: read.id, date: today }).execute();
  await open(page, "/settings");
  if (lookBack) {
    await expect(preview).toContainText(lookBack);
    await expect(preview).not.toContainText("Still today");
  } else {
    await expect(preview).toHaveText(/Everything's done for today, so no reminder would be sent\./);
  }
  await expect(preview).not.toContainText("Mark Read 10 pages done");
});

test("a demo account sees what today's reminder would say, but can't turn notifications on", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 30_000 });
  // The demo is made in the browser's timezone: its today decides what's left.
  const id = await signedInUserId(context);
  const { timezone } = await db.selectFrom("users").select("timezone").where("id", "=", id!).executeTakeFirstOrThrow();
  const today = todayIn(timezone);

  await open(page, "/settings");
  const section = page.getByRole("region", { name: "Reminders" });
  await expect(section).toContainText("Notifications can't be turned on in the demo");
  await expect(section.getByRole("button", { name: "Turn on notifications" })).toHaveCount(0);
  await expect(section.getByLabel("Remind me at")).toHaveCount(0);
  // The demo's habits aren't done today, and a to-do is due: a look back says so in a line, other days name them.
  const preview = section.getByRole("group", { name: "Today's reminder" });
  const lookBack = lookBackTitle(today);
  if (lookBack) {
    await expect(preview).toContainText(lookBack);
    await expect(preview).toContainText("Still today:");
  } else {
    await expect(preview).toContainText("Read 10 pages");
    await expect(preview).toContainText("To-do: Renew gym membership");
  }

  // Leaving deletes the demo account at once.
  await page.getByRole("button", { name: "Sign in to start your own" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("when to-dos are all that's left, the reminder opens the Due view", async ({ page, context }) => {
  // No habits and no follow-ups; joined today, so there's no last month or year to look back on.
  const user = await signInFreshUser(context);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TEST_TIMEZONE, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  await db.updateTable("users").set({ reminder_hour: hour, reminded_on: null }).where("id", "=", user.id).execute();
  await db
    .insertInto("push_subscriptions")
    .values({ user_id: user.id, endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${user.id}`, p256dh: "B".repeat(87), auth: "A".repeat(22) })
    .execute();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TEST_TIMEZONE }).format(new Date()); // YYYY-MM-DD
  await db.insertInto("notes").values({ user_id: user.id, title: "Pay rent", due_on: today }).execute();

  const response = await page.request.post(`/api/reminders/send?user=${user.id}`, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(response.status()).toBe(200);
  // Sundays look back on the week instead (still naming the to-do). Either way it has a Snooze to tomorrow button.
  const sunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const snooze = { date: today };
  expect((await response.json()).messages).toEqual([
    sunday
      ? { userId: user.id, title: "Your week so far", body: expect.stringMatching(/ Still today: 1 to-do due\.$/), url: "/review", snooze }
      : { userId: user.id, title: "1 to-do due today", body: "To-do: Pay rent", url: "/notes?filter=due", snooze },
  ]);

  // Settings shows the button as a label in its preview.
  await open(page, "/settings");
  await expect(page.getByRole("region", { name: "Reminders" }).getByRole("group", { name: "Today's reminder" })).toContainText(
    "Snooze to tomorrow",
  );
});

test("the hourly check reminds you when your hour comes, once a day, and only when asked with the secret", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read 10 pages" }, { name: "Walk" }] });
  // Remind at the hour it is now where the test user lives, with a device turned on.
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TEST_TIMEZONE, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  // Joined 40 days ago, so on the 1st there's a last month to look back on.
  await db
    .updateTable("users")
    .set({ reminder_hour: hour, reminded_on: null, created_at: sql`now() - interval '40 days'` })
    .where("id", "=", user.id)
    .execute();
  await db
    .insertInto("push_subscriptions")
    .values({ user_id: user.id, endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${user.id}`, p256dh: "B".repeat(87), auth: "A".repeat(22) })
    .execute();
  // One habit is already done today.
  const walk = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).where("name", "=", "Walk").executeTakeFirstOrThrow();
  const read = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).where("name", "=", "Read 10 pages").executeTakeFirstOrThrow();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TEST_TIMEZONE }).format(new Date()); // YYYY-MM-DD
  await db.insertInto("habit_checkins").values({ habit_id: walk.id, date: today }).execute();
  // One habit left that can be ticked by hand: the notification offers "Mark done", then says what's still left.
  const markDone = {
    habitId: read.id,
    name: "Read 10 pages",
    date: today,
    then: { title: "1 follow-up and 1 to-do due today", body: "Follow up with Ana Cruz · To-do: Pay rent", url: "/today" },
  };
  // A follow-up due today and a to-do due today; a to-do for tomorrow isn't mentioned.
  await db.insertInto("contacts").values({ user_id: user.id, name: "Ana Cruz", follow_up_on: today }).execute();
  await db
    .insertInto("notes")
    .values([
      { user_id: user.id, title: "Pay rent", due_on: today },
      { user_id: user.id, title: "Plan the trip", due_on: "2999-01-01" },
    ])
    .execute();

  const url = `/api/reminders/send?user=${user.id}`;
  // Without the secret, or with a wrong one, nothing runs.
  expect((await page.request.post(url)).status()).toBe(401);
  expect((await page.request.post(url, { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);

  const check = async () => {
    const response = await page.request.post(url, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(response.status()).toBe(200);
    return response.json();
  };
  const first = await check();
  expect(first).toMatchObject({ due: 1, sent: 1 });
  // January 1 looks back on last year, the 1st on last month, Sundays on the week so far (all with what's still
  // left); other days the usual reminder.
  const sunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const lastMonth = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1);
  const still = / Still today: 1 habit left, 1 follow-up and 1 to-do due\.$/;
  const lastYear = Number(today.slice(0, 4)) - 1;
  expect(first.messages).toEqual([
    today.endsWith("-01-01")
      ? {
          userId: user.id,
          title: `${lastYear}, looking back`,
          body: expect.stringMatching(still),
          url: `/review/year?year=${lastYear}`,
          markDone,
        }
      : today.endsWith("-01")
      ? {
          userId: user.id,
          title: `${lastMonth.toLocaleString("en-US", { month: "long", timeZone: "UTC" })}, looking back`,
          body: expect.stringMatching(still),
          url: `/review/month?month=${lastMonth.toISOString().slice(0, 7)}`,
          markDone,
        }
      : sunday
      ? {
          userId: user.id,
          title: "Your week so far",
          body: expect.stringMatching(still),
          url: "/review",
          markDone,
        }
      : {
          userId: user.id,
          title: "1 habit left, 1 follow-up and 1 to-do due today",
          body: "Read 10 pages · Follow up with Ana Cruz · To-do: Pay rent",
          url: "/today",
          markDone,
        },
  ]);

  // The next check the same day sends nothing.
  const second = await check();
  expect(second).toMatchObject({ due: 0, sent: 0, messages: [] });
  const after = await db.selectFrom("users").select("reminded_on").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(after.reminded_on).toBe(today);

  // Settings says when the last one went out.
  await open(page, "/settings");
  await expect(page.getByRole("region", { name: "Reminders" })).toContainText("Last reminder: today.");
});

test("the hourly check is noted, and the health check says it's coming, only with the secret", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const health = "/api/reminders/health";
  // Without the secret, or with a wrong one, it says nothing.
  expect((await page.request.get(health)).status()).toBe(401);
  expect((await page.request.get(health, { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);

  // An hourly check (as cron-job.org sends it) is noted with its time. Other tests send checks too, so the time is only
  // checked to be recent, and "late" (503) is left to the unit tests (lib/reminders/health.test.ts).
  const before = Date.now();
  const sent = await page.request.post(`/api/reminders/send?user=${user.id}`, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(sent.status()).toBe(200);
  const row = await db.selectFrom("scheduler_checks").select("checked_at").where("job", "=", "reminders").executeTakeFirstOrThrow();
  expect(row.checked_at.getTime()).toBeGreaterThanOrEqual(before - 1000);

  const fresh = await page.request.get(health, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(fresh.status()).toBe(200);
  expect(await fresh.json()).toEqual({ ok: true });
});

test("a reminder's Snooze to tomorrow button moves the due to-dos, and Undo puts each back on its own date", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TEST_TIMEZONE }).format(new Date()); // YYYY-MM-DD
  const tomorrow = addDays(today, 1);
  await db
    .insertInto("notes")
    .values([
      { user_id: user.id, title: "Renew passport", due_on: addDays(today, -3) },
      { user_id: user.id, title: "Pay rent", due_on: today },
      // Not due yet, already done, or no date: never moved.
      { user_id: user.id, title: "Plan the trip", due_on: addDays(today, 7) },
      { user_id: user.id, title: "Paid the bill", due_on: today, done_at: new Date() },
      { user_id: user.id, title: "Gift ideas" },
    ])
    .execute();
  const dueOf = async () =>
    Object.fromEntries(
      (await db.selectFrom("notes").select(["title", "due_on"]).where("user_id", "=", user.id).execute()).map((n) => [n.title, n.due_on]),
    );
  const before = await dueOf();

  // What the service worker sends (public/sw.js): JSON, with the session cookie.
  const snooze = (body: unknown, headers: Record<string, string> = {}) =>
    page.request.post("/api/reminders/snooze", { data: body, headers: { "content-type": "application/json", ...headers } });

  const first = await snooze({ date: today });
  expect(first.status()).toBe(200);
  const answer = await first.json();
  expect(answer.message).toEqual({ title: "2 to-dos snoozed to tomorrow", body: "Nothing else left today." });
  expect(answer.snoozed).toHaveLength(2);
  expect(await dueOf()).toEqual({ ...before, "Renew passport": tomorrow, "Pay rent": tomorrow });

  // A second tap has nothing left to move.
  const again = await snooze({ date: today });
  expect((await again.json()).message.title).toBe("Nothing left to snooze");

  // Undo puts each back on the date it had; one moved again since is left alone.
  const rent = answer.snoozed.find((n: { dueOn: string }) => n.dueOn === today);
  await db.updateTable("notes").set({ due_on: addDays(today, 5) }).where("id", "=", rent.id).execute();
  const undo = await snooze({ date: today, undo: answer.snoozed });
  expect(await undo.json()).toMatchObject({ ok: true, restored: 1 });
  expect(await dueOf()).toEqual({ ...before, "Pay rent": addDays(today, 5) });

  // Refused: another day, nonsense, an Undo to a later date (a snooze never moved one), another site, a form post,
  // and no session.
  expect((await snooze({ date: "2020-01-01" })).status()).toBe(409);
  expect((await snooze({ date: today, undo: [{ id: "not-a-note", dueOn: today }] })).status()).toBe(400);
  await db.updateTable("notes").set({ due_on: tomorrow }).where("id", "=", rent.id).execute();
  expect(await (await snooze({ date: today, undo: [{ id: rent.id, dueOn: addDays(today, 30) }] })).json()).toMatchObject({ restored: 0 });
  expect((await snooze({ date: today }, { origin: "https://evil.example" })).status()).toBe(403);
  expect((await page.request.post("/api/reminders/snooze", { form: { date: today } })).status()).toBe(415);
  await context.clearCookies();
  expect((await snooze({ date: today })).status()).toBe(401);
  expect(await dueOf()).toEqual({ ...before, "Pay rent": tomorrow });
});

test("a reminder's Mark done button ticks the habit for that day, Undo unticks it, and nothing else", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Stretch" }, { name: "Learn: Python" }] });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TEST_TIMEZONE }).format(new Date()); // YYYY-MM-DD
  const habits = await db.selectFrom("habits").select(["id", "name"]).where("user_id", "=", user.id).execute();
  const stretch = habits.find((h) => h.name === "Stretch")!.id;
  const trackHabit = habits.find((h) => h.name === "Learn: Python")!.id;
  await db
    .insertInto("tracks")
    .values({ user_id: user.id, title: "Python", topic: "Python", type: "skill", level: "beginner", total_days: 7, start_date: today, habit_id: trackHabit, plan_source: "demo" })
    .execute();

  // What the service worker sends (public/sw.js): JSON, with the session cookie.
  const done = (body: unknown, headers: Record<string, string> = {}) =>
    page.request.post("/api/reminders/done", { data: body, headers: { "content-type": "application/json", ...headers } });
  const checkins = () => db.selectFrom("habit_checkins").select(["habit_id", "date"]).where("habit_id", "=", stretch).execute();
  // The track's habit, ticked by its lesson: Undo must never take that away.
  await db.insertInto("habit_checkins").values({ habit_id: trackHabit, date: today }).execute();
  const trackCheckins = () => db.selectFrom("habit_checkins").select("date").where("habit_id", "=", trackHabit).execute();

  expect((await done({ habitId: stretch, date: today })).status()).toBe(200);
  expect(await checkins()).toEqual([{ habit_id: stretch, date: today }]);
  // A second tap (or the app and the notification both) changes nothing.
  expect((await done({ habitId: stretch, date: today })).status()).toBe(200);
  expect(await checkins()).toHaveLength(1);

  // Undo, on the notification that follows, unticks it; a second Undo changes nothing.
  expect((await done({ habitId: stretch, date: today, done: false })).status()).toBe(200);
  expect(await checkins()).toEqual([]);
  expect((await done({ habitId: stretch, date: today, done: false })).status()).toBe(200);
  expect(await checkins()).toEqual([]);
  // Ticked again, for the refusals below.
  expect((await done({ habitId: stretch, date: today, done: true })).status()).toBe(200);
  expect(await checkins()).toHaveLength(1);

  // Undo is refused the same way: another day, a track's habit, not true or false, another site.
  expect((await done({ habitId: stretch, date: "2020-01-01", done: false })).status()).toBe(409);
  expect((await done({ habitId: trackHabit, date: today, done: false })).status()).toBe(404);
  expect((await done({ habitId: stretch, date: today, done: "no" })).status()).toBe(400);
  expect((await done({ habitId: stretch, date: today, done: false }, { origin: "https://evil.example" })).status()).toBe(403);
  expect(await checkins()).toHaveLength(1);
  expect(await trackCheckins()).toEqual([{ date: today }]);

  // Refused: a reminder from another day, a track's habit (only its lesson ticks it), nonsense,
  // another site, a form post instead of JSON, and no session.
  expect((await done({ habitId: stretch, date: "2020-01-01" })).status()).toBe(409);
  expect((await done({ habitId: trackHabit, date: today })).status()).toBe(404);
  expect((await done({ habitId: "not-a-habit", date: today })).status()).toBe(400);
  expect((await done({ habitId: stretch, date: today }, { origin: "https://evil.example" })).status()).toBe(403);
  expect((await page.request.post("/api/reminders/done", { form: { habitId: stretch, date: today } })).status()).toBe(415);
  await context.clearCookies();
  expect((await done({ habitId: stretch, date: today })).status()).toBe(401);
  expect((await done({ habitId: stretch, date: today, done: false })).status()).toBe(401);
  expect(await checkins()).toHaveLength(1);
});

test("pause reminders until a day: the hourly check skips them, and Resume now brings them back", async ({ page, context }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read 10 pages" }] });
  // Remind at the hour it is now where the test user lives, with a device turned on.
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TEST_TIMEZONE, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  await db.updateTable("users").set({ reminder_hour: hour, reminded_on: null }).where("id", "=", user.id).execute();
  await db
    .insertInto("push_subscriptions")
    .values({ user_id: user.id, endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${user.id}`, p256dh: "B".repeat(87), auth: "A".repeat(22) })
    .execute();
  const today = todayIn(TEST_TIMEZONE);
  const tomorrow = addDays(today, 1);
  await open(page, "/settings");
  const section = page.getByRole("region", { name: "Reminders" });

  // The box suggests a week from today, and Cancel closes it with nothing saved.
  await section.getByRole("button", { name: "Pause reminders" }).click();
  const resumeOn = section.getByLabel("Start again on");
  await expect(resumeOn).toBeFocused();
  await expect(resumeOn).toHaveValue(addDays(today, 7));
  await expect(resumeOn).toHaveAttribute("min", tomorrow);
  await expect(resumeOn).toHaveAttribute("max", addDays(today, 90));
  await section.getByRole("button", { name: "Cancel" }).click();
  await expect(section.getByRole("button", { name: "Pause reminders" })).toBeFocused();

  // Pause until tomorrow.
  await section.getByRole("button", { name: "Pause reminders" }).click();
  await resumeOn.fill(tomorrow);
  await section.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(section.getByText(`Paused. Reminders start again on ${formatLongDate(tomorrow)}.`)).toBeVisible();
  await expect(section.getByRole("button", { name: "Resume now" })).toBeFocused();
  await expect(alerts(page)).toHaveCount(0);
  // The preview still shows today's reminder, but says it won't go out.
  await expect(page.getByRole("group", { name: "Today's reminder" })).toContainText("Reminders are paused, so this won't be sent today.");
  const paused = await db.selectFrom("users").select("reminders_resume_on").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(paused.reminders_resume_on).toBe(tomorrow);
  // It's kept on a reload.
  await page.reload();
  await expect(section.getByText(`Paused. Reminders start again on ${formatLongDate(tomorrow)}.`)).toBeVisible();

  // The hourly check at the user's hour sends nothing, and doesn't use up the day.
  const url = `/api/reminders/send?user=${user.id}`;
  const check = async () => {
    const response = await page.request.post(url, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(response.status()).toBe(200);
    return response.json();
  };
  expect(await check()).toMatchObject({ checked: 1, due: 0, sent: 0, messages: [] });

  // Resume now: back on, and the day's reminder goes out at the next check.
  await section.getByRole("button", { name: "Resume now" }).click();
  await expect(section.getByRole("status")).toHaveText("Reminders are back on.");
  await expect(section.getByRole("button", { name: "Pause reminders" })).toBeFocused();
  await expect(page.getByRole("group", { name: "Today's reminder" })).not.toContainText("paused");
  const resumed = await db.selectFrom("users").select("reminders_resume_on").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(resumed.reminders_resume_on).toBeNull();
  expect(await check()).toMatchObject({ checked: 1, due: 1, sent: 1 });
});
