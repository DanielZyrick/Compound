import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import {
  SHARE_IMAGE,
  type ShareCalendar,
  type ShareCard,
  type ShareDay,
  type ShareMonth,
  type ShareMonths,
  type ShareWeek,
} from "./share";

/**
 * Draws a share card (lib/review/share.ts) as a PNG with next/og, for the
 * year's, the month's and the week's image routes. Nothing is stored. The fonts are TTF
 * copies of the site's own (assets/fonts, SIL Open Font License), because the
 * image renderer can't read WOFF2. Only flexbox and a subset of CSS work here (Satori).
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
  faint: "#b5b0a5",
  green: "#1d5c41",
  leaf: "#2b7449",
  track: "#f1eee6",
  border: "#e6e1d6",
  gridLine: "rgba(27, 26, 23, 0.05)",
};

export function shareImage(card: ShareCard, fileName: string): ImageResponse {
  return new ImageResponse(<Card card={card} />, {
    ...SHARE_IMAGE,
    fonts: [
      { name: "Fraunces", data: frauncesRegular, weight: 400, style: "normal" },
      { name: "Fraunces", data: frauncesSemiBold, weight: 600, style: "normal" },
      { name: "Instrument Sans", data: sansRegular, weight: 400, style: "normal" },
      { name: "Instrument Sans", data: sansSemiBold, weight: 600, style: "normal" },
    ],
    headers: {
      "Content-Disposition": `attachment; filename="${fileName}"`,
      // Personal data: never kept by a browser or shared cache.
      "Cache-Control": "no-store",
    },
  });
}

function Card({ card }: { card: ShareCard }) {
  // The year's title is one big number; a month's or a week's is words, drawn smaller.
  const month = card.chart.kind !== "months";
  // A week across two months ("Nov 30 – Dec 6, 2026") needs smaller type to fit on one line.
  const titleSize = month ? (card.title.length > 17 ? 88 : 104) : 180;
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
        <span
          style={{
            marginTop: month ? 40 : 56,
            fontFamily: "Fraunces",
            fontWeight: 600,
            fontSize: titleSize,
            lineHeight: 1,
            color: INK.green,
          }}
        >
          {card.title}
        </span>
        <span style={{ marginTop: month ? 32 : 40, fontFamily: "Fraunces", fontSize: month ? 44 : 50, lineHeight: 1.3 }}>
          {card.sentence}
        </span>
      </div>

      {card.stats.length > 0 && (
        <div style={{ display: "flex", gap: 56 }}>
          {card.stats.map((s) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 600, fontSize: month ? 56 : 64, lineHeight: 1.1 }}>{s.value}</span>
              <span style={{ marginTop: 8, fontSize: month ? 28 : 30, color: INK.muted }}>{s.label}</span>
            </div>
          ))}
        </div>
      )}

      {card.chart.kind === "months" ? (
        <Months chart={card.chart} />
      ) : card.chart.kind === "calendar" ? (
        <Calendar chart={card.chart} />
      ) : (
        <Week chart={card.chart} />
      )}

      <span style={{ fontSize: 28, color: INK.muted }}>Small daily steps, compounding growth.</span>
    </div>
  );
}

/** The year: a bar per month for its share of days showed up. */
function Months({ chart }: { chart: ShareMonths }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", height: 200 }}>
        {chart.months.map((m, i) => (
          <Bar key={i} month={m} />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}>
        {chart.months.map((m, i) => (
          <div key={i} style={{ width: 56, display: "flex", justifyContent: "center", fontSize: 26, color: INK.muted }}>
            {m.letter}
          </div>
        ))}
      </div>
      <span style={{ marginTop: 28, fontSize: 30, color: INK.muted }}>{chart.bestMonth ?? "Days showed up, month by month"}</span>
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

const DAY = 76;
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** The month: a Monday-first calendar, like the page's, with a filled circle for each day showed up. */
function Calendar({ chart }: { chart: ShareCalendar }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        {DAY_LETTERS.map((letter, i) => (
          <div key={i} style={{ width: DAY, display: "flex", justifyContent: "center", fontSize: 24, color: INK.muted }}>
            {letter}
          </div>
        ))}
      </div>
      {chart.weeks.map((week, w) => (
        <div key={w} style={{ display: "flex", justifyContent: "space-between" }}>
          {week.map((day, i) => (day ? <Day key={i} day={day} /> : <div key={i} style={{ width: DAY, height: DAY }} />))}
        </div>
      ))}
    </div>
  );
}

const WEEK_DAY = 108;

/** The week: seven large days, Monday first, with the weekday under each, like the page's dots. */
function Week({ chart }: { chart: ShareWeek }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      {chart.days.map((day, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
          <Day day={day} size={WEEK_DAY} />
          <span style={{ fontSize: 28, color: INK.muted }}>{DAY_LETTERS[i]}</span>
        </div>
      ))}
    </div>
  );
}

function Day({ day, size = DAY }: { day: ShareDay; size?: number }) {
  const look: Record<ShareDay["state"], React.CSSProperties> = {
    active: { backgroundColor: INK.leaf, color: "#ffffff" },
    none: { border: `3px solid ${INK.border}`, backgroundColor: INK.paper, color: INK.muted },
    today: { border: `3px dashed ${INK.green}`, color: INK.ink, fontWeight: 600 },
    future: { border: `2px dashed ${INK.faint}`, color: INK.muted },
    before: { color: INK.faint },
  };
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.round(size * 0.37),
        ...look[day.state],
      }}
    >
      {day.day}
    </div>
  );
}
