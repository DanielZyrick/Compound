// Compound's service worker. Registered on every signed-in page in production
// (components/offline/service-worker.tsx) and by Settings → Reminders.
//
// 1. Offline Today: each time Today loads, a copy of it (and the CSS, scripts and
//    fonts it names) is kept in one cache. The copy is used only when the network
//    fails: online, every request goes to the network as if this file weren't here.
//    Other pages offline get /offline.html. The copy is deleted on / and /login
//    (components/offline/forget-saved-today.tsx), where every sign-out ends.
// 2. Reminders: shows a notification when one is pushed, and opens the app on tap.

const CACHE = "compound-offline-v1";
const TODAY = "/today";
const OFFLINE_PAGE = "/offline.html";
const STATIC = "/_next/static/";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_PAGE)));
  // A new version takes over at once instead of waiting for every tab to close.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Caches from older versions of this file.
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
      // Pages start loading while this worker wakes up, so they aren't slower for it.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(openPage(event, url));
  } else if (url.pathname.startsWith(STATIC)) {
    event.respondWith(fromNetworkOrCache(request));
  }
});

async function openPage(event, url) {
  try {
    const response = (await event.preloadResponse) ?? (await fetch(event.request));
    // Only a real Today page: not a redirect to /login, not an error page.
    if (url.pathname === TODAY && response.ok && !response.redirected) {
      event.waitUntil(saveToday(response.clone()));
    }
    return response;
  } catch (error) {
    const cache = await caches.open(CACHE);
    const saved = url.pathname === TODAY ? await cache.match(TODAY) : undefined;
    const fallback = saved ?? (await cache.match(OFFLINE_PAGE));
    if (fallback) return fallback;
    throw error;
  }
}

async function fromNetworkOrCache(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const saved = await caches.match(request, { cacheName: CACHE });
    if (saved) return saved;
    throw error;
  }
}

/** Keeps this copy of Today and the files it needs, and drops files only older copies needed. */
async function saveToday(response) {
  const html = await response.clone().text();
  // Addresses like /_next/static/chunks/abc.js, also inside the page's script data
  // (where quotes are escaped, so a backslash ends the match too).
  const files = new Set(html.match(/\/_next\/static\/[^"'\s)\\<>]+/g) ?? []);
  const cache = await caches.open(CACHE);
  await cache.put(TODAY, response);
  await Promise.all(
    [...files].map(async (file) => {
      if (await cache.match(file)) return;
      // A file that can't be fetched now is simply missing offline.
      await cache.add(file).catch(() => undefined);
    }),
  );
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url);
    if (pathname.startsWith(STATIC) && !files.has(pathname + search)) await cache.delete(request);
  }
}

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
