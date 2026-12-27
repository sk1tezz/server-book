const cacheName = "serverbook-static-v1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll([
        "/offline",
        "/manifest.webmanifest",
        "/icons/icon.svg",
        "/icons/icon-192.png",
        "/icons/icon-512.png",
        "/icons/maskable-512.png",
      ]);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("serverbook-static-") && name !== cacheName)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  if (req.mode === "navigate")
    event.respondWith(fetch(req).catch(() => caches.match("/offline")));
  else if (/^\/(?:_next\/static|icons)\//.test(url.pathname))
    event.respondWith(
      (async () => {
        const cache = await caches.open(cacheName),
          hit = await cache.match(req);
        if (hit) return hit;
        const response = await fetch(req);
        if (
          response.ok &&
          !response.redirected &&
          !response.headers.get("Cache-Control")?.includes("no-store")
        )
          await cache.put(req, response.clone());
        return response;
      })(),
    );
});
