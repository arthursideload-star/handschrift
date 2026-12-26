// Builds the Cloudflare Worker that serves deinehandschrift.com: all site files are
// inlined into one module (dist/worker.js); models for on-device OCR go to dist/static (Cloudflare static assets).
// Deploy: node scripts/fetch-models.mjs && node scripts/build-worker.mjs && npx wrangler deploy
// (GitHub Pages serves the same files as a fallback address, see .github/workflows/deploy.yml.)
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCsp, SECURITY_HEADERS } from './security-headers.mjs';
import { inlineScriptHashes } from './csp-hash.mjs';
import { widgetHtml } from './chat/build.mjs';
const DOWNLOAD = readFileSync(new URL('./download-handler.mjs', import.meta.url), 'utf8').replace('export async function', 'async function');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.xml': 'application/xml; charset=utf-8' };
const files = {};
const walk = (dir, base = '') => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n), rel = base + '/' + n;
    if (statSync(p).isDirectory()) walk(p, rel);
    else files[rel] = { t: TYPES[extname(n)] || 'application/octet-stream', b: readFileSync(p).toString('base64') };
  }
};
const ROOT = fileURLToPath(new URL('..', import.meta.url)); // .pathname ging unter Windows schief („/C:/…“)
const SITE = ['index.html', '404.html', 'impressum.html', 'datenschutz.html', 'agb.html', 'kontakt.html', 'lernzettel.html', 'chatgpt.html', 'datei.html', 'goodnotes.html', 'mathe.html', 'arbeitsblatt.html', 'mindmap.html', 'eigene-handschrift.html', 'handschrift-generator.html', 'schreibschrift.html', 'abi-lernzettel.html', 'vergleich.html', 'wenn-schreiben-schwerfaellt.html', 'lehrkraefte.html', 'lizenzen.txt', 'en', 'sitemap.xml', 'robots.txt', 'dashboard', 'css', 'js', 'img', 'templates', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest', 'sw.js', '.well-known'];
for (const item of SITE) {
  const p = join(ROOT, item);
  if (statSync(p).isDirectory()) walk(p, '/' + item);
  else files['/' + item] = { t: TYPES[extname(item)] || 'application/octet-stream', b: readFileSync(p).toString('base64') };
}
// Content-Security-Policy je Seite: Inline-Skripte nur mit genau ihrem Hash (scripts/security-headers.mjs).
const BASE_CSP = buildCsp();
for (const [path, f] of Object.entries(files)) {
  if (f.t.startsWith('text/html')) f.c = buildCsp({ scriptHashes: inlineScriptHashes(Buffer.from(f.b, 'base64').toString('utf8')) });
}
// /api/tafel (Foto → Handschrift) bindet das Anthropic-SDK ein: echtes import, wrangler bündelt es (esbuild).
// Seitenaufrufe für die Zentrale: scripts/pageviews.mjs (nur eine Zahl pro Stunde und Seite, keine Personendaten).
// /api/besucher (iPhone-Widget „Besucher“): scripts/besucher-api.mjs, nur Summen, ohne Login.
const src = `import { handleTafel } from '../scripts/tafel-handler.mjs';
import { handleBlatt } from '../scripts/blatt-handler.mjs';
import { handleKontakt } from '../scripts/kontakt-handler.mjs';
import { handleBesucher } from '../scripts/besucher-api.mjs';
import { countPageView } from '../scripts/pageviews.mjs';
import { handleZahlen } from '../scripts/zahlen-handler.mjs';
import { handleMcp } from '../scripts/mcp-handler.mjs';
import { handleChat } from '../scripts/chat-handler.mjs';
import { handleChatBild } from '../scripts/chat-bilder.mjs';
import { handleChatDatei, handleChatZahlen } from '../scripts/chat-export.mjs';
import { secure } from '../scripts/security-headers.mjs';
const CHAT_WIDGET = ${JSON.stringify(widgetHtml())}; // Ansicht im Chat (scripts/chat/)
const BASE_CSP = ${JSON.stringify(BASE_CSP)};
const FILES = ${JSON.stringify(files)};
${DOWNLOAD}
const cache = new Map();
function body(f) {
  let u = cache.get(f);
  if (!u) { const s = atob(f.b); u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); cache.set(f, u); }
  return u;
}
async function handle(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/_download') return handleDownload(req);
    if (url.pathname === '/api/tafel') return handleTafel(req, env);
    if (url.pathname === '/api/blatt-ocr') return handleBlatt(req, env);
    if (url.pathname === '/api/kontakt') return handleKontakt(req, env);
    if (url.pathname === '/zahlen.json') return handleZahlen(req, ctx); // Summen fürs iPhone-Widget (supabase/widget.sql)
    if (url.pathname === '/api/besucher') return handleBesucher(req);
    if (url.pathname === '/api/chat') return handleChat(req, env); // persönliche Adresse für den Chat
    if (url.pathname.startsWith('/api/chat-bild')) return handleChatBild(req, env); // Bilder für den Chat (1 Stunde) und von Wikimedia Commons
    if (url.pathname === '/api/chat-datei') return handleChatDatei(req, env); // Dateien aus dem Chat (js/datei.js)
    if (url.pathname === '/api/chat-zahlen') return handleChatZahlen(req, env); // Exporte im Chat für die Zentrale
    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) return handleMcp(req, env, CHAT_WIDGET); // ChatGPT und Claude verbinden (scripts/mcp-handler.mjs)
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return new Response('Ungültige Adresse', { status: 400 }); } // kaputtes %-Zeichen darf keinen Serverfehler auslösen
    if (path === '/en') return new Response(null, { status: 301, headers: { location: url.origin + '/en/' } });
    if (path === '/dashboard') return new Response(null, { status: 301, headers: { location: url.origin + '/dashboard/' } }); // (Response.redirect hätte unveränderliche Header)
    if (path.endsWith('/')) path += 'index.html';
    const f = FILES[path] || FILES[path + '.html']; // /impressum → impressum.html
    if (!f) {
      // Unbekannte Adresse: Seiten bekommen die eigene 404-Seite, Dateien (Bilder, Skripte …) nur kurzen Text.
      const page = (req.headers.get('accept') || '').includes('text/html');
      if (page) countPageView(req, ctx, '404');
      const nf = page ? body(FILES['/404.html']) : 'Nicht gefunden';
      return secure(new Response(req.method === 'HEAD' ? null : nf, { status: 404, headers: { 'content-type': page ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } }), page ? FILES['/404.html'].c : BASE_CSP);
    }
    if (path === '/index.html') countPageView(req, ctx, '/');
    const headers = { 'content-type': f.t, 'cache-control': 'public, max-age=0, must-revalidate', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
    if (path === '/datei') headers['x-robots-tag'] = 'noindex, nofollow';
    if (path.startsWith('/dashboard/')) Object.assign(headers, { 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
    return secure(new Response(req.method === 'HEAD' ? null : body(f), { headers }), f.c || BASE_CSP);
}
export default {
  async fetch(req, env, ctx) {
    // secure() setzt nur fehlende Header: Seiten haben ihre eigene CSP (mit Hashes), alles andere bekommt die Grundregel.
    const res = secure(await handle(req, env, ctx), BASE_CSP);
    if (new URL(req.url).hostname.startsWith('test.')) res.headers.set('x-robots-tag', 'noindex, nofollow'); // Testseite nicht in Suchmaschinen
    return res;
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
const sec = Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`).join('\n');
writeFileSync(join(STATIC, '_headers'), `/models/*\n  Cache-Control: public, max-age=604800\n${sec}\n  Content-Security-Policy: default-src 'none'; frame-ancestors 'none'\n`);
if (modelBytes) console.log('Modelle für /models/:', (modelBytes / 1e6).toFixed(1), 'MB');
else console.warn('Hinweis: models/ fehlt (node scripts/fetch-models.mjs) – die App lädt die Erkennung dann von jsDelivr/Hugging Face.');
