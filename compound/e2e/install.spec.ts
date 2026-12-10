import { expect, test } from "@playwright/test";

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
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#fbfaf6");
});
