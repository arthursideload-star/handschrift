// Builds the Cloudflare Worker that serves deinehandschrift.com: all site files are
// inlined into one module (dist/worker.js); models for on-device OCR go to dist/static (Cloudflare static assets).
// Deploy: node scripts/fetch-models.mjs && node scripts/build-worker.mjs && npx wrangler deploy
// (GitHub Pages serves the same files as a fallback address, see .github/workflows/deploy.yml.)
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const DOWNLOAD = readFileSync(new URL('./download-handler.mjs', import.meta.url), 'utf8').replace('export async function', 'async function');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const files = {};
const walk = (dir, base = '') => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n), rel = base + '/' + n;
    if (statSync(p).isDirectory()) walk(p, rel);
    else files[rel] = { t: TYPES[extname(n)] || 'application/octet-stream', b: readFileSync(p).toString('base64') };
  }
};
const ROOT = fileURLToPath(new URL('..', import.meta.url)); // .pathname ging unter Windows schief („/C:/…“)
const SITE = ['index.html', '404.html', 'dashboard', 'css', 'js', 'img', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest', 'sw.js'];
for (const item of SITE) {
  const p = join(ROOT, item);
  if (statSync(p).isDirectory()) walk(p, '/' + item);
  else files['/' + item] = { t: TYPES[extname(item)] || 'application/octet-stream', b: readFileSync(p).toString('base64') };
}
// /api/tafel (Foto → Handschrift) bindet das Anthropic-SDK ein: echtes import, wrangler bündelt es (esbuild).
// Seitenaufrufe für die Zentrale: scripts/pageviews.mjs (nur eine Zahl pro Stunde und Seite, keine Personendaten).
const src = `import { handleTafel } from '../scripts/tafel-handler.mjs';
import { countPageView } from '../scripts/pageviews.mjs';
const FILES = ${JSON.stringify(files)};
${DOWNLOAD}
const ROBOTS = 'User-agent: *\\nAllow: /\\nDisallow: /dashboard/\\n';
const ALIASES = { '/favicon.ico': '/icon-180.png', '/apple-touch-icon.png': '/icon-180.png', '/apple-touch-icon-precomposed.png': '/icon-180.png' };
const cache = new Map();
function body(f) {
  let u = cache.get(f);
  if (!u) { const s = atob(f.b); u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); cache.set(f, u); }
  return u;
}
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Immer HTTPS: über http:// liefen weder Service Worker (Offline) noch sichere Browser-Funktionen. Ersetzt die
    // Cloudflare-Einstellung „Always Use HTTPS“ (war aus). 308 behält Methode und Inhalt bei.
    if (url.protocol === 'http:' && !/^(localhost|127\\.0\\.0\\.1)$/.test(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }
    if (url.pathname === '/_download') return handleDownload(req);
    if (url.pathname === '/api/tafel') return handleTafel(req, env);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path;
    try {
      path = decodeURIComponent(url.pathname);
    } catch (_) {
      path = url.pathname; // kaputte %-Folge: nicht abstürzen (sonst Cloudflare-Fehlerseite), sondern normale 404
    }
    if (path === '/dashboard') return Response.redirect(url.origin + '/dashboard/', 301);
    if (path === '/robots.txt') return new Response(req.method === 'HEAD' ? null : ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
    if (path.endsWith('/')) path += 'index.html';
    // Browser fragen diese Symbole von selbst ab (ohne Link in der Seite) – bisher jedes Mal eine 404.
    path = ALIASES[path] || path;
    const f = FILES[path];
    if (!f) {
      // Unbekannte Adresse: Seiten bekommen die eigene 404-Seite, Dateien (Bilder, Skripte …) nur kurzen Text.
      const page = (req.headers.get('accept') || '').includes('text/html');
      if (page) countPageView(req, ctx, '404');
      const nf = page ? body(FILES['/404.html']) : 'Nicht gefunden';
      return new Response(req.method === 'HEAD' ? null : nf, { status: 404, headers: { 'content-type': page ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
    }
    if (path === '/index.html') countPageView(req, ctx, '/');
    const headers = { 'content-type': f.t, 'cache-control': 'public, max-age=0, must-revalidate', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
    if (path.startsWith('/dashboard/')) Object.assign(headers, { 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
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
