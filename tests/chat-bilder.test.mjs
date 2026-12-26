// Bilder für Seiten aus dem Chat (scripts/chat-bilder.mjs) und ihr Platz auf der Seite (js/chat-blatt.js, js/notes-layout.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { articleNames, chatFileAllowed, handleChatBild, isGerman, pickImages, pictureTool, readImage, resolveImages, searchImages, sniff } from '../scripts/chat-bilder.mjs';
import { makeTicket } from '../scripts/chat-export.mjs';
import { handleMcp } from '../scripts/mcp-handler.mjs';
import { chatPages, fileLink, openFont, readFileLink, unwrap } from '../js/chat-blatt.js';
import { readFileSync } from 'node:fs';
import { COMMONS, calls, fakeFetch } from './fake-bilder.mjs';

const PNG = readFileSync(new URL('../icon-180.png', import.meta.url));
const store = () => {
  const m = new Map();
  return { m, get: async (k, o) => (m.has(k) ? ((o?.type || o) === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v, o) => void (m.set(k, v), m.set(`${k}:ttl`, o?.expirationTtl)) };
};
const file = (name) => ({ download_url: `https://files.oaiusercontent.com/${name}`, file_id: 'file_1' });
const font = openFont({ g: JSON.parse(readFileSync(new URL('../js/beispielschrift.json', import.meta.url), 'utf8')) });

test('Suche: nur Bilder mit Lizenz, beste zuerst, Urheber ohne HTML', () => {
  const got = pickImages(COMMONS);
  assert.equal(got.length, 2);
  assert.match(atob(got[0].src.slice(2).replace(/-/g, '+').replace(/_/g, '/')), /Erstes\.png$/);
  assert.equal(got[0].credit, 'Bild: Mia & Co, CC BY-SA 4.0, Wikimedia Commons');
  assert.deepEqual(pickImages({}), []);
});

test('Suche: überlastet oder zu viele Anfragen → kurz warten, sonst Bilder aus dem Artikel', async () => {
  let n = 0;
  const busy = (until) => async (u) => (++n <= until ? new Response('', { status: 429 }) : fakeFetch(u));
  assert.equal((await searchImages('cell', busy(1))).length, 2);
  const hosts = [];
  const article = async (u) => {
    const { host, searchParams: q } = new URL(u);
    hosts.push(host);
    if (host.startsWith('commons')) return Response.json({ error: { code: 'cirrussearch-too-busy-error' } });
    if (!q.get('generator')) return Response.json({ query: { redirects: [{ from: 'Human heart', to: 'Heart' }], normalized: [{ from: 'human heart', to: 'Human heart' }, { from: 'human', to: 'Human' }], pages: [{ title: 'Human' }, { title: 'Heart', pageimage: 'Erstes.png' }] } });
    assert.equal(q.get('titles'), 'Heart');
    return Response.json({ query: { pages: [{ ...COMMONS.query.pages[0], title: 'File:Heart-logo.png' }, ...COMMONS.query.pages] } });
  };
  const got = await searchImages('human heart diagram', article);
  assert.deepEqual(hosts.sort(), ['commons.wikimedia.org', 'commons.wikimedia.org', 'en.wikipedia.org', 'en.wikipedia.org']);
  assert.equal(got.length, 2);
  assert.match(Buffer.from(got[0].src.slice(2), 'base64url').toString(), /Erstes/);
  assert.deepEqual(articleNames('volcano cross section diagram'), ['volcano']);
  assert.deepEqual(articleNames('Aufbau der Pflanzenzelle'), ['Pflanzenzelle']);
  assert.ok(isGerman('Die Zelle ist klein und hat eine Wand.') && !isGerman('The cell has a wall and is small.'));
  const names = async () => Response.json({ query: { pages: ['Water Cycle - id.png', 'Water Cycle - de.png', 'Water Cycle.png'].map((t, i) => ({ ...COMMONS.query.pages[0], title: `File:${t}`, index: i + 1, imageinfo: [{ ...COMMONS.query.pages[0].imageinfo[0], thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/x/${i}.png` }] })) } });
  const first = async (lang) => Buffer.from((await searchImages('water cycle', names, lang))[0].src.slice(2), 'base64url').toString().at(-5);
  assert.deepEqual([await first('de'), await first('en')], ['1', '2']);
  n = 0;
  assert.deepEqual(await searchImages('cell', async () => (n++, new Response('', { status: 429, headers: { 'retry-after': '60' } }))), []);
  assert.equal(n, 3, 'lange Sperre: je Adresse nur eine Anfrage');
});

test('Bildzeilen: Suche, Datei aus dem Chat, erfundene Adresse, nichts gefunden', async () => {
  const CHAT = store();
  const r = await resolveImages({ CHAT }, 'A\n![Zelle](search: plant cell)\n![Foto](file:1)\n![Mond](https://boese.test/x.png)\n![X](suche: nichts)\nB', [file('a')], fakeFetch);
  assert.equal(r.text, 'A\n![Zelle](bild:1)\n![Foto](bild:2)\n![Mond](bild:3)\nB');
  assert.equal(r.missing, 1);
  assert.equal(r.images[1].list.length, 2);
  assert.match(r.images[2].list[0].src, /^[\w-]{22}$/);
  assert.equal(CHAT.m.get(`bild:${r.images[2].list[0].src}:ttl`), 3600);
  assert.ok(!calls.some((u) => u.includes('boese')), 'fremde Adressen werden nie abgeholt');
  const loose = await resolveImages({ CHAT }, 'Nur Text', [file('b')], fakeFetch);
  assert.equal(loose.text, 'Nur Text\n\n![](bild:1)');
});

test('Server holt nur Dateien von ChatGPT und nimmt nur echte Bilder', async () => {
  for (const u of ['http://files.oaiusercontent.com/a', 'https://boese.test/', 'https://oaiusercontent.com.boese.test/', 'https://169.254.169.254/', 'https://a:b@files.oaiusercontent.com/', 'file:///etc/passwd', null]) assert.equal(chatFileAllowed(u), false, String(u));
  assert.equal(chatFileAllowed('https://files.oaiusercontent.com/x?sig=1'), true);
  assert.equal(sniff(new TextEncoder().encode('<svg onload=1>')), null);
  assert.equal(await pictureTool(file('kein-bild'), { CHAT: store() }, fakeFetch), null);
  const redirect = async () => Object.defineProperty(new Response(PNG), 'url', { value: 'https://boese.test/' });
  assert.equal(await pictureTool(file('a'), { CHAT: store() }, redirect), null);
});

test('/api/chat-bild: ablegen nur mit Ticket, holen, Unsinn → 404', async () => {
  const env = { CHAT: store() };
  const at = (p, o) => handleChatBild(new Request(`https://deinehandschrift.com/api/chat-bild${p}`, o), env, fakeFetch);
  assert.equal((await at('', { method: 'POST', body: PNG })).status, 403);
  const t = await makeTicket(env, 'AbCdEfGhIjKlMnOpQrSt-_');
  assert.equal((await at(`?t=${t}`, { method: 'POST', body: '<html>' })).status, 400);
  const { src } = await (await at(`?t=${t}`, { method: 'POST', body: PNG })).json();
  const got = await at(`/${src}`);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal(got.headers.get('access-control-allow-origin'), '*');
  assert.equal((await got.arrayBuffer()).byteLength, PNG.length);
  assert.equal((await at(`/${pickImages(COMMONS)[0].src}`)).status, 200);
  const evil = `w/${btoa('https://boese.test/thumb/a.png').replace(/=+$/, '')}`;
  for (const p of ['/x', '/geheim', `/${evil}`, `/${'a'.repeat(22)}`]) assert.equal((await at(p)).status, 404, p);
  assert.equal((await at('', { method: 'DELETE' })).status, 405);
});

test('Werkzeug: Bilder stehen in _meta, der Text bekommt nur die Nummer', async () => {
  const call = async (args) => (await (await handleMcp(new Request('https://deinehandschrift.com/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write_in_handwriting', arguments: args } }) }), { CHAT: store() }, '', fakeFetch)).json()).result;
  const r = await call({ text: 'A\n![Zelle](search: plant cell)' });
  assert.match(decodeURIComponent(r.structuredContent.url), /\(bild:1\)/);
  assert.equal(r._meta['deinehandschrift/bilder'][1].list.length, 2);
  const none = await call({ text: 'A\n![Zelle](search: nichts)' });
  assert.equal(none._meta?.['deinehandschrift/bilder'], undefined);
  assert.match(none.content.at(-1).text, /nicht gefunden/);
  assert.equal((await call({ text: '' })).isError, true);
});

test('Seite: kleiner Rand links und rechts, umbrochene Zeilen laufen durch, Formeln links', () => {
  const long = 'Vulkane entstehen dort, wo sich die Platten der Erde bewegen und heißes Magma nach oben steigt und sich sammelt. '.repeat(3).trim();
  const wrapped = long.replace(/(.{50,60}) /g, '$1\n');
  assert.equal(unwrap(wrapped), long);
  const edges = (text, regler) => {
    const { pages } = chatPages({ text, form: null, paper: 'liniert', seed: 3, ...font, regler });
    const xs = pages[0].page.strokes.flatMap((s) => s.filter((_, i) => i % 3 === 0));
    return [Math.min(...xs), pages[0].size.w - Math.max(...xs)];
  };
  const [l, r] = edges(wrapped);
  assert.ok(l > 4 && l < 10 && r > 4 && r < 14, `${l} / ${r}`);
  assert.ok(edges('$$ a = b $$')[0] < 20, 'Formel steht links');
  assert.ok(edges(wrapped, { rand: 20 })[0] > 17);
});

test('Bild auf der Seite: links am Rand, darunter geht es weiter; im Link steht nur seine Adresse', () => {
  const images = { 1: { bitmap: {}, ratio: 0.75, scale: 0.6, credit: 'x', src: 'a'.repeat(22) } };
  const o = { text: 'Oben\n![Schnitt](bild:1)\nUnten', form: 'text', paper: 'liniert', seed: 3, ...font, images };
  const { pages } = chatPages(o);
  const im = pages[0].page.images[0];
  assert.equal(im.x, 8);
  assert.ok(Math.abs(im.w - (148 - 16) * 0.6) < 0.01);
  const inside = pages[0].page.strokes.some((s) => s[0] > im.x && s[0] < im.x + im.w && s[1] > im.y + 1 && s[1] < im.y + im.h - 1);
  assert.equal(inside, false, 'keine Schrift auf dem Bild');
  const big = chatPages({ ...o, images: { 1: { ...images[1], ratio: 2.6, scale: 1 } } });
  for (const p of big.pages) for (const x of p.page.images || []) assert.ok(x.y + x.h <= 210);
  assert.deepEqual(readFileLink(new URL(fileLink('https://x.de', 'pdf', o)).hash).images, { 1: { src: 'a'.repeat(22), scale: 0.6, credit: 'x' } });
  assert.deepEqual(readFileLink(`#text=a&b=${encodeURIComponent('[[1,"https://boese.test/",1,""]]')}`).images, {});
});

test('Bilder aus dem Chat: gespeichert nur mit persönlicher Adresse, sonst direkt an die Ansicht', async () => {
  const CHAT = store();
  const code = 'AbCdEfGhIjKlMnOpQrSt-_';
  await CHAT.put(`font:${code}`, JSON.stringify({ g: { a: [[[0, 0, 5, 5]]] }, s: 'print', p: { color: '#112233', width: 0.4 } }), { expirationTtl: 60 });
  const call = async (path, name, args) => (await (await handleMcp(new Request(`https://deinehandschrift.com${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), { CHAT }, '', fakeFetch)).json()).result;
  const pictures = () => [...CHAT.m.keys()].filter((k) => /^bild:.{22}$/.test(k)).length;
  const args = { text: 'a\n![Foto](file:1)', images: [file('a')] };

  // Beispielschrift: nichts abgelegt, aber die Ansicht weiß, welches Bild sie holen soll, und bekommt es direkt
  const sample = await call('/mcp', 'write_in_handwriting', args);
  assert.equal(pictures(), 0, 'anonym wird nichts gespeichert');
  assert.deepEqual(sample._meta['deinehandschrift/bilder'][1], { list: [], file: file('a').file_id });
  assert.match(decodeURIComponent(sample.structuredContent.url), /!\[Foto\]\(bild:1\)/);
  assert.doesNotMatch(JSON.stringify(sample.content), /nicht gefunden/);
  const direct = (await call('/mcp', 'picture', file('a'))).structuredContent;
  assert.equal(direct.type, 'image/png');
  assert.equal(sniff(Uint8Array.from(atob(direct.data), (c) => c.charCodeAt(0))), 'image/png');
  await call(`/mcp/${'x'.repeat(22)}`, 'picture', file('a')); // erfundener Code
  assert.equal(pictures(), 0);

  await call(`/mcp/${code}`, 'write_in_handwriting', args);
  assert.equal(pictures(), 1);
  assert.match((await call(`/mcp/${code}`, 'picture', file('a'))).structuredContent.src, /^[\w-]{22}$/);
});

test('Weiterleitungen und fremde Azure-Speicher führen nicht hinaus', async () => {
  for (const u of ['https://oaiboese.blob.core.windows.net/a.png', 'https://oai.blob.core.windows.net/a.png', 'https://files.openai.com.boese.test/']) assert.equal(chatFileAllowed(u), false, u);
  assert.equal(chatFileAllowed('https://oaidalleapiprodscus.blob.core.windows.net/a.png'), true);
  const asked = [];
  const to = (location) => async (url, o) => {
    asked.push(url);
    assert.equal(o.redirect, 'manual');
    return /start/.test(url) ? new Response(null, { status: 302, headers: { location } }) : new Response(PNG);
  };
  const start = { download_url: 'https://files.oaiusercontent.com/start', file_id: 'x' };
  assert.equal(await pictureTool(start, { CHAT: store() }, to('http://169.254.169.254/geheim')), null);
  assert.deepEqual(asked, ['https://files.oaiusercontent.com/start'], 'das fremde Ziel wird gar nicht erst gefragt');
  assert.equal((await pictureTool(start, { CHAT: store() }, to('/ziel.png'))).type, 'image/png');
  assert.equal(await pictureTool(start, { CHAT: store() }, to('/start')), null, 'Kreis');
});

test('Durchreiche zu Commons: „../“ kommt nicht aus dem erlaubten Ordner heraus', async () => {
  const src = (u) => `w/${btoa(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  const asked = [];
  const spy = async (u) => (asked.push(u), new Response(PNG));
  const base = 'https://upload.wikimedia.org/wikipedia/commons/thumb/';
  for (const u of [`${base}../../../private/a.png`, `${base}%2e%2e/%2e%2e/a.png`, `${base}..\\..\\a.png`]) assert.equal(await readImage({}, src(u), spy), null, u);
  assert.deepEqual(asked, []);
  assert.equal((await readImage({}, src(`${base}a/ab/X.png/960px-X.png`), spy)).type, 'image/png');
});
