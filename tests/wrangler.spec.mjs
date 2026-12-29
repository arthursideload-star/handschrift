// Prüft die Auslieferung in Cloudflares Laufzeit (lokal, ohne Konto und ohne Hochladen):  node tests/wrangler.spec.mjs [Port]
// Baut dist/ neu, startet „wrangler dev“ und prüft statische Dateien, Seiten und die PDF-/Texterkennung unter der echten CSP.
// Braucht wrangler (npm install), Playwright und die Dateien aus node scripts/fetch-models.mjs.
// Achtung: nie mit dem User-Agent eines echten Browsers aufrufen, sonst zählt der Seitenzähler mit.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { SECURITY_HEADERS } from '../scripts/security-headers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
assert.ok(existsSync(`${ROOT}lib`), 'Erst node scripts/fetch-models.mjs ausführen');
const PORT = Number(process.argv[2]) || 4296, U = `http://localhost:${PORT}`;
execFileSync(process.execPath, ['scripts/build-worker.mjs'], { cwd: ROOT, stdio: 'ignore' });
const srv = spawn(`${ROOT}node_modules/.bin/wrangler`, ['dev', '--port', String(PORT), '--inspector-port', String(PORT + 5000), '--show-interactive-dev-session=false'], { cwd: ROOT, stdio: 'ignore', detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
const stop = () => { try { process.kill(-srv.pid); } catch (_) { /* schon beendet */ } };
process.on('exit', stop);
const get = (path, headers = {}) => fetch(U + path, { redirect: 'manual', headers: { 'user-agent': 'curl/8', accept: 'text/html', ...headers } });
for (let i = 0; ; i++) {
  if (await get('/robots.txt').then((r) => r.ok, () => false)) break;
  if (i > 120) throw new Error('wrangler dev startet nicht');
  await new Promise((r) => setTimeout(r, 500));
}

// ------------------------------------------------------------------ statische Dateien
for (const [path, type, cache] of [['/js/main.js', /javascript/, /max-age=0, must-revalidate/], ['/css/app.css', /text\/css/, /max-age=0, must-revalidate/], ['/sw.js', /javascript/, /max-age=0|no-cache/], ['/favicon.ico', /image/, /max-age=\d{4,}/], ['/apple-touch-icon.png', /image\/png/, /max-age=\d{4,}/], ['/css/fonts/caveat-700.woff2', /font\/woff2/, /max-age=\d{4,}/]]) {
  const r = await get(path, { accept: '*/*' });
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get('content-type'), type, path);
  assert.match(r.headers.get('cache-control'), cache, path);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.equal(r.headers.get(k), v, `${path} ${k}`);
  assert.match(r.headers.get('content-security-policy'), /^default-src/);
  const again = await get(path, { accept: '*/*', 'if-none-match': r.headers.get('etag') });
  assert.equal(again.status, 304, `${path} 304`);
}
console.log('✓ Statische Dateien: Typ, Cache, Sicherheits-Header, 304');

// ------------------------------------------------------------------ Seiten kommen aus dem Worker
for (const path of ['/', '/goodnotes', '/en/', '/dashboard/', '/datei', '/blatt', '/impressum']) {
  const r = await get(path);
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get('etag'), /^W\//, `${path} kommt aus dem Worker`);
  assert.equal((await get(path, { 'if-none-match': r.headers.get('etag') })).status, 304, path);
}
for (const [from, to] of [['/index.html', '/'], ['/goodnotes.html?k=a', '/goodnotes?k=a'], ['/chatgpt/', '/chatgpt']]) {
  const r = await get(from);
  assert.deepEqual([r.status, r.headers.get('location')], [301, U + to], from);
}
for (const path of ['/nix', '/404.html', '/_headers', '/worker.js', '/wrangler.jsonc', '/CLAUDE.md']) assert.equal((await get(path)).status, 404, path);
assert.equal((await get('/api/besucher', { accept: 'application/json' })).headers.get('content-type')?.includes('text/html') ?? false, false);
console.log('✓ Seiten: Worker, 304, Weiterleitungen, 404');

// ------------------------------------------------------------------ PDF und Texterkennung unter der echten CSP, ohne CDN
const browser = await chromium.launch();
const ctx = await browser.newContext();
const outside = [], blocked = [];
await ctx.route((u) => u.port !== String(PORT), (r) => (outside.push(r.request().url()), r.abort()));
const p = await ctx.newPage();
p.on('console', (m) => /Content Security Policy|integrity/i.test(m.text()) && blocked.push(m.text()));
await p.goto(`${U}/impressum`);
const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 44>>stream\nBT /F1 24 Tf 40 100 Td (Hallo Zack) Tj ET\n\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>';
const text = await p.evaluate(async (src) => {
  const { getPdfjs } = await import('/js/pdfimport.js');
  const doc = await (await getPdfjs()).getDocument({ data: new TextEncoder().encode(src) }).promise;
  return (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str).join('');
}, pdf);
assert.equal(text, 'Hallo Zack');
const ocr = await p.evaluate(async () => {
  const { recognizeCanvas } = await import('/js/ocr.js');
  const c = document.createElement('canvas');
  c.width = 900; c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 200);
  g.fillStyle = '#000'; g.font = '64px Arial, sans-serif'; g.fillText('Das Wetter ist schön', 40, 120);
  return JSON.stringify(await recognizeCanvas(c));
});
assert.match(ocr, /Wetter ist schön/);
assert.deepEqual(outside.filter((u) => /jsdelivr|hugging|hf\.co/.test(u)), [], 'nichts vom CDN');
assert.deepEqual(blocked, []);
await browser.close();
console.log('✓ pdf.js und Texterkennung kommen von der eigenen Adresse, die CSP erlaubt sie');
console.log('Alles in Ordnung');
process.exit(0);
