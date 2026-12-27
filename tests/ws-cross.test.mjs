// Kreuzworträtsel: Gitter im Bild finden (ws-scan.js) und Wörter einpassen (ws-cross.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossAnswers, solveCrossword } from '../js/ws-cross.js';
import { findCrossword } from '../js/ws-scan.js';
import { analyzeSheet, fillSheet, groupLines } from '../js/worksheet.js';
import { makeFont } from './fixtures.mjs';

/** '#' = Kästchen */
const gitter = (rows, P = 20) => rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [{ col: x, row: y, x0: x * P, x1: (x + 1) * P, y0: y * P, y1: (y + 1) * P }] : [])));
const lies = (r) => { const m = new Map(r.letters.map((q) => [`${q.cell.col},${q.cell.row}`, q.ch])); return (x, y, dx, dy, n) => Array.from({ length: n }, (_, i) => m.get(`${x + i * dx},${y + i * dy}`) || '_').join(''); };

test('Antworten: Überschriften Waagerecht/Senkrecht, Markdown, Aufzählung in einer Zeile, Frage davor', () => {
  const w = (t) => crossAnswers(t).map((a) => `${a.id}${a.dir || ''} ${a.w}`);
  assert.deepEqual(w('**Waagerecht**\n1. König\n**4.** Burg\n\nSenkrecht:\n- 2: Ritter'), ['1h König', '4h Burg', '2v Ritter']);
  assert.deepEqual(w('Waagerecht: 1. König, 4. Burg\nSenkrecht: 2. Ritter'), ['1h König', '4h Burg', '2v Ritter']);
  assert.deepEqual(w('a) Wer regierte?: KÖNIG\nb) Lehen (geliehenes Land)'), ['a KÖNIG', 'b Lehen']);
  assert.deepEqual(w('| 1 | waagerecht | König |\n| 2 | senkrecht | Ritter |'), ['1h König', '2v Ritter']);
  assert.deepEqual(w('a) Die Bauern mussten hohe Abgaben an den Grundherrn zahlen.'), []);
});

// KÖNIG waagerecht, NAGEL senkrecht durch N, ESEL waagerecht ab E, LAMA senkrecht ab L
const G = ['#####....', '..#......', '..#......', '..####...', '..#..#...', '.....#...', '.....#...'];
test('Wörter kommen über Länge und Kreuzungen an ihren Platz, ohne dass eine Nummer lesbar ist', () => {
  const r = solveCrossword(gitter(G), crossAnswers('a) Lama\nb) Nagel\nc) Esel\nd) König'));
  const at = lies(r);
  assert.equal(at(0, 0, 1, 0, 5), 'KÖNIG');
  assert.equal(at(2, 0, 0, 1, 5), 'NAGEL');
  assert.equal(at(2, 3, 1, 0, 4), 'ESEL');
  assert.equal(at(5, 3, 0, 1, 4), 'LAMA');
  assert.deepEqual(r.open, []);
});

const ZWEI = ['####...####', '#.........#', '#.........#', '#.........#'];
test('Nicht eindeutig: lieber offen lassen als raten – ein gelesener Buchstabe daneben entscheidet', () => {
  const ans = crossAnswers('a) Wolf\nb) Wild\nc) Wald\nd) Dorn'); // WOLF, WILD und WALD passen auf dieselben Plätze
  const r = solveCrossword(gitter(ZWEI), ans);
  assert.ok(r === null || r.open.length > 0);
  const an = (id, x, y) => ({ id, x0: x, x1: x + 8, y0: y, y1: y + 10 });
  const s = solveCrossword(gitter(ZWEI), ans, [an('a', -12, 5), an('b', 6, -14), an('c', 126, 5), an('d', 206, -14)]);
  const at = lies(s);
  assert.equal(at(0, 0, 1, 0, 4), 'WOLF');
  assert.equal(at(0, 0, 0, 1, 4), 'WILD');
  assert.equal(at(7, 0, 1, 0, 4), 'WALD');
  assert.equal(at(10, 0, 0, 1, 4), 'DORN');
});

test('Übliche Nummerierung (links oben nach rechts unten) reicht als Hinweis', () => {
  const at = lies(solveCrossword(gitter(ZWEI), crossAnswers('Waagerecht\n1. Wolf\n2. Wald\nSenkrecht\n1. Wild\n3. Dorn')));
  assert.equal(at(0, 0, 1, 0, 4), 'WOLF');
  assert.equal(at(7, 0, 1, 0, 4), 'WALD');
});

test('Wort mit falscher Länge wird gemeldet, die anderen stehen trotzdem', () => {
  const r = solveCrossword(gitter(G), crossAnswers('a) Lamas\nb) Nagel\nc) Esel\nd) König'));
  assert.deepEqual(r.open.map((a) => a.w), ['Lamas']);
  assert.equal(lies(r)(2, 3, 1, 0, 4), 'ESEL');
});

test('Von Kästchen eingeschlossene Lücke zählt nicht als Kästchen', () => {
  const at = lies(solveCrossword(gitter(['####', '####', '####', '####']), crossAnswers('1) Tore\n2) Tank\n3) Keks\n4) Eins'))); // Ring um eine leere Mitte
  assert.equal(at(0, 0, 1, 0, 4), 'TORE');
  assert.equal(at(0, 0, 0, 1, 4), 'TANK');
  assert.equal(at(3, 0, 0, 1, 4), 'EINS');
  assert.equal(at(0, 3, 1, 0, 4), 'KEKS');
  assert.equal(at(1, 1, 1, 0, 2), '__');
});

// ---- Bild
const male = (rows, { P = 40, dunkel = false, farbe = 90, luecke = false, voll = false } = {}) => {
  const w = (rows[0].length + 2) * P, h = (rows.length + 2) * P, g = new Uint8Array(w * h).fill(255);
  const box = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * w + x] = v; };
  if (dunkel) box(P, P, w - P, h - P, 30);
  rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (c !== '#') return;
    const X = (x + 1) * P, Y = (y + 1) * P;
    box(X, Y, X + P, Y + P, farbe);
    box(X + 1, Y + 1, X + P - 1, Y + P - 1, 255);
    box(X + 4, Y + 4, X + 6, Y + 10, 60); // kleine Nummer
    if (voll) box(X + 14, Y + 14, X + 26, Y + 28, 40);
  }));
  if (luecke) box(P, P + 10, P, P + 10, 255);
  return [g, w, h, 0.5];
};
test('Gitter im Bild: helles und dunkles Rätsel, blasse Linien, unterbrochene Linie', () => {
  const n = G.join('').split('#').length - 1;
  for (const o of [{}, { dunkel: true }, { farbe: 225 }, { luecke: true }]) assert.equal(findCrossword(...male(G, o)).length, n, JSON.stringify(o));
});
test('Kein Kreuzworträtsel: volle Tabelle, Rechentabelle mit Zahlen in den Zellen', () => {
  assert.equal(findCrossword(...male(['#####', '#####', '#####', '#####'])).length, 0);
  assert.equal(findCrossword(...male(G, { voll: true })).length, 0);
});

test('Zwei Rätsel auf einem Blatt: jedes bekommt seine Wörter, gemeldet wird nur, was nirgends passt', () => {
  const teil = (rows, dx, dy, grid) => gitter(rows).map((c) => ({ ...c, x0: c.x0 + dx, x1: c.x1 + dx, y0: c.y0 + dy, y1: c.y1 + dy, grid }));
  // TIGER quer, IGEL ab dem I nach unten, ROSE ab dem R nach unten · dasselbe Muster mit anderen Längen
  const A = teil(['#####', '.#..#', '.#..#', '.#..#'], 40, 100, 0), B = teil(['######', '#...#.', '#...#.', '#...#.', '#...#.'], 40, 400, 1);
  const leer = () => ({ w: 595, h: 842, data: new Uint8Array(595 * 842) });
  const sheet = { kind: 'pdf', name: 'x', pages: [{ wPt: 595, hPt: 842, rules: [], lines: groupLines([{ str: 'Kreuzworträtsel', x0: 40, x1: 140, y0: 40, y1: 52 }]), scan: { hsegs: [], vsegs: [], cells: [], cross: [...A, ...B], eq: [], occ: leer(), dark: leer() } }] };
  const raw = 'a) Tiger\nb) Igel\nc) Rose\nd) Wasser\ne) Wolke\nf) Eimer\ng) Xylophon';
  const res = fillSheet(sheet, analyzeSheet(sheet), raw, { font: makeFont(), size: 1, messiness: 0, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1, stripMd: true });
  const hinweis = res.notes.find((n) => /Kreuzwort/.test(n)) || '';
  assert.match(hinweis, /Xylophon/);
  assert.doesNotMatch(hinweis, /Wasser|Wolke|Eimer|Tiger|Igel|Rose/);
  assert.equal(res.notes.filter((n) => /Kreuzwort/.test(n)).length, 1);
});
