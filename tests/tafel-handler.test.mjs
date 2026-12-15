// POST /api/tafel: Anmeldung, Tageslimit, Prüfung der Anfrage, Aufruf der Claude-API (nachgebildet),
// Fehlerfälle. Es wird KEINE echte API aufgerufen: Client und Supabase sind Attrappen.
//   node --test tests/tafel-handler.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sdk from '@anthropic-ai/sdk';
import { handleTafel, validateBody, sanitizeResult, SCHEMA, SYSTEM } from '../scripts/tafel-handler.mjs';
import { aiToMarkup, missingLines } from '../js/board-doc.js';

const Anthropic = sdk.default;
const IMG = 'A'.repeat(4000); // „Base64“ eines Bildes
const body = (extra = {}) => JSON.stringify({ images: [{ data: IMG, media_type: 'image/jpeg', w: 2000, h: 1200 }], board: 'green', ...extra });
const req = (opt = {}) =>
  new Request('https://x/api/tafel', {
    method: opt.method || 'POST',
    headers: { 'content-type': 'application/json', ...(opt.token === null ? {} : { authorization: `Bearer ${opt.token || 'tok'}` }) },
    body: opt.method === 'GET' ? undefined : opt.body ?? body(),
  });

const RESULT = {
  content_type: 'tafel',
  lines: [
    { id: 1, text: 'Die Fotosynthese', area: 1, box: [10, 10, 400, 60] },
    { id: 2, text: '6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂', area: 1, box: [10, 80, 700, 130] },
    { id: 3, text: 'Licht', area: 1, box: [10, 150, 200, 190] },
    { id: 4, text: '[?Chlorophyll?]', area: 1, box: [10, 200, 300, 240] },
  ],
  blocks: [
    { type: 'heading', level: 1, line_ids: [1], header: false, title: '' },
    { type: 'formula', level: 1, line_ids: [2], header: false, title: '' },
    { type: 'bullet', level: 1, line_ids: [3, 4], header: false, title: '' },
  ],
  notes: '',
};

/** Claude-Client-Attrappe: merkt sich die Anfragen, liefert eine Nachricht oder wirft einen Fehler. */
function fakeClient({ message, error, betaError } = {}) {
  const calls = [];
  const stream = (kind) => (params) => {
    calls.push({ kind, params });
    return {
      finalMessage: async () => {
        if (kind === 'beta' && betaError) throw betaError;
        if (error) throw error;
        return message ?? { model: params.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(RESULT) }], usage: { input_tokens: 5200, output_tokens: 900 } };
      },
    };
  };
  return { calls, beta: { messages: { stream: stream('beta') } }, messages: { stream: stream('plain') } };
}
/** Supabase-Attrappe für fetch */
function fakeFetch({ rpc = { status: 200, json: { ok: true, used: 3, limit: 30 } }, user = { status: 200 } } = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const r = url.includes('/rpc/tafel_take') ? rpc : user;
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
  f.calls = calls;
  return f;
}
const env = { ANTHROPIC_API_KEY: 'test-key' };
const apiErr = (Cls, status) => new Cls(status, { type: 'error', error: { type: 'x', message: 'x' } }, 'x', new Headers());

test('Erfolg: Bilder gehen an Claude (strukturierte Ausgabe, Ersatzmodell, Prompt-Cache), Ergebnis kommt zurück', async () => {
  const client = fakeClient();
  const f = fakeFetch();
  const res = await handleTafel(req(), env, { client, fetch: f, sdk });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.lines.length, 4);
  assert.equal(data.quota.used, 3);
  assert.equal(client.calls.length, 1);
  const p = client.calls[0].params;
  assert.equal(p.model, 'claude-opus-5-5');
  assert.deepEqual(p.thinking, { type: 'adaptive' });
  assert.equal(p.output_config.effort, 'high');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.fallbacks, 'default');
  assert.equal(p.system[0].cache_control.type, 'ephemeral');
  const img = p.messages[0].content.find((c) => c.type === 'image');
  assert.equal(img.source.data, IMG);
  // Tageslimit mit dem Token des Nutzers abgefragt, öffentlicher Schlüssel als apikey
  assert.match(f.calls[0].url, /\/rest\/v1\/rpc\/tafel_take$/);
  assert.equal(f.calls[0].init.headers.authorization, 'Bearer tok');
  // KI-Ergebnis → Markup: vollständig
  const m = aiToMarkup(data);
  assert.equal(missingLines(data.lines, m.markup).length, 0);
});

test('Konfiguration über die Umgebung (Modell, Aufwand, Limit); GET meldet, ob eingerichtet', async () => {
  const client = fakeClient();
  const f = fakeFetch();
  await handleTafel(req(), { ...env, TAFEL_MODEL: 'claude-sonnet-5-5', TAFEL_EFFORT: 'medium', TAFEL_DAILY_LIMIT: '12' }, { client, fetch: f, sdk });
  assert.equal(client.calls[0].params.model, 'claude-sonnet-5-5');
  assert.equal(client.calls[0].params.output_config.effort, 'medium');
  assert.equal(JSON.parse(f.calls[0].init.body).p_limit, 12);
  const g = await handleTafel(req({ method: 'GET' }), {}, {});
  assert.deepEqual(await g.json(), { configured: false, limit: 30 });
  const g2 = await handleTafel(req({ method: 'GET' }), env, {});
  assert.equal((await g2.json()).configured, true);
});

test('ohne Schlüssel: 503 not_configured (App nutzt dann die Erkennung auf dem Gerät)', async () => {
  const res = await handleTafel(req(), {}, { fetch: fakeFetch(), sdk });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'not_configured');
});

test('Anmeldung und Tageslimit', async () => {
  const client = fakeClient();
  let res = await handleTafel(req({ token: null }), env, { client, fetch: fakeFetch(), sdk });
  assert.equal(res.status, 401);
  res = await handleTafel(req(), env, { client, fetch: fakeFetch({ rpc: { status: 401 } }), sdk });
  assert.equal(res.status, 401);
  res = await handleTafel(req(), env, { client, fetch: fakeFetch({ rpc: { status: 200, json: { ok: false, used: 30, limit: 30 } } }), sdk });
  assert.equal(res.status, 429);
  assert.match((await res.json()).message, /30 pro Tag/);
  assert.equal(client.calls.length, 0, 'kein KI-Aufruf ohne Anmeldung oder über dem Limit');
  // Funktion noch nicht eingespielt → KI aus (sonst unbegrenzte Kosten über Gratis-Konten); nur mit ausdrücklichem Schalter nur Anmeldung prüfen
  res = await handleTafel(req(), env, { client, fetch: fakeFetch({ rpc: { status: 404 }, user: { status: 200 } }), sdk });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'not_configured');
  res = await handleTafel(req(), { ...env, TAFEL_ALLOW_NO_LIMIT: '1' }, { client, fetch: fakeFetch({ rpc: { status: 404 }, user: { status: 200 } }), sdk });
  assert.equal(res.status, 200);
  res = await handleTafel(req(), env, { client, fetch: fakeFetch({ rpc: { status: 404 }, user: { status: 401 } }), sdk });
  assert.equal(res.status, 401);
  // Gesamtlimit aller Konten erreicht
  res = await handleTafel(req(), env, { client, fetch: fakeFetch({ rpc: { status: 200, json: { ok: false, used: 0, limit: 30, global: true } } }), sdk });
  assert.equal(res.status, 429);
  assert.match((await res.json()).message, /ausgelastet/);
  // Mengenbegrenzung je Adresse (Cloudflare-Bindung)
  res = await handleTafel(req(), { ...env, TAFEL_LIMIT: { limit: async () => ({ success: false }) } }, { client, fetch: fakeFetch(), sdk });
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, 'rate_limited');
});

test('Server-Schlüssel für tafel_take: nur mit TAFEL_KEY gesendet, fehlender/falscher Schlüssel → KI aus, kein KI-Aufruf', async () => {
  const client = fakeClient();
  let f = fakeFetch();
  await handleTafel(req(), { ...env, TAFEL_KEY: 'k'.repeat(64) }, { client, fetch: f, sdk });
  assert.equal(f.calls[0].init.headers['x-tafel-key'], 'k'.repeat(64));
  assert.equal(f.calls[0].init.headers.authorization, 'Bearer tok', 'Nutzer-Token bleibt dabei (auth.uid())');
  f = fakeFetch();
  await handleTafel(req(), env, { client, fetch: f, sdk });
  assert.equal(f.calls[0].init.headers['x-tafel-key'], undefined, 'ohne Secret kein leerer Header');
  const before = client.calls.length;
  const res = await handleTafel(req(), env, { client, fetch: fakeFetch({ rpc: { status: 200, json: { ok: false, error: 'key', used: 0, limit: 30 } } }), sdk });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'not_configured');
  assert.equal(client.calls.length, before, 'ohne gültigen Schlüssel kein KI-Aufruf');
});

test('Anfrage wird geprüft: Bildanzahl, Format, Größe, kaputte Daten', async () => {
  assert.equal(validateBody({}).error, 'bad_request');
  assert.equal(validateBody({ images: [] }).error, 'bad_request');
  assert.equal(validateBody({ images: Array(6).fill({ data: IMG, media_type: 'image/jpeg' }) }).error, 'bad_request');
  assert.equal(validateBody({ images: [{ data: IMG, media_type: 'image/gif' }] }).error, 'bad_request');
  assert.equal(validateBody({ images: [{ data: 'A'.repeat(7_100_000), media_type: 'image/jpeg' }] }).error, 'too_large');
  assert.equal(validateBody({ images: [{ data: '<script>' + IMG, media_type: 'image/jpeg' }] }).error, 'bad_request');
  const ok = validateBody({ images: [{ data: IMG, media_type: 'image/jpeg', w: 2000.4, h: 1000 }, { data: IMG, media_type: 'image/png', x: 0.5, y: -1, tw: 2, th: 0.6 }], board: 'evil' });
  assert.equal(ok.images[1].role, 'tile');
  assert.deepEqual([ok.images[1].y, ok.images[1].tw], [0, 1]);
  assert.equal(ok.board, null);
  const client = fakeClient();
  const res = await handleTafel(req({ body: '{kaputt' }), env, { client, fetch: fakeFetch(), sdk });
  assert.equal(res.status, 400);
});

test('Fehler der API werden verständlich gemeldet; 400 mit Ersatzmodell → einmal ohne', async () => {
  const cases = [
    [apiErr(Anthropic.RateLimitError, 429), 503, 'busy'],
    [apiErr(Anthropic.AuthenticationError, 401), 503, 'not_configured'],
    [apiErr(Anthropic.InternalServerError, 500), 503, 'busy'],
    [new Anthropic.APIConnectionTimeoutError({ message: 'timeout' }), 504, 'timeout'],
    [new Error('kaputt'), 502, 'ai_error'],
  ];
  const orig = console.error;
  console.error = () => {};
  try {
    for (const [err, status, code] of cases) {
      const res = await handleTafel(req(), env, { client: fakeClient({ error: err }), fetch: fakeFetch(), sdk });
      assert.equal(res.status, status, code);
      const d = await res.json();
      assert.equal(d.error, code);
      assert.ok(d.message && !/key|token|stack/i.test(d.message));
    }
    const client = fakeClient({ betaError: apiErr(Anthropic.BadRequestError, 400) });
    const res = await handleTafel(req(), env, { client, fetch: fakeFetch(), sdk });
    assert.equal(res.status, 200);
    assert.deepEqual(client.calls.map((c) => c.kind), ['beta', 'plain']);
    assert.equal(client.calls[1].params.fallbacks, undefined);
  } finally {
    console.error = orig;
  }
});

test('Ablehnung, abgeschnittene und kaputte Antworten', async () => {
  const msg = (stop_reason, text = '{}') => ({ model: 'm', stop_reason, content: [{ type: 'text', text }], usage: {} });
  let res = await handleTafel(req(), env, { client: fakeClient({ message: msg('refusal', '') }), fetch: fakeFetch(), sdk });
  assert.equal((await res.json()).error, 'refusal');
  res = await handleTafel(req(), env, { client: fakeClient({ message: msg('max_tokens', '{"lines":[') }), fetch: fakeFetch(), sdk });
  assert.equal((await res.json()).error, 'too_long');
  res = await handleTafel(req(), env, { client: fakeClient({ message: msg('end_turn', 'kein json') }), fetch: fakeFetch(), sdk });
  assert.equal(res.status, 502);
  // Ersatzmodell hat geantwortet → wird gemeldet
  const fb = { ...msg('end_turn', JSON.stringify(RESULT)), usage: { input_tokens: 1, output_tokens: 1, iterations: [{ type: 'message' }, { type: 'fallback_message' }] } };
  res = await handleTafel(req(), env, { client: fakeClient({ message: fb }), fetch: fakeFetch(), sdk });
  assert.equal((await res.json()).fallback, true);
});

test('Ergebnis wird bereinigt; Schema ohne Rekursion und ohne Grenzen', () => {
  const s = sanitizeResult({ content_type: 'evil', lines: [{ id: 1, text: 'a', area: 'x', box: [1, 2] }, { id: 2 }, null], blocks: [{ type: 'evil', line_ids: [1, {}] }], notes: 5 });
  assert.equal(s.content_type, 'sonstiges');
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].box, null);
  assert.equal(s.blocks[0].type, 'text');
  assert.deepEqual(s.blocks[0].line_ids, [1]);
  assert.equal(sanitizeResult({ lines: 'x' }), null);
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const k of ['minItems', 'maxItems', 'minimum', 'maximum', 'minLength', 'maxLength', '$ref']) assert.ok(!(k in o), k);
    if (o.type === 'object') assert.equal(o.additionalProperties, false);
    Object.values(o).forEach(walk);
  };
  walk(SCHEMA);
  // die wichtigsten Regeln stehen im Prompt
  for (const w of ['Wörtlich', '[?Lesung?]', '[?]', 'Umlaute', 'Unicode', 'JEDE Zeile genau einem Block']) assert.ok(SYSTEM.includes(w), w);
});

test('echtes SDK: Anfrage (Header, Beta, Parameter) und Streaming-Antwort werden korrekt verarbeitet', async () => {
  const seen = [];
  const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const fetchStub = async (url, init) => {
    seen.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const text = JSON.stringify(RESULT);
    const events = [
      { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(0, 50) } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(50) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 700 } },
      { type: 'message_stop' },
    ];
    return new Response(sse(events), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const client = new Anthropic({ apiKey: 'test-key', fetch: fetchStub, maxRetries: 0 });
  const res = await handleTafel(req(), env, { client, fetch: fakeFetch(), sdk });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.lines.length, 4);
  assert.equal(data.usage.output_tokens, 700);
  const r = seen[0];
  assert.match(r.url, /\/v1\/messages(\?beta=true)?$/);
  assert.ok(r.headers.get('x-api-key') === 'test-key' || r.headers.get('authorization') === 'Bearer test-key', 'Schlüssel nur im Server-Request');
  assert.match(r.headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/);
  assert.equal(r.body.stream, true);
  assert.equal(r.body.fallbacks, 'default');
  assert.equal(r.body.output_config.format.type, 'json_schema');
  assert.equal(r.body.betas, undefined, 'betas gehen als Header, nicht im Body');
  assert.equal(r.body.messages[0].content.filter((c) => c.type === 'image').length, 1);
});
