// /mcp (MCP-Server für ChatGPT und Claude): Handshake beider Protokoll-Generationen, Werkzeuge, Kodierung,
// Grenzen, Fehlerfälle, CORS/Origin, Methoden, Mengenbegrenzung.
//   node --test tests/mcp-handler.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcp, encodeText, originAllowed, LIMITS, FORMS } from '../scripts/mcp-handler.mjs';

const URL_ = 'https://deinehandschrift.com/mcp';
const post = (data, { headers = {}, env = {}, raw } = {}) =>
  handleMcp(new Request(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: raw ?? JSON.stringify(data),
  }), env);
const rpc = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
const call = async (args, opt) => (await (await post(rpc('tools/call', { name: 'write_in_handwriting', arguments: args }), opt)).json()).result;
const textOf = (url) => decodeURIComponent(url.slice(url.indexOf('#text=') + 6).split('&')[0]);

test('Handshake (legacy): initialize, initialized, ping, tools/list', async () => {
  const init = await post(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } }));
  assert.equal(init.status, 200);
  assert.equal(init.headers.get('cache-control'), 'no-store');
  assert.equal(init.headers.get('mcp-session-id'), null);
  const { result } = await init.json();
  assert.equal(result.protocolVersion, '2025-06-18');
  assert.ok(result.capabilities.tools);
  assert.equal(result.serverInfo.name, 'deinehandschrift');

  const note = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(note.status, 202);
  assert.equal(await note.text(), '');

  assert.deepEqual((await (await post(rpc('ping'))).json()).result, {});
  const list = (await (await post(rpc('tools/list'), { headers: { 'mcp-protocol-version': '2025-11-25' } })).json()).result;
  assert.deepEqual(list.tools.map((t) => t.name), ['write_in_handwriting', 'fill_worksheet', 'check_worksheet', 'correct_worksheet', 'formatting_help', 'load_letters', 'picture']);
  for (const t of list.tools) {
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.destructiveHint, false);
    assert.equal(t.annotations.openWorldHint, false);
    assert.equal(t.inputSchema.type, 'object');
    assert.deepEqual(t.securitySchemes, [{ type: 'noauth' }]);
  }
});

test('Versionsaushandlung (legacy): unbekannte Version → neueste; unbekannter Header → 400', async () => {
  const { result } = await (await post(rpc('initialize', { protocolVersion: '1999-01-01' }))).json();
  assert.equal(result.protocolVersion, '2025-11-25');
  assert.equal((await (await post(rpc('initialize', {}))).json()).error.code, -32602);
  const r = await post(rpc('tools/list'), { headers: { 'mcp-protocol-version': '1999-01-01' } });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32022);
});

const modern = (method, params = {}, { version = '2026-07-28', headers = {}, caps = {} } = {}) =>
  post(rpc(method, { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientCapabilities': caps } }), {
    headers: { 'mcp-protocol-version': version, 'mcp-method': method, ...(params.name ? { 'mcp-name': params.name } : {}), ...headers },
  });

test('2026-07-28: server/discover, tools/list, tools/call ohne initialize', async () => {
  const d = (await (await modern('server/discover')).json()).result;
  assert.equal(d.resultType, 'complete');
  assert.ok(d.supportedVersions.includes('2026-07-28'));
  assert.equal(d.cacheScope, 'public');
  const l = (await (await modern('tools/list')).json()).result;
  assert.equal(l.tools.length, 7);
  assert.ok(l.ttlMs > 0);
  const c = (await (await modern('tools/call', { name: 'write_in_handwriting', arguments: { text: 'Hallo' } })).json()).result;
  assert.equal(c.resultType, 'complete');
  assert.equal(textOf(c.structuredContent.url), 'Hallo');
  const b64 = `=?base64?${btoa('formatting_help')}?=`;
  assert.equal((await modern('tools/call', { name: 'formatting_help' }, { headers: { 'mcp-name': b64 } })).status, 200);
});

test('2026-07-28: Fehlerfälle', async () => {
  const check = async (p, status, code) => {
    const r = await p;
    assert.equal(r.status, status);
    assert.equal((await r.json()).error.code, code);
  };
  await check(modern('tools/list', {}, { headers: { 'mcp-method': 'tools/call' } }), 400, -32020);
  await check(modern('tools/call', { name: 'formatting_help' }, { headers: { 'mcp-name': 'anders' } }), 400, -32020);
  await check(modern('tools/list', {}, { headers: { 'mcp-protocol-version': '2025-11-25' } }), 400, -32020);
  await check(modern('tools/list', {}, { version: '1900-01-01' }), 400, -32022);
  await check(modern('tools/list', {}, { caps: null }), 400, -32602);
  await check(modern('ping'), 404, -32601);
  await check(post(rpc('tools/list'), { headers: { 'mcp-protocol-version': '2026-07-28' } }), 400, -32602);
});

test('write_in_handwriting: Link, structuredContent, Markdown', async () => {
  const r = await call({ text: 'Die Zelle' });
  assert.equal(r.isError, false);
  assert.deepEqual(r.structuredContent, { url: 'https://deinehandschrift.com/#text=Die%20Zelle', characters: 9, form: 'auto', handwriting: 'sample' });
  assert.equal(r.content[0].text, `Der Text steht jetzt in Handschrift im Chat. In der App öffnen (PDF, GoodNotes): [In Handschrift öffnen](${r.structuredContent.url})`);
  for (const form of FORMS) {
    const u = (await call({ text: 'a', form })).structuredContent.url;
    assert.equal(u, `https://deinehandschrift.com/#text=a${form === 'auto' ? '' : `&form=${form}`}`);
  }
  const t = await call({ text: 'Inhalt', title: 'Bio' });
  assert.equal(textOf(t.structuredContent.url), '# Bio\n\nInhalt');
  assert.equal(textOf((await call({ text: '# Eigene\nx', title: 'Bio' })).structuredContent.url), '# Eigene\nx');
  assert.match((await call({ text: 'a' }, { env: { SITE_ORIGIN: 'http://localhost:4200/' } })).structuredContent.url, /^http:\/\/localhost:4200\/#text=/);
});

test('Kodierung: hin und zurück mit Umlauten, Emoji, &, #, %, Zeilenumbrüchen, Klammern', async () => {
  const text = "Äöüß 😀 A & B #1 50% (x) 'y' !*\n\n| a | b |\n$$ \\frac{1}{2} $$ + = ? &form=text";
  const url = (await call({ text, form: 'notizen' })).structuredContent.url;
  assert.equal(textOf(url), text);
  assert.ok(!/[()'!*\s]/.test(url.slice(url.indexOf('#'))));
  assert.equal(url.split('&').length, 2);
  assert.equal(url.split('#').length, 2);
  assert.equal(textOf((await call({ text: 'a\r\nb' })).structuredContent.url), 'a\nb');
  assert.equal(textOf((await call({ text: 'a\ud800b' })).structuredContent.url), 'a\uFFFDb');
  assert.equal(encodeText('()'), '%28%29');
});

test('Grenzen und falsche Argumente → isError mit Hinweis', async () => {
  assert.equal((await call({ text: 'a'.repeat(LIMITS.text) })).isError, false);
  assert.equal((await call({ text: '😀'.repeat(LIMITS.text) })).isError, false);
  const long = await call({ text: 'a'.repeat(LIMITS.text + 1) });
  assert.equal(long.isError, true);
  assert.match(long.content[0].text, /Teile ihn/);
  assert.equal(long.structuredContent, undefined);
  for (const args of [{}, { text: '  \n ' }, { text: 5 }, { text: 'a', form: 'x' }, { text: 'a', title: 'x'.repeat(201) }]) {
    assert.equal((await call(args)).isError, true, JSON.stringify(args));
  }
});

test('formatting_help liefert die Regeln', async () => {
  const { result } = await (await post(rpc('tools/call', { name: 'formatting_help', arguments: {} }))).json();
  assert.match(result.content[0].text, /\| Column A \|/);
  assert.match(result.content[0].text, /\\frac/);
});

test('JSON-RPC-Fehler', async () => {
  const code = async (r) => (await r.json()).error.code;
  assert.equal(await code(await post(rpc('prompts/list'))), -32601);
  assert.equal(await code(await post(rpc('tools/call', { name: 'gibtsnicht' }))), -32602);
  assert.equal(await code(await post(rpc('tools/call', { name: 'formatting_help', arguments: [] }))), -32602);
  assert.equal(await code(await post(rpc('tools/list', [1]))), -32602);
  const parse = await post(null, { raw: '{kaputt' });
  assert.equal(parse.status, 400);
  assert.equal(await code(parse), -32700);
  for (const bad of [{ id: 1, method: 'ping' }, { jsonrpc: '2.0', id: null, method: 'ping' }, 7, null]) {
    assert.equal(await code(await post(bad)), -32600);
  }
  assert.equal((await post({ jsonrpc: '2.0', id: 3, result: {} })).status, 202);
});

test('Stapel: nur 2025-03-26 bzw. ohne Versions-Header', async () => {
  const r = await post([rpc('ping', undefined, 1), { jsonrpc: '2.0', method: 'notifications/initialized' }, rpc('nix', undefined, 2)]);
  const out = await r.json();
  assert.deepEqual(out.map((x) => x.id), [1, 2]);
  assert.equal(out[1].error.code, -32601);
  assert.equal((await post([rpc('ping')], { headers: { 'mcp-protocol-version': '2025-06-18' } })).status, 400);
  assert.equal((await post([])).status, 400);
  assert.equal((await post(Array(LIMITS.batch + 1).fill(rpc('ping')))).status, 400);
});

test('Stapel: jede Nachricht zählt fürs Limit', async () => {
  let n = 0;
  const env = { MCP_LIMIT: { limit: async () => ({ success: ++n <= 6 }) } };
  assert.equal((await post(Array(LIMITS.batch).fill(rpc('ping')), { env })).status, 200);
  assert.equal(n, LIMITS.batch);
  assert.equal((await post(Array(LIMITS.batch).fill(rpc('ping')), { env })).status, 429);
  assert.ok(LIMITS.batch <= 5);
});

test('Origin und CORS', async () => {
  for (const origin of ['https://chatgpt.com', 'https://claude.ai', 'http://localhost:6274']) {
    const r = await post(rpc('ping'), { headers: { origin } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), origin);
  }
  const none = await post(rpc('ping'));
  assert.equal(none.status, 200);
  assert.equal(none.headers.get('access-control-allow-origin'), null);
  for (const origin of ['https://boese.example', 'null', 'https://claude.ai.boese.example']) {
    const r = await post(rpc('ping'), { headers: { origin } });
    assert.equal(r.status, 403, origin);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  }
  assert.ok(originAllowed('https://a.example', { MCP_ORIGINS: 'https://b.example, https://a.example' }));
  const pre = await handleMcp(new Request(URL_, { method: 'OPTIONS', headers: { origin: 'https://claude.ai' } }));
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /mcp-protocol-version/);
  assert.match(pre.headers.get('access-control-allow-methods'), /POST/);
});

test('Methoden und Header: GET, DELETE, Content-Type, Accept', async () => {
  const get = (accept, method = 'GET') => handleMcp(new Request(URL_, { method, headers: accept ? { accept } : {} }));
  assert.equal((await get('text/event-stream')).status, 405);
  assert.equal((await get()).status, 405);
  const html = await get('text/html,application/xhtml+xml,*/*;q=0.8');
  assert.equal(html.status, 302);
  assert.equal(html.headers.get('location'), 'https://deinehandschrift.com/chatgpt#verbinden');
  assert.equal((await get('text/html', 'DELETE')).status, 405);
  assert.equal((await get(null, 'DELETE')).status, 405);
  assert.equal((await post(rpc('ping'), { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await post(rpc('ping'), { headers: { accept: 'text/html' } })).status, 406);
  assert.equal((await post(rpc('ping'), { headers: { accept: '*/*' } })).status, 200);
});

test('Zu großer Körper: beim Lesen abgebrochen, auch ohne/mit falschem content-length', async () => {
  let pulled = 0;
  let cancelled = false;
  const stream = new ReadableStream({
    pull(c) {
      pulled++;
      c.enqueue(new Uint8Array(8 * 1024).fill(32));
    },
    cancel() { cancelled = true; },
  });
  const r = await handleMcp(new Request(URL_, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': '10' }, body: stream, duplex: 'half' }));
  assert.equal(r.status, 413);
  assert.ok(cancelled);
  assert.ok(pulled < 150, `zu viel gelesen: ${pulled}`);
});

test('Mengenbegrenzung: 429 je IP, Ausfall der Bindung stört nicht, nichts wird geloggt', async () => {
  const keys = [];
  const env = { MCP_LIMIT: { limit: async ({ key }) => (keys.push(key), { success: false }) } };
  const r = await post(rpc('ping'), { env, headers: { 'cf-connecting-ip': '203.0.113.9' } });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '60');
  assert.deepEqual(keys, ['203.0.113.9']);
  assert.equal((await post(rpc('ping'), { env: { MCP_LIMIT: { limit: async () => { throw new Error('weg'); } } } })).status, 200);

  const logged = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  Object.assign(console, { log: (...a) => logged.push(a), error: (...a) => logged.push(a), warn: (...a) => logged.push(a) });
  try {
    await call({ text: 'geheim' });
    await post(null, { raw: '{geheim' });
  } finally {
    Object.assign(console, orig);
  }
  assert.deepEqual(logged, []);
});
