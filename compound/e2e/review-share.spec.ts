import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { todayIn } from "../lib/dates/calendar";
import { db, open, signInFreshUser, TEST_TIMEZONE } from "./support";

// "Share your year" on Year in review: a PNG of the year's counts, only for the
// signed-in user. On a phone it opens the share sheet, which a test can't drive,
// so the phone run checks the button and the image itself.

test("Year in review shares the year as an image", async ({ page, context, isMobile }) => {
  const user = await signInFreshUser(context, { habits: [{ name: "Read" }] });
  const today = todayIn(TEST_TIMEZONE);
  const year = today.slice(0, 4);

  // Nothing showed up yet: nothing to share.
  await open(page, "/review/year");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Year in review");
  const share = page.getByRole("button", { name: "Share your year" });
  await expect(share).toHaveCount(0);

  const read = await db.selectFrom("habits").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow();
  await db.insertInto("habit_checkins").values({ habit_id: read.id, date: today }).execute();
  await open(page, "/review/year");
  await expect(share).toBeVisible();

  if (!isMobile) {
    const [download] = await Promise.all([page.waitForEvent("download"), share.click()]);
    expect(download.suggestedFilename()).toBe(`compound-${year}.png`);
    const png = await readFile((await download.path())!);
    expectPng(png);
    await expect(share).toBeEnabled();
  }

  const image = await page.request.get(`/api/review/year/image?year=${year}`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
  expect(image.headers()["cache-control"]).toBe("no-store");
  expect(image.headers()["content-disposition"]).toBe(`attachment; filename="compound-${year}.png"`);
  expectPng(await image.body());

  // A bad year is refused; signed out, nothing.
  expect((await page.request.get("/api/review/year/image?year=20x6")).status()).toBe(400);
  expect((await page.request.get("/api/review/year/image")).status()).toBe(400);
  await context.clearCookies();
  expect((await page.request.get(`/api/review/year/image?year=${year}`)).status()).toBe(401);
});

/** A real PNG, 1080 by 1350 (its size is in the IHDR chunk, bytes 16 to 23). */
function expectPng(png: Buffer) {
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1350);
}
