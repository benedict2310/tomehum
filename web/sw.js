// Keeps the page for offline use. build.sh fills in the files and a version that changes with them.
const VERSION = '%VERSION%';
const FILES = %FILES%;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));
    // What this device used beyond that comes along, or an update would end offline use.
    // Without room for it the update still goes ahead, and it is fetched again when needed.
    for (const name of await caches.keys()) {
      if (!name.startsWith('audibook-') || name === VERSION) continue;
      for (const { url } of await (await caches.open(name)).keys()) {
        if (await cache.match(url)) continue;
        const fresh = await fetch(url, { cache: 'no-cache' });
        if (fresh.ok) await cache.put(url, fresh).catch(() => {});
      }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // The voice has a cache of its own, under another name.
    for (const name of await caches.keys()) if (name.startsWith('audibook-') && name !== VERSION) await caches.delete(name);
    await self.clients.claim();
  })());
});

/** These headers allow WebAssembly threads. A plain web server doesn't send them. */
function isolated(response) {
  if (response.status === 0 || response.type === 'opaque') return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const kept = await cache.match(e.request, { ignoreSearch: true });
    if (kept) return isolated(kept);
    const fresh = await fetch(e.request);
    // Parts only some devices need, such as one of the voice's builds, are kept once used, if there is room.
    if (fresh.ok) await cache.put(url.pathname, fresh.clone()).catch(() => {});
    return isolated(fresh);
  })());
});
