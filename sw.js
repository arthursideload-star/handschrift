// Offline support: the app opens even without internet (e.g. bad school Wi-Fi).
// Strategy: network first (always the newest version when online), cache only as
// fallback when offline. Keep VERSION in sync with APP_VERSION in js/main.js.
const VERSION = 'v87';
const CACHE = `handschrift-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './css/auth.css',
  './css/demo.css',
  './css/legal.css',
  './css/zack.css',
  './css/fonts/caveat-700.woff2',
  './css/fonts/caveat-titel.woff2',
  './impressum.html',
  './datenschutz.html',
  './agb.html',
  './kontakt.html',
  './manifest.webmanifest',
  './templates/standard.goodnotes',
  './icon.svg',
  './icon-180.png',
  './icon-512.png',
  './img/beispiele/start.svg',
  './img/beispiele/start-en.svg',
  './js/boot.js',
  './js/main.js',
  './js/auth-gate.js',
  './js/startseite.js',
  './js/inapp.js',
  './js/link.js',
  './js/neue-version.js',
  './js/charset.js',
  './js/blatt-api.js',
  './js/board-api.js',
  './js/board-doc.js',
  './js/board-image.js',
  './js/board-ocr.js',
  './js/board-ui.js',
  './js/diagrams.js',
  './js/demo.js',
  './js/beispielschrift.json',
  './js/doc-import.js',
  './js/formen.js',
  './js/mathtext.js',
  './js/nachher.js',
  './js/sprache.js',
  './js/sprache-en.js',
  './js/cloud.js',
  './js/kontakt.js',
  './js/sheet.js',
  './js/sheet-ui.js',
  './js/editor.js',
  './js/schnelltest.js',
  './js/schriftformat.js',
  './js/chat-verbinden.js',
  './js/chat-blatt.js',
  './js/datei.js',
  './datei.html',
  './js/geom.js',
  './js/fontcheck.js',
  './js/goodnotes.js',
  './js/gn-paper.js',
  './js/layout.js',
  './js/notes-layout.js',
  './js/ocr.js',
  './js/local-ocr.js',
  './js/local-ocr-worker.js',
  './js/ocr-dict.js',
  './js/paddle-ocr.js',
  './js/pdfimport.js',
  './js/worksheet.js',
  './js/worksheet-ui.js',
  './js/ws-transform.js',
  './js/ws-scan.js',
  './js/paper.js',
  './js/pdf.js',
  './js/render.js',
  './js/store.js',
  './js/symbols.js',
  './js/templates.js',
  './js/tour.js',
  './js/theme.js',
  './js/theme-ui.js',
  './js/anim.js',
  './img/maskottchen/zack-winken.svg',
  './img/maskottchen/zack-jubeln.svg',
  './js/util.js',
  './js/zack.js',
  './js/zack-rig.js',
  './js/zack-texts.js',
  './js/zack-companion.js',
  './js/zack-places.js',
  './js/zack-doodle.js',
  './js/zack-writes.js',
  './js/zack-friends.js',
  './img/maskottchen/karo.svg',
  './img/maskottchen/gummi.svg',
  './js/zack-gate.js',
  './js/zip.js',
  './js/vendor/supabase.js',
];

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
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('handschrift-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // never touch other hosts (e.g. login API) – and never blob:/data: URLs: their "origin" equals the page's,
  // but answering them here can strip the file name/type of downloads (e.g. .goodnotes) in some browsers
  if (req.method !== 'GET' || (url.protocol !== 'https:' && url.protocol !== 'http:') || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // Server-Antworten (z. B. /api/tafel) nie zwischenspeichern
  // Modelle der Erkennung auf dem Gerät (~46 MB) speichert der Erkennungs-Worker selbst geprüft im Cache
  // „ocr-modelle-v1“ – hier nicht ein zweites Mal ablegen
  if (url.pathname.startsWith('/models/')) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(req, { cache: 'no-cache' }); // revalidate with the server
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (_) {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
        return Response.error();
      }
    }),
  );
});
