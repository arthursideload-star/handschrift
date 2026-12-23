// Dateien aus dem Chat: Ticket, Schrift abholen, Zählen, Zahlen fürs Dashboard (scripts/chat-export.mjs, js/chat-blatt.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICKET_MS, countChat, handleChatDatei, handleChatZahlen, makeTicket, readTicket, sumUp } from '../scripts/chat-export.mjs';
import { handleMcp } from '../scripts/mcp-handler.mjs';
import { fileLink, fileName, readFileLink } from '../js/chat-blatt.js';

const CODE = 'AbCdEfGhIjKlMnOpQrSt-_';
const FONT = { g: { a: [[[0, 0, 10, 10]]] }, s: 'print', p: { color: '#1f2f6b', width: 0.4 } };
function store(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, get: async (k, o) => (m.has(k) ? ((o?.type || o) === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => void m.set(k, v) };
}
/** Kleiner D1-Ersatz: Tabelle fehlt zuerst, dann zählen */
function db() {
  const rows = new Map();
  let table = false;
  return { rows, prepare: (sql) => ({
    args: [],
    bind(...a) { this.args = a; return this; },
    async run() {
      if (/^create/.test(sql)) return void (table = true);
      if (!table) throw new Error('D1_ERROR: no such table: chat_exporte');
      const k = this.args.join('|');
      rows.set(k, (rows.get(k) || 0) + 1);
    },
    async all() {
      if (!table) throw new Error('D1_ERROR: no such table: chat_exporte');
      return { results: [...rows].map(([k, n]) => ({ stunde: k.split('|')[0], art: k.split('|')[1], n })) };
    },
  }) };
}
const env = () => ({ CHAT: store({ [`font:${CODE}`]: JSON.stringify(FONT) }), DB: db() });
const post = (e, body, headers = {}) => handleChatDatei(new Request('https://deinehandschrift.com/api/chat-datei', { method: 'POST', headers, body: JSON.stringify(body) }), e);

test('Ticket: enthält den Code nur verschlüsselt, gilt 1 Stunde, Änderungen fliegen auf', async () => {
  const e = env();
  const now = Date.now();
  const t = await makeTicket(e, CODE, now);
  assert.ok(!t.includes(CODE) && !atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')).includes(CODE));
  assert.equal(await readTicket(e, t, now + TICKET_MS - 5000), CODE);
  assert.equal(await readTicket(e, t, now + TICKET_MS + 1000), null);
  for (const bad of [t.slice(0, -2) + (t.endsWith('AA') ? 'BB' : 'AA'), 'x', '', null, CODE, `${t}.x`]) assert.equal(await readTicket(e, bad), null);
  assert.equal(await readTicket(env(), t), null, 'anderer Server-Schlüssel');
  assert.notEqual(await makeTicket(e, CODE), await makeTicket(e, CODE));
});

test('/api/chat-datei: Schrift nur mit gültigem Ticket, fremde Seiten nicht, Zählen ohne Inhalt', async () => {
  const e = env();
  const ticket = await makeTicket(e, CODE);
  assert.deepEqual(await (await post(e, { ticket })).json(), { font: FONT });
  assert.equal((await post(e, { ticket: 'x' })).status, 410);
  assert.equal((await post(e, null)).status, 410);
  assert.equal((await post(e, { ticket }, { origin: 'https://boese.example' })).status, 403);
  assert.equal((await handleChatDatei(new Request('https://deinehandschrift.com/api/chat-datei'), e)).status, 405);
  assert.equal((await post({}, { ticket })).status, 503);
  assert.equal((await post(e, { ticket, fertig: 'exe' })).status, 400);
  assert.equal(e.DB.rows.size, 0);
  for (let i = 0; i < 2; i++) assert.deepEqual(await (await post(e, { ticket, fertig: 'goodnotes' })).json(), { ok: true });
  assert.deepEqual([...e.DB.rows], [[`${new Date().toISOString().slice(0, 13)}|goodnotes`, 2]]);
  e.CHAT.m.delete(`font:${CODE}`);
  assert.equal((await post(e, { ticket })).status, 404);
});

test('Im Chat: Ticket kommt versteckt mit, geschriebene Seiten und Dateien werden gezählt', async () => {
  const e = env();
  const call = async (name, args) => (await (await handleMcp(new Request(`https://deinehandschrift.com/mcp/${CODE}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), e)).json()).result;
  const r = await call('write_in_handwriting', { text: 'aa' });
  const { t } = r._meta['deinehandschrift/schrift'];
  assert.equal(await readTicket(e, t), CODE);
  assert.ok(!JSON.stringify([r.content, r.structuredContent]).includes(t), 'die KI sieht das Ticket nicht');
  assert.equal(await readTicket(e, (await call('load_letters', { text: 'a' })).structuredContent.font.t), CODE);
  await call('load_letters', { text: 'a', saved: 'pdf' });
  assert.deepEqual([...e.DB.rows].map(([k, n]) => [k.split('|')[1], n]), [['text', 1], ['pdf', 1]]);
});

test('Zählen stört nie: ohne Datenbank, bei Fehlern, mit unbekannter Art', async () => {
  await countChat({}, 'pdf');
  const e = env();
  await countChat(e, 'quatsch');
  assert.equal(e.DB.rows.size, 0);
  const log = console.error;
  console.error = () => {};
  await countChat({ DB: { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('kaputt'); } }) }) } }, 'pdf');
  console.error = log;
});

test('sumUp: Zeiträume und Tage', () => {
  const now = new Date('2026-12-23T15:30:00Z');
  const s = sumUp([{ stunde: '2026-12-23T14', art: 'pdf', n: 2 }, { stunde: '2026-12-23T14', art: 'text', n: 9 }, { stunde: '2026-12-20T01', art: 'goodnotes', n: 3 }, { stunde: '2026-10-01T01', art: 'png', n: 4 }], now);
  assert.deepEqual(s.exports['24h'], { all: 2, png: 0, pdf: 2, goodnotes: 0, text: 9 });
  assert.deepEqual([s.exports['7d'].all, s.exports['30d'].all, s.exports.all.all], [5, 5, 9]);
  assert.equal(s.per_day.length, 30);
  assert.deepEqual([s.per_day.at(-1), s.per_day.at(-4)], [{ d: '2026-12-23', n: 2 }, { d: '2026-12-20', n: 3 }]);
});

test('/api/chat-zahlen: nur mit gültiger Sitzung der Zentrale', async () => {
  const e = env();
  const get = (token, answer) => handleChatZahlen(new Request('https://deinehandschrift.com/api/chat-zahlen', { headers: token ? { authorization: `Bearer ${token}` } : {} }), e, async () => Response.json(answer));
  assert.equal((await get('')).status, 401);
  assert.equal((await get('f'.repeat(40), { error: 'auth' })).status, 401);
  assert.equal((await get('n'.repeat(40), null)).status, 401);
  const ok = await get('g'.repeat(40), { per_day: [] });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).exports.all.all, 0, 'noch keine Tabelle → 0');
});

test('Link zur Datei: alles hinter dem #, hin und zurück; Dateiname aus der ersten Zeile', () => {
  const o = { text: '# Größe & Maß + 100 %\n- a=b', form: null, paper: 'kariert', seed: 42, ticket: 'ab-c_.xyz', lang: 'en', regler: { chaos: 60, gross: 90, zeile: 7.5, rand: 5 }, images: {} };
  const url = fileLink('https://deinehandschrift.com', 'goodnotes', o);
  assert.ok(url.startsWith('https://deinehandschrift.com/datei#'));
  assert.deepEqual(readFileLink(new URL(url).hash), { ...o, art: 'goodnotes' });
  assert.equal(readFileLink('#art=pdf&text='), null);
  assert.deepEqual([readFileLink('#art=exe&papier=x&wurf=-3&form=__proto__&text=a').art, readFileLink('#text=a').seed], ['pdf', 7]);
  assert.equal(fileName('\n# Größe: A/B **fett**\nx'), 'Größe A B fett');
  assert.equal(fileName('---\n***'), 'Handschrift');
  assert.ok([...fileName('x'.repeat(90))].length <= 40);
});
