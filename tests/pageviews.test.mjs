// Tests für das Zählen der Seitenaufrufe im Worker (scripts/pageviews.mjs, scripts/build-worker.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isPageView, countPageView, _resetPageViews, SB_URL } from '../scripts/pageviews.mjs';

const SAFARI = 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const TIKTOK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_37.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/de BytedanceWebview/d8a21c6';
const HTML = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const NAV = { 'user-agent': SAFARI, accept: HTML, 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' };
const req = (headers, method = 'GET') => new Request('https://deinehandschrift.com/', { method, headers });

test('echte Seitenaufrufe im Browser zählen', () => {
  assert.equal(isPageView(req(NAV)), true);
  assert.equal(isPageView(req({ ...NAV, 'user-agent': CHROME })), true);
  assert.equal(isPageView(req({ ...NAV, 'user-agent': TIKTOK })), true, 'In-App-Browser von TikTok');
  assert.equal(isPageView(req({ 'user-agent': SAFARI, accept: HTML, 'accept-language': 'de-DE,de;q=0.9' })), true, 'älterer Browser ohne Sec-Fetch');
  assert.equal(isPageView(req(NAV), '404'), true, 'Fehlerseite im echten Browser');
  // Service Worker holt die Seite für den Tab aus dem Netz: Sec-Fetch-Dest „empty“, aber Accept der Seite
  assert.equal(isPageView(req({ 'user-agent': CHROME, accept: HTML, 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'same-origin' })), true);
});

test('keine Bots, Vorschauen, Vorladen, Service-Worker-Cache oder andere Methoden', () => {
  for (const ua of [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0 Safari/537.36',
    'facebookexternalhit/1.1 Facebot Twitterbot/1.0',
    'WhatsApp/2.23.20.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36',
    'curl/8.5.0',
    'python-requests/2.32',
    'Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)',
    '',
  ]) assert.equal(isPageView(req({ ...NAV, 'user-agent': ua })), false, ua || '(leer)');
  assert.equal(isPageView(req({ ...NAV, 'user-agent': 'Mozilla/5.0 (Linux; Android 12; CUBOT X50) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36' })), true, 'Handymarke Cubot ist kein Bot');
  assert.equal(isPageView(req({ ...NAV, 'sec-purpose': 'prefetch' })), false);
  assert.equal(isPageView(req({ ...NAV, 'sec-purpose': 'prefetch;prerender' })), false);
  assert.equal(isPageView(req({ ...NAV, purpose: 'prefetch' })), false);
  // Vorab-Speichern im Service Worker (sw.js: cache.addAll) – Accept */*
  assert.equal(isPageView(req({ 'user-agent': CHROME, accept: '*/*', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'same-origin' })), false);
  assert.equal(isPageView(req({ ...NAV, 'sec-fetch-dest': 'iframe' })), false);
  assert.equal(isPageView(req({ ...NAV, 'sec-fetch-dest': 'image', accept: 'image/*' })), false);
  assert.equal(isPageView(req({ 'user-agent': CHROME, accept: '*/*' })), false);
  assert.equal(isPageView(req(NAV, 'HEAD')), false);
});

test('countPageView schickt nur die Seite an Supabase und pausiert, solange die Funktion fehlt', async () => {
  _resetPageViews();
  const calls = [];
  let status = 204;
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(null, { status }); };
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };

  assert.equal(countPageView(req(NAV), ctx, '/', { fetchImpl }), true);
  await Promise.all(waits);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${SB_URL}/rest/v1/rpc/log_page_view`);
  assert.deepEqual(JSON.parse(calls[0].init.body), { p: '/' }, 'nur die Seite, sonst nichts');
  assert.equal(waits.length, 1, 'läuft nach der Antwort weiter (waitUntil)');

  assert.equal(countPageView(req(NAV), ctx, '/dashboard/', { fetchImpl }), false, 'unbekannte Seite');
  assert.equal(countPageView(req({ ...NAV, 'user-agent': 'curl/8' }), ctx, '/', { fetchImpl }), false);

  // Funktion fehlt in Supabase (404): 10 Minuten Pause, danach wieder
  status = 404;
  let t = 1_000_000;
  const now = () => t;
  countPageView(req(NAV), ctx, '404', { fetchImpl, now });
  await Promise.all(waits);
  assert.equal(countPageView(req(NAV), ctx, '/', { fetchImpl, now }), false);
  t += 10 * 60_000 + 1;
  assert.equal(countPageView(req(NAV), ctx, '/', { fetchImpl, now }), true);

  // Netzfehler stören die Seite nicht
  _resetPageViews();
  const broken = async () => { throw new Error('offline'); };
  assert.equal(countPageView(req(NAV), ctx, '/', { fetchImpl: broken }), true);
  await assert.doesNotReject(Promise.all(waits));
});

test('Worker zählt Startseite und Fehlerseite, aber nicht Zentrale, Dateien oder Bots', async () => {
  _resetPageViews();
  const root = fileURLToPath(new URL('..', import.meta.url));
  execFileSync(process.execPath, ['scripts/build-worker.mjs'], { cwd: root, stdio: 'ignore' });
  const worker = (await import(new URL('../dist/worker.js', import.meta.url).href + '?t=' + Date.now())).default;
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body).p); return new Response(null, { status: 204 }); };
  try {
    const waits = [];
    const ctx = { waitUntil: (p) => waits.push(p) };
    const get = async (path, headers = NAV) => (await worker.fetch(new Request('https://deinehandschrift.com' + path, { headers }), {}, ctx)).status;
    assert.equal(await get('/'), 200);
    assert.equal(await get('/index.html'), 200);
    assert.equal(await get('/gibt-es-nicht'), 404);
    assert.equal(await get('/dashboard/'), 200);
    assert.equal(await get('/css/app.css', { 'user-agent': SAFARI, accept: 'text/css,*/*;q=0.1', 'sec-fetch-dest': 'style' }), 200);
    assert.equal(await get('/', { ...NAV, 'user-agent': 'Googlebot/2.1' }), 200);
    assert.equal(await get('/bild-fehlt.png', { 'user-agent': SAFARI, accept: 'image/*', 'sec-fetch-dest': 'image' }), 404);
    // Scanner sucht WordPress-Lücken: 404, aber kein „Aufruf der Fehlerseite“
    assert.equal(await get('/wp-includes/wlwmanifest.xml', { 'user-agent': CHROME, accept: HTML }), 404);
    assert.equal(await get('/%E0%A4%A'), 404, 'kaputte %-Folge stürzt nicht ab');
    // Von Browsern selbst abgefragte Dateien gibt es jetzt
    for (const p of ['/favicon.ico', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/robots.txt']) {
      assert.equal(await get(p, { 'user-agent': SAFARI, accept: '*/*', 'sec-fetch-dest': 'image' }), 200, p);
    }
    // Anmeldung: Supabase kommt von der eigenen Domain (eine Datei, keine Unter-Importe von /npm/…)
    const sbRes = await worker.fetch(new Request('https://deinehandschrift.com/js/vendor/supabase.js'), {}, ctx);
    assert.equal(sbRes.status, 200);
    assert.match(sbRes.headers.get('content-type'), /javascript/);
    assert.doesNotMatch(await sbRes.text(), /from\s*["']\/npm\//);
    // http:// → https://
    const http = await worker.fetch(new Request('http://deinehandschrift.com/?x=1', { headers: NAV }), {}, ctx);
    assert.equal(http.status, 308);
    assert.equal(http.headers.get('location'), 'https://deinehandschrift.com/?x=1');
    await Promise.all(waits);
    assert.deepEqual(sent, ['/', '/', '404', '404'], 'Scanner nicht, kaputte Adresse im Browser schon');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Angriffs-Scanner (als Chrome getarnt, ohne Sec-Fetch) zählen nicht als Aufruf der Fehlerseite', () => {
  const scanner = { 'user-agent': CHROME, accept: HTML };
  assert.equal(isPageView(req(scanner), '404'), false);
  assert.equal(isPageView(req({ ...scanner, 'accept-language': 'en-US' }), '404'), false, 'auch mit Accept-Language');
  assert.equal(isPageView(req(scanner), '/'), false, 'Startseite ohne Accept-Language');
  // Service Worker holt eine unbekannte Seite für den Tab: zählt weiter
  assert.equal(isPageView(req({ 'user-agent': CHROME, accept: HTML, 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'same-origin' }), '404'), true);
});
