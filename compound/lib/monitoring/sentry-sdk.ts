// The only parts of the Sentry SDK the browser uses, loaded by
// lib/monitoring/browser.ts with import(). Naming them here, instead of
// importing the whole package there, lets the bundler leave out the rest
// (session replay, the feedback widget, tracing): about 200 KiB down to 80.
export { captureException, captureRouterTransitionStart, init } from "@sentry/nextjs";
