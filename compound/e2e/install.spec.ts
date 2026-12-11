import { expect, test } from "@playwright/test";
import { open, signInFreshUser } from "./support";

// Installing Compound ("Add to Home Screen"): the manifest and its icons must be
// reachable before sign-in, and every page must point to them.

test("the app can be installed: a public manifest, its icons, and the links on every page", async ({ page }) => {
  const res = await page.request.get("/manifest.webmanifest");
  expect(res.status()).toBe(200);
  const manifest = await res.json();
  expect(manifest).toMatchObject({ name: "Compound", start_url: "/today", display: "standalone" });

  // Every icon loads as a PNG, and there's one Android can crop to a circle.
  const icons: { src: string; purpose: string }[] = manifest.icons;
  expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  for (const { src } of [...icons, { src: "/apple-icon.png" }]) {
    const icon = await page.request.get(src);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()["content-type"], src).toBe("image/png");
  }

  // The landing page (signed out) points to the manifest and the iPhone icon.
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /\/manifest\.webmanifest/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /\/apple-icon\.png/);
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Compound");
  // The browser bar takes the paper colour in each theme.
  await expect(page.locator('meta[name="theme-color"][media*="light"]')).toHaveAttribute("content", "#fbfaf6");
  await expect(page.locator('meta[name="theme-color"][media*="dark"]')).toHaveAttribute("content", "#141311");
});

test("the home-screen shortcuts open where you type: an expense, a note, and the week", async ({ page, context }) => {
  await signInFreshUser(context);
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  const shortcuts: { name: string; url: string }[] = manifest.shortcuts;
  expect(shortcuts.map((s) => s.name)).toEqual(["Add expense", "New note", "Week in review"]);
  const urlOf = (name: string) => shortcuts.find((s) => s.name === name)!.url;

  await open(page, urlOf("Add expense"));
  await expect(page.getByLabel("Amount").first()).toBeFocused();

  await open(page, urlOf("New note"));
  await expect(page.getByRole("textbox", { name: "New note" })).toBeFocused();

  await open(page, urlOf("Week in review"));
  await expect(page.getByRole("heading", { level: 1, name: "Week in review" })).toBeVisible();
});
