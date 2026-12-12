import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { csvFileName, exportPeriod, toCsv } from "@/lib/money/csv";
import { exportTransactions } from "@/lib/money/queries";

/**
 * "Download CSV" on Money: GET /api/money/export?month=YYYY-MM (or ?year=YYYY)
 * returns the signed-in user's transactions in that period as a CSV file.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in to download your money." }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const period = exportPeriod(params.get("month"), params.get("year"));
  if (!period) return Response.json({ error: "Choose a month (YYYY-MM) or a year (YYYY)." }, { status: 400 });

  const rows = await exportTransactions(user.id, period.start, period.end);
  return new Response(toCsv(rows, user.currency), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName(period)}"`,
      // Personal data: never kept by a browser or shared cache.
      "Cache-Control": "no-store",
    },
  });
}
