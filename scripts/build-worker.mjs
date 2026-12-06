// Builds the Cloudflare Worker that serves deinehandschrift.com: all site files are
// inlined into one module (dist/worker.js). Deploy: node scripts/build-worker.mjs && npx wrangler deploy
// (The site lives ONLY on deinehandschrift.com – GitHub Pages is not used any more.)
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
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
const src = `const FILES = ${JSON.stringify(files)};
${DOWNLOAD}
const cache = new Map();
function body(f) {
  let u = cache.get(f);
  if (!u) { const s = atob(f.b); u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); cache.set(f, u); }
  return u;
}
export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/_download') return handleDownload(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path = decodeURIComponent(url.pathname);
    if (path === '/dashboard') return Response.redirect(url.origin + '/dashboard/', 301);
    if (path.endsWith('/')) path += 'index.html';
    const f = FILES[path];
    if (!f) {
      // Unbekannte Adresse: Seiten bekommen die eigene 404-Seite, Dateien (Bilder, Skripte …) nur kurzen Text.
      const page = (req.headers.get('accept') || '').includes('text/html');
      const nf = page ? body(FILES['/404.html']) : 'Nicht gefunden';
      return new Response(req.method === 'HEAD' ? null : nf, { status: 404, headers: { 'content-type': page ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
    }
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
