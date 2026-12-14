// GET /api/besucher (iPhone-Widget „Besucher“): nur Summen, Zwischenspeicher, Fehlerfälle, Einbindung im Worker.
// Es wird NICHT die echte Supabase gefragt: fetch ist eine Attrappe.
//   node --test tests/besucher-api.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handleBesucher, pick, _resetBesucher, TTL_MS } from '../scripts/besucher-api.mjs';
import { SB_URL, SB_KEY } from '../scripts/pageviews.mjs';

const ROW = {
  tz: 'Europe/Berlin',
  since: '2026-11-20T09:00:00+00:00',
  total: 3815,
  per_day: [{ d: '2026-12-13', n: 182, e: 3 }, { d: '2026-12-14', n: 203, e: 2 }],
  per_hour: [{ h: '2026-12-14T20:00:00+00:00', n: 11 }, { h: '2026-12-14T21:00:00+00:00', n: 4 }],
  now: '2026-12-14T21:03:54+00:00',
};
const get = (method = 'GET') => new Request('https://deinehandschrift.com/api/besucher', { method });
const supabase = (status = 200, body = ROW) => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); };
  return { calls, fetchImpl };
};

test.beforeEach(() => _resetBesucher());

test('liefert die Summen aus public.widget_page_views() mit dem öffentlichen Schlüssel', async () => {
  const s = supabase();
  const r = await handleBesucher(get(), { fetchImpl: s.fetchImpl });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/json/);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=60');
  assert.deepEqual(await r.json(), ROW);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].url, `${SB_URL}/rest/v1/rpc/widget_page_views`);
  assert.equal(s.calls[0].init.method, 'POST');
  assert.equal(s.calls[0].init.headers.apikey, SB_KEY);
});

test('gibt nur bekannte Felder weiter und begrenzt die Listen', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ d: `2026-11-${String(i + 1).padStart(2, '0')}`, n: i, e: 0, geheim: 'x' }));
  const out = pick({ ...ROW, per_day: many, per_hour: Array(60).fill({ h: 'x', n: -5 }), email: 'a@b.c', users: [1] });
  assert.deepEqual(Object.keys(out), ['tz', 'since', 'total', 'per_day', 'per_hour', 'now']);
  assert.equal(out.per_day.length, 30);
  assert.deepEqual(Object.keys(out.per_day[0]), ['d', 'n', 'e']);
  assert.equal(out.per_hour.length, 48);
  assert.equal(out.per_hour[0].n, 0, 'negative oder kaputte Zahlen werden 0');
  assert.equal(pick(null), null);
  assert.equal(pick({ total: 1 }), null);
});

test('fragt Supabase höchstens einmal pro Minute', async () => {
  const s = supabase();
  let t = 1_000_000;
  const now = () => t;
  assert.equal((await handleBesucher(get(), { fetchImpl: s.fetchImpl, now })).status, 200);
  t += TTL_MS - 1;
  assert.equal((await handleBesucher(get(), { fetchImpl: s.fetchImpl, now })).status, 200);
  assert.equal(s.calls.length, 1);
  t += 2;
  assert.equal((await handleBesucher(get(), { fetchImpl: s.fetchImpl, now })).status, 200);
  assert.equal(s.calls.length, 2);
});

test('Fehlerfälle: nicht eingerichtet, Störung, kaputte Antwort, Netz weg, falsche Methode', async () => {
  let r = await handleBesucher(get(), supabase(404, { message: 'not found' }));
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: 'not_set_up' });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await handleBesucher(get(), supabase(500))).status, 502);
  assert.equal((await handleBesucher(get(), supabase(200, { hallo: 1 }))).status, 502);
  assert.equal((await handleBesucher(get(), { fetchImpl: async () => { throw new Error('offline'); } })).status, 502);
  r = await handleBesucher(get('POST'), supabase());
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET, HEAD');
  r = await handleBesucher(get('HEAD'), supabase());
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '');
});

test('Worker leitet /api/besucher weiter und zählt es nicht als Seitenaufruf', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  execFileSync(process.execPath, ['scripts/build-worker.mjs'], { cwd: root, stdio: 'ignore' });
  const worker = (await import(new URL('../dist/worker.js', import.meta.url).href + '?t=' + Date.now())).default;
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { urls.push(String(url)); return new Response(JSON.stringify(ROW), { status: 200 }); };
  try {
    const waits = [];
    const r = await worker.fetch(new Request('https://deinehandschrift.com/api/besucher', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone)', accept: '*/*' } }), {}, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).total, 3815);
    assert.deepEqual(urls, [`${SB_URL}/rest/v1/rpc/widget_page_views`]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
