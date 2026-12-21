import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * What every picture the server draws with next/og shares: the share pictures
 * (lib/review/share-image.tsx) and the link preview (app/opengraph-image.tsx).
 * The fonts are TTF copies of the site's own (assets/fonts, SIL Open Font
 * License), because the image renderer can't read WOFF2. Only flexbox and a
 * subset of CSS work in these pictures (Satori).
 */

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const [frauncesRegular, frauncesSemiBold, sansRegular, sansSemiBold] = await Promise.all([
  font("Fraunces-Regular.ttf"),
  font("Fraunces-SemiBold.ttf"),
  font("InstrumentSans-Regular.ttf"),
  font("InstrumentSans-SemiBold.ttf"),
]);

/** For ImageResponse's `fonts` option. */
export const IMAGE_FONTS = [
  { name: "Fraunces", data: frauncesRegular, weight: 400, style: "normal" },
  { name: "Fraunces", data: frauncesSemiBold, weight: 600, style: "normal" },
  { name: "Instrument Sans", data: sansRegular, weight: 400, style: "normal" },
  { name: "Instrument Sans", data: sansSemiBold, weight: 600, style: "normal" },
] as const;

// The light theme's colours (app/globals.css): the pictures can't read CSS variables.
export const INK = {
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

/** The paper with its faint grid, as on the site's cards (`bg-grid`). */
export const PAPER: React.CSSProperties = {
  backgroundColor: INK.paper,
  backgroundImage: `linear-gradient(to right, ${INK.gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${INK.gridLine} 1px, transparent 1px)`,
  backgroundSize: "36px 36px",
  color: INK.ink,
  fontFamily: "Instrument Sans",
};

/** The logo mark and the name, as in the site's header. */
export function Logo({ size }: { size: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size / 3 }}>
      <svg viewBox="0 0 24 24" width={size} height={size}>
        <circle cx="4.5" cy="19" r="2.5" fill={INK.ink} />
        <circle cx="10.5" cy="13.5" r="3.5" fill={INK.ink} />
        <circle cx="18" cy="6.5" r="5" fill={INK.green} />
      </svg>
      <span style={{ fontFamily: "Fraunces", fontWeight: 600, fontSize: Math.round(size * 0.92) }}>Compound</span>
    </div>
  );
}
