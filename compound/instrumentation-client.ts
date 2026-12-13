import { noteNavigation, startSentryWhenIdle } from "@/lib/monitoring/browser";

// Browser-side error tracking (lib/monitoring/options.ts). Does nothing
// without NEXT_PUBLIC_SENTRY_DSN. Reports go through Compound's own server.
// The SDK is loaded once the page is idle, not with it (lib/monitoring/browser.ts).
startSentryWhenIdle();

// Remembers which page a browser error happened after a navigation.
export const onRouterTransitionStart = noteNavigation;
