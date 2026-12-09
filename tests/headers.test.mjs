// Sicherheits-Header: Content-Security-Policy, X-Frame-Options (scripts/security-headers.mjs).
// Run: node tests/headers.test.mjs   (kein Playwright, kein Netz; startet den Dev-Server und baut den Worker nach dist/)
// Prüft Dev-Server UND gebauten Worker (dist/worker.js, mit Attrappen für Tafel/Kontakt/Seitenaufrufe, weil deren
// Abhängigkeit @anthropic-ai/sdk hier nicht installiert sein muss) und dass beide dieselben Header liefern.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { securityHeaders, inlineScriptHashes, SUPABASE_ORIGIN } from '../scripts/security-headers.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const HTML = 'text/html; charset=utf-8';
const JS = 'text/javascript; charset=utf-8';

// Unabhängig von der Implementierung: sha256 über den Skripttext, wie ihn der Browser sieht (LF statt CRLF)
import { createHash } from 'node:crypto';
const sha = (text) => `'sha256-${createHash('sha256').update(text.replace(/\r\n?/g, '\n')).digest('base64')}'`;
const directive = (csp, name) => (csp.split('; ').find((d) => d === name || d.startsWith(name + ' ')) || '').split(' ').slice(1);
const hasSec = (h) => h.has('content-security-policy') || h.has('x-frame-options');

// ------------------------------------------------------------------ Funktion
test('Seiten-Policy: Skripte nur eigene Dateien, jsDelivr, blob: und Hashes – kein unsafe-inline/unsafe-eval', () => {
  const csp = securityHeaders('/index.html', HTML, read('index.html'))['content-security-policy'];
  const script = directive(csp, 'script-src');
  assert.ok(script.includes("'self'") && script.includes('https://cdn.jsdelivr.net') && script.includes('blob:') && script.includes("'wasm-unsafe-eval'"));
  assert.ok(!script.includes("'unsafe-inline'") && !script.includes("'unsafe-eval'"), 'script-src ohne unsafe-*');
  assert.deepEqual(directive(csp, 'default-src'), ["'none'"]);
  assert.deepEqual(directive(csp, 'frame-ancestors'), ["'none'"]);
  assert.deepEqual(directive(csp, 'object-src'), ["'none'"]);
  assert.deepEqual(directive(csp, 'base-uri'), ["'self'"]);
  assert.deepEqual(directive(csp, 'form-action'), ["'self'"]);
  assert.ok(directive(csp, 'connect-src').includes(SUPABASE_ORIGIN));
  assert.ok(!/upgrade-insecure-requests/.test(csp), 'lokal über http nicht erzwingen');
});

test('Header je Dateityp: HTML = CSP + X-Frame-Options, JS = nur CSP, CSS/Bilder/JSON = keins von beiden', () => {
  const html = securityHeaders('/impressum.html', HTML, read('impressum.html'));
  assert.equal(html['x-frame-options'], 'DENY');
  assert.ok(html['content-security-policy']);
  assert.equal(html['x-content-type-options'], 'nosniff');
  assert.equal(html['referrer-policy'], 'strict-origin-when-cross-origin');
  const js = securityHeaders('/js/main.js', JS);
  assert.ok(js['content-security-policy']);
  assert.equal(js['x-frame-options'], undefined);
  assert.deepEqual(directive(js['content-security-policy'], 'script-src').filter((s) => s.startsWith("'sha256")), [], 'JS-Dateien brauchen keine Hashes');
  for (const [p, t] of [['/css/app.css', 'text/css; charset=utf-8'], ['/icon-512.png', 'image/png'], ['/manifest.webmanifest', 'application/manifest+json'], ['/x.json', 'application/json']]) {
    const h = securityHeaders(p, t);
    assert.equal(h['content-security-policy'], undefined, p);
    assert.equal(h['x-frame-options'], undefined, p);
    assert.equal(h['x-content-type-options'], 'nosniff');
  }
});

test('Zentrale (/dashboard/*): eigene, engere Policy, no-referrer, noindex', () => {
  const h = securityHeaders('/dashboard/index.html', HTML, read('dashboard/index.html'));
  const csp = h['content-security-policy'];
  assert.equal(h['x-frame-options'], 'DENY');
  assert.equal(h['referrer-policy'], 'no-referrer');
  assert.equal(h['x-robots-tag'], 'noindex, nofollow');
  assert.deepEqual(directive(csp, 'script-src').filter((s) => !s.startsWith("'sha256")), ["'self'"]);
  assert.ok(!directive(csp, 'script-src').includes('https://cdn.jsdelivr.net'));
  assert.deepEqual(directive(csp, 'connect-src'), ["'self'", SUPABASE_ORIGIN]);
  assert.deepEqual(directive(csp, 'frame-ancestors'), ["'none'"]);
  assert.deepEqual(directive(csp, 'base-uri'), ["'none'"]);
});

test('Supabase-Adresse in der Policy = die in js/cloud.js und im Dashboard', () => {
  assert.equal(read('js/cloud.js').match(/SUPABASE_URL = '([^']+)'/)[1], SUPABASE_ORIGIN);
  assert.equal(read('dashboard/index.html').match(/SB_URL = '([^']+)'/)[1], SUPABASE_ORIGIN);
});

// ------------------------------------------------------------------ Hashes
const PAGES = ['index.html', '404.html', 'impressum.html', 'datenschutz.html', 'agb.html', 'kontakt.html', 'dashboard/index.html'];
const inline = (html) => [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter((m) => !/\bsrc\s*=/i.test(m[1]) && m[2]).map((m) => m[2]);

for (const page of PAGES) {
  test(`Inline-Skript-Hashes passen zum echten HTML: ${page}`, () => {
    const html = read(page);
    const csp = securityHeaders('/' + page, HTML, html)['content-security-policy'];
    const have = directive(csp, 'script-src').filter((s) => s.startsWith("'sha256-"));
    assert.deepEqual([...new Set(inline(html).map(sha))].sort(), have.slice().sort());
    // Jedes Inline-Skript ist erlaubt, ohne unsafe-inline
    for (const t of inline(html)) assert.ok(csp.includes(sha(t)));
  });
}

test('Es gibt die erwarteten Inline-Skripte (index 1, 404 2, Zentrale 1) und sonst keine Inline-Event-Handler', () => {
  assert.equal(inline(read('index.html')).length, 1);
  assert.equal(inline(read('404.html')).length, 2);
  assert.equal(inline(read('dashboard/index.html')).length, 1);
  for (const p of PAGES) assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=/i.test(read(p)), `${p}: onclick= o. Ä. würde die CSP verletzen`);
});

test('Ändert man ein Inline-Skript, ändert sich der Hash mit – und der alte ist weg', () => {
  const html = read('404.html');
  const before = securityHeaders('/404.html', HTML, html)['content-security-policy'];
  const edited = html.replace("var back = document.getElementById('back');", "var back = document.getElementById('back'); /* geändert */");
  assert.notEqual(edited, html, 'Testvoraussetzung: Skript gefunden');
  const after = securityHeaders('/404.html', HTML, edited)['content-security-policy'];
  assert.notEqual(before, after);
  const gone = inlineScriptHashes(html).filter((h) => !inlineScriptHashes(edited).includes(h));
  assert.equal(gone.length, 1);
  assert.ok(before.includes(gone[0]) && !after.includes(gone[0]));
  for (const t of inline(edited)) assert.ok(after.includes(sha(t)));
});

test('Hash ignoriert Windows-Zeilenenden (der Browser macht aus CRLF ein LF) und Skripte mit src', () => {
  const lf = '<script>\nvar a = 1;\nvar b = 2;\n</script>';
  assert.deepEqual(inlineScriptHashes(lf.replace(/\n/g, '\r\n')), inlineScriptHashes(lf));
  assert.equal(inlineScriptHashes('<script type="module" src="a.js"></script><script src=b.js></script>').length, 0);
  assert.equal(inlineScriptHashes('<script></script>').length, 0);
  assert.equal(inlineScriptHashes(lf + lf).length, 1, 'doppelte Hashes nur einmal');
});

// ------------------------------------------------------------------ Dev-Server und Worker
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
let server, base, worker, tmp;

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(ROOT, 'scripts/dev-server.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { server.stdout.on('data', (d) => /dev server on/.test(String(d)) && res()); server.on('exit', () => rej(new Error('Dev-Server beendet'))); });
  // Worker bauen (dist/ ist in .gitignore) und mit Attrappen für die drei Importe laden
  execFileSync(process.execPath, [join(ROOT, 'scripts/build-worker.mjs')], { cwd: ROOT, stdio: 'ignore' });
  let src = readFileSync(join(ROOT, 'dist/worker.js'), 'utf8');
  const imports = src.match(/^import .+ from '\.\.\/scripts\/[^']+';$/gm) || [];
  assert.equal(imports.length, 3, 'Worker importiert Tafel, Kontakt, Seitenaufrufe');
  src = src
    .replace(/^import \{ handleTafel \}.*$/m, "const handleTafel = async () => new Response('{}', { headers: { 'content-type': 'application/json' } });")
    .replace(/^import \{ handleKontakt \}.*$/m, "const handleKontakt = async () => new Response('{}', { headers: { 'content-type': 'application/json' } });")
    .replace(/^import \{ countPageView \}.*$/m, 'const countPageView = () => {};');
  tmp = mkdtempSync(join(tmpdir(), 'hs-worker-'));
  writeFileSync(join(tmp, 'worker.mjs'), src);
  worker = (await import(pathToFileURL(join(tmp, 'worker.mjs')).href)).default;
});
after(() => {
  if (server) server.kill();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

const dev = (path, init) => fetch(base + path, init);
const wk = (path, init) => worker.fetch(new Request('https://x' + path, init), {}, { waitUntil() {} });
const sec = (res) => Object.fromEntries(['content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'x-robots-tag'].map((k) => [k, res.headers.get(k)]));

for (const [name, get, suffix] of [['Dev-Server', dev, '.html'], ['Worker', wk, '']]) {
  test(`${name}: Seiten bekommen CSP mit passenden Hashes und X-Frame-Options`, async () => {
    for (const [path, file] of [['/', 'index.html'], ['/404.html', '404.html'], ['/impressum' + suffix, 'impressum.html'], ['/datenschutz' + suffix, 'datenschutz.html'], ['/kontakt' + suffix, 'kontakt.html'], ['/dashboard/', 'dashboard/index.html']]) {
      const r = await get(path);
      assert.equal(r.status, 200, path);
      const h = sec(r);
      assert.equal(h['x-frame-options'], 'DENY', path);
      assert.equal(h['content-security-policy'], securityHeaders('/' + file, HTML, read(file))['content-security-policy'], path);
      assert.equal(h['x-content-type-options'], 'nosniff', path);
      if (path.startsWith('/dashboard')) { assert.equal(h['referrer-policy'], 'no-referrer'); assert.equal(h['x-robots-tag'], 'noindex, nofollow'); }
      else assert.equal(h['referrer-policy'], 'strict-origin-when-cross-origin', path);
    }
  });

  test(`${name}: JS-Dateien (auch Worker-Skripte und sw.js) bekommen CSP, aber kein X-Frame-Options; CSS/Bilder keins von beiden`, async () => {
    for (const p of ['/js/main.js', '/js/local-ocr-worker.js', '/sw.js']) {
      const h = sec(await get(p));
      assert.equal(h['content-security-policy'], securityHeaders(p, JS)['content-security-policy'], p);
      assert.equal(h['x-frame-options'], null, p);
    }
    for (const p of ['/css/app.css', '/icon.svg', '/icon-180.png', '/manifest.webmanifest']) {
      const h = sec(await get(p));
      assert.equal(h['content-security-policy'], null, p);
      assert.equal(h['x-frame-options'], null, p);
      assert.equal(h['x-content-type-options'], 'nosniff', p);
    }
  });

  test(`${name}: unbekannte Seite → 404-HTML mit CSP und X-Frame-Options; unbekannte Datei → nur Text ohne beides`, async () => {
    const page = await get('/gibt-es-nicht', { headers: { accept: 'text/html' } });
    assert.equal(page.status, 404);
    assert.match(page.headers.get('content-type'), /^text\/html/);
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    assert.equal(page.headers.get('content-security-policy'), securityHeaders('/404.html', HTML, read('404.html'))['content-security-policy']);
    assert.match(await page.text(), /<html/i);
    const file = await get('/gibt-es-nicht.js', { headers: { accept: '*/*' } });
    assert.equal(file.status, 404);
    assert.equal(file.headers.get('content-security-policy'), null);
    assert.equal(file.headers.get('x-frame-options'), null);
  });

  test(`${name}: /_download und /api/* bleiben ohne CSP und X-Frame-Options (sonst bricht der Download im versteckten iframe)`, async () => {
    const ping = await get('/_download?ping=1');
    assert.equal(ping.status, 204);
    assert.equal(hasSec(ping.headers), false);
    const post = await get('/_download', { method: 'POST', body: (() => { const f = new FormData(); f.set('name', 'a.pdf'); f.set('file', new Blob(['%PDF-1.4'])); return f; })() });
    assert.equal(post.status, 200);
    assert.match(post.headers.get('content-disposition'), /^attachment/);
    assert.equal(hasSec(post.headers), false);
    for (const p of ['/api/tafel', '/api/kontakt']) {
      const r = await get(p);
      assert.equal(hasSec(r.headers), false, p);
    }
  });
}

test('Worker und Dev-Server liefern dieselben Sicherheits-Header', async () => {
  for (const p of ['/', '/404.html', '/dashboard/', '/js/main.js', '/js/local-ocr-worker.js', '/sw.js', '/css/app.css']) {
    const a = sec(await dev(p)), b = sec(await wk(p));
    assert.deepEqual(a, b, p);
  }
});

test('Worker: HEAD liefert dieselben Header ohne Inhalt; /dashboard leitet um', async () => {
  const r = await wk('/', { method: 'HEAD' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.ok(r.headers.get('content-security-policy'));
  assert.equal(await r.text(), '');
  assert.equal((await wk('/dashboard')).status, 301);
});

test('Worker: jede ausgelieferte HTML-Seite trägt die Hashes ihrer Inline-Skripte', async () => {
  const names = readdirSync(ROOT).filter((n) => n.endsWith('.html'));
  for (const n of names) {
    const r = await wk('/' + n);
    const csp = r.headers.get('content-security-policy');
    assert.ok(csp, n);
    for (const t of inline(await r.text())) assert.ok(csp.includes(sha(t)), n);
  }
});
