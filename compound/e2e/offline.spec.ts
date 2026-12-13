import { expect, test, type Page } from "@playwright/test";
import { open, signInFreshUser } from "./support";

// Offline Today (public/sw.js): the service worker keeps a copy of the last
// Today it loaded and shows it when there's no connection. Signing out forgets it.

/** Whether the service worker has a copy of Today saved. */
function savedToday(page: Page) {
  return page.evaluate(async () => Boolean(await caches.match("/today")));
}

test("offline: the last Today is still there without a connection, and signing out forgets it", async ({ page, context }) => {
  await signInFreshUser(context, { habits: [{ name: "Offline habit" }] });
  await open(page, "/today");
  // The first load came before the worker; once it's in charge, Today is saved.
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null);
  await open(page, "/today");
  await expect.poll(() => savedToday(page)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /Offline habit/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "You're offline" })).toBeVisible();

  // Any other page says it needs a connection and points to Today.
  await page.goto("/habits");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await page.getByRole("link", { name: "Open Today" }).click();
  await expect(page.getByRole("checkbox", { name: /Offline habit/ })).toBeVisible();

  // Back online, signing out deletes the copy.
  await context.setOffline(false);
  await open(page, "/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(() => savedToday(page)).toBe(false);

  await context.setOffline(true);
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Offline habit/ })).toHaveCount(0);
  await context.setOffline(false);
});
