// Neue Version (js/neue-version.js) mit echtem Service Worker und die Umleitung von www (js/www.js).
// Lauf: node tests/version.spec.mjs [Teil des Namens] (Playwright + Chromium + openssl, kein Netz)
import { createServer } from 'node:https';
import { createServer as createProxy } from 'node:http';
import { connect } from 'node:net';
import { X509Certificate, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 4403);
const BASE = 'https://deinehandschrift.com/';
const WWW = 'https://www.deinehandschrift.com/';
const SHOTS = join(root, 'tests/screenshots');
const fakeSrc = await readFile(join(root, 'tests/fake-supabase.js'), 'utf8');
const realSw = await readFile(join(root, 'tests/fixtures/sw-v87.js'), 'utf8');

// ------------------------------------------------------------------ Server mit eigenem Zertifikat, sw.js je nach Test
const dir = await mkdtemp(join(tmpdir(), 'handschrift-tls-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=deinehandschrift.com', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
let sw = '';
let loads = 0; // so oft wurde die Startseite geholt
/** Neuer Service Worker, der wartet, bis die Seite ihn ruft */
const waiting = (n) => `const CACHE = 'handschrift-v${n}-abc'; // Version ${n}
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE)));
self.addEventListener('message', (e) => e.data?.type === 'SKIP_WAITING' && self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));`;
const server = createServer({ key: await readFile(join(dir, 'k.pem')), cert: await readFile(join(dir, 'c.pem')) }, async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, BASE).pathname)).replace(/^\/+/, '') || 'index.html';
  const send = (status, type, body) => res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache', 'x-nur-test': '1' }).end(body);
  if (path === 'sw.js') return send(200, 'text/javascript', typeof sw === 'function' ? sw() : sw);
  if (path === 'index.html') loads++;
  if (path.startsWith('api/')) return send(404, 'application/json', '{}');
  try {
    send(200, TYPES[extname(path)] || 'application/octet-stream', await readFile(join(root, path)));
  } catch (_) {
    send(404, 'text/plain', 'fehlt');
  }
});
await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
let browser;
let context;

async function start(url = BASE, { signedIn = true } = {}) {
  context = await browser.newContext({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ signedIn }) => {
    window.__FAKE = {};
    sessionStorage.setItem('__starts', Number(sessionStorage.getItem('__starts') || 0) + 1);
    if (!signedIn) return;
    const user = { id: 'u-mia@example.com', email: 'mia@example.com', identities: [{ provider: 'email' }] };
    localStorage.setItem('handschrift.tourDone', '1');
    localStorage.setItem('handschrift.auth', JSON.stringify({ access_token: 'fake', user }));
    localStorage.setItem('handschrift.lastUser', JSON.stringify({ id: user.id, email: user.email }));
  }, { signedIn });
  await context.route(/\/js\/vendor\/supabase\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fakeSrc }));
  await context.route(/supabase\.co/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"external":{"google":true}}' }));
  const page = await context.newPage();
  await page.goto(url);
  return page;
}
const ready = (page) => page.waitForFunction(() => document.body?.dataset.auth === 'unlocked' && document.getElementById('app-version').textContent !== '', null, { timeout: 15000 });
const starts = (page) => page.evaluate(() => Number(sessionStorage.getItem('__starts')));
const active = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 15000 });
const cacheNames = (page) => page.evaluate(() => caches.keys());
const update = (page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => {}));
async function until(what, fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn().catch(() => false)) return;
    if (Date.now() > end) throw new Error(what);
    await new Promise((r) => setTimeout(r, 80));
  }
}

test('Erster Besuch: der Worker übernimmt, die Seite lädt nicht neu', async () => {
  sw = waiting(1);
  const page = await start();
  await ready(page);
  await active(page);
  await page.waitForTimeout(800);
  assert.equal(await starts(page), 1);
  assert.equal(await page.locator('#update-bar').count(), 0);
});

// Ohne page.evaluate auf der unberührten Seite: Playwright gibt damit eine Nutzergeste ab, und dann gilt sie als benutzt
test('Unberührte Seite: neue Version wird von selbst geladen', async () => {
  sw = waiting(1);
  const page = await start();
  await ready(page);
  await active(page);
  sw = waiting(2);
  loads = 0;
  await page.reload(); // neuer Besuch, noch nichts angefasst
  await until('einmal neu geladen', async () => loads === 2);
  await page.waitForTimeout(1500);
  assert.equal(loads, 2);
  await ready(page);
  assert.deepEqual(await cacheNames(page), ['handschrift-v2-abc']);
  assert.equal(await page.locator('#update-bar').count(), 0);
});

test('Ständig neue Versionen: höchstens einmal in der Minute von selbst, danach die Leiste', async () => {
  let n = 1;
  sw = waiting(1);
  const page = await start();
  await ready(page);
  await active(page);
  sw = () => waiting(++n);
  loads = 0;
  await page.reload();
  await page.waitForTimeout(6000); // ohne Schutz wären das viele Aufrufe
  await page.locator('#update-bar').waitFor();
  assert.equal(loads, 2, `einmal geholt, einmal von selbst neu geladen (${loads})`);
});

test('Jemand arbeitet: Leiste statt Neuladen; ein Tipp speichert Offenes und lädt neu', async () => {
  sw = waiting(1);
  const page = await start();
  await ready(page);
  await active(page);
  await page.locator('[data-tab="write"]').first().click();
  await page.locator('#text').fill('Mitten im Satz');
  sw = waiting(2);
  await update(page);
  await page.locator('#update-bar').getByRole('button', { name: 'Neue Version – neu laden' }).waitFor();
  await page.screenshot({ path: join(SHOTS, 'version-leiste.png') });
  await page.waitForTimeout(3500);
  assert.equal(await starts(page), 1, 'nicht von selbst neu geladen');
  await page.evaluate(() => {
    const el = document.getElementById('set-size');
    el.value = 140;
    el.dispatchEvent(new Event('input', { bubbles: true })); // noch nicht gespeichert (300 ms)
    document.querySelector('#update-bar [data-reload]').click();
  });
  await until('neu geladen', async () => (await starts(page)) === 2);
  await ready(page);
  assert.equal(await page.locator('#set-size').inputValue(), '140');
  assert.equal(await page.locator('#text').inputValue(), 'Mitten im Satz');
  assert.deepEqual(await cacheNames(page), ['handschrift-v2-abc']);
});

test('Zwei Tabs: Der eine lädt neu, der andere mit Arbeit bekommt nur die Leiste', async () => {
  sw = waiting(1);
  const page = await start();
  await ready(page);
  await active(page);
  await page.locator('[data-tab="write"]').first().click();
  sw = waiting(2);
  const other = await context.newPage();
  await other.goto(BASE); // unberührt → ruft die neue Version
  await until('neue Version aktiv', async () => (await cacheNames(page)).join() === 'handschrift-v2-abc');
  await page.locator('#update-bar').waitFor();
  assert.equal(await starts(page), 1);
  await page.locator('#update-bar [data-later]').click();
  assert.equal(await page.locator('#update-bar').count(), 0);
});

test('Umstieg vom Worker bis v87 (ohne Warten, erst Netz): frische Seite, also weder Neuladen noch Leiste', async () => {
  sw = realSw;
  const page = await start();
  await ready(page);
  await active(page);
  sw = waiting(88);
  await page.reload();
  // Nicht auf die Übernahme warten: Playwright beobachtet jeden Worker, und ein beobachteter v87 gibt manchmal nie auf. Dass die
  // neue Version ohne Beobachter übernimmt (und die Seite dabei stehen bleibt), prüft tests/sw.spec.mjs
  await until('neue Version geladen', async () => (await cacheNames(page)).includes('handschrift-v88-abc'), 20_000);
  await page.waitForTimeout(5000);
  assert.equal(await starts(page), 2);
  assert.equal(await page.locator('#update-bar').count(), 0);
});

// ------------------------------------------------------------------ www
test('www ohne eigene Daten: nach deinehandschrift.com, Pfad, Abfrage und # bleiben', async () => {
  sw = waiting(1);
  const page = await start(`${WWW}?von=abc&lang=de#text=Hallo`, { signedIn: false });
  await page.waitForURL((u) => u.hostname === 'deinehandschrift.com');
  assert.match(await page.evaluate(() => performance.getEntriesByType('navigation')[0].name), /\?von=abc&lang=de/);
  await until('Text übernommen', () => page.evaluate(() => /Hallo/.test(localStorage.getItem('handschrift.link'))));
});

test('www mit Sitzung: bleibt dort', async () => {
  const page = await start(WWW);
  await ready(page);
  assert.equal(new URL(page.url()).hostname, 'www.deinehandschrift.com');
  assert.equal(await page.evaluate(() => document.documentElement.style.visibility), '');
});

test('www mit gezeichneter Schrift, aber ohne Sitzung: bleibt dort; leere Datenbank zählt nicht', async () => {
  const page = await start(`${WWW}impressum.html`, { signedIn: false });
  const put = (value) => page.evaluate((value) => new Promise((ok) => {
    const o = indexedDB.open('handschrift', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onsuccess = () => {
      const tx = o.result.transaction('kv', 'readwrite');
      value ? tx.objectStore('kv').put(value, 'font') : tx.objectStore('kv').clear();
      tx.oncomplete = () => (o.result.close(), localStorage.clear(), ok());
    };
  }), value);
  await put({ version: 1, glyphs: { a: [] } });
  await page.goto(WWW);
  await page.locator('#auth-gate').waitFor();
  await page.waitForTimeout(1200);
  assert.equal(new URL(page.url()).hostname, 'www.deinehandschrift.com');
  await page.goto(`${WWW}impressum.html`);
  await put(null);
  await page.goto(WWW);
  await page.waitForURL((u) => u.hostname === 'deinehandschrift.com');
});

test('www, Speicher antwortet nicht: nach einer Sekunde sichtbar, bleibt dort', async () => {
  const page = await start('about:blank', { signedIn: false });
  await context.addInitScript(() => (IDBFactory.prototype.open = () => ({})));
  await page.goto(WWW);
  await page.waitForFunction(() => document.documentElement.style.visibility === '');
  assert.equal(new URL(page.url()).hostname, 'www.deinehandschrift.com');
});

// ------------------------------------------------------------------ Lauf
await mkdir(SHOTS, { recursive: true });
// Die Tests brauchen die echten Namen (www.js, https), dürfen aber NIE die echte Seite erreichen. Der Browser bekommt deshalb einen
// eigenen Proxy, der nur diese beiden Namen kennt und sie an den Test-Server auf diesem Rechner gibt. Alles andere lehnt er ab.
// Vertraut wird nur genau dem Zertifikat von oben, und vor dem ersten Test wird nachgeprüft, wer antwortet.
const NAMES = [BASE, WWW].map((u) => `${new URL(u).hostname}:443`);
const proxy = createProxy((_, res) => res.writeHead(403).end());
proxy.on('connect', (req, socket) => {
  socket.on('error', () => {});
  if (!NAMES.includes(req.url)) return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  const inner = connect(PORT, '127.0.0.1', () => {
    socket.write('HTTP/1.1 200 OK\r\n\r\n');
    inner.pipe(socket).pipe(inner);
  });
  inner.on('error', () => socket.destroy());
});
await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
const spki = createHash('sha256').update(new X509Certificate(await readFile(join(dir, 'c.pem'))).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
browser = await chromium.launch({ proxy: { server: `http://127.0.0.1:${proxy.address().port}` }, args: [`--ignore-certificate-errors-spki-list=${spki}`] });
{
  const c = await browser.newContext();
  const p = await c.newPage();
  // eine Datei, die es auf der echten Seite nicht gibt: kein Aufruf der Startseite, falls die Umleitung nicht greift
  for (const host of [BASE, WWW]) {
    const r = await p.goto(`${host}nur-test`).catch((err) => err);
    if (r.headers?.()['x-nur-test'] !== '1') {
      console.error(`${host} zeigt nicht auf den Test-Server (${r.message || r.status()}). Abbruch, damit nichts auf der echten Seite landet.`);
      await browser.close();
      process.exit(2);
    }
  }
  await c.close();
}
let failed = 0;
for (const t of tests.filter((x) => x.name.includes(process.argv[2] || ''))) {
  try {
    await t.fn();
    console.log(`✓ ${t.name}`);
  } catch (err) {
    failed++;
    console.log(`✗ ${t.name}\n    ${String(err.stack || err).split('\n').slice(0, 5).join('\n    ')}`);
    await context?.pages()[0]?.screenshot({ path: join(SHOTS, `version-fehler-${failed}.png`) }).catch(() => {});
  }
  await context?.close().catch(() => {});
}
await browser.close();
proxy.close();
server.close();
await rm(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} fehlgeschlagen` : '\nAlle bestanden');
process.exit(failed ? 1 : 0);
