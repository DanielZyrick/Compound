import type { MetadataRoute } from "next";

// The web app manifest: lets a phone or computer install Compound ("Add to Home Screen")
// so it opens full screen like an app. Served at /manifest.webmanifest, which the proxy
// leaves public (it has a dot), so the browser can read it before sign-in.
// The icons are drawn from the logo mark (components/logo.tsx) on the paper colour.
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
  };
}
