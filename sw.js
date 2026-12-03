// Offline support: the app opens even without internet (e.g. bad school Wi-Fi).
// Strategy: network first (always the newest version when online), cache only as
// fallback when offline – and only the known app files (SHELL), nothing else.
// VERSION and SHELL are filled in automatically by scripts/build-worker.mjs
// (hash of all shipped files / list of all app files) – no manual version bump needed.
const VERSION = 'dev';
const SHELL = ['/'];
const CACHE = `handschrift-${VERSION}`;
const SHELL_SET = new Set(SHELL);

self.addEventListener('install', (e) => {
  // cache: 'reload' bypasses the browser's HTTP cache, so the new version really is new
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then(async (keys) => {
        const old = keys.filter((k) => k.startsWith('handschrift-') && k !== CACHE);
        await Promise.all(old.map((k) => caches.delete(k)));
        return old.length > 0;
      })
      .then(async (isUpdate) => {
        await self.clients.claim();
        // Tell open pages about the update instead of reloading them (they show a "Neu laden" banner).
        // Not on the very first install: then there is nothing older to replace.
        if (isUpdate) {
          for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'handschrift-update', version: VERSION });
        }
      }),
  );
});

// Which cache key an app request maps to (null = not an app file: the service worker does not touch it).
function shellKey(req, url) {
  let p = url.pathname;
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/index.html') return '/';
  if (SHELL_SET.has(p)) return p;
  // app routes without a file extension (SPA fallback of the server) → start page; but not /dashboard
  if (req.mode === 'navigate' && !/\.[a-z0-9]+$/i.test(p) && !p.startsWith('/dashboard')) return '/';
  return null;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // never touch other hosts (e.g. login API) – and never blob:/data: URLs: their "origin" equals the page's,
  // but answering them here can strip the file name/type of downloads (e.g. .goodnotes) in some browsers
  if (req.method !== 'GET' || (url.protocol !== 'https:' && url.protocol !== 'http:') || url.origin !== self.location.origin) return;
  const key = shellKey(req, url);
  if (!key) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(req, { cache: 'no-cache' }); // revalidate with the server
        if (res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
      } catch (_) {
        return (await cache.match(key)) || Response.error();
      }
    }),
  );
});
