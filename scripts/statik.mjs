// Welche Dateien gehen als statische Dateien direkt zu Cloudflare, und mit welchen Headern?
//
// Der Gratis-Tarif erlaubt 100.000 Worker-Anfragen am Tag; Anfragen an statische Dateien sind frei und zählen nicht.
// Ein Besuch lädt rund 70 Dateien, davon ist nur die HTML-Seite ein Fall für den Worker (CSP mit Hashes, Zähler, 301, 404).
//
// Zusammenspiel (wrangler.jsonc → assets): Cloudflare sucht zuerst eine statische Datei mit genau diesem Pfad. Gibt es
// keine, läuft der Worker (not_found_handling „none“). Deshalb darf KEINE HTML-Datei unter dist/static liegen: Sie ginge
// am Worker vorbei. ETag und 304 macht Cloudflare bei statischen Dateien selbst. Header kommen aus der Datei _headers:
// Regeln gelten nach Alphabet des Musters („/*“ vor „/img/*“); ein zweites Setzen hängt mit Komma an, deshalb erst „! Name“.
import { SECURITY_HEADERS } from './security-headers.mjs';

/** Einträge der Website (Dateien und Ordner im Projekt). HTML geht in den Worker, der Rest wird statisch. */
export const SITE = ['index.html', '404.html', 'pro-danke.html', 'pro-bedingungen.html', 'impressum.html', 'datenschutz.html', 'agb.html', 'kontakt.html', 'lernzettel.html', 'chatgpt.html', 'datei.html', 'blatt.html', 'goodnotes.html', 'mathe.html', 'arbeitsblatt.html', 'mindmap.html', 'eigene-handschrift.html', 'handschrift-generator.html', 'schreibschrift.html', 'abi-lernzettel.html', 'vergleich.html', 'wenn-schreiben-schwerfaellt.html', 'lehrkraefte.html', 'lizenzen.txt', 'en', 'sitemap.xml', 'robots.txt', 'dashboard', 'css', 'js', 'img', 'templates', 'icon.svg', 'icon-180.png', 'icon-512.png', 'favicon.ico', 'manifest.webmanifest', 'sw.js', '.well-known'];

/** Keine Themenseiten (werden auf www nicht umgeleitet und nicht einzeln gezählt); jede andere HTML-Datei ist eine. */
const APP_PAGES = ['/index.html', '/404.html', '/pro-danke.html', '/pro-bedingungen.html', '/impressum.html', '/datenschutz.html', '/agb.html', '/kontakt.html', '/en/contact.html', '/datei.html', '/blatt.html'];
export const isThema = (path) => !APP_PAGES.includes(path) && !path.startsWith('/dashboard/');

/** Unter welchen Namen Geräte das Symbol sonst noch suchen (Rest: scripts/seiten-handler.mjs) */
export const ICON_COPIES = { '/apple-touch-icon.png': '/icon-180.png', '/apple-touch-icon-precomposed.png': '/icon-180.png' };

/** Grenzen von Cloudflare: 25 MiB je Datei, 20.000 Dateien (Gratis-Tarif), 100 Regeln, 2.000 Zeichen je Zeile in _headers */
export const LIMITS = { bytes: 25 * 1024 * 1024, files: 20_000, rules: 100, line: 2000 };

const DAY = 86400;
const cache = (s) => ({ 'Cache-Control': s });
const FOREIGN = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
const NO_INDEX = 'noindex, nofollow';

/** Regeln für die Datei _headers. Alles bekommt dieselben Sicherheits-Header wie die Antworten des Workers. */
function headerRules(csp) {
  return {
    // Kein Cache-Control: Cloudflare schickt dann „public, max-age=0, must-revalidate“. CSS und JS haben keine Version im
    // Namen; würde der Browser sie ohne Nachfrage benutzen, passten nach einem Update alte und neue Teile nicht zusammen.
    '/*': { ...SECURITY_HEADERS, 'content-security-policy': csp },
    '/*.css': { 'Content-Type': 'text/css; charset=utf-8' },
    '/*.js': { 'Content-Type': 'text/javascript; charset=utf-8' },
    // Die Karte „Arbeitsblatt“ in ChatGPT und Claude (scripts/chat/blatt.js) lädt das Programm von hier: ohne diese Erlaubnis
    // verweigert der Browser es auf fremden Seiten. Es sind öffentliche Dateien ohne Nutzerdaten.
    '/js/*': FOREIGN,
    '/templates/*': FOREIGN,
    '/*.txt': { 'Content-Type': 'text/plain; charset=utf-8' },
    '/*.xml': { 'Content-Type': 'application/xml; charset=utf-8' },
    '/*.goodnotes': { 'Content-Type': 'application/octet-stream' },
    '/dashboard/*': { '! referrer-policy': '', 'referrer-policy': 'no-referrer', 'x-robots-tag': NO_INDEX },
    // Schrift, Symbole und Bilder ändern sich selten und hängen nicht vom Programm ab
    '/css/fonts/*': cache(`public, max-age=${30 * DAY}`),
    '/favicon.ico': cache(`public, max-age=${7 * DAY}`),
    '/apple-touch-icon*': cache(`public, max-age=${7 * DAY}`),
    '/img/*': cache(`public, max-age=${DAY}, stale-while-revalidate=${7 * DAY}`),
    // Version steht im Ordnernamen
    '/lib/*': { ...cache(`public, max-age=${365 * DAY}, immutable`), ...FOREIGN },
    '/models/*': { ...cache(`public, max-age=${7 * DAY}`), ...FOREIGN, '! content-security-policy': '', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" },
    // Testseite nicht in Suchmaschinen (dieselben Dateien wie auf der echten Seite, wrangler.test.jsonc)
    'https://test.deinehandschrift.com/*': { 'x-robots-tag': NO_INDEX },
  };
}

/** Dieselben Regeln für eine einzelne Datei ausgerechnet: { 'content-type': … }. Braucht der Bau mit --im-worker. */
export function headersFor(path, csp) {
  const out = {};
  for (const [pattern, h] of Object.entries(headerRules(csp))) {
    if (pattern.startsWith('https:') || !new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`).test(path)) continue;
    for (const [k, v] of Object.entries(h)) if (!k.startsWith('!')) out[k.toLowerCase()] = v;
  }
  return { 'content-type': TYPES[path.slice(path.lastIndexOf('.'))] || 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', ...out };
}
const TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

/** Inhalt der Datei _headers */
export function headersFile(csp) {
  const rules = headerRules(csp);
  const text = Object.entries(rules)
    .map(([pattern, h]) => `${pattern}\n${Object.entries(h).map(([k, v]) => (k.startsWith('!') ? `  ${k}` : `  ${k}: ${v}`)).join('\n')}\n`)
    .join('\n');
  if (Object.keys(rules).length > LIMITS.rules) throw new Error('_headers: zu viele Regeln');
  for (const line of text.split('\n')) if (line.length > LIMITS.line) throw new Error(`_headers: Zeile zu lang (${line.length} von ${LIMITS.line} Zeichen): ${line.slice(0, 60)}…`);
  return text;
}
