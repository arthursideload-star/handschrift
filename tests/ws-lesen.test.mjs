// Arbeitsblatt-Foto lesen (js/ws-lesen.js): Tinte, Wortgrenzen, Unterstreichungen, Rechenkästchen
import test from 'node:test';
import assert from 'node:assert/strict';
import { inkOf, ohneStriche, gapsBetween, wordsFromInk, unreadInk, spacedRuns, textRows } from '../js/ws-lesen.js';
import { nurWort } from '../js/ws-wort.js';

// ---- „Schrift“: jedes Zeichen ein Rechteck; Leerzeichen und breite Lücken über at
const bild = (W, H, v = 255) => ({ W, H, g: new Uint8Array(W * H).fill(v) });
const rect = (b, x0, y0, x1, y1, v = 0) => { for (let y = y0; y < y1; y++) b.g.fill(v, y * b.W + x0, y * b.W + x1); };
/** Zeile zeichnen: [[Text, x]] mit 10 px breiten Zeichen im Abstand 12 px → gelesene Zeile wie von PP-OCR (Leerzeichen nur, wenn im Text) */
function zeile(b, stuecke, y0, gelesen) {
  const at = [];
  for (const [t, x] of stuecke) [...t].forEach((c, i) => { rect(b, x + i * 12, y0, x + i * 12 + 10, y0 + 24); at.push({ c, x: x + i * 12 + 5 }); });
  const X0 = at[0].x - 11, X1 = at[at.length - 1].x + 11, chars = [];
  let k = 0;
  for (const c of gelesen) chars.push(c === ' ' ? { c, p: 1, f: 0 } : { c, p: 0.99, f: (at[k++].x - X0) / (X1 - X0) });
  return { quad: [[X0, y0 - 4], [X1, y0 - 4], [X1, y0 + 28], [X0, y0 + 28]], text: gelesen, conf: 0.99, chars };
}

test('Tinte: Schrift auf weißem und auf grauem Grund, der Grund selbst nicht', () => {
  const b = bild(200, 64);
  rect(b, 100, 0, 200, 64, 170);
  rect(b, 20, 20, 24, 40, 60), rect(b, 150, 20, 154, 40, 60);
  const ink = inkOf(b.g, b.W, b.H);
  assert.ok(ink[30 * 200 + 22] && ink[30 * 200 + 152]);
  assert.ok(!ink[30 * 200 + 60] && !ink[10 * 200 + 180]);
});

test('Unterstreichung verschwindet, Buchstaben bleiben', () => {
  const b = bild(300, 60), ink = new Uint8Array(300 * 60);
  for (let y = 40; y < 43; y++) ink.fill(1, y * 300 + 10, y * 300 + 290);
  for (let y = 15; y < 43; y++) ink.fill(1, y * 300 + 50, y * 300 + 58);
  ohneStriche(ink, b.W, b.H, 30);
  assert.ok(!ink[41 * 300 + 150], 'Strich ist weg');
  assert.ok(ink[20 * 300 + 54] && ink[38 * 300 + 54], 'Buchstabe bleibt');
});

test('Fehlendes Leerzeichen: die breite Stelle im Bild trennt die Wörter', () => {
  const b = bild(500, 60), it = zeile(b, [['Das', 20], ['Haus', 72], ['ist', 136]], 18, 'DasHaus ist');
  const [l] = wordsFromInk([it], inkOf(b.g, b.W, b.H), b.W, b.H);
  assert.deepEqual(l.words.map((w) => w.text), ['Das', 'Haus', 'ist']);
  assert.ok(Math.abs(l.words[1].x0 - 72) <= 2 && Math.abs(l.words[1].x1 - 118) <= 3, JSON.stringify(l.words[1]));
});

test('Flecken am Zeilenrand gehören zu keinem Zeichen', () => {
  const runs = [{ x0: 0, x1: 40 }, { x0: 60, x1: 70 }, { x0: 72, x1: 82 }, { x0: 84, x1: 94 }];
  const g = gapsBetween([{ c: 'a', x: 65 }, { c: 'b', x: 77 }, { c: 'c', x: 89 }], runs, 24);
  assert.equal(Math.min(...g.spans.map((s) => s.x0)), 60);
});

test('Rechenkästchen: einzelne Zeichen in gleichem Abstand werden eine Reihe', () => {
  const b = bild(400, 80);
  [30, 62, 94, 126, 158].forEach((x) => (rect(b, x, 25, x + 12, 49), rect(b, x + 3, 28, x + 9, 46, 255)));
  const rest = unreadInk(inkOf(b.g, b.W, b.H), b.W, b.H, [], 26);
  assert.equal(rest.length, 5);
  const [r] = spacedRuns(rest, 26);
  assert.equal(r.length, 5);
  assert.equal(textRows(rest.map((q, i) => ({ ...q, x0: 30 + i * 15, x1: 42 + i * 15 })), 26).length, 0, 'zu kurz für eine Textzeile');
});

test('Nachbarwort neben der Lücke im Wort zählt nicht: „der Sta__“ → „Sta“', () => {
  const a = nurWort({ t: 'der Sta', x0: 0, x1: 42 }, 'pre');
  assert.equal(a.t, 'Sta');
  assert.ok(a.x1 === 42 && a.x0 > 18 && a.x0 < 30, `x0 = ${a.x0}`);
  assert.equal(nurWort({ t: 'Glü', x0: 0, x1: 18 }, 'pre').t, 'Glü');
  assert.equal(nurWort({ t: 'win –(2)', x0: 0, x1: 48 }, 'post').t, 'win');
});
