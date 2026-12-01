import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { PYTHON_RUNNER_PATH, RUNNER_PATH, runnerContentSecurityPolicy, securityHeaders } from "./lib/security/headers";

const nextConfig: NextConfig = {
  // Responses don't announce "X-Powered-By: Next.js".
  poweredByHeader: false,
  // Security headers on every response (see lib/security/headers.ts). The
  // code runners get their own policy: when two rules set the same header on
  // a path, the later one wins, so the runner rule must come second. The
  // Python runner (a route) sends its own policy, so neither rule touches it.
  async headers() {
    return [
      {
        source: `/((?!${PYTHON_RUNNER_PATH.slice(1)}$).*)`,
        headers: securityHeaders({ isDev: process.env.NODE_ENV === "development" }),
      },
      {
        source: `${RUNNER_PATH}/:file(.*\\.js)`,
        headers: [{ key: "Content-Security-Policy", value: runnerContentSecurityPolicy() }],
      },
    ];
  },
  experimental: {
    agentFeedback: true,
    // Room for a 4 MB resume PDF (lib/profile/resume.ts); the default is 1 MB.
    serverActions: { bodySizeLimit: "5mb" },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Sentry (lib/monitoring/options.ts). With SENTRY_AUTH_TOKEN, SENTRY_ORG and
// SENTRY_PROJECT set (on Vercel), the build uploads source maps so errors show
// the real file and line; without them it builds as before.
export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  telemetry: false,
});
