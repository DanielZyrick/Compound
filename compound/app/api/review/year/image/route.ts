import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { getYearReview } from "@/lib/review/queries";
import { sharePeriod, yearShareCard } from "@/lib/review/share";
import { shareImage } from "@/lib/review/share-image";

/**
 * "Share your year": GET /api/review/year/image?year=YYYY draws the signed-in
 * user's Year in review as a PNG (what's on it: lib/review/share.ts).
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.onboarded_at) return Response.json({ error: "Sign in to share your year." }, { status: 401 });

  const year = request.nextUrl.searchParams.get("year");
  if (!year || !/^\d{4}$/.test(year)) return Response.json({ error: "Choose a year (YYYY)." }, { status: 400 });

  // The same review the page shows, kept between the user's first year and this one.
  const { review, firstMonth } = await getYearReview(user, year);
  return shareImage(yearShareCard(review, firstMonth), sharePeriod(String(review.year)).fileName);
}
