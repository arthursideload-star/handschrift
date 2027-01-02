// Offline-Speicher: Die App startet auch ohne Internet oder mit hängendem Schul-WLAN.
//
// Grundsatz: Eine Seite läuft immer mit den Dateien EINER Version.
//  - Installieren lädt die Version vollständig in einen eigenen Speicher. Klappt das nicht, bleibt die alte in Betrieb.
//  - App (./, /datei und /blatt): HTML, CSS und JS kommen aus dem Speicher dieser Version, ohne auf das Netz zu warten.
//  - Die neue Version wartet, bis die Seite {type: 'SKIP_WAITING'} schickt oder keine Seite mehr offen ist.
//  - Andere Seiten (Themen, Impressum …): zuerst Netz, nach 3 Sekunden der Speicher, falls die Seite dort liegt.
// VERSION muss zu APP_VERSION in js/main.js passen. Vor dem Veröffentlichen: node scripts/sw-stand.mjs (setzt STAND).
const VERSION = 'v100';
const STAND = '591fafff5d';
const CACHE = `handschrift-${VERSION}-${STAND}`; // (bis v87 hieß er nur „handschrift-v87“)
const WARTEN_MS = 3000;
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './css/auth.css',
  './css/demo.css',
  './css/legal.css',
  './css/seiten.css',
  './css/zack.css',
  './css/fonts/caveat-700.woff2',
  './css/fonts/caveat-titel.woff2',
  './impressum.html',
  './datenschutz.html',
  './agb.html',
  './kontakt.html',
  './en/contact.html',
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
  './js/pro-schalter.js',
  './js/pro-en.js',
  './js/pro-anlaesse.js',
  './js/pro-stand.js',
  './js/pro-paywall.js',
  './js/pro-konto.js',
  './js/pro-plaene.js',
  './js/szene.js',
  './js/szenen/keininternet.json', // müssen da sein, wenn das Internet weg ist
  './js/szenen/wiederonline.json',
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
  './js/ersatz.js',
  './js/ausgabe.js',
  './js/schnelltest.js',
  './js/schriftformat.js',
  './js/chat-verbinden.js',
  './js/anmelde-link.js',
  './js/frage.js',
  './js/geraet.js',
  './js/konto-ui.js',
  './js/mischen.js',
  './js/www.js',
  './js/chat-blatt.js',
  './js/datei.js',
  './datei.html',
  './js/blatt-seite.js',
  './js/chat-arbeitsblatt.js',
  './js/ws-stellen.js',
  './js/ws-blaetter.js',
  './blatt.html',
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
  './js/ws-datei.js',
  './js/ws-scan.js',
  './js/ws-match.js',
  './js/ws-cross.js',
  './js/ws-eq.js',
  './js/ws-wort.js',
  './js/ws-lesen.js',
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
  './img/maskottchen/zack-hero.svg',
  './img/maskottchen/zack-jubeln.svg',
  './img/maskottchen/zack-gesicht-begeistert.svg',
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

const LISTE = [...new Set(SHELL.map((n) => (n === './index.html' ? './' : n)))];
const BEKANNT = new Set(LISTE);
/** Seiten der App: laufen mit den Dateien ihrer Version. Alle anderen Seiten sind reine Textseiten. */
const APP = new Set(['./', './datei.html', './blatt.html']);
// Nie abfangen: Server-Antworten, die Zentrale, sw.js selbst. Die Modelle (~46 MB) speichert der Erkennungs-Worker
// geprüft in „ocr-modelle-v1“, pdf.js und Tesseract (/lib/) bleiben dank Version im Namen im normalen Browser-Speicher.
const OHNE = /^(?:api\/|mcp(?:\/|$)|models\/|lib\/|dashboard(?:\/|$)|_download$|zahlen\.json$|sw\.js$)/;

const basis = () => new URL(self.registration.scope);
/** Pfad relativ zur App (sie läuft auch unter /handschrift/ auf GitHub Pages) → 'js/main.js' | null */
function pfad(url) {
  const b = basis().pathname;
  return url.pathname.startsWith(b) ? url.pathname.slice(b.length) : null;
}
/** Adresse → Eintrag aus SHELL | null. „/impressum“ und „/impressum.html“ sind dieselbe Seite. */
function eintrag(url) {
  const p = pfad(url);
  if (p === null) return null;
  if (p === '' || p === 'index.html') return './';
  return [`./${p}`, `./${p}.html`].find((n) => BEKANNT.has(n)) || null;
}
const adresse = (name) => new URL(name, basis()).href;
const gespeichert = async (name) => (await caches.open(CACHE)).match(adresse(name));

// ------------------------------------------------------------------ Version laden

/** Eine Datei holen → Response | null (gibt es auf dem Server nicht). Netzfehler und Serverfehler werfen. */
async function hole(name, versuch = 0) {
  try {
    // „no-cache“: beim Server nachfragen; hat der Browser die Datei schon, kommt nur ein kurzes 304.
    // Die saubere Adresse ohne .html spart die Weiterleitung.
    const res = await fetch(adresse(name.replace(/\.html$/, '')), { cache: 'no-cache', ...(self.AbortSignal?.timeout ? { signal: AbortSignal.timeout(60_000) } : {}) });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    // Anmeldeseite eines WLANs statt der Datei?
    if (name.endsWith('.js') && !/javascript/.test(res.headers.get('content-type') || '')) throw new Error(`${name}: kein Skript`);
    // Neu zusammensetzen: Eine „weitergeleitete“ Antwort dürfte der Browser beim Öffnen einer Seite nicht annehmen
    const headers = new Headers(res.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    return new Response(await res.arrayBuffer(), { status: 200, headers });
  } catch (err) {
    if (versuch < 1) return hole(name, versuch + 1);
    throw err;
  }
}

/** Alle Dateien laden, prüfen und erst dann ablegen: entweder ganz oder gar nicht. */
async function ladeVersion() {
  const teile = await Promise.all(LISTE.map(async (name) => [name, await hole(name)]));
  const da = new Map(teile.filter(([, res]) => res));
  const fehlt = teile.filter(([, res]) => !res).map(([name]) => name);
  if (!da.has('./') || !da.has('./js/main.js')) throw new Error('Die Startseite fehlt auf dem Server');
  // Eine einzelne fehlende Datei hält das Update nicht auf (sie fehlt dann auch ohne Offline-Speicher)
  if (fehlt.length) console.warn('Offline-Speicher: nicht gefunden', fehlt);
  // Während einer Veröffentlichung kann der Server noch alte Dateien liefern: dann später nochmal
  const app = /const APP_VERSION = '?v?(\d+)/.exec(await da.get('./js/main.js').clone().text())?.[1];
  if (app && `v${app}` !== VERSION) throw new Error(`Server liefert v${app} statt ${VERSION}`);
  const cache = await caches.open(CACHE);
  await Promise.all([...da].map(([name, res]) => cache.put(adresse(name), res)));
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    ladeVersion().catch(async (err) => {
      await caches.delete(CACHE);
      throw err; // die alte Version bleibt, der Browser versucht es beim nächsten Besuch wieder
    }),
  );
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') e.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('handschrift-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Hat das Gerät den Speicher geleert (iOS räumt nach längerer Pause auf), einmal wieder auffüllen
let auffuellen = null;
const reparieren = () => (auffuellen ||= ladeVersion().catch(() => {}));

// ------------------------------------------------------------------ Anfragen

/** Netz, aber höchstens 3 Sekunden, wenn es einen Ersatz gibt. Ohne Ersatz so lange wie nötig. */
async function netzOder(netz, ersatz) {
  if (!ersatz) return netz;
  const res = await Promise.race([netz.catch(() => null), new Promise((ok) => setTimeout(ok, WARTEN_MS))]);
  return res && res.status < 500 ? res : ersatz;
}

/** Eine Seite wird geöffnet. */
async function seite(url, name, netz) {
  const ersatz = name && (await gespeichert(name));
  if (ersatz && APP.has(name)) return ersatz;
  try {
    return await netzOder(netz, ersatz);
  } catch (_) {
    // offline und nicht gespeichert: lieber die App als eine Fehlerseite
    return /\.(?!html$)\w+$/.test(url.pathname) || name === './' ? Response.error() : Response.redirect(basis().href, 302);
  }
}

/** Gehört die Anfrage zu einer Textseite? Alles andere (App, ihre Worker, unbekannt) läuft mit der eigenen Version. */
async function vonTextseite(clientId) {
  const client = clientId && (await self.clients.get(clientId));
  if (!client || client.type !== 'window') return false;
  const url = new URL(client.url);
  return url.origin === self.location.origin && !APP.has(eintrag(url));
}

/** Bild, Skript, Stil … */
async function datei(e, name) {
  const ersatz = name && (await gespeichert(name));
  if (await vonTextseite(e.clientId)) return netzOder(fetch(e.request), ersatz);
  if (ersatz) return ersatz;
  if (name) {
    e.waitUntil(reparieren());
    return fetch(e.request);
  }
  // nicht in SHELL (z. B. ein Bild der Anleitung): beim ersten Mal merken
  const cache = await caches.open(CACHE);
  const alt = await cache.match(e.request);
  if (alt) return alt;
  const res = await fetch(e.request);
  if (res.ok && !res.redirected && res.type === 'basic' && /^image\//.test(res.headers.get('content-type') || '')) e.waitUntil(cache.put(e.request, res.clone()).catch(() => {}));
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // never touch other hosts (e.g. login API) – and never blob:/data: URLs: their "origin" equals the page's,
  // but answering them here can strip the file name/type of downloads (e.g. .goodnotes) in some browsers
  if (req.method !== 'GET' || (url.protocol !== 'https:' && url.protocol !== 'http:') || url.origin !== self.location.origin) return;
  const p = pfad(url);
  if (p === null || OHNE.test(p)) return;
  const name = eintrag(url);
  if (req.mode !== 'navigate') {
    e.respondWith(datei(e, name));
    return;
  }
  // Auch wenn die Seite aus dem Speicher kommt, geht die Anfrage ans Netz: So zählt der Server den Aufruf
  // (scripts/pageviews.mjs), mit ETag ist das ein kurzes 304.
  const netz = fetch(req, { cache: 'no-cache' });
  e.waitUntil(netz.then(() => {}, () => {}));
  e.respondWith(seite(url, name, netz));
});
