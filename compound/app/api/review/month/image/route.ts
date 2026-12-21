import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { getMonthReview } from "@/lib/review/queries";
import { monthShareCard, sharePeriod } from "@/lib/review/share";
import { shareImage } from "@/lib/review/share-image";

/**
 * "Share your month": GET /api/review/month/image?month=YYYY-MM draws the
 * signed-in user's Month in review as a PNG (what's on it: lib/review/share.ts).
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.onboarded_at) return Response.json({ error: "Sign in to share your month." }, { status: 401 });

  const month = request.nextUrl.searchParams.get("month");
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return Response.json({ error: "Choose a month (YYYY-MM)." }, { status: 400 });

  // The same review the page shows, kept between the user's first month and this one.
  const { review, today } = await getMonthReview(user, month);
  return shareImage(monthShareCard(review, today), sharePeriod(review.month).fileName);
}
