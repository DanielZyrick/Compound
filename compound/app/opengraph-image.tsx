import { ImageResponse } from "next/og";
import { IMAGE_FONTS, INK, Logo, PAPER } from "@/lib/images/brand";

/**
 * The link preview: the picture LinkedIn, Messenger, Slack, X and email show
 * when someone pastes a Compound link (og:image, picked up by file name for
 * every page). Drawn once at build time, no user data. It must stay public:
 * proxy.ts lets signed-out visitors (and the sites' crawlers) reach it.
 */

export const alt = "Compound: small daily steps, compounding growth. Habits, daily lessons, goals and money in one place.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(<Preview />, { ...size, fonts: [...IMAGE_FONTS] });
}

function Preview() {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 56, padding: 72, ...PAPER }}>
      <div style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <Logo size={44} />
        <div style={{ display: "flex", flexDirection: "column", fontFamily: "Fraunces", fontWeight: 600, fontSize: 60, lineHeight: 1.1 }}>
          <span>Small daily steps,</span>
          <span style={{ color: INK.green }}>compounding growth.</span>
        </div>
        {/* Broken by hand into two even lines, so no word is left on its own. */}
        <div style={{ display: "flex", flexDirection: "column", fontSize: 30, lineHeight: 1.35, color: INK.muted }}>
          <span>Habits, daily lessons, goals</span>
          <span>and money in one place.</span>
        </div>
      </div>
      <Growth />
    </div>
  );
}

const COLUMNS = 9;
const ROWS = 7;
const SQUARE = 36;
const GAP = 8;
// A little unevenness, so the grid reads as days rather than a gradient.
const JITTER = [0, -1, 0, 1, 0, -1, 1];

/**
 * Weeks of day squares, a column per week like Progress's year view, getting
 * greener from left to right: small steps adding up. Made up, not anyone's data.
 */
function Growth() {
  return (
    <div style={{ display: "flex", gap: GAP }}>
      {Array.from({ length: COLUMNS }, (_, column) => (
        <div key={column} style={{ display: "flex", flexDirection: "column", gap: GAP }}>
          {Array.from({ length: ROWS }, (_, row) => (
            <Square key={row} level={level(column, row)} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** 0 (nothing done) to 4 (everything done): rising with the week, the last weeks all done. */
function level(column: number, row: number): number {
  const rising = Math.round((column / (COLUMNS - 2)) * 4);
  return Math.max(0, Math.min(4, rising + JITTER[(row * 3 + column * 5) % JITTER.length]));
}

// The leaf green at four strengths, like the year view's shares.
const SHADES = ["", "rgba(43, 116, 73, 0.25)", "rgba(43, 116, 73, 0.5)", "rgba(43, 116, 73, 0.75)", INK.leaf];

function Square({ level }: { level: number }) {
  const look = level === 0 ? { border: `2px solid ${INK.border}`, backgroundColor: INK.paper } : { backgroundColor: SHADES[level] };
  return <div style={{ width: SQUARE, height: SQUARE, borderRadius: 8, ...look }} />;
}
