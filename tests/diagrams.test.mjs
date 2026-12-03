// Diagramme: Parser (Zeitstrahl, Tabelle) und Layout (nie leer, Hinweise bei Problemen).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFont } from './bots/lib/glyphs.mjs';
import { parseTimeline, parseTable, parseMindmap, layoutTimeline, layoutTable, layoutMindmap } from '../js/diagrams.js';
import { bbox } from '../js/geom.js';

const font = buildFont({ variants: 2, cursive: false });
const base = (page, extra = {}) => ({ page, margin: 10, cap: 5, colorful: false, messiness: 0.2, seed: 3, ...extra });
const A4 = { w: 210, h: 297 };
const A4L = { w: 297, h: 210 };
const inkOf = (res) => bbox(res.pages.flatMap((p) => p.strokes));
const strokeCount = (res) => res.pages.reduce((a, p) => a + p.strokes.length, 0);

test('Zeitstrahl: Zeitraum "1914 - 1918: Erster Weltkrieg"', () => {
  const { events } = parseTimeline('1914 - 1918: Erster Weltkrieg');
  assert.equal(events.length, 1);
  assert.match(events[0].date, /^1914 [-–] 1918$/);
  assert.equal(events[0].text, 'Erster Weltkrieg');
  assert.match(parseTimeline('1914-1918 Erster Weltkrieg').events[0].date, /^1914 [-–] 1918$/);
});

test('Zeitstrahl: "1. Mai 1945: Kriegsende" behält den Tag', () => {
  const e = parseTimeline('1. Mai 1945: Kriegsende').events[0];
  assert.equal(e.date, '1. Mai 1945');
  assert.equal(e.text, 'Kriegsende');
  // nummerierte Liste wird weiter entfernt
  const n = parseTimeline('1. 1789: Revolution\n2. 1806: Ende des Reiches').events;
  assert.deepEqual(n.map((x) => x.date), ['1789', '1806']);
});

test('Zeitstrahl: negative Jahre und v. Chr.', () => {
  const ev = parseTimeline('-500 Athen wird Demokratie\n500 v. Chr. Perserkriege\n- 44: Caesar stirbt').events;
  assert.equal(ev[0].date, '-500');
  assert.equal(ev[0].text, 'Athen wird Demokratie');
  assert.equal(ev[1].date, '500 v. Chr.');
  assert.equal(ev[1].text, 'Perserkriege');
  assert.equal(ev[2].text, 'Caesar stirbt');
});

test('Zeitstrahl: einfache Formen bleiben gleich', () => {
  const ev = parseTimeline('1789: Revolution\n1815 Wiener Kongress\nFrühling - Neubeginn').events;
  assert.deepEqual(ev.map((e) => e.date), ['1789', '1815', 'Frühling']);
  assert.equal(ev[1].text, 'Wiener Kongress');
});

test('Tabelle: maskierte Pipe \\| bleibt im Feld', () => {
  const t = parseTable('| A | B |\n|---|---|\n| x \\| y | z |');
  assert.equal(t.rows.length, 2);
  assert.deepEqual(t.rows[1], ['x | y', 'z']);
  assert.deepEqual(parseTable('a | b | c').rows[0], ['a', 'b', 'c']);
});

test('Tabelle: zu breit → nie leer, Wörter werden getrennt', () => {
  const long = 'Donaudampfschifffahrtsgesellschaftskapitaensmuetze';
  const rows = Array.from({ length: 6 }, () => Array.from({ length: 5 }, () => long));
  const res = layoutTable({ title: '', rows }, font, base(A4));
  assert.ok(res.pages.length >= 1 && strokeCount(res) > 50, 'Seite darf nicht leer sein');
  assert.ok(res.shrunk);
  assert.ok(res.notes.length > 0);
  const bb = inkOf(res);
  assert.ok(bb.x0 >= 0 && bb.x1 <= A4.w, 'auf der Seite');
});

test('Tabelle: unmöglich → trotzdem Strokes und unfit-Hinweis', () => {
  const row = Array.from({ length: 60 }, (_, i) => 'Spalte' + i);
  const res = layoutTable({ title: '', rows: [row, row] }, font, base(A4));
  assert.ok(strokeCount(res) > 0);
  assert.equal(res.unfit, true);
  assert.ok(res.notes.some((n) => /passt nicht/.test(n)));
});

test('Tabelle: normale Tabelle ohne Hinweise', () => {
  const res = layoutTable(parseTable('Jahr | Ereignis\n1789 | Revolution'), font, base(A4));
  assert.equal(res.shrunk, false);
  assert.equal(res.unfit, false);
  assert.deepEqual(res.notes, []);
});

test('Zeitstrahl: nie leer bei überlangem Wort', () => {
  const data = parseTimeline('1900: Donaudampfschifffahrtsgesellschaftskapitaensmuetzenverordnung\n1910: Kurz');
  const res = layoutTimeline(data, font, base({ w: 60, h: 100 }));
  assert.ok(strokeCount(res) > 20);
  const bb = inkOf(res);
  assert.ok(bb.x0 >= -0.5 && bb.x1 <= 60.5, `Tinte ${bb.x0}..${bb.x1} auf der Seite`);
});

test('Zeitstrahl waagerecht: Beschriftung bleibt auf der Seite', () => {
  const data = parseTimeline('1900: Donaudampfschifffahrtsgesellschaft\n1901: Kurz\n1902: Noch ein Text');
  const res = layoutTimeline(data, font, base(A4L, { direction: 'waagerecht' }));
  const bb = inkOf(res);
  assert.ok(bb.x0 >= 9.5 && bb.x1 <= A4L.w - 9.5, `Tinte ${bb.x0}..${bb.x1}`);
  assert.ok(strokeCount(res) > 0);
});

test('Zeitstrahl waagerecht: viele Ereignisse → senkrecht mit Hinweis', () => {
  const lines = Array.from({ length: 80 }, (_, i) => `${1800 + i}: Ereignis Nummer ${i}`).join('\n');
  const res = layoutTimeline(parseTimeline(lines), font, base(A4L, { direction: 'waagerecht' }));
  assert.ok(strokeCount(res) > 100);
  assert.ok(res.notes.some((n) => /senkrecht/.test(n)), res.notes.join('|'));
  assert.equal(res.shrunk, true);
  const bb = inkOf(res);
  assert.ok(bb.x0 >= 9.5 && bb.x1 <= A4L.w - 9.5);
});

test('Zeitstrahl waagerecht: wenige Ereignisse bleiben waagerecht ohne Hinweis', () => {
  const res = layoutTimeline(parseTimeline('1789: Revolution\n1815: Kongress\n1848: März'), font, base(A4L, { direction: 'waagerecht' }));
  assert.deepEqual(res.notes, []);
});

test('Mindmap: sehr große Karte → Mindestgröße-Hinweis', () => {
  const kids = Array.from({ length: 14 }, (_, i) => `Ast ${i}\n  Unterpunkt a${i}\n  Unterpunkt b${i}\n  Unterpunkt c${i}\n    Blatt ${i}`).join('\n');
  const res = layoutMindmap(parseMindmap('Zentrum\n' + kids), font, base({ w: 100, h: 120 }));
  assert.equal(res.unfit, true);
  assert.ok(res.notes.some((n) => /klein/.test(n)));
  const small = layoutMindmap(parseMindmap('Thema\n  A\n  B'), font, base(A4));
  assert.equal(small.unfit, false);
});
