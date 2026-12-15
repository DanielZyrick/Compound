import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { MIN_DB_QUERY, normalizeQuery } from "@/lib/search/results";
import { searchUserData } from "@/lib/search/queries";

/**
 * Search (Ctrl+K): GET /api/search?q=… returns the signed-in user's habits,
 * habit notes, goals, tracks, lessons, notes and contacts that match. Pages and actions are
 * matched in the browser (lib/search/pages.ts), so they aren't here.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in to search." }, { status: 401 });

  const query = normalizeQuery(request.nextUrl.searchParams.get("q") ?? "");
  const results = query.length < MIN_DB_QUERY ? [] : await searchUserData(user, query);
  // Personal data: never kept by a browser or shared cache.
  return Response.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
