import { expect, test } from "@playwright/test";
import { expectAccessible, open } from "./support";

// Every main page, scanned with axe (WCAG 2.1 A and AA) in a demo account, so
// the pages are full of real-looking data. Serious and critical issues fail.

test("public pages and every main page pass an accessibility scan", async ({ page }) => {
  test.setTimeout(180_000);

  for (const path of ["/", "/privacy", "/login"]) {
    await open(page, path);
    await expectAccessible(page, path);
  }

  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await expectAccessible(page, "/today");

  // The sample track, a finished lesson (code, exercises and feedback) and its mistakes.
  await open(page, "/tracks");
  await expectAccessible(page, "/tracks");
  const trackUrl = await page.getByRole("link", { name: /Python for automating everyday tasks/ }).first().getAttribute("href");
  for (const path of [trackUrl!, `${trackUrl}/day/1`, `${trackUrl}/mistakes`]) {
    await open(page, path);
    await expectAccessible(page, path.replace(/[0-9a-f-]{36}/, "[id]"));
  }

  await open(page, "/goals");
  await expectAccessible(page, "/goals");
  await page.getByRole("main").getByRole("link", { name: /^Launch my portfolio website/ }).first().click();
  await expect(page).toHaveURL(/\/goals\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await expectAccessible(page, "/goals/[id]");

  for (const path of [
    "/habits",
    "/money",
    "/money/year",
    "/money/recurring",
    "/money/categories",
    "/notes",
    "/contacts",
    "/progress",
    "/review",
    "/profile",
    "/schedule",
    "/settings",
  ]) {
    await open(page, path);
    await expectAccessible(page, path);
  }

  await open(page, "/contacts");
  await page.getByRole("main").getByRole("link", { name: /Ana Reyes/ }).first().click();
  await expect(page).toHaveURL(/\/contacts\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await expectAccessible(page, "/contacts/[id]");

  // Leave the demo, which deletes it.
  await page.getByRole("button", { name: "Sign in to start your own" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
