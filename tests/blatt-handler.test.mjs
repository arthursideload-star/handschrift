// POST /api/blatt-ocr: Anmeldung, Tageslimit, Prüfung, Aufruf der Claude-API (Attrappe), Antwort bereinigen,
// und die Anwendung der Korrekturen im Browser-Modul (js/blatt-api.js). Es wird KEINE echte API aufgerufen.
//   node --test tests/blatt-handler.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sdk from '@anthropic-ai/sdk';
import { handleBlatt, validateBlatt, sanitizeBlatt, SCHEMA, SYSTEM } from '../scripts/blatt-handler.mjs';
import { applyFixes, flattenWords } from '../js/blatt-api.js';

const IMG = 'A'.repeat(4000);
const WORDS = [
  { i: 0, t: 'Aufgabe', b: [10, 10, 120, 40] },
  { i: 1, t: 'l.', b: [130, 10, 160, 40] },
  { i: 2, t: 'EE', b: [10, 60, 60, 80] },
];
const body = (extra = {}) => JSON.stringify({ image: { data: IMG, media_type: 'image/jpeg', w: 1000, h: 1400 }, words: WORDS, ...extra });
const req = (opt = {}) =>
  new Request('https://x/api/blatt-ocr', {
    method: opt.method || 'POST',
    headers: { 'content-type': 'application/json', ...(opt.token === null ? {} : { authorization: `Bearer ${opt.token || 'tok'}` }) },
    body: opt.method === 'GET' ? undefined : opt.body ?? body(),
  });
const RESULT = { fixes: [{ i: 1, t: '1.' }, { i: 2, t: '' }, { i: 99, t: 'x' }], extra: [{ t: 'Setze ein', b: [10, 100, 400, 130] }], notes: '' };
function fakeClient({ message, error } = {}) {
  const calls = [];
  return {
    calls,
    messages: {
      stream: (params) => {
        calls.push(params);
        return { finalMessage: async () => { if (error) throw error; return message ?? { model: params.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(RESULT) }], usage: {} }; } };
      },
    },
  };
}
function fakeFetch({ rpc = { status: 200, json: { ok: true, used: 3, limit: 30 } } } = {}) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(rpc.json ?? {}), { status: rpc.status, headers: { 'content-type': 'application/json' } }); };
  f.calls = calls;
  return f;
}
const env = { ANTHROPIC_API_KEY: 'test-key' };

test('Erfolg: Foto + Wortliste gehen an Claude, Korrekturen kommen bereinigt zurück', async () => {
  const client = fakeClient();
  const f = fakeFetch();
  const res = await handleBlatt(req(), env, { client, fetch: f, sdk });
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.deepEqual(d.fixes, [{ i: 1, t: '1.' }, { i: 2, t: '' }], 'unbekannte Nummer 99 wird verworfen');
  assert.equal(d.extra.length, 1);
  assert.equal(d.quota.used, 3);
  const p = client.calls[0];
  assert.equal(p.output_config.effort, 'medium');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.equal(p.system[0].text, SYSTEM);
  const text = p.messages[0].content.find((c) => c.type === 'text' && c.text.includes('Wörter der lokalen')).text;
  assert.match(text, /1: l\. @ \[130, 10, 160, 40\]/);
  assert.equal(p.messages[0].content.find((c) => c.type === 'image').source.data, IMG);
  assert.match(f.calls[0].url, /\/rpc\/tafel_take$/);
});

test('ohne Schlüssel 503, GET meldet configured, Anmeldung und Limit', async () => {
  let r = await handleBlatt(req(), {}, { fetch: fakeFetch(), sdk });
  assert.equal(r.status, 503);
  assert.equal((await (await handleBlatt(req({ method: 'GET' }), {}, {})).json()).configured, false);
  assert.equal((await (await handleBlatt(req({ method: 'GET' }), env, {})).json()).configured, true);
  const client = fakeClient();
  r = await handleBlatt(req({ token: null }), env, { client, fetch: fakeFetch(), sdk });
  assert.equal(r.status, 401);
  r = await handleBlatt(req(), env, { client, fetch: fakeFetch({ rpc: { status: 200, json: { ok: false, used: 30, limit: 30 } } }), sdk });
  assert.equal(r.status, 429);
  assert.equal(client.calls.length, 0);
});

test('Prüfung der Anfrage', async () => {
  const bad = (b) => validateBlatt(JSON.parse(b));
  assert.ok(bad(body()).image);
  assert.equal(bad(body({ image: { data: IMG, media_type: 'image/gif' } })).error, 'bad_request');
  assert.equal(bad(body({ words: [] })).error, 'bad_request');
  assert.equal(bad(body({ words: [{ i: 'a', t: 'x', b: [0, 0, 1, 1] }] })).error, 'bad_request');
  assert.equal(bad(body({ words: Array.from({ length: 2000 }, (_, i) => ({ i, t: 'x', b: [0, 0, 1, 1] })) })).error, 'bad_request');
  assert.equal(bad(body({ image: { data: 'A'.repeat(8e6), media_type: 'image/jpeg' } })).error, 'too_large');
  const r = await handleBlatt(req({ body: '{kaputt' }), env, { client: fakeClient(), fetch: fakeFetch(), sdk });
  assert.equal(r.status, 400);
});

test('Fehler der KI: Ablehnung, abgeschnitten, kaputte Antwort', async () => {
  const mk = (m) => handleBlatt(req(), env, { client: fakeClient({ message: m }), fetch: fakeFetch(), sdk });
  assert.equal((await mk({ stop_reason: 'refusal', content: [] })).status, 422);
  assert.equal((await mk({ stop_reason: 'max_tokens', content: [] })).status, 422);
  assert.equal((await mk({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'kein json' }] })).status, 502);
});

test('sanitizeBlatt: Rahmen im Bild, Texte kurz, doppelte Nummern', () => {
  const r = sanitizeBlatt({ fixes: [{ i: 0, t: ' a  b ' }, { i: 0, t: 'zweites' }], extra: [{ t: 'x', b: [-5, -5, 5000, 9000] }, { t: 'y', b: [1, 1, 2, 2] }], notes: 7 }, WORDS, { w: 100, h: 200 });
  assert.deepEqual(r.fixes, [{ i: 0, t: 'a b' }]);
  assert.deepEqual(r.extra, [{ t: 'x', b: [0, 0, 100, 200] }]);
  assert.equal(r.notes, '');
  assert.equal(sanitizeBlatt({}, WORDS), null);
  assert.ok(SCHEMA.required.includes('fixes'));
});

test('applyFixes: Wörter ersetzen, Müll entfernen, Fehlendes mit Rahmen ergänzen, nichts doppelt', () => {
  const lines = [
    { text: 'Aufgabe l.', x0: 10, y0: 10, x1: 160, y1: 40, conf: 40, words: [{ text: 'Aufgabe', x0: 10, y0: 10, x1: 120, y1: 40, conf: 40 }, { text: 'l.', x0: 130, y0: 10, x1: 160, y1: 40, conf: 20 }] },
    { text: 'EE', x0: 10, y0: 60, x1: 60, y1: 80, conf: 30, words: [{ text: 'EE', x0: 10, y0: 60, x1: 60, y1: 80, conf: 30 }] },
  ];
  const r = applyFixes(lines, { fixes: RESULT.fixes, extra: [...RESULT.extra, { t: 'doppelt', b: [12, 12, 118, 38] }] });
  assert.deepEqual(r.lines.map((l) => l.text), ['Aufgabe 1.', 'Setze ein']);
  assert.equal(r.lines[0].words[1].text, '1.');
  assert.equal(r.lines[1].words[0].x1, 400);
  assert.equal(r.changed, 3);
  // Server-Koordinaten (verkleinertes Bild) werden auf die der Erkennung zurückgerechnet
  const r2 = applyFixes(lines, { fixes: [], extra: [{ t: 'Neu', b: [5, 50, 10, 60] }] }, 2);
  assert.deepEqual(r2.lines.find((l) => l.text === 'Neu').words[0].x1, 20);
  assert.equal(flattenWords(lines).length, 3);
});
