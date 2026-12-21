import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { getYearReview } from "@/lib/review/queries";
import { SHARE_IMAGE, shareCard, shareFileName, type ShareCard, type ShareMonth } from "@/lib/review/share";

/**
 * "Share your year": GET /api/review/year/image?year=YYYY draws the signed-in
 * user's Year in review as a PNG (lib/review/share.ts decides what's on it).
 * Nothing is stored. The fonts are TTF copies of the site's own (assets/fonts,
 * SIL Open Font License), because the image renderer can't read WOFF2.
 */

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const [frauncesRegular, frauncesSemiBold, sansRegular, sansSemiBold] = await Promise.all([
  font("Fraunces-Regular.ttf"),
  font("Fraunces-SemiBold.ttf"),
  font("InstrumentSans-Regular.ttf"),
  font("InstrumentSans-SemiBold.ttf"),
]);

// The light theme's colours (app/globals.css): the image can't read CSS variables.
const INK = {
  paper: "#fbfaf6",
  ink: "#1b1a17",
  muted: "#68645a",
  green: "#1d5c41",
  leaf: "#2b7449",
  track: "#f1eee6",
  border: "#e6e1d6",
  gridLine: "rgba(27, 26, 23, 0.05)",
};

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.onboarded_at) return Response.json({ error: "Sign in to share your year." }, { status: 401 });

  const year = request.nextUrl.searchParams.get("year");
  if (!year || !/^\d{4}$/.test(year)) return Response.json({ error: "Choose a year (YYYY)." }, { status: 400 });

  // The same review the page shows, kept between the user's first year and this one.
  const { review, firstMonth } = await getYearReview(user, year);
  const card = shareCard(review, firstMonth);

  return new ImageResponse(<Card card={card} />, {
    ...SHARE_IMAGE,
    fonts: [
      { name: "Fraunces", data: frauncesRegular, weight: 400, style: "normal" },
      { name: "Fraunces", data: frauncesSemiBold, weight: 600, style: "normal" },
      { name: "Instrument Sans", data: sansRegular, weight: 400, style: "normal" },
      { name: "Instrument Sans", data: sansSemiBold, weight: 600, style: "normal" },
    ],
    headers: {
      "Content-Disposition": `attachment; filename="${shareFileName(card.year)}"`,
      // Personal data: never kept by a browser or shared cache.
      "Cache-Control": "no-store",
    },
  });
}

/** The image: only flexbox and a subset of CSS work here (Satori). */
function Card({ card }: { card: ShareCard }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 88,
        backgroundColor: INK.paper,
        backgroundImage: `linear-gradient(to right, ${INK.gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${INK.gridLine} 1px, transparent 1px)`,
        backgroundSize: "36px 36px",
        color: INK.ink,
        fontFamily: "Instrument Sans",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg viewBox="0 0 24 24" width="48" height="48">
            <circle cx="4.5" cy="19" r="2.5" fill={INK.ink} />
            <circle cx="10.5" cy="13.5" r="3.5" fill={INK.ink} />
            <circle cx="18" cy="6.5" r="5" fill={INK.green} />
          </svg>
          <span style={{ fontFamily: "Fraunces", fontWeight: 600, fontSize: 44 }}>Compound</span>
        </div>
        <span style={{ marginTop: 56, fontFamily: "Fraunces", fontWeight: 600, fontSize: 180, lineHeight: 1, color: INK.green }}>
          {card.year}
        </span>
        <span style={{ marginTop: 40, fontFamily: "Fraunces", fontSize: 50, lineHeight: 1.3 }}>{card.sentence}</span>
      </div>

      {card.stats.length > 0 && (
        <div style={{ display: "flex", gap: 56 }}>
          {card.stats.map((s) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 600, fontSize: 64, lineHeight: 1.1 }}>{s.value}</span>
              <span style={{ marginTop: 8, fontSize: 30, color: INK.muted }}>{s.label}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", height: 200 }}>
          {card.months.map((m, i) => (
            <Bar key={i} month={m} />
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}>
          {card.months.map((m, i) => (
            <div key={i} style={{ width: 56, display: "flex", justifyContent: "center", fontSize: 26, color: INK.muted }}>
              {m.letter}
            </div>
          ))}
        </div>
        <span style={{ marginTop: 28, fontSize: 30, color: INK.muted }}>{card.bestMonth ?? "Days showed up, month by month"}</span>
      </div>

      <span style={{ fontSize: 28, color: INK.muted }}>Small daily steps, compounding growth.</span>
    </div>
  );
}

/** A month's bar: its share of days showed up; months before or still to come are a faint stub. */
function Bar({ month }: { month: ShareMonth }) {
  const base = { width: 56, borderRadius: 12 };
  if (month.state !== "counted") {
    return <div style={{ ...base, height: 12, backgroundColor: INK.border }} />;
  }
  return (
    <div style={{ ...base, display: "flex", alignItems: "flex-end", height: 200, backgroundColor: INK.track }}>
      {month.share > 0 && <div style={{ ...base, height: Math.max(12, Math.round(month.share * 200)), backgroundColor: INK.leaf }} />}
    </div>
  );
}
