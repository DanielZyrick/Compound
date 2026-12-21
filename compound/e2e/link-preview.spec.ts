import { expect, test, type Page } from "@playwright/test";

// The link preview: what LinkedIn, Messenger, Slack, X and email show for a
// pasted Compound link. Their crawlers are signed out, so this test is too:
// the tags must be on the public pages, and the picture must not redirect to /login.

const content = (page: Page, selector: string) => page.locator(`head ${selector}`).getAttribute("content");

for (const path of ["/", "/login"]) {
  test(`${path} has a link preview with its picture`, async ({ page }) => {
    await page.goto(path);
    expect(await content(page, 'meta[property="og:title"]')).toBe("Compound · Small daily steps, compounding growth");
    expect(await content(page, 'meta[property="og:description"]')).toBe(
      "Small daily steps, compounding growth: habits, daily lessons, goals and money in one place.",
    );
    expect(await content(page, 'meta[property="og:site_name"]')).toBe("Compound");
    expect(await content(page, 'meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(await content(page, 'meta[property="og:image:alt"]')).toMatch(/^Compound: small daily steps/);
    expect(await content(page, 'meta[property="og:image:width"]')).toBe("1200");
    expect(await content(page, 'meta[property="og:image:height"]')).toBe("630");

    // A full address (sites won't fetch a relative one), served to someone signed out.
    const src = await content(page, 'meta[property="og:image"]');
    const url = new URL(src!);
    expect(url.pathname).toBe("/opengraph-image");
    const image = await page.request.get(url.pathname + url.search, { maxRedirects: 0 });
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    const png = await image.body();
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
}
