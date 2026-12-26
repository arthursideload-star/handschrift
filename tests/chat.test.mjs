// Handschrift im Chat: persönliche Adresse (/api/chat), eigene Schrift in /mcp/<code>, Ansicht als eine Datei.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleChat, checkFont, fontFor, MAX_BODY, CODE_RE, WRITES_PER_DAY } from '../scripts/chat-handler.mjs';
import { handleMcp, WIDGET_URI } from '../scripts/mcp-handler.mjs';
import { fileLink, openFont, paperOf, readFileLink, startRegler } from '../js/chat-blatt.js';
import { chatPages } from '../js/chat-blatt.js';
import { layoutNotes } from '../js/notes-layout.js';
import { paperGeometry } from '../js/paper.js';
import { widgetHtml } from '../scripts/chat/build.mjs';
import { cleanSettings, packGlyphs, packPressure, packSettings, thin, unpackGlyphs } from '../js/schriftformat.js';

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

test('Speichern: unveränderte Schrift wird nicht neu geschrieben, je Konto gibt es eine Tagesgrenze', async () => {
  const CHAT = store();
  const meta = new Map();
  let writes = 0;
  const raw = CHAT.put;
  CHAT.put = async (k, v, o) => (writes++, meta.set(k, o.metadata ?? null), raw(k, v, o));
  CHAT.getWithMetadata = async (k) => ({ value: await CHAT.get(k), metadata: meta.get(k) ?? null });
  const env = { CHAT };
  const first = await (await put(env, 'a')).json();
  assert.equal(writes, 2, 'Schrift und Konto-Eintrag');
  for (let i = 0; i < 20; i++) assert.deepEqual(await (await put(env, 'a')).json(), first);
  assert.equal(writes, 2, '20-mal dasselbe: kein Schreibvorgang');
  const changed = (n) => ({ ...font, p: { ...font.p, width: 0.4 + n / 1000 } });
  for (let i = 1; i < WRITES_PER_DAY; i++) assert.equal((await put(env, 'a', changed(i))).status, 200);
  assert.equal(writes, 1 + WRITES_PER_DAY);
  assert.equal((await put(env, 'a', changed(99))).status, 429);
  assert.equal((await put(env, 'b')).status, 200, 'andere Konten sind nicht betroffen');
  // Neuer Tag: geht wieder. Nach einem Monat wird auch eine unveränderte Schrift verlängert (sonst liefe sie nach einem Jahr ab)
  meta.set(`font:${first.code}`, { d: '2000-01-01', n: 999 });
  assert.equal((await put(env, 'a', changed(99))).status, 200);
  const user = `user:${ID.a}`;
  CHAT.m.set(user, JSON.stringify({ ...JSON.parse(CHAT.m.get(user)), updated: '2026-01-01T00:00:00Z' }));
  const before = writes;
  await put(env, 'a', changed(99));
  assert.equal(writes, before + 2);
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
  assert.deepEqual(checkFont({ ...font, extra: 1, p: { color: 'red;x', width: 99, y: 1 } }), { g: font.g, s: 'print', p: { color: '#1f2f6b', width: 2, type: 'ballpoint' } });
  assert.equal(checkFont({ ...font, s: 'cursive' }).s, 'print', 'Schreibschrift nur, wenn es sie gibt');
});

test('/mcp/<code>: nur nötige Buchstaben, versteckt in _meta; falscher Code → Meldung, nie eine fremde Schrift', async () => {
  const env = { CHAT: store() };
  const { code } = await (await put(env, 'a')).json();
  const args = { name: 'write_in_handwriting', arguments: { text: 'bach' } };
  const own = (await mcp(env, `/mcp/${code}`, 'tools/call', args)).result;
  assert.deepEqual(Object.keys(own._meta['deinehandschrift/schrift'].g), ['a', 'b', 'ch']);
  assert.ok(!JSON.stringify([own.content, own.structuredContent]).includes('schrift/schrift'));
  for (const path of ['/mcp/falsch', `/mcp/${'A'.repeat(22)}`]) {
    const r = (await mcp(env, path, 'tools/call', args)).result;
    assert.deepEqual([r._meta, r.structuredContent.handwriting, r.content.length], [undefined, 'expired', 1]);
    assert.match(r.content[0].text, /NICHT geschrieben/);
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

test('Einstellungen der Website kommen im Chat an, jeder bekommt seine', async () => {
  const env = { CHAT: store() };
  const app = { messiness: 80, size: 90, lineSpacing: 9.5, margin: 5, slant: 7, letterSpacing: 120, wordSpacing: 90, paper: 'kariert-eng', paperColor: 'gelb', tableSize: 70, tableColor: false, tablePaper: 'punkte' };
  const mine = { ...font, p: { color: '#1c1c1e', width: 0.35, type: 'ballpoint' }, e: packSettings(app) };
  const a = await (await put(env, 'a', mine)).json();
  const b = await (await put(env, 'b')).json();
  const get = async (code) => (await mcp(env, `/mcp/${code}`, 'tools/call', { name: 'write_in_handwriting', arguments: { text: 'a' } })).result._meta['deinehandschrift/schrift'];
  const got = await get(a.code);
  assert.deepEqual([got.p, got.e], [mine.p, mine.e]);
  assert.equal((await get(b.code)).p.color, '#112233');
  const o = { text: 'a', form: 'notes', ...openFont(got) };
  assert.deepEqual(startRegler(o), { chaos: 80, gross: 90, zeile: 9.5, rand: 5 });
  assert.equal(startRegler({ ...o, form: 'table' }).gross, 70);
  assert.deepEqual([paperOf(o), paperOf({ ...o, form: 'table' }), o.pen.color], ['kariert-eng', 'punkte', '#1c1c1e']);
  const link = readFileLink(new URL(fileLink('https://x.de', 'pdf', { ...o, seed: 3, regler: startRegler(o), pen: { ...o.pen, color: '#b3261e' } })).hash);
  assert.deepEqual([link.color, link.paper, link.regler], ['#b3261e', 'kariert-eng', startRegler(o)]);
  // Unsinn wird zum Standard, auch bei Schriften von vor dieser Änderung
  assert.deepEqual(cleanSettings({ chaos: 'x', rand: 999, papier: '__proto__', blatt: '<b>', formen: { table: 3 } }), { ...cleanSettings(), rand: 30 });
  assert.equal(checkFont({ ...font, e: { boese: 1 } }).e.boese, undefined);
});

test('Füller: Stiftdruck reist mit und bleibt auf den Hundertstel genau', () => {
  const glyphs = { a: [{ s: [[0.1, 0.2, 0.33, 0.3, 0.4, 0.9]] }] };
  const f = checkFont({ g: packGlyphs(glyphs), d: packPressure(glyphs), s: 'print', p: { color: '#112233', width: 0.4, type: 'fountain' } });
  assert.deepEqual(unpackGlyphs(f.g, f.d), glyphs);
  assert.equal(checkFont({ ...font, d: { a: 1 } }).d, undefined);
});

test('Speicher fällt aus: keine fremde Schrift, sondern eine Meldung; einmal wird wiederholt', async () => {
  const env = { CHAT: store() };
  const { code } = await (await put(env, 'a')).json();
  const get = env.CHAT.get;
  let n = 0;
  const call = async (e) => (await mcp(e, `/mcp/${code}`, 'tools/call', { name: 'write_in_handwriting', arguments: { text: 'a' } })).result;
  env.CHAT.get = async (...x) => { if (++n === 1) throw new Error('kurz weg'); return get(...x); };
  assert.equal((await call(env)).structuredContent.handwriting, 'own');
  env.CHAT.get = async () => { throw new Error('weg'); };
  for (const e of [env, {}]) {
    const r = await call(e);
    assert.deepEqual([r.structuredContent.handwriting, r._meta], ['error', undefined]);
    assert.match(r.content[0].text, /NICHT geschrieben/);
  }
});

test('Gleiche Schrift und gleiche Einstellungen ergeben im Chat dieselben Striche wie auf der Website', () => {
  // zehn deutlich verschiedene Varianten je Buchstabe: Fehlt eine, wird eine andere gewählt
  const glyphs = Object.fromEntries([...'halomeinschrft'].map((ch, i) => [ch, Array.from({ length: 10 }, (_, v) => ({ s: [[0.0123456, -0.5 - v / 40, 0.5, 0.2 + i / 50, -0.1, 0.5, 0.4 + v / 50, -0.0004, 0.5]] }))]));
  const app = { messiness: 80, size: 90, lineSpacing: 9.5, margin: 5, slant: 7, letterSpacing: 120, wordSpacing: 90, paper: 'kariert', paperColor: 'weiss' };
  const text = 'hallo meine schrift\n\n- noch eine zeile mit allem';
  const page = { w: 148, h: 210 };
  const geo = paperGeometry(app.paper, page, app.lineSpacing, app.margin);
  const site = layoutNotes(text, { version: 1, glyphs }, { page, geo, capHeight: geo.spacing * 0.62 * 0.9, messiness: 0.8, slant: 7, letterSpacing: 1.2, wordSpacing: 0.9, seed: 42, cursive: false });
  const raw = checkFont(JSON.parse(JSON.stringify({ g: packGlyphs(glyphs), s: 'print', p: { color: '#1c1c1e', width: 0.35 }, e: packSettings(app) })));
  const o = { text, seed: 42, form: 'notes', ...openFont(fontFor(text, raw)) };
  const chat = chatPages({ ...o, regler: startRegler(o) });
  const [a, b] = [site.pages[0].strokes, chat.pages[0].page.strokes].map((l) => l.map((s) => [...(s.pts || s.p || s)]));
  assert.ok(a.length > 30);
  assert.equal(b.length, a.length);
  let worst = 0;
  a.forEach((s, i) => { assert.equal(b[i].length, s.length); s.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - b[i][k])); }); });
  assert.ok(Number.isFinite(worst) && worst < 0.06, `größte Abweichung ${worst} mm`);
});

test('Sehr große Schrift: es fallen Varianten weg, nie Buchstaben', () => {
  const raw = { g: Object.fromEntries([...'abc'].map((ch) => [ch, Array.from({ length: 10 }, () => [Array(200).fill(123)])])), s: 'print' };
  assert.equal(thin(raw, 1e6), raw);
  const small = thin(raw, 10_000);
  assert.ok(JSON.stringify(small).length <= 10_000 && small.g.a.length > 1);
  assert.deepEqual(Object.keys(small.g), ['a', 'b', 'c']);
});
