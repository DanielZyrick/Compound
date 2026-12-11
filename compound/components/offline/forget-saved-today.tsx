"use client";

import { useEffect } from "react";

/** Where public/sw.js keeps Today. Keep the two in step. */
export const OFFLINE_CACHE = "compound-offline-v1";
export const SAVED_TODAY = "/today";

/**
 * Deletes the copy of Today that public/sw.js keeps for offline use. On the
 * landing page and /login, where every sign-out ends (signing out, leaving a
 * demo, deleting the account, an expired session), so the next person on this
 * device never sees it. Only Today goes: the offline page and the site's own
 * CSS and scripts hold nothing personal. Opening Today again saves a fresh copy.
 */
export function ForgetSavedToday() {
  useEffect(() => {
    forgetSavedToday().catch(() => {
      // Storage isn't available here: there's nothing saved either.
    });
  }, []);
  return null;
}

async function forgetSavedToday() {
  if (!("caches" in window) || !(await caches.has(OFFLINE_CACHE))) return;
  const cache = await caches.open(OFFLINE_CACHE);
  await cache.delete(SAVED_TODAY);
}
