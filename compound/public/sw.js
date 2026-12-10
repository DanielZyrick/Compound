// Compound's service worker: shows reminder notifications and opens the app
// when one is tapped. Registered from Settings → Reminders (app/(app)/settings/
// reminders-section.tsx) when a device turns notifications on.
// It does nothing else: no caching, no offline pages, no network requests.

self.addEventListener("push", (event) => {
  // The server (lib/reminders/push.ts) sends { title, body, url }, encrypted for
  // this device. A push must always show a notification, so there's a fallback.
  let message = { title: "Compound", body: "Open Compound to see today.", url: "/today" };
  try {
    message = { ...message, ...event.data.json() };
  } catch {
    // An empty or unreadable message: show the fallback.
  }
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      icon: "/icon-192.png",
      // A newer reminder replaces an older one instead of stacking up.
      tag: "compound-reminder",
      data: { url: message.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only pages on this site: anything else (a full address, or "//other.site") opens Today.
  let target = new URL("/today", self.location.origin);
  try {
    const wanted = new URL(String(event.notification.data?.url ?? ""), self.location.origin);
    if (wanted.origin === self.location.origin) target = wanted;
  } catch {
    // Not an address: keep Today.
  }
  event.waitUntil(
    (async () => {
      // Bring an open Compound window forward if there is one; otherwise open one.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === target.origin);
      if (open) {
        await open.focus();
        if ("navigate" in open) await open.navigate(target.href);
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
