// Liefert im Worker die HTML-Seiten aus (alles andere – CSS, JS, Bilder, Schriften – sind statische Dateien bei
// Cloudflare und erreichen den Worker gar nicht erst: scripts/statik.mjs, wrangler.jsonc → assets).
//
// Aufgaben: eine saubere Adresse je Seite (301), ETag/304, eigene CSP je Seite, Seitenzähler, 404-Seite.
// Reine Funktionen ohne Node-Module: Diese Datei wird in den Worker gebündelt und in tests/ direkt geprüft.
//
// pages: { '/index.html': { b: 'HTML-Text', c: 'CSP', e: 'ETag ohne Anführungszeichen', thema?: true }, … }
//   thema = Themenseite (Suchseite wie /goodnotes, /en/…): wird auf www zur Adresse ohne www umgeleitet und mitgezählt.
import { secure } from './security-headers.mjs';
import { countPageView, isScan } from './pageviews.mjs';

/** Datei zu einem Pfad: „/“ → /index.html, „/en/“ → /en/index.html, „/goodnotes“ → /goodnotes.html */
const fileOf = (path) => (path.endsWith('/') ? path + 'index.html' : path + '.html');

/**
 * Pfad → { file } (diese Seite ausliefern) | { to } (nur dort ausliefern, 301) | null (gibt es nicht).
 * GitHub Pages und der Service Worker benutzen die .html-Namen weiter; hier gibt es nur eine Adresse je Seite.
 */
export function resolvePage(path, pages) {
  if (path === '/404' || path === '/404.html') return null;
  if (path.endsWith('.html')) {
    if (!pages[path]) return null;
    return { to: path.endsWith('/index.html') ? path.slice(0, -10) : path.slice(0, -5), page: path };
  }
  const file = fileOf(path);
  if (pages[file]) return file.endsWith('/index.html') && !path.endsWith('/') ? { to: path.slice(0, -5), page: file } : { file }; // „/index“ → „/“
  if (path.endsWith('/') && path !== '/' && pages[path.slice(0, -1) + '.html']) return { to: path.slice(0, -1), page: path.slice(0, -1) + '.html' }; // /chatgpt/ → /chatgpt
  if (pages[path + '/index.html']) return { to: path + '/', page: path + '/index.html' }; // /en → /en/, /dashboard → /dashboard/
  return null;
}

/** Passt If-None-Match? Cloudflare macht beim Komprimieren aus „x“ ein schwaches W/„x“, deshalb ohne W/ vergleichen. */
export function etagMatches(header, etag) {
  if (!header) return false;
  return header.split(',').some((t) => {
    const v = t.trim();
    return v === '*' || v.replace(/^W\//, '') === `"${etag}"`;
  });
}

/** Themenseiten gehören auf die Adresse ohne www. Startseite/App bleiben, wo sie sind: Dort liegt der Speicher der Nutzer. */
const withoutWww = (url, page) => (page?.thema && url.hostname.startsWith('www.') ? url.origin.replace('://www.', '://') : url.origin);

const redirect = (status, location) => new Response(null, { status, headers: { location, 'cache-control': 'public, max-age=3600' } }); // (Response.redirect hätte unveränderliche Header)

/**
 * @param {Request} req
 * @param {{ waitUntil?: Function } | undefined} ctx
 * @param {{ pages: Record<string, { b: string, c: string, e: string, thema?: boolean }>, baseCsp: string, count?: typeof countPageView }} site
 */
export function handleSeite(req, ctx, { pages, baseCsp, count = countPageView }) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const url = new URL(req.url);
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return new Response('Ungültige Adresse', { status: 400 }); // kaputtes %-Zeichen darf keinen Serverfehler auslösen
  }
  // Manche Geräte raten Namen für das Startbildschirm-Symbol (…-167x167.png); die zwei üblichen liegen als Datei bereit.
  if (/^\/apple-touch-icon(?:-\d{2,3}x\d{2,3})?(?:-precomposed)?\.png$/.test(path)) return redirect(301, `${url.origin}/icon-180.png`);

  const hit = resolvePage(path, pages);
  const page = hit && pages[hit.file || hit.page];
  const origin = withoutWww(url, page);
  // Die Seiten-Adressen enthalten nur ASCII; das Ziel ist immer eine eigene, bekannte Seite (nie eine fremde Adresse)
  if (hit && (hit.to || origin !== url.origin)) return redirect(301, origin + (hit.to || path) + url.search);

  if (!hit) {
    // Unbekannte Adresse: Seiten bekommen die eigene 404-Seite, Dateien (Bilder, Skripte …) nur kurzen Text.
    const html = (req.headers.get('accept') || '').includes('text/html');
    if (html && !isScan(path)) count(req, ctx, '404');
    const nf = html ? pages['/404.html'].b : 'Nicht gefunden';
    return secure(new Response(req.method === 'HEAD' ? null : nf, { status: 404, headers: { 'content-type': html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } }), html ? pages['/404.html'].c : baseCsp);
  }

  // Zählen kommt vor dem 304: Auch wer die Seite schon im Browser hat, ruft sie auf.
  if (path === '/' || page.thema) count(req, ctx, path, { search: url.search });
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', etag: `W/"${page.e}"` };
  if (path === '/datei' || path === '/blatt') headers['x-robots-tag'] = 'noindex, nofollow';
  if (path.startsWith('/dashboard/')) Object.assign(headers, { 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
  if (etagMatches(req.headers.get('if-none-match'), page.e)) {
    delete headers['content-type'];
    return secure(new Response(null, { status: 304, headers }), page.c);
  }
  return secure(new Response(req.method === 'HEAD' ? null : page.b, { headers }), page.c);
}

const bytes = new Map();
function decode(f) {
  let u = bytes.get(f);
  if (!u) bytes.set(f, (u = Uint8Array.from(atob(f.b), (c) => c.charCodeAt(0))));
  return u;
}

/**
 * CSS, JS, Bilder … aus dem Worker selbst (nur im Bau mit --im-worker, sonst liefert Cloudflare sie als statische Dateien aus).
 * files: { '/css/app.css': { b: base64, e: ETag, h: Header }, … } → Response | null (gibt es hier nicht)
 */
export function handleDatei(req, files) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  const path = new URL(req.url).pathname;
  const f = Object.hasOwn(files, path) && files[path];
  if (!f) return null;
  const headers = { ...f.h, etag: `W/"${f.e}"` };
  if (etagMatches(req.headers.get('if-none-match'), f.e)) {
    delete headers['content-type'];
    return new Response(null, { status: 304, headers });
  }
  return new Response(req.method === 'HEAD' ? null : decode(f), { headers });
}
