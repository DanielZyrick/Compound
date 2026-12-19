import type { Metadata, Viewport } from "next";
import { Caveat, Fraunces, Instrument_Sans } from "next/font/google";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from our own
// domain, so there's no request to Google when a page loads.

// Text and UI.
const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
});

// Headings: a soft serif, like a printed notebook.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT"],
});

// Its italic, for one word on the landing page (`font-heading-italic`). Not
// preloaded, so no other page downloads it (146 KiB).
const frauncesItalic = Fraunces({
  variable: "--font-fraunces-italic",
  subsets: ["latin"],
  style: "italic",
  axes: ["opsz", "SOFT"],
  preload: false,
});

// Handwriting: sticky notes, Today's date and the landing page. Not preloaded,
// so pages without it never download it (73 KiB).
const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  // Pages set their own name, e.g. "Habits" becomes "Habits · Compound".
  title: { default: "Compound", template: "%s · Compound" },
  description: "Small daily steps, compounding growth: habits, daily lessons and goals in one place.",
  // Added to an iPhone's home screen, it opens full screen under this name.
  // The manifest (app/manifest.ts) and icon (app/apple-icon.png) are picked up by file name.
  appleWebApp: { title: "Compound", statusBarStyle: "default" },
};

// The browser bar and, once installed, the status bar take the paper colour, light or dark.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf6" },
    { media: "(prefers-color-scheme: dark)", color: "#141311" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${instrument.variable} ${fraunces.variable} ${frauncesItalic.variable} ${caveat.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
