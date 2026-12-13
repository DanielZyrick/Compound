import { SENTRY_TUNNEL, sentryOptions } from "./options";

// Sentry in the browser, loaded late. The SDK is about 80 KiB of JavaScript,
// so it's left out of the page's first download: instrumentation-client.ts
// starts it once the browser is idle, and an error page loads it at once to
// report. Without NEXT_PUBLIC_SENTRY_DSN it's never downloaded at all.
// The trade-off: an error thrown before it has started (in roughly the first
// second) isn't reported, unless it reaches an error page.
// Browser code must use these helpers, never import "@sentry/nextjs" itself
// (lib/monitoring/sentry-sdk.ts names the parts it needs).

type SentrySdk = typeof import("./sentry-sdk");

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
let loading: Promise<SentrySdk | null> | null = null;
let started: SentrySdk | null = null;

/** Downloads and starts Sentry once; null when there's no DSN. */
function loadSentry(): Promise<SentrySdk | null> | null {
  if (!DSN) return null;
  loading ??= import("./sentry-sdk").then(
    (Sentry) => {
      Sentry.init({ ...sentryOptions(DSN), tunnel: SENTRY_TUNNEL });
      started = Sentry;
      return Sentry;
    },
    () => {
      loading = null; // offline, say: try again next time
      return null;
    },
  );
  return loading;
}

/** Starts Sentry when the browser has nothing better to do. */
export function startSentryWhenIdle() {
  if (!DSN || typeof window === "undefined") return;
  const start = () => void loadSentry();
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 5_000 });
  else setTimeout(start, 2_000);
}

/** Reports an error, loading Sentry first if it hasn't started yet. */
export function reportError(error: unknown) {
  void loadSentry()?.then((Sentry) => Sentry?.captureException(error));
}

/** Notes a navigation, so a later error says which page it followed. Skipped until Sentry has started. */
export function noteNavigation(...args: Parameters<SentrySdk["captureRouterTransitionStart"]>) {
  started?.captureRouterTransitionStart(...args);
}
