// Handschrift im Chat: persönliche Adresse (/api/chat), eigene Schrift in /mcp/<code>, Ansicht als eine Datei.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleChat, checkFont, fontFor, MAX_BODY, CODE_RE } from '../scripts/chat-handler.mjs';
import { handleMcp, WIDGET_URI } from '../scripts/mcp-handler.mjs';
import { widgetHtml } from '../scripts/chat/build.mjs';
import { packGlyphs, unpackGlyphs } from '../js/schriftformat.js';

const store = () => {
  const m = new Map();
  return { m, get: async (k, o) => (m.has(k) ? ((o?.type || o) === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v, o) => { assert.ok(o.expirationTtl > 0); m.set(k, v); }, delete: async (k) => void m.delete(k) };
};
const ID = { a: '11111111-1111-4111-8111-111111111111', b: '22222222-2222-4222-8222-222222222222' };
const auth = async (_, o) => { const id = ID[o.headers.authorization.slice(7)]; return id ? Response.json({ id }) : new Response('', { status: 401 }); };
const font = { g: { a: [[[0, 0, 100, -200]]], b: [[[0, 0, 5, 5]]], ch: [[[1, 1]]], ä: [[[1, 2]]] }, s: 'print', p: { color: '#112233', width: 0.4 } };
const api = (env, method, { user = 'a', body, headers = {} } = {}) => handleChat(new Request('https://deinehandschrift.com/api/chat', { method, headers: { ...(user ? { authorization: `Bearer ${user}` } : {}), ...headers }, body }), env, auth);
const put = (env, user, f = font) => api(env, 'PUT', { user, body: JSON.stringify({ font: f }) });
const mcp = async (env, path, method, params, widget = '<html>') => (await (await handleMcp(new Request(`https://deinehandschrift.com${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), env, widget)).json());

test('Adresse anlegen, erneuern, löschen; jeder sieht nur seine', async () => {
  const env = { CHAT: store() };
  assert.deepEqual(await (await api(env, 'GET')).json(), { code: null });
  const a = await (await put(env, 'a')).json();
  assert.match(a.code, CODE_RE);
  assert.equal((await (await put(env, 'a')).json()).code, a.code, 'gleiche Adresse nach dem Erneuern');
  assert.notEqual((await (await put(env, 'b')).json()).code, a.code);
  assert.equal((await (await api(env, 'GET')).json()).code, a.code);
  await api(env, 'DELETE');
  assert.equal(env.CHAT.m.size, 2, 'nur b bleibt übrig');
  assert.ok(![...env.CHAT.m.keys()].some((k) => k.includes(a.code)));
});

test('Ohne Anmeldung, fremde Seite, falsche Daten, ohne Speicher', async () => {
  const env = { CHAT: store() };
  assert.equal((await api(env, 'GET', { user: null })).status, 401);
  assert.equal((await api(env, 'GET', { user: 'x' })).status, 401);
  assert.equal((await api(env, 'GET', { headers: { origin: 'https://boese.example' } })).status, 403);
  assert.equal((await api(env, 'POST', { body: '{}' })).status, 405);
  for (const body of ['', '{', '{}', JSON.stringify({ font: { g: {} } }), JSON.stringify({ font: { g: { a: [[['<b>', 1]]] } } })]) assert.equal((await api(env, 'PUT', { body })).status, 400);
  assert.equal((await api(env, 'PUT', { body: 'x'.repeat(MAX_BODY + 1) })).status, 413);
  assert.equal((await api({}, 'GET')).status, 503);
  assert.equal(env.CHAT.m.size, 0);
  const kaputt = await handleChat(new Request('https://deinehandschrift.com/api/chat', { headers: { authorization: 'Bearer a' } }), env, async () => new Response('', { status: 500 }));
  assert.equal(kaputt.status, 503);
});

test('checkFont lässt nur bekannte Felder durch', () => {
  assert.deepEqual(checkFont({ ...font, extra: 1, p: { color: 'red;x', width: 99, y: 1 } }), { g: font.g, s: 'print', p: { color: '#1f2f6b', width: 0.9 } });
  assert.equal(checkFont({ ...font, s: 'cursive' }).s, 'print', 'Schreibschrift nur, wenn es sie gibt');
});

test('/mcp/<code>: nur nötige Buchstaben, versteckt in _meta; falscher Code → Beispielschrift mit Hinweis', async () => {
  const env = { CHAT: store() };
  const { code } = await (await put(env, 'a')).json();
  const args = { name: 'write_in_handwriting', arguments: { text: 'bach' } };
  const own = (await mcp(env, `/mcp/${code}`, 'tools/call', args)).result;
  assert.deepEqual(Object.keys(own._meta['deinehandschrift/schrift'].g), ['a', 'b', 'ch']);
  assert.ok(!JSON.stringify([own.content, own.structuredContent]).includes('schrift/schrift'));
  for (const path of ['/mcp/falsch', `/mcp/${'A'.repeat(22)}`]) {
    const r = (await mcp(env, path, 'tools/call', args)).result;
    assert.deepEqual([r._meta, r.structuredContent.handwriting, r.content.length], [undefined, 'expired', 2]);
    assert.equal((await mcp(env, path, 'tools/call', { name: 'load_letters', arguments: { text: 'bach' } })).result.isError, true);
  }
  const sample = (await mcp(env, '/mcp', 'tools/call', args)).result;
  assert.deepEqual([sample._meta, sample.structuredContent.handwriting], [undefined, 'sample']);
  assert.match(sample.content[1].text, /Beispielschrift/);
  assert.equal(own.structuredContent.handwriting, 'own');
  const back = (await mcp(env, `/mcp/${code}`, 'tools/call', { name: 'load_letters', arguments: { text: 'bach' } })).result;
  assert.deepEqual(back.structuredContent.font, own._meta['deinehandschrift/schrift']);
  assert.deepEqual(Object.keys(fontFor('b', font).g), ['a', 'b'], 'a als Baustein für ä');
});

test('Ansicht: Werkzeug verweist darauf, resources/list und resources/read liefern sie', async () => {
  const { tools } = (await mcp({}, '/mcp', 'tools/list')).result;
  assert.equal(tools[0]._meta.ui.resourceUri, WIDGET_URI);
  assert.equal((await mcp({}, '/mcp', 'resources/list')).result.resources[0].uri, WIDGET_URI);
  const [c] = (await mcp({}, '/mcp', 'resources/read', { uri: WIDGET_URI }, 'HTML')).result.contents;
  assert.equal(c.mimeType, 'text/html;profile=mcp-app');
  assert.equal(c.text, 'HTML');
  assert.equal((await mcp({}, '/mcp', 'resources/read', { uri: 'ui://fremd' })).error.code, -32002);
});

test('Ansicht ist eine einzige Datei ohne Nachladen', () => {
  const html = widgetHtml();
  assert.ok(html.length < 400_000, `${html.length} Zeichen`);
  assert.equal(html.match(/<\/script>/g).length, 3);
  assert.doesNotMatch(html, /<(?:script|link|img)[^>]+(?:src|href)="http/);
  assert.doesNotMatch(html, /%SKRIPT%|%SCHRIFT%|%VORLAGE%/);
  const js = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  assert.doesNotThrow(() => new Function(js));
});

test('Schriftformat: verpacken und auspacken', () => {
  const raw = { a: [[[0, -500, 120, 30]]] };
  assert.deepEqual(packGlyphs(unpackGlyphs(raw)), raw);
  assert.deepEqual(packGlyphs({ a: [], b: [{ s: [] }] }), {});
});
