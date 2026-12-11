import type { MetadataRoute } from "next";

// The web app manifest: lets a phone or computer install Compound ("Add to Home Screen")
// so it opens full screen like an app. Served at /manifest.webmanifest, which the proxy
// leaves public (it has a dot), so the browser can read it before sign-in.
// The icons are drawn from the logo mark (components/logo.tsx) on the paper colour.

// Shortcuts show the app icon.
const SHORTCUT_ICON = [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }];

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Compound",
    short_name: "Compound",
    description: "Small daily steps, compounding growth: habits, daily lessons and goals in one place.",
    // Opens on Today; signed-out visitors are sent to sign in first.
    start_url: "/today",
    scope: "/",
    display: "standalone",
    background_color: "#fbfaf6",
    theme_color: "#fbfaf6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the app icon (Android, and Windows/macOS in the taskbar or dock). iPhone doesn't
    // offer them and ignores this. The first two open with the cursor in the box you type in.
    shortcuts: [
      { name: "Add expense", url: "/money?add=expense", icons: SHORTCUT_ICON },
      { name: "New note", url: "/notes?new=1", icons: SHORTCUT_ICON },
      { name: "Week in review", short_name: "Your week", url: "/review", icons: SHORTCUT_ICON },
    ],
  };
}
