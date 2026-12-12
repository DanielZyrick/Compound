import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { decode, encode } from "next-auth/jwt";
import { createDb } from "../lib/db/create-db";
import { addDays, todayIn } from "../lib/dates/calendar";
import type { Weekday } from "../lib/db/types";
import { plannedDueDates } from "../lib/goals/schedule";

// Shared helpers for the end-to-end tests. Tests run side by side, one per
// worker, and each worker has its own dedicated test user, which is deleted
// and recreated as needed, so tests never see each other's data or anyone else's.

try {
  process.loadEnvFile(".env.local");
} catch {
  // CI: the environment is provided directly.
}

/**
 * This worker's test user. Playwright numbers the workers running at once
 * 0 … workers-1 (TEST_PARALLEL_INDEX), so two tests running side by side
 * never share a user. Outside a worker (the global teardown) it's worker 0's.
 */
export const TEST_EMAIL = `e2e-test-${process.env.TEST_PARALLEL_INDEX ?? 0}@compound.local`;
export const TEST_TIMEZONE = "Asia/Manila";

/**
 * The dev database, or an error. The tests create and delete rows, so they
 * refuse to run unless DATABASE_URL points at the host named in E2E_DB_HOST.
 */
function devDb() {
  const url = process.env.DATABASE_URL;
  const allowed = process.env.E2E_DB_HOST;
  if (!url || !allowed) throw new Error("Set DATABASE_URL and E2E_DB_HOST (the dev branch host) in .env.local.");
  const host = new URL(url).hostname;
  if (host !== allowed) {
    throw new Error(`Refusing to run end-to-end tests against ${host}: it isn't E2E_DB_HOST (${allowed}).`);
  }
  return createDb(url);
}

export const db = devDb();

/**
 * Opens a page and waits until it's interactive. Buttons are in the HTML
 * before React has hydrated them, and a click that early does nothing.
 */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/**
 * Changes a field until React has seen the change, shown by the form's save
 * button turning on. On a busy machine `open` can return before a form has
 * hydrated: a field changed that early shows the new text, but React starts
 * from its own value, so a button that waits for a change stays off.
 */
export async function changeUntilEnabled(change: () => Promise<void>, button: Locator) {
  await expect(async () => {
    await change();
    await expect(button).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Opens Search with Ctrl+K and returns the dialog. The shortcut listener is
 * attached when React hydrates, which `open` doesn't wait for, so a press that
 * early does nothing: press again until the dialog shows. Ctrl+K also closes
 * it, so never press while it's open.
 */
export async function openSearchWithKeyboard(page: Page) {
  const box = page.getByRole("dialog", { name: "Search" });
  await expect(async () => {
    if (!(await box.isVisible())) await page.keyboard.press("Control+k");
    await expect(box).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return box;
}

/**
 * The app's own alert messages. Next.js also adds an empty, hidden
 * role="alert" element that announces route changes to screen readers.
 */
export function alerts(page: Page) {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}

/** Deletes this worker's test user and everything they own (every table cascades from users). */
export async function deleteTestUser() {
  await db.deleteFrom("users").where("email", "=", TEST_EMAIL).execute();
}

/** After the whole run: every worker's test user (and the single one from before workers had their own). */
export async function deleteAllTestUsers() {
  await db
    .deleteFrom("users")
    .where((eb) => eb.or([eb("email", "like", "e2e-test-%@compound.local"), eb("email", "=", "e2e-test@compound.local")]))
    .execute();
}

/** The id of the user this browser is signed in as, read from the Auth.js session cookie. */
export async function signedInUserId(context: BrowserContext): Promise<string | null> {
  const salt = "authjs.session-token";
  const cookie = (await context.cookies()).find((c) => c.name === salt);
  if (!cookie) return null;
  const token = await decode({ token: cookie.value, secret: process.env.AUTH_SECRET!, salt });
  return typeof token?.userId === "string" ? token.userId : null;
}

type UserSetup = {
  onboarded?: boolean;
  habits?: { name: string; schedule?: Weekday[] }[];
};

/**
 * Starts a test from a clean slate: recreates the test user (onboarded or
 * not, with optional habits) and signs the browser in as them.
 */
export async function signInFreshUser(context: BrowserContext, { onboarded = true, habits = [] }: UserSetup = {}) {
  await deleteTestUser();
  const user = await db
    .insertInto("users")
    .values({
      email: TEST_EMAIL,
      name: "E2E Tester",
      timezone: TEST_TIMEZONE,
      onboarded_at: onboarded ? new Date() : null,
    })
    .returning(["id", "email", "name"])
    .executeTakeFirstOrThrow();

  if (onboarded) {
    await db
      .insertInto("focus_areas")
      .values({ user_id: user.id, goal: "career", description: "Become a better software developer this year." })
      .execute();
  }
  if (habits.length > 0) {
    await db
      .insertInto("habits")
      .values(habits.map((h) => ({ user_id: user.id, name: h.name, schedule: h.schedule ?? [0, 1, 2, 3, 4, 5, 6] })))
      .execute();
  }

  // The same encrypted session cookie Auth.js sets after a GitHub sign-in.
  const salt = "authjs.session-token";
  const value = await encode({
    token: { name: user.name, email: user.email, userId: user.id },
    secret: process.env.AUTH_SECRET!,
    salt,
  });
  const baseURL = `http://localhost:3100`;
  await context.addCookies([{ name: salt, value, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
  return user;
}

/**
 * Inserts a goal for the test user without the AI, e.g. one that started
 * weeks ago so it's already at risk. Offsets are days from the user's today.
 */
export async function seedGoal(
  userId: string,
  {
    title,
    startOffset,
    deadlineOffset,
    bufferDays,
    milestones,
  }: { title: string; startOffset: number; deadlineOffset: number; bufferDays: number; milestones: { title: string; steps: string[] }[] },
) {
  const today = todayIn(TEST_TIMEZONE);
  const start = addDays(today, startOffset);
  const deadline = addDays(today, deadlineOffset);
  const dues = plannedDueDates(start, addDays(deadline, -bufferDays), milestones.map(() => 1));

  const goal = await db
    .insertInto("goals")
    .values({ user_id: userId, title, why: "A test goal.", start_date: start, deadline, buffer_days: bufferDays, plan_source: "demo", guide: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (const [i, m] of milestones.entries()) {
    const row = await db
      .insertInto("goal_milestones")
      .values({ goal_id: goal.id, position: i + 1, title: m.title, weight: 1, planned_due: dues[i] })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("goal_steps")
      .values(m.steps.map((s, j) => ({ milestone_id: row.id, position: j + 1, title: s })))
      .execute();
  }
  return { id: goal.id, today };
}

/** WCAG 2.1 A and AA: labels, contrast, headings, names, ARIA. */
const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Scans what's on screen with axe. Serious and critical issues fail the test
 * (softly, so one run lists every page); minor and moderate ones are printed.
 * Only what's visible is checked: closed menus and dialogs aren't. Each page is scanned
 * in the light theme and again in the dark one (the device setting, emulated), then
 * left light.
 */
export async function expectAccessible(page: Page, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await scan(page, colorScheme === "dark" ? `${name} (dark)` : name);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

async function scan(page: Page, name: string) {
  // Scan a still page: text in a menu that's fading in or out is briefly faint and
  // fails contrast. Endless animations (loading pulses) are left out, or this would wait forever.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(A11Y_TAGS).analyze();
  const describe = (v: (typeof violations)[number]) =>
    `${v.id} (${v.impact}): ${v.help}: ${v.nodes
      .slice(0, 3)
      .map((n) => `${n.target.join(" ")} ${n.html.slice(0, 120)}`)
      .join(" | ")}`;
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of violations.filter((v) => !serious.includes(v))) console.warn(`[a11y] ${name}: ${describe(v)}`);
  expect.soft(serious.map(describe), `accessibility issues on ${name}`).toEqual([]);
}
