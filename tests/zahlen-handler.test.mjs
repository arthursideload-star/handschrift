// Tests für /zahlen.json (scripts/zahlen-handler.mjs): Summen für das iPhone-Widget
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleZahlen, clean, MAX_AGE } from '../scripts/zahlen-handler.mjs';
import { SB_URL } from '../scripts/pageviews.mjs';

const NOW = new Date('2026-12-16T14:00:00.123Z');
const ROW = {
  users: 250, usersNew: 4, views: 812,
  days: [{ d: '2026-12-15', views: 700, signups: 9 }, { d: '2026-12-16', views: 112, signups: 4 }],
};
const req = (method = 'GET') => new Request('https://deinehandschrift.com/zahlen.json', { method });

function fakeCache() {
  const m = new Map();
  // wie caches.default: Treffer haben unveränderliche Header
  // und Cloudflare setzt dabei die Browser-Cache-Zeit der Zone ein (bei deinehandschrift.com 4 h)
  const frozen = (r) => { const h = r.headers; h.set('cache-control', 'public, max-age=14400'); h.set = () => { throw new TypeError("Can't modify immutable headers."); }; return r; };
  return { m, match: async (k) => (m.has(k.url) ? frozen(m.get(k.url).clone()) : undefined), put: async (k, r) => void m.set(k.url, r) };
}

test('clean gibt nur Zahlen und Tage weiter', () => {
  const out = clean({ ...ROW, email: 'x@y.de', days: [...ROW.days, { d: 'kaputt', views: 1 }] }, NOW);
  assert.deepEqual(out, { at: '2026-12-16T14:00:00Z', users: 250, usersNew: 4, views: 812, days: ROW.days });
  assert.equal(clean({ users: -3, views: 'x' }, NOW).users, 0);
  assert.throws(() => clean(null, NOW));
  assert.throws(() => clean([], NOW));
});

test('holt die Zahlen aus Supabase und legt sie 60 s in den Cache', async () => {
  const calls = [], cache = fakeCache(), waits = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(ROW)); };
  const ctx = { waitUntil: (p) => waits.push(p) };
  const res = await handleZahlen(req(), ctx, { fetchImpl, cache, now: () => NOW });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), `public, max-age=${MAX_AGE}`);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await res.json(), clean(ROW, NOW));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${SB_URL}/rest/v1/rpc/widget_zahlen`);
  assert.equal(calls[0].init.method, 'POST');
  await Promise.all(waits);
  const again = await handleZahlen(req(), ctx, { fetchImpl, cache, now: () => NOW });
  assert.equal(again.status, 200);
  assert.equal(calls.length, 1, 'zweiter Abruf kommt aus dem Cache');
  assert.equal(again.headers.get('cache-control'), `public, max-age=${MAX_AGE}`);
  again.headers.set('x-test', '1'); // wie secure() im Worker: Header müssen änderbar sein
  assert.deepEqual(await again.json(), clean(ROW, NOW));
});

test('Fehler bei Supabase: 503, nichts im Cache', async () => {
  const cache = fakeCache();
  const res = await handleZahlen(req(), {}, { fetchImpl: async () => new Response('nope', { status: 404 }), cache });
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(cache.m.size, 0);
  const down = await handleZahlen(req(), {}, { fetchImpl: async () => { throw new Error('offline'); }, cache });
  assert.equal(down.status, 503);
});

test('nur GET und HEAD', async () => {
  const fetchImpl = async () => new Response(JSON.stringify(ROW));
  assert.equal((await handleZahlen(req('POST'), {}, { fetchImpl, cache: null })).status, 405);
  const head = await handleZahlen(req('HEAD'), {}, { fetchImpl, cache: null });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});
