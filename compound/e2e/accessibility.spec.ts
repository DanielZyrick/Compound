import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectAccessible, open, openSearchWithKeyboard } from "./support";

// Every main page, scanned with axe (WCAG 2.1 A and AA) in a demo account, so
// the pages are full of real-looking data. Serious and critical issues fail.

test("public pages and every main page pass an accessibility scan", async ({ page }) => {
  test.setTimeout(300_000);

  for (const path of ["/", "/privacy", "/login"]) {
    await open(page, path);
    await expectAccessible(page, path);
  }

  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  // The sign-in redirect fetches Today as it navigates, and Next.js shows such a page before its <title>
  // (metadata streams separately; see Accessibility in CLAUDE.md), so wait for the title before scanning.
  await expect(page).toHaveTitle(/^Today/);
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
    "/review/month",
    "/review/year",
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

// What the page scan above can't see: menus and "Are you sure?" questions,
// opened from the keyboard and scanned while open. A question replaces the
// button that asked it, so focus must move to Cancel and come back after.
test("menus and confirmations work from the keyboard and pass the scan", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "/login");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");

  // A habit ticks with Space.
  const habit = page.getByRole("checkbox", { name: /^Read 10 pages/ });
  const ticked = await habit.getAttribute("aria-checked");
  await habit.press("Space");
  await expect(habit).not.toHaveAttribute("aria-checked", ticked!);

  // The account menu opens with Enter and closes with Escape, back on its button.
  const account = page.getByRole("button", { name: /account menu/i }).filter({ visible: true }).first();
  await account.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "account menu, open");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(account).toBeFocused();

  // Search opens with Ctrl+K, is scanned with results showing, and closes with Escape.
  const search = await openSearchWithKeyboard(page);
  await search.getByRole("combobox").fill("read");
  await expect(search.getByRole("option").first()).toBeVisible();
  await expect(search.getByRole("status")).toContainText("result");
  await expectAccessible(page, "search, open");
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();

  // Learn: the ⋯ menu, then its "Archive?" question.
  await open(page, "/tracks");
  const more = page.getByRole("button", { name: /^More for Python for automating everyday tasks/ });
  await more.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "track card menu, open");
  await page.getByRole("menuitem", { name: "Archive" }).press("Enter");
  await expectConfirmFocus(page, "archive question on Learn", more);

  // A track page and a goal page: their archive questions.
  const trackUrl = await page.getByRole("link", { name: /Python for automating everyday tasks/ }).first().getAttribute("href");
  await open(page, trackUrl!);
  const archiveTrack = page.getByRole("button", { name: "Archive track" });
  await archiveTrack.press("Enter");
  await expectConfirmFocus(page, "archive question on a track", archiveTrack);

  await open(page, "/goals");
  await page.getByRole("main").getByRole("link", { name: /^Launch my portfolio website/ }).first().click();
  await expect(page).toHaveURL(/\/goals\/[0-9a-f-]{36}$/);
  const archiveGoal = page.getByRole("button", { name: "Archive goal" });
  await archiveGoal.press("Enter");
  await expectConfirmFocus(page, "archive question on a goal", archiveGoal);

  // Money: add an expense with the keyboard, then open its edit form.
  await open(page, "/money");
  const form = page.locator("#quick-add");
  await form.getByLabel("Amount").fill("150");
  await form.getByRole("button", { name: "Food", exact: true }).press("Enter");
  await form.getByRole("button", { name: "Add expense" }).press("Enter");
  await expect(form.getByRole("status")).toContainText("Saved ₱150.00 · Food");
  // The save refreshes the page, which swaps its <title> for a new one; the "Saved" message can show before that
  // arrives, and a scan in between finds no title. Let the refresh finish first.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Edit Food ₱150.00" }).first().press("Enter");
  await expect(page.getByRole("button", { name: "Save" }).first()).toBeVisible();
  await expectAccessible(page, "transaction edit form, open");

  // Notes: the edit form, and the delete question.
  await open(page, "/notes");
  await page.getByRole("button", { name: "Edit Portfolio ideas" }).press("Enter");
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toBeFocused();
  await expectAccessible(page, "note edit form, open");
  await open(page, "/notes");
  const deleteNote = page.getByRole("button", { name: "Delete Portfolio ideas" });
  await deleteNote.press("Enter");
  await expectConfirmFocus(page, "delete question on a note", deleteNote);

  await page.getByRole("button", { name: "Sign in to start your own" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

/** The question is open with focus on Cancel; it passes the scan; Cancel (Enter) puts focus back on `asker`. */
async function expectConfirmFocus(page: Page, name: string, asker: Locator) {
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await expectAccessible(page, name);
  await page.keyboard.press("Enter");
  await expect(cancel).toBeHidden();
  await expect(asker).toBeFocused();
}
