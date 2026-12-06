// Builds the Cloudflare Worker that serves deinehandschrift.com: all site files are
// inlined into one module (dist/worker.js). Deploy: node scripts/build-worker.mjs && npx wrangler deploy
// (The site lives ONLY on deinehandschrift.com – GitHub Pages is not used any more.)
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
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
const ROOT = new URL('..', import.meta.url).pathname;
const SITE = ['index.html', 'dashboard', 'css', 'js', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest', 'sw.js'];
for (const item of SITE) {
  const p = join(ROOT, item);
  if (statSync(p).isDirectory()) walk(p, '/' + item);
  else files['/' + item] = { t: TYPES[extname(item)] || 'application/octet-stream', b: readFileSync(p).toString('base64') };
}
// /api/tafel (Foto → Handschrift) bindet das Anthropic-SDK ein: echtes import, wrangler bündelt es (esbuild).
const src = `import { handleTafel } from '../scripts/tafel-handler.mjs';
const FILES = ${JSON.stringify(files)};
${DOWNLOAD}
const cache = new Map();
function body(f) {
  let u = cache.get(f);
  if (!u) { const s = atob(f.b); u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); cache.set(f, u); }
  return u;
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/_download') return handleDownload(req);
    if (url.pathname === '/api/tafel') return handleTafel(req, env);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path = decodeURIComponent(url.pathname);
    if (path === '/dashboard') return Response.redirect(url.origin + '/dashboard/', 301);
    if (path.endsWith('/')) path += 'index.html';
    let f = FILES[path];
    if (!f && !/\\.[a-z0-9]+$/i.test(path)) f = FILES['/index.html'];
    if (!f) return new Response('Nicht gefunden', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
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
