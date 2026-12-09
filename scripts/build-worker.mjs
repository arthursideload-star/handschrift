// Builds the Cloudflare Worker that serves deinehandschrift.com: all site files are
// inlined into one module (dist/worker.js); models for on-device OCR go to dist/static (Cloudflare static assets).
// Deploy: node scripts/fetch-models.mjs && node scripts/build-worker.mjs && npx wrangler deploy
// (GitHub Pages serves the same files as a fallback address, see .github/workflows/deploy.yml.)
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { securityHeaders } from './security-headers.mjs';
const DOWNLOAD = readFileSync(new URL('./download-handler.mjs', import.meta.url), 'utf8').replace('export async function', 'async function');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const files = {};
// Sicherheits-Header (CSP, X-Frame-Options …) kommen aus scripts/security-headers.mjs und werden hier je Datei vorab
// berechnet (die Hashes der Inline-Skripte aus dem echten HTML). Gleiche Header-Sätze werden nur einmal abgelegt (HEADERS),
// jede Datei verweist per Index (h) darauf.
const HEADERS = [];
function addFile(rel, p, name) {
  const buf = readFileSync(p);
  const t = TYPES[extname(name)] || 'application/octet-stream';
  const h = JSON.stringify(securityHeaders(rel, t, t.startsWith('text/html') ? buf.toString('utf8') : ''));
  let i = HEADERS.indexOf(h);
  if (i < 0) i = HEADERS.push(h) - 1;
  files[rel] = { t, h: i, b: buf.toString('base64') };
}
const walk = (dir, base = '') => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n), rel = base + '/' + n;
    if (statSync(p).isDirectory()) walk(p, rel);
    else addFile(rel, p, n);
  }
};
const ROOT = fileURLToPath(new URL('..', import.meta.url)); // .pathname ging unter Windows schief („/C:/…“)
const SITE = ['index.html', '404.html', 'impressum.html', 'datenschutz.html', 'agb.html', 'kontakt.html', 'dashboard', 'css', 'js', 'img', 'templates', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest', 'sw.js'];
for (const item of SITE) {
  const p = join(ROOT, item);
  if (statSync(p).isDirectory()) walk(p, '/' + item);
  else addFile('/' + item, p, item);
}
// /api/tafel (Foto → Handschrift) bindet das Anthropic-SDK ein: echtes import, wrangler bündelt es (esbuild).
// Seitenaufrufe für die Zentrale: scripts/pageviews.mjs (nur eine Zahl pro Stunde und Seite, keine Personendaten).
const src = `import { handleTafel } from '../scripts/tafel-handler.mjs';
import { handleKontakt } from '../scripts/kontakt-handler.mjs';
import { countPageView } from '../scripts/pageviews.mjs';
const FILES = ${JSON.stringify(files)};
const HEADERS = ${JSON.stringify(HEADERS.map((h) => JSON.parse(h)))};
${DOWNLOAD}
const cache = new Map();
function body(f) {
  let u = cache.get(f);
  if (!u) { const s = atob(f.b); u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); cache.set(f, u); }
  return u;
}
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/_download') return handleDownload(req);
    if (url.pathname === '/api/tafel') return handleTafel(req, env);
    if (url.pathname === '/api/kontakt') return handleKontakt(req, env);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path = decodeURIComponent(url.pathname);
    if (path === '/dashboard') return Response.redirect(url.origin + '/dashboard/', 301);
    if (path.endsWith('/')) path += 'index.html';
    const f = FILES[path] || FILES[path + '.html']; // /impressum → impressum.html
    if (!f) {
      // Unbekannte Adresse: Seiten bekommen die eigene 404-Seite, Dateien (Bilder, Skripte …) nur kurzen Text.
      const page = (req.headers.get('accept') || '').includes('text/html');
      if (page) countPageView(req, ctx, '404');
      const nf = page ? body(FILES['/404.html']) : 'Nicht gefunden';
      // Die 404-Seite bekommt dieselben Sicherheits-Header wie 404.html (CSP mit den Hashes ihrer Inline-Skripte, X-Frame-Options).
      const sec = page ? HEADERS[FILES['/404.html'].h] : { 'x-content-type-options': 'nosniff' };
      return new Response(req.method === 'HEAD' ? null : nf, { status: 404, headers: { ...sec, 'content-type': page ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }
    if (path === '/index.html') countPageView(req, ctx, '/');
    const headers = { ...HEADERS[f.h], 'content-type': f.t, 'cache-control': 'public, max-age=0, must-revalidate' };
    return new Response(req.method === 'HEAD' ? null : body(f), { headers });
  },
};
`;
const out = join(ROOT, 'dist');
if (!existsSync(out)) mkdirSync(out);
writeFileSync(join(out, 'worker.js'), src);
console.log(Object.keys(files).length, 'files', (src.length / 1024).toFixed(0), 'KB');

// Erkennung auf dem Gerät: Laufzeit und Modelle (~46 MB, je Datei < 25 MiB) passen nicht in den Worker. Sie gehen als
// statische Dateien zu Cloudflare (wrangler.jsonc → assets, kostenlos, ohne den Worker aufzurufen) unter /models/.
// Quelle: models/ (node scripts/fetch-models.mjs). Fehlt der Ordner, lädt die App sie aus den öffentlichen Quellen.
const STATIC = join(out, 'static');
rmSync(STATIC, { recursive: true, force: true });
mkdirSync(join(STATIC, 'models'), { recursive: true });
const MODELS = join(ROOT, 'models');
let modelBytes = 0;
if (existsSync(MODELS)) {
  for (const n of readdirSync(MODELS)) {
    if (!/\.(onnx|wasm|mjs|txt)$/.test(n)) continue;
    const size = statSync(join(MODELS, n)).size;
    if (size > 25 * 1024 * 1024) throw new Error(`${n} ist größer als 25 MiB (Grenze für statische Dateien bei Cloudflare)`);
    copyFileSync(join(MODELS, n), join(STATIC, 'models', n));
    modelBytes += size;
  }
}
writeFileSync(join(STATIC, '_headers'), '/models/*\n  Cache-Control: public, max-age=604800\n  X-Content-Type-Options: nosniff\n');
if (modelBytes) console.log('Modelle für /models/:', (modelBytes / 1e6).toFixed(1), 'MB');
else console.warn('Hinweis: models/ fehlt (node scripts/fetch-models.mjs) – die App lädt die Erkennung dann von jsDelivr/Hugging Face.');
