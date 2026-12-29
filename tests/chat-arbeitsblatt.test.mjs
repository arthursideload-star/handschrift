// Arbeitsblätter im Chat: Werkzeuge und Vermittlung zwischen Karte und KI (scripts/chat-arbeitsblatt.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { checkWorksheet, correctWorksheet, filesOf, handleChatBlatt, MAX_SHEETS, sheetType, sweep } from '../scripts/chat-arbeitsblatt.mjs';
import { handleMcp, INSTRUCTIONS } from '../scripts/mcp-handler.mjs';

const CODE = 'AbCdEfGhIjKlMnOpQrSt-_', OTHER = 'BbCdEfGhIjKlMnOpQrSt-_';
const FONT = JSON.stringify({ g: { a: [[[0, 0, 10, 10]]], z: [[[0, 0, 5, 5]]] }, s: 'print', p: { color: '#1f2f6b', width: 0.4 } });
const PDF = new TextEncoder().encode('%PDF-1.4\nGeheimer Inhalt');
const JPG = '/9j/AAAA';
function env() {
  const m = new Map([[`font:${CODE}`, { v: FONT }], [`font:${OTHER}`, { v: FONT }]]);
  const db = new DatabaseSync(':memory:');
  const all = (sql, a) => ({ results: db.prepare(sql).all(...a) });
  const get = async (k, o) => {
    const v = m.get(k)?.v, t = o?.type || o;
    return v === undefined ? null : t === 'json' ? JSON.parse(v) : t === 'arrayBuffer' ? new Uint8Array(v).slice().buffer : v;
  };
  return {
    m, db,
    CHAT: { get, getWithMetadata: async (k, o) => ({ value: await get(k, o), metadata: m.get(k)?.o?.metadata }), put: async (k, v, o) => void m.set(k, { v, o }), delete: async (k) => void m.delete(k) },
    DB: { prepare: (sql) => ({ run: async () => all(sql, []), all: async () => all(sql, []), bind: (...a) => ({ run: async () => all(sql, a), all: async () => all(sql, a) }) }) },
  };
}
const net = async () => new Response(PDF);
const cx = (e, code = CODE) => ({ env: e, code, base: 'https://deinehandschrift.com', fetch: net });
const tool = async (e, name, args, path = `/${CODE}`, doFetch = net, agent = 'Test') => (await (await handleMcp(new Request(`https://deinehandschrift.com/mcp${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': agent }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), e, 'W', doFetch, 'K')).json()).result;
const api = (e, path, body, wait) => handleChatBlatt(new Request(`https://deinehandschrift.com/api/chat-blatt/${path}`, body === undefined ? {} : { method: 'POST', body: body instanceof Uint8Array ? body : JSON.stringify(body) }), e, wait, net);
const FILE = { download_url: 'https://files.oaiusercontent.com/x', file_id: 'file_1', file_name: 'Blatt 1.pdf' };
const fill = (e, more = {}) => tool(e, 'fill_worksheet', { answers: '1. geheim', worksheet: FILE, ...more });
const report = (nr, over = {}) => ({ nr, text: `Page 1:\n1. gap: «Stand ${nr}»`, code: 'K7XM', bilder: [JPG], ...over });

test('ausfüllen → ansehen → verbessern, mit langem Warten auf beiden Seiten', async () => {
  const e = env(), r = await fill(e), id = r.structuredContent.sheet_id;
  assert.deepEqual([r.structuredContent.status, r.structuredContent.handwriting], ['filling', 'own']);
  const s = await (await api(e, id)).json();
  assert.deepEqual([s.answers, s.name, s.file, s.fix_nr, s.blick], ['1. geheim', 'Blatt 1', 'application/pdf', 0, 0]);
  assert.ok(s.font.g.a && s.font.g.z, 'ganzes Alphabet, damit auch Verbesserungen geschrieben werden können');
  assert.deepEqual(new Uint8Array(await (await api(e, `${id}/datei`)).arrayBuffer()), PDF);
  const seen = checkWorksheet({ sheet_id: id }, cx(e), 5000);
  assert.equal((await api(e, id, report(0))).status, 200);
  const c = await seen;
  assert.match(c.content[0].text, /Stand 0/);
  assert.deepEqual(c.content[1], { type: 'image', data: JPG, mimeType: 'image/jpeg' });
  const fixing = correctWorksheet({ sheet_id: id, picture_code: 'k7xm', fixes: [{ place: 1, text: 'neu' }] }, cx(e), 6000);
  const news = await (await api(e, `${id}?seit=0.0`, undefined, 5000)).json();
  assert.deepEqual([news.fixes, news.fix_nr], [[[{ place: 1, text: 'neu' }]], 1]);
  await api(e, id, report(1));
  assert.match((await fixing).content[0].text, /Stand 1/);
  const end = await correctWorksheet({ sheet_id: id, picture_code: '', fixes: [] }, cx(e));
  assert.match(end.content[0].text, /could not see|finished/);
});

test('Bild nicht gesehen: genau einmal schickt die Karte es in den Chat', async () => {
  const e = env(), id = (await fill(e)).structuredContent.sheet_id;
  await api(e, id, report(0));
  assert.match((await correctWorksheet({ sheet_id: id, picture_code: 'RATE', fixes: [] }, cx(e))).content[0].text, /could not see the picture/);
  assert.equal((await (await api(e, `${id}?seit=0.0`)).json()).blick, 2);
  await api(e, id, { blick: 3 });
  assert.match((await correctWorksheet({ sheet_id: id, fixes: [] }, cx(e))).content[0].text, /finished/);
});

test('Karte noch nicht fertig: nicht hängen, die Karte meldet sich dann selbst', async () => {
  const e = env(), id = (await fill(e)).structuredContent.sheet_id;
  assert.match((await checkWorksheet({ sheet_id: id }, cx(e), 0)).content[0].text, /not ready yet/);
  assert.equal((await (await api(e, id)).json()).blick, 2);
  assert.match((await correctWorksheet({ sheet_id: id, fixes: [{ place: 1, text: 'x' }] }, cx(e), 0)).content[0].text, /not ready yet/);
});

test('ohne Datei wählt der Nutzer das Blatt in der Karte; Änderungen von Hand bleiben', async () => {
  const e = env(), r = await fill(e, { worksheet: undefined }), id = r.structuredContent.sheet_id;
  assert.equal(r.structuredContent.status, 'needs_file');
  assert.equal((await api(e, `${id}/datei`)).status, 404);
  assert.equal((await api(e, `${id}/datei`, new TextEncoder().encode('<html>kein Blatt</html>'))).status, 400);
  assert.equal((await api(e, `${id}/datei?name=Mathe%20S.%2012.pdf`, PDF)).status, 200);
  assert.equal((await api(e, id, { stand: { edits: { a: { dx: 1 } }, round: 0 } })).status, 200);
  const s = await (await api(e, id)).json();
  assert.deepEqual([s.name, s.file, s.stand.edits], ['Mathe S 12', 'application/pdf', { a: { dx: 1 } }]);
  assert.equal((await fill(e, {}, )).structuredContent.status, 'filling');
  assert.equal((await tool(e, 'fill_worksheet', { answers: 'a', worksheet: { ...FILE, download_url: 'https://boese.example/x' } })).structuredContent.status, 'needs_file', 'fremde Adressen werden nicht geladen');
});

test('nur mit eigener Adresse, und nur für die eigenen Blätter', async () => {
  const e = env(), id = (await fill(e)).structuredContent.sheet_id;
  for (const [path, hand] of [['', 'sample'], ['/ZZZZEfGhIjKlMnOpQrSt-_', 'expired']]) {
    const r = await tool(e, 'fill_worksheet', { answers: 'a', worksheet: FILE }, path);
    assert.deepEqual([r.structuredContent.status, r.structuredContent.handwriting, r.structuredContent.sheet_id], ['not_filled', hand, undefined]);
  }
  await api(e, id, report(0));
  assert.ok((await checkWorksheet({ sheet_id: id }, cx(e, OTHER), 0)).isError);
  assert.ok((await correctWorksheet({ sheet_id: id, fixes: [] }, cx(e, OTHER))).isError);
  for (const bad of ['x', 'A'.repeat(22), '../fertig']) assert.equal((await api(e, bad)).status, 404);
  assert.ok((await tool(e, 'fill_worksheet', { answers: '' })).isError);
  assert.ok((await tool(e, 'fill_worksheet', { answers: 'a'.repeat(20_000) })).isError);
});

test('in der Datenbank steht nichts Lesbares, nach einer Stunde ist alles weg', async () => {
  const e = env(), id = (await fill(e)).structuredContent.sheet_id;
  await api(e, id, report(0));
  await correctWorksheet({ sheet_id: id, picture_code: 'K7XM', fixes: [{ place: 1, text: 'geheim' }] }, cx(e), 0);
  const dump = JSON.stringify([e.db.prepare('select * from chat_blaetter').all(), e.db.prepare('select * from chat_dateien').all()]);
  for (const secret of [id, CODE, 'geheim', 'Stand 0', JPG, 'Blatt 1', '%PDF', Buffer.from(PDF).toString('base64').slice(0, 12)]) assert.ok(!dump.includes(secret), secret);
  assert.deepEqual([...e.m.keys()].filter((k) => !/^(font:|geheim)/.test(k)), [], 'nichts davon im KV-Speicher');
  e.db.exec('update chat_blaetter set bis = 5; update chat_dateien set bis = 5');
  assert.equal((await api(e, id)).status, 404);
  await sweep(e);
  for (const t of ['chat_blaetter', 'chat_dateien']) assert.equal(e.db.prepare(`select count(*) n from ${t}`).get().n, 0);
});

test('Meldungen der Karte werden geprüft, fertige Dateien nur mit Schlüssel und nie als Webseite', async () => {
  const e = env(), id = (await fill(e)).structuredContent.sheet_id;
  for (const bad of [null, {}, report('0'), report(0, { bilder: ['<svg>'] }), report(0, { bilder: Array(7).fill(JPG) })]) assert.equal((await api(e, id, bad)).status, 400);
  assert.equal((await api(e, `${id}/fertig?art=html`, PDF)).status, 400);
  const { key } = await (await api(e, `${id}/fertig?art=pdf`, PDF)).json();
  const f = await api(e, `fertig/${key}`);
  assert.deepEqual([f.headers.get('content-type'), f.headers.get('content-disposition'), f.headers.get('access-control-allow-origin')], ['application/pdf', 'attachment', '*']);
  assert.equal((await api(e, `fertig/${'A'.repeat(22)}`)).status, 404);
  const big = new Uint8Array(3_000_000).map((_, i) => (i * 7919) % 251); // passt nicht in eine Zeile
  const two = await (await api(e, `${id}/fertig?art=png`, big)).json();
  assert.ok(Buffer.from(await (await api(e, `fertig/${two.key}`)).arrayBuffer()).equals(Buffer.from(big)));
  assert.equal(sheetType(new TextEncoder().encode('GIF89a......')), null);
  assert.equal((await handleChatBlatt(new Request('https://deinehandschrift.com/api/chat-blatt/x'), {})).status, 503);
});

const GPT = 'openai-mcp/1.0.0';
const two = [FILE, { ...FILE, download_url: 'https://files.oaiusercontent.com/y', file_id: 'file_2', file_name: 'IMG_2.PNG' }];
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

test('mehrere Blätter in einem Aufruf: jedes einzeln abholbar, in der Reihenfolge des Chats', async () => {
  const e = env();
  const r = await tool(e, 'fill_worksheet', { answers: '=== 1: A ===\n1. x\n=== 2: B ===\n1. y', worksheets: two }, undefined, async (u) => new Response(String(u?.url || u).endsWith('/y') ? PNG : PDF));
  assert.equal(r.structuredContent.status, 'filling');
  const id = r.structuredContent.sheet_id, s = await (await api(e, id)).json();
  assert.deepEqual([s.files, s.ids, s.file], [['application/pdf', 'image/png'], ['file_1', 'file_2'], 'application/pdf']);
  assert.deepEqual(new Uint8Array(await (await api(e, `${id}/datei?n=0`)).arrayBuffer()), PDF);
  assert.deepEqual(new Uint8Array(await (await api(e, `${id}/datei?n=1`)).arrayBuffer()), PNG);
  assert.equal((await api(e, `${id}/datei?n=2`)).status, 404);
  assert.deepEqual(await (await api(e, `${id}/da`)).json(), { da: 2 });
});

test('Dateien so, wie die Chats sie wirklich schicken: Objekt, Liste, nur Kennung, doppelt, Unsinn', () => {
  const ids = (v) => filesOf(v).map((f) => [f.url, f.id]);
  assert.deepEqual(ids({ worksheets: ['file_abc', 'file-xyz', 'sediment://file_1'] }), [['', 'file_abc'], ['', 'file-xyz'], ['', 'sediment://file_1']]);
  assert.deepEqual(ids({ worksheet: FILE }), [[FILE.download_url, 'file_1']]);
  assert.deepEqual(ids({ worksheets: [], worksheet: FILE }), [[FILE.download_url, 'file_1']]);
  assert.deepEqual(ids({ worksheets: [FILE, FILE] }), [[FILE.download_url, 'file_1']], 'dasselbe Bild nur einmal');
  assert.deepEqual(ids({ worksheets: ['/mnt/data/bild.png', null] }), [['', ''], ['', '']]);
  assert.deepEqual(ids({}), []);
  assert.equal(filesOf({ worksheets: Array.from({ length: 20 }, (_, i) => `file_${i}`) }).length, MAX_SHEETS);
});

test('ChatGPT vergisst den Anhang: einmal neu versuchen, danach auswählen lassen; mit Kennung holt die Karte ihn selbst', async () => {
  const e = env(), go = (args, agent = GPT) => tool(e, 'fill_worksheet', { answers: 'a', ...args }, undefined, net, agent);
  const again = /one more time/;
  const a = await go({}), b = await go({});
  assert.match(a.content[0].text, again);
  assert.doesNotMatch(b.content[0].text, again);
  assert.ok(b.content[0].text.includes(`https://deinehandschrift.com/blatt#${b.structuredContent.sheet_id}`));
  assert.deepEqual([a.structuredContent.status, b.structuredContent.status], ['needs_file', 'needs_file']);
  assert.doesNotMatch((await tool(env(), 'fill_worksheet', { answers: 'a' }, undefined, net, 'Claude-User')).content[0].text, again, 'Claude schickt nie Dateien');
  const known = await go({ worksheets: ['file_abc'] });
  assert.equal(known.structuredContent.status, 'filling');
  assert.deepEqual((await (await api(e, known.structuredContent.sheet_id)).json()).ids, ['file_abc']);
  assert.equal((await go({ worksheets: ['file_abc'] }, 'Claude-User')).structuredContent.status, 'needs_file');
});

test('Blätter nachreichen: Nummern geprüft, erst vollständig gemeldet, Adressen nur vom Dateispeicher von OpenAI', async () => {
  const e = env(), id = (await fill(e, { worksheet: undefined })).structuredContent.sheet_id;
  const da = async () => (await (await api(e, `${id}/da`)).json()).da;
  for (const q of ['n=1&von=1', 'n=-1&von=2', 'n=x', 'n=0&von=99']) assert.equal((await api(e, `${id}/datei?${q}`, PDF)).status, 400, q);
  assert.equal(await da(), 0);
  assert.equal((await api(e, `${id}/datei?n=0&von=2`, PDF)).status, 200);
  assert.equal(await da(), 0, 'das zweite fehlt noch');
  assert.equal((await api(e, `${id}/datei?n=1&von=2&art=adresse`, { url: 'https://boese.example/x' })).status, 400);
  assert.equal((await api(e, `${id}/datei?n=1&von=2&art=adresse`, { url: FILE.download_url })).status, 200);
  assert.equal(await da(), 2);
  assert.equal((await api(e, `${id}/datei?n=0&von=1`, PNG)).status, 200);
  assert.equal(await da(), 1, 'neu gewählt ersetzt alle');
});

test('alte Verbindung ohne fill_worksheet: Sieht der Text nach Arbeitsblatt aus, kommt der Link dazu', async () => {
  const e = env(), write = async (args) => (await tool(e, 'write_in_handwriting', args)).content.map((c) => c.text).join('\n');
  const hint = /\/blatt#([\w-]{22})/;
  const t = await write({ title: 'Arbeitsblatt Präsens', text: '1. heißt\n2. kommt' });
  const id = t.match(hint)[1];
  assert.match(t, /Refresh/);
  assert.equal((await (await api(e, id)).json()).answers, '1. heißt\n2. kommt');
  assert.match(await write({ text: '# Aufgabe 1\nx\n\n# Aufgabe 2\ny' }), hint);
  assert.doesNotMatch(await write({ title: 'Vulkane', text: '# Vulkane\n- Lava\n- Asche' }), hint);
});

test('Hinweise für die KI: Arbeitsblätter zuerst, kurz genug für ChatGPT', () => {
  assert.ok(INSTRUCTIONS.length <= 512, String(INSTRUCTIONS.length));
  assert.match(INSTRUCTIONS.slice(0, 200), /fill_worksheet/);
});
