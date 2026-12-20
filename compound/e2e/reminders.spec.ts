import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { alerts, changeUntilEnabled, db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

/** The test server's CRON_SECRET (playwright.config.ts), a dummy. */
const CRON_SECRET = "e2e-cron-secret";

// Settings → Reminders. The test server runs with PUSH_DEMO_MODE=1, so nothing
// is really sent. A real push subscription needs the browser's push service,
// which a headless browser doesn't have, so the device is saved directly.

test("reminders: pick the hour, see your devices, send a test", async ({ page, context }) => {
  const user = await signInFreshUser(context);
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

  await section.getByRole("button", { name: "Send a test" }).click();
  await expect(section.getByRole("status")).toContainText("Test sent");
  await expect(alerts(page)).toHaveCount(0);

  // Off, on every device.
  await changeUntilEnabled(async () => void (await section.getByLabel("Remind me at").selectOption({ label: "Off, on every device" })), save);
  await save.click();
  // "Test sent" is still showing too.
  await expect(section.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  const off = await db.selectFrom("users").select("reminder_hour").where("id", "=", user.id).executeTakeFirstOrThrow();
  expect(off.reminder_hour).toBeNull();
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
    then: { title: "1 follow-up and 1 to-do due today", body: "Follow up with Ana Cruz · To-do: Pay rent" },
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
