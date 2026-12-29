// Auslieferung auf deinehandschrift.com: HTML aus dem Worker (scripts/seiten-handler.mjs), alles andere als statische Datei
// (scripts/statik.mjs). Beides zusammen in Cloudflares Laufzeit prüft tests/wrangler.spec.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bauen } from './worker-bauen.mjs';
import { etagMatches } from '../scripts/seiten-handler.mjs';
import { headersFile, isThema, LIMITS } from '../scripts/statik.mjs';
import { buildCsp, SECURITY_HEADERS } from '../scripts/security-headers.mjs';
import { inlineScriptHashes } from '../scripts/csp-hash.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { worker, dir } = await bauen();
const STATIC = join(dir, 'static');
// „curl“ zählt nie als Besuch: kein Aufruf nach außen
const get = (path, { host = 'deinehandschrift.com', ...o } = {}) => worker.fetch(new Request(`https://${host}${path}`, { redirect: 'manual', ...o, headers: { 'user-agent': 'curl/8', accept: 'text/html', ...o.headers } }), {}, { waitUntil() {} });
const to = async (path, o) => { const r = await get(path, o); return [r.status, r.headers.get('location')]; };
const walk = (d, base = '') => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n), `${base}/${n}`) : [`${base}/${n}`]));

test('Statische Dateien: keine HTML-Seite darf am Worker vorbei, alles andere ist da', () => {
  const files = walk(STATIC);
  assert.deepEqual(files.filter((f) => /\.html?$/.test(f)), []);
  for (const f of ['/js/main.js', '/css/app.css', '/css/fonts/caveat-700.woff2', '/sw.js', '/favicon.ico', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/icon-180.png', '/robots.txt', '/sitemap.xml', '/.well-known/security.txt', '/templates/standard.goodnotes', '/dashboard/demo.js']) assert.ok(files.includes(f), f);
  for (const f of files) assert.ok(statSync(join(STATIC, f)).size <= LIMITS.bytes, f);
  assert.deepEqual(readFileSync(join(STATIC, 'js/main.js')), readFileSync(join(ROOT, 'js/main.js')), 'unverändert (Vergleich per SHA-256 nach dem Hochladen)');
  assert.deepEqual([...readFileSync(join(STATIC, 'favicon.ico')).subarray(0, 4)], [0, 0, 1, 0]);
  for (const c of ['wrangler.jsonc', 'wrangler.test.jsonc']) {
    const cfg = readFileSync(join(ROOT, c), 'utf8');
    assert.match(cfg, /"assets": \{ "directory": "\.\/dist\/static", "html_handling": "none", "not_found_handling": "none" \}/, c);
    assert.doesNotMatch(cfg, /"run_worker_first"/, `${c}: sonst kostet jede Datei eine Worker-Anfrage`);
  }
});

test('_headers: dieselben Sicherheits-Header wie im Worker, Grenzen von Cloudflare eingehalten', () => {
  const text = readFileSync(join(STATIC, '_headers'), 'utf8');
  const block = (p) => text.split('\n\n').find((b) => b.startsWith(`${p}\n`));
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.ok(block('/*').includes(`\n  ${k}: ${v}`), k);
  assert.match(block('/*'), /content-security-policy: default-src 'self'/);
  assert.doesNotMatch(block('/*'), /cache-control/i, 'CSS und JS: Nachfrage beim Server (Standard von Cloudflare)');
  assert.match(block('/dashboard/*'), /! referrer-policy\n {2}referrer-policy: no-referrer\n {2}x-robots-tag: noindex, nofollow/);
  assert.match(block('/models/*'), /access-control-allow-origin: \*/i, 'die Karte im Chat lädt die Texterkennung von hier');
  assert.match(block('/models/*'), /! content-security-policy\n {2}content-security-policy: default-src 'none'/);
  assert.match(block('https://test.deinehandschrift.com/*'), /x-robots-tag: noindex, nofollow/);
  assert.ok(text.split('\n').every((l) => l.length <= LIMITS.line));
  assert.throws(() => headersFile('x'.repeat(2000)), /Zeile zu lang/);
});

test('Seiten: eigene CSP mit Hash, Zentrale und /datei nicht in Suchmaschinen', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  const html = await r.text();
  assert.equal(html, readFileSync(join(ROOT, 'index.html'), 'utf8'));
  for (const h of inlineScriptHashes(html)) assert.ok(r.headers.get('content-security-policy').includes(`'${h}'`));
  for (const k of Object.keys(SECURITY_HEADERS)) assert.ok(r.headers.get(k), k);
  const d = await get('/dashboard/');
  assert.deepEqual([d.headers.get('x-robots-tag'), d.headers.get('referrer-policy')], ['noindex, nofollow', 'no-referrer']);
  assert.equal((await get('/datei?x=1')).headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal((await get('/goodnotes')).headers.get('x-robots-tag'), null);
  assert.equal((await get('/goodnotes', { host: 'test.deinehandschrift.com' })).headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal((await get('/', { method: 'POST' })).status, 405);
  assert.equal((await get('/%E0%A4%A')).status, 400);
  const head = await get('/', { method: 'HEAD' });
  assert.deepEqual([head.status, await head.text(), head.headers.get('etag')], [200, '', r.headers.get('etag')]);
});

test('ETag: 304 auch mit schwachem oder starkem ETag und in einer Liste', async () => {
  const etag = (await get('/goodnotes')).headers.get('etag');
  assert.match(etag, /^W\/"[0-9a-f]{32}"$/);
  for (const v of [etag, etag.slice(2), `"alt", ${etag}`, '*']) {
    const r = await get('/goodnotes', { headers: { 'if-none-match': v } });
    assert.equal(r.status, 304, v);
    assert.equal(await r.text(), '');
    assert.equal(r.headers.get('etag'), etag);
    assert.ok(r.headers.get('content-security-policy').includes('sha256-'), 'die CSP der Seite bleibt');
  }
  assert.equal((await get('/goodnotes', { headers: { 'if-none-match': '"alt"' } })).status, 200);
  assert.equal(etagMatches(null, 'x'), false);
});

test('Eine Adresse je Seite: 301 für .html, Schrägstrich und index, Abfrage bleibt', async () => {
  const at = (p) => `https://deinehandschrift.com${p}`;
  for (const [from, target] of [
    ['/goodnotes.html', '/goodnotes'], ['/goodnotes.html?k=a&b=1', '/goodnotes?k=a&b=1'], ['/chatgpt/', '/chatgpt'], ['/impressum.html', '/impressum'], ['/kontakt.html?thema=konto', '/kontakt?thema=konto'],
    ['/index.html', '/'], ['/index', '/'], ['/index.html?lang=en', '/?lang=en'], ['/en', '/en/'], ['/en/index.html', '/en/'], ['/en/chatgpt.html', '/en/chatgpt'], ['/en/chatgpt/', '/en/chatgpt'],
    ['/dashboard', '/dashboard/'], ['/dashboard/index.html', '/dashboard/'], ['/apple-touch-icon-120x120.png', '/icon-180.png'], ['/apple-touch-icon-167x167-precomposed.png', '/icon-180.png'],
  ]) assert.deepEqual(await to(from), [301, at(target)], from);
  for (const p of ['/', '/goodnotes', '/en/', '/en/chatgpt', '/impressum', '/datei', '/blatt', '/dashboard/']) assert.equal((await get(p)).status, 200, p);
  // nie auf eine fremde Adresse
  for (const p of ['//evil.example/goodnotes.html', '//evil.example/', '/goodnotes.html/', '/../goodnotes.html.html', '/__proto__', '/constructor']) {
    const [status, loc] = await to(p);
    assert.ok(status === 404 || new URL(loc).host === 'deinehandschrift.com', p);
  }
});

test('www: Themenseiten auf die Adresse ohne www, App und Rechtsseiten bleiben (dort liegt der Speicher der Nutzer)', async () => {
  const host = 'www.deinehandschrift.com';
  assert.deepEqual(await to('/goodnotes?k=a', { host }), [301, 'https://deinehandschrift.com/goodnotes?k=a']);
  assert.deepEqual(await to('/goodnotes.html', { host }), [301, 'https://deinehandschrift.com/goodnotes'], 'in einem Schritt');
  assert.deepEqual(await to('/en/', { host }), [301, 'https://deinehandschrift.com/en/']);
  for (const p of ['/', '/?lang=en', '/datei', '/blatt', '/impressum', '/kontakt', '/dashboard/']) assert.equal((await get(p, { host })).status, 200, p);
  assert.deepEqual(await to('/index.html', { host }), [301, 'https://www.deinehandschrift.com/']);
  assert.notEqual((await get('/mcp', { host, headers: { accept: 'application/json' } })).status, 301);
  assert.equal((await get('/goodnotes', { host: 'test.deinehandschrift.com' })).status, 200);
  assert.deepEqual(await to('/goodnotes.html', { host: 'test.deinehandschrift.com' }), [301, 'https://test.deinehandschrift.com/goodnotes']);
});

test('Unbekannte Adressen: eigene 404-Seite, Dateien nur kurzer Text', async () => {
  for (const p of ['/nix', '/404', '/404.html', '/en/nix/']) {
    const r = await get(p);
    assert.deepEqual([r.status, r.headers.get('x-robots-tag'), r.headers.get('cache-control')], [404, 'noindex', 'no-store'], p);
    assert.match(await r.text(), /<html/);
  }
  assert.equal(await (await get('/nix.png', { headers: { accept: 'image/*' } })).text(), 'Nicht gefunden');
});

test('Jede Themenseite steht in der Zählliste (supabase/seitenaufrufe-v2.sql) und umgekehrt', () => {
  const sql = readFileSync(join(ROOT, 'supabase/seitenaufrufe-v2.sql'), 'utf8');
  const listed = [...sql.matchAll(/^ {2}\('seite', '([^']+)'\)/gm)].map((m) => m[1]).sort();
  const html = [...readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => `/${f}`), ...readdirSync(join(ROOT, 'en')).map((f) => `/en/${f}`)];
  assert.deepEqual(listed, html.filter(isThema).map((f) => f.replace(/index\.html$|\.html$/, '')).sort());
});

test('CSP: jsDelivr und Hugging Face nur, wenn die Dateien beim Bauen fehlten, und dann nur genau diese Pakete', () => {
  const strict = buildCsp({ ownLibs: true, ownModels: true });
  assert.doesNotMatch(strict, /jsdelivr|hugging|hf\.co/);
  const open = buildCsp();
  for (const m of open.matchAll(/https:\/\/cdn\.jsdelivr\.net(\S*)/g)) assert.match(m[1], /^\/npm\/.+@\d+\.\d+\.\d+\/(?:[\w.]+\/)?;?$/, 'nie der ganze Host');
  const built = readFileSync(join(STATIC, '_headers'), 'utf8');
  assert.equal(/jsdelivr\.net\/npm\/pdfjs/.test(built), !existsSync(join(ROOT, 'lib')));
});

test('--im-worker: CSS, JS und Bilder kommen aus dem Worker, mit denselben Headern, 304; Modelle und /lib/ bleiben statisch', async () => {
  const klein = await bauen('--im-worker', '--ohne-modelle');
  assert.deepEqual(walk(join(klein.dir, 'static')), ['/_headers']);
  // Ohne pdf.js von unserer Adresse kann die Karte im Chat keine PDFs lesen (dort ist jsDelivr verboten)
  const live = walk(join((await bauen('--im-worker')).dir, 'static'));
  assert.ok(live.every((f) => /^\/(?:_headers$|models\/|lib\/)/.test(f)));
  assert.equal(live.includes('/lib/pdfjs-3.11.174/pdf.min.js'), existsSync(join(ROOT, 'lib')));
  const hol = (path, headers = {}) => klein.worker.fetch(new Request(`https://deinehandschrift.com${path}`, { headers: { 'user-agent': 'curl/8', ...headers } }), {}, { waitUntil() {} });
  const css = await hol('/css/app.css');
  assert.equal(await css.text(), readFileSync(join(ROOT, 'css/app.css'), 'utf8'));
  assert.equal(css.headers.get('content-type'), 'text/css; charset=utf-8');
  assert.equal(css.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  for (const k of [...Object.keys(SECURITY_HEADERS), 'content-security-policy']) assert.ok(css.headers.get(k), k);
  assert.equal((await hol('/css/app.css', { 'if-none-match': css.headers.get('etag') })).status, 304);
  assert.deepEqual(Buffer.from(await (await hol('/icon-180.png')).arrayBuffer()), readFileSync(join(ROOT, 'icon-180.png')));
  assert.match((await hol('/css/fonts/caveat-700.woff2')).headers.get('cache-control'), /max-age=2592000/);
  assert.equal((await hol('/dashboard/demo.js')).headers.get('referrer-policy'), 'no-referrer');
  assert.equal((await hol('/lib/pdfjs-3.11.174/pdf.min.js')).status, 404);
  assert.match((await hol('/')).headers.get('content-security-policy'), /cdn\.jsdelivr\.net\/npm\/pdfjs-dist/, 'dann muss jsDelivr erlaubt sein');
  assert.equal((await hol('/constructor')).status, 404);
});
