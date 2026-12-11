"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

/**
 * Registers public/sw.js on every signed-in page, so the installed app can show
 * the last Today it loaded when there's no connection. Production only: in
 * development a cached copy would only get in the way. Settings → Reminders
 * registers the same file for notifications.
 */
export function ServiceWorkerSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Not allowed here (a private window, say): the app works the same online.
    });
  }, []);
  return null;
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** A strip at the top of the app while the device has no connection. */
export function OfflineNotice() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-1.5 border-b bg-muted px-4 py-2 text-center text-sm"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      You&apos;re offline. This is what was last loaded on this device; changes need a connection.
    </div>
  );
}
