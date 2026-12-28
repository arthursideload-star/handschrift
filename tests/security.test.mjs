// Sicherheits-Regeln, die nicht stillschweigend verloren gehen sollen. Run: node tests/security.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { buildCsp, secure, SECURITY_HEADERS } from '../scripts/security-headers.mjs';
import { inlineScriptHashes } from '../scripts/csp-hash.mjs';
import { LIBS, LIB_CDN } from '../scripts/libs.mjs';
import { sameSite, handleDownload } from '../scripts/download-handler.mjs';
import { inflateLimited, readZip } from '../js/zip.js';
import { cleanFont, cleanGlyphs, LIMITS } from '../js/fontcheck.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const PAGES = ['index.html', '404.html', 'impressum.html', 'datenschutz.html', 'agb.html', 'kontakt.html', 'dashboard/index.html'];
const jsFiles = readdirSync(join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f);

test('CSP: kein unsafe-inline/unsafe-eval bei Skripten, kein Einbetten, kein Plugin', () => {
  const csp = buildCsp({ scriptHashes: ['sha256-abc'] });
  const dir = (n) => csp.split('; ').find((d) => d.startsWith(n + ' ')) || '';
  assert.doesNotMatch(dir('script-src'), /'unsafe-inline'|'unsafe-eval'|\*/); // ('wasm-unsafe-eval' ist nur für WebAssembly)
  assert.match(dir('script-src'), /'sha256-abc'/);
  assert.equal(dir('frame-ancestors'), "frame-ancestors 'none'");
  assert.equal(dir('object-src'), "object-src 'none'");
  assert.equal(dir('base-uri'), "base-uri 'self'");
  assert.match(csp, /upgrade-insecure-requests/);
  assert.doesNotMatch(buildCsp({ upgrade: false }), /upgrade-insecure-requests/);
});

test('Sicherheits-Header: alle da, secure() überschreibt Vorhandenes nicht', () => {
  for (const k of ['x-content-type-options', 'x-frame-options', 'strict-transport-security', 'permissions-policy', 'cross-origin-opener-policy', 'referrer-policy']) assert.ok(SECURITY_HEADERS[k], k);
  const r = secure(new Response('x', { headers: { 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': 'default-src none' } }), 'default-src self');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(r.headers.get('content-security-policy'), 'default-src none');
  assert.equal(r.headers.get('strict-transport-security'), SECURITY_HEADERS['strict-transport-security']);
});

test('Seiten: keine Inline-Event-Handler, keine fremden Skripte ohne Integritätsprüfung', () => {
  for (const f of PAGES) {
    const html = read(f);
    assert.doesNotMatch(html, /\son(click|load|error|submit|change|input|focus|blur|mouse\w+|key\w+)\s*=/i, `${f}: Inline-Event-Handler (von der CSP blockiert)`);
    assert.doesNotMatch(html, /javascript:/i, `${f}: javascript:-Adresse`);
    for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) assert.doesNotMatch(m[1], /^(https?:)?\/\//, `${f}: externes Skript ${m[1]}`);
  }
});

test('Inline-Skripte bekommen einen Hash, kontakt.html hat keine', () => {
  const inline = (read('index.html').match(/<script(?![^>]*\bsrc=)/g) || []).length; // Kopf-Skript, JSON-LD, Beispiel-Link …
  assert.ok(inline >= 3);
  assert.equal(inlineScriptHashes(read('index.html')).length, inline);
  assert.equal(inlineScriptHashes(read('404.html')).length, 2);
  assert.equal(inlineScriptHashes(read('kontakt.html')).length, 0);
  assert.equal(inlineScriptHashes('<script src="a.js"></script><script> </script>').length, 0);
  assert.match(inlineScriptHashes('<script>x=1</script>')[0], /^sha256-[A-Za-z0-9+/]+=*$/);
});

test('Fremdcode: Supabase-Client selbst gehostet; pdf.js und Tesseract nur mit Integritätsprüfung', () => {
  for (const f of jsFiles) assert.doesNotMatch(read(f), /cdn\.jsdelivr\.net\/npm\/@supabase/, `${f}: Supabase-Client vom CDN`);
  assert.match(read('js/cloud.js'), /\.\/vendor\/supabase\.js/);
  const pdf = read('js/pdfimport.js');
  // zuerst die eigene Adresse (/lib/), jsDelivr nur als Ersatz (GitHub Pages)
  assert.match(pdf, /PDF_BASES = \[new URL\(`\.\.\/lib\//);
  assert.match(pdf, /loadLib = \(src, integrity = PDF_SRI\.lib\)[\s\S]{0,160}s\.integrity = integrity;/);
  assert.match(pdf, /loadLib\(base \+ 'pdf\.worker\.min\.js', PDF_SRI\.worker\)/);
  assert.match(pdf, /integrity: PDF_SRI\.worker/);
  assert.match(pdf, /isEvalSupported: false/);
  const ocr = read('js/ocr.js');
  assert.match(ocr, /OWN = new URL\(`\.\.\/lib\//);
  assert.equal([...ocr.matchAll(/loadScript\(/g)].length, 1 + [...ocr.matchAll(/loadScript\(OCR_URLS\[\d\]\.lib, OCR_SRI\.lib\)/g)].length, 'jeder Aufruf mit Prüfsumme');
  // Versionen und Prüfsummen an allen Stellen gleich
  for (const f of LIBS) {
    const [, pkg, version] = /^(@?[^@]+)@([\d.]+)\//.exec(f.npm);
    assert.ok((pkg === 'pdfjs-dist' ? pdf : ocr).includes(version), `${pkg} ${version}`);
    assert.ok(buildCsp().includes(`${LIB_CDN}${pkg}@${version}/`), `${pkg} ${version} in der CSP`);
    const file = join(ROOT, 'lib', f.file);
    if (existsSync(file) && f.file.endsWith('pdf.min.js')) assert.ok(pdf.includes(createHash('sha384').update(readFileSync(file)).digest('base64')));
  }
  assert.match(read('sw.js'), /\.\/js\/vendor\/supabase\.js/);
});

test('/_download: nur von der eigenen Seite', async () => {
  const mk = (h) => new Request('https://deinehandschrift.com/_download', { method: 'POST', headers: h });
  assert.equal(sameSite(mk({ origin: 'https://deinehandschrift.com' })), true);
  assert.equal(sameSite(mk({ 'sec-fetch-site': 'same-origin', origin: 'https://deinehandschrift.com' })), true);
  assert.equal(sameSite(mk({ origin: 'https://evil.example' })), false);
  assert.equal(sameSite(mk({ origin: 'null' })), false);
  assert.equal(sameSite(mk({ 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(sameSite(mk({})), true, 'ohne Browser-Kopfzeilen (kein Browser): kein Schaden');
  const fd = new FormData();
  fd.set('name', 'a.pdf');
  fd.set('file', new Blob(['x']), 'a.pdf');
  const res = await handleDownload(new Request('https://deinehandschrift.com/_download', { method: 'POST', headers: { origin: 'https://evil.example' }, body: fd }));
  assert.equal(res.status, 403);
  const ok = await handleDownload(new Request('https://deinehandschrift.com/_download', { method: 'POST', headers: { origin: 'https://deinehandschrift.com' }, body: fd }));
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-disposition'), /attachment/);
  assert.equal(ok.headers.get('x-frame-options'), 'SAMEORIGIN');
});

test('Entpacken hat eine Obergrenze (Deflate-Bombe)', async () => {
  const zeros = new Uint8Array(6 * 1024 * 1024);
  const packed = new Uint8Array(await new Response(new Blob([zeros]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  assert.ok(packed.length < 100_000, 'Bombe ist klein');
  assert.equal((await inflateLimited(packed, 'deflate-raw', 8 * 1024 * 1024)).length, zeros.length);
  await assert.rejects(inflateLimited(packed, 'deflate-raw', 1024 * 1024), /zu groß/);
  // ZIP mit absurd vielen Einträgen wird abgelehnt
  const eocd = new Uint8Array(22);
  const dv = new DataView(eocd.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(10, 60000, true);
  await assert.rejects(readZip(eocd.buffer), /zu viele/);
});

test('Schrift-Import: Grenzen und gefährliche Schlüssel', () => {
  const stroke = [0, 0, 1, 1, 1, 1];
  const variant = { s: [stroke] };
  const evil = JSON.parse('{"__proto__": [{"s":[[0,0,1,1,1,1]]}], "constructor": [{"s":[[0,0,1,1,1,1]]}], "a": []}');
  evil.a = Array.from({ length: 100 }, () => variant);
  const { glyphs, dropped } = cleanGlyphs(evil);
  assert.deepEqual(Object.keys(glyphs), ['a']);
  assert.equal(glyphs.a.length, LIMITS.variants);
  assert.ok(dropped >= 2);
  assert.equal(Object.getPrototypeOf(glyphs), Object.prototype);
  // zu lange Striche / zu viele Striche werden verworfen
  const huge = { s: [new Array(LIMITS.strokeValues + 3).fill(1)] };
  const many = { s: Array.from({ length: LIMITS.strokes + 1 }, () => stroke) };
  assert.equal(cleanGlyphs({ b: [huge, many, variant] }).glyphs.b.length, 1);
  assert.equal(cleanFont({ glyphs: { a: [variant] } }).valid, true);
});
