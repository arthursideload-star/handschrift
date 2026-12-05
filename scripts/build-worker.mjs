// Builds the Cloudflare Worker that serves deinehandschrift.com: all site files are
// inlined into one module (dist/worker.js). Deploy: node scripts/build-worker.mjs && npx wrangler deploy
// (The site lives ONLY on deinehandschrift.com – GitHub Pages is not used any more.)
//
// Also done here:
//  - sw.js gets its VERSION (hash of all shipped files) and its SHELL list (all app files) injected,
//    so a new build always activates a new service worker – no manual version numbers.
//  - every file gets an ETag (content hash) → 304 Not Modified instead of re-sending ~600 KB.
//  - security headers (CSP etc.) on every response, see HEADERS below.
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash } from 'node:crypto';
const DOWNLOAD = readFileSync(new URL('./download-handler.mjs', import.meta.url), 'utf8').replace('export async function', 'async function');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const ROOT = new URL('..', import.meta.url).pathname;
const SITE = ['index.html', 'impressum.html', 'datenschutz.html', 'dashboard', 'css', 'js', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest', 'robots.txt', 'sw.js'];

// ---- collect files
const raw = {}; // path -> Buffer
const walk = (dir, base) => {
  for (const n of readdirSync(dir).sort()) {
    if (n.startsWith('.')) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, base + '/' + n);
    else raw[base + '/' + n] = readFileSync(p);
  }
};
for (const item of SITE) {
  const p = join(ROOT, item);
  if (statSync(p).isDirectory()) walk(p, '/' + item);
  else raw['/' + item] = readFileSync(p);
}

// ---- service worker: inject version + shell list
const sha = (...parts) => {
  const h = createHash('sha256');
  for (const x of parts) h.update(x);
  return h.digest('hex');
};
const others = Object.keys(raw).filter((k) => k !== '/sw.js').sort();
const VERSION = 'b' + sha(...others.flatMap((k) => [k, '\0', raw[k], '\0']), raw['/sw.js']).slice(0, 10);
const SHELL = ['/', ...others.filter((k) => !k.startsWith('/dashboard/') && k !== '/index.html' && k !== '/robots.txt')];
let sw = raw['/sw.js'].toString('utf8');
if (!/^const VERSION = '[^']*';$/m.test(sw) || !/^const SHELL = \[[^\n]*\];$/m.test(sw)) throw new Error('sw.js: VERSION/SHELL lines not found');
sw = sw.replace(/^const VERSION = '[^']*';$/m, `const VERSION = '${VERSION}';`).replace(/^const SHELL = \[[^\n]*\];$/m, `const SHELL = ${JSON.stringify(SHELL)};`);
raw['/sw.js'] = Buffer.from(sw);

const files = {};
for (const [k, buf] of Object.entries(raw)) {
  files[k] = { t: TYPES[extname(k)] || 'application/octet-stream', e: '"' + sha(buf).slice(0, 24) + '"', b: buf.toString('base64') };
}

const src = `const FILES = ${JSON.stringify(files)};
${DOWNLOAD}
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'",
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "connect-src 'self' https://bzoqgzvnoxiygxulncjp.supabase.co wss://bzoqgzvnoxiygxulncjp.supabase.co https://cdn.jsdelivr.net",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const SECURITY = {
  'content-security-policy': CSP,
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'strict-transport-security': 'max-age=31536000',
};
function secure(res, extra) {
  const h = new Headers(SECURITY); // the response's own headers (e.g. dashboard referrer-policy) win over the defaults
  res.headers.forEach((v, k) => h.set(k, v));
  if (extra) for (const k in extra) h.set(k, extra[k]);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
const text = (status, msg, extra) => secure(new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...extra } }));
const cache = new Map();
function body(f) {
  let u = cache.get(f);
  if (!u) { const s = atob(f.b); u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); cache.set(f, u); }
  return u;
}
const BLOCKED = /^\\/(tests|supabase|scripts|\\.git|node_modules|dist)(\\/|$)/i;
export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/_download') {
      // the download is shown in a hidden iframe of our own page, so it must stay frameable by us (not by others)
      return secure(await handleDownload(req), { 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'Method not allowed', { allow: 'GET, HEAD' });
    let path;
    try { path = decodeURIComponent(url.pathname); } catch (_) { return text(400, 'Ungültige Adresse'); }
    if (path === '/dashboard') return secure(new Response(null, { status: 301, headers: { location: url.origin + '/dashboard/' } }));
    if (path.endsWith('/')) path += 'index.html';
    let f = BLOCKED.test(path) ? null : FILES[path];
    // SPA fallback only for app routes without a file extension
    if (!f && !BLOCKED.test(path) && !/\\.[a-z0-9]+$/i.test(path) && !path.startsWith('/dashboard/')) f = FILES['/index.html'];
    if (!f) return text(404, 'Nicht gefunden');
    const headers = { 'content-type': f.t, etag: f.e, 'cache-control': 'public, max-age=0, must-revalidate' };
    if (path.startsWith('/dashboard/')) Object.assign(headers, { 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
    const inm = req.headers.get('if-none-match');
    if (inm && (inm.trim() === '*' || inm.split(',').some((t) => t.trim().replace(/^W\\//, '') === f.e))) return secure(new Response(null, { status: 304, headers }));
    return secure(new Response(req.method === 'HEAD' ? null : body(f), { headers }));
  },
};
`;
const out = join(ROOT, 'dist');
if (!existsSync(out)) mkdirSync(out);
writeFileSync(join(out, 'worker.js'), src);
console.log(Object.keys(files).length, 'files', (src.length / 1024).toFixed(0), 'KB', 'version', VERSION);
