import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { getWeekReview } from "@/lib/review/queries";
import { sharePeriod, weekShareCard } from "@/lib/review/share";
import { shareImage } from "@/lib/review/share-image";

/**
 * "Share your week": GET /api/review/week/image?week=YYYY-MM-DD draws the
 * signed-in user's Week in review as a PNG (what's on it: lib/review/share.ts).
 * Any day of the week works, as on the page; the file is named after its Monday.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.onboarded_at) return Response.json({ error: "Sign in to share your week." }, { status: 401 });

  const week = request.nextUrl.searchParams.get("week");
  if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(week) || Number.isNaN(Date.parse(week))) {
    return Response.json({ error: "Choose a week (YYYY-MM-DD)." }, { status: 400 });
  }

  // The same review the page shows, kept between the user's first week and this one.
  const { review, today } = await getWeekReview(user, week, { withUpcoming: false });
  return shareImage(weekShareCard(review, today), sharePeriod(review.monday).fileName);
}
