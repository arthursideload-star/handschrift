// Rechenaufgaben mit Brüchen: „=“ im Bild finden (ws-scan.js) und Ergebnisse verteilen (ws-eq.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcGroups, calcValues, placeCalc, labelBoxes } from '../js/ws-eq.js';
import { findEquals } from '../js/ws-scan.js';

const zeilen = (t) => t.split('\n').map((l) => l.trim());
const wo = (r) => r.map(({ g, spots }) => `${g.main}: ${spots.map((s) => `${s.x0}/${s.y}`).join(' ')}`);

test('Antwort in Blöcke: Aufgabennummer, a) b) c), auch mehrere in einer Zeile; Text und Gleichungen zählen nicht', () => {
  const g = calcGroups(zeilen('Aufgabe 1:\na) 1/2 + 1/4 = 3/4\nb) 2/3\n\n2. a) 1/5; b) 2 1/7 c) 3\n\nAufgabe 3\na) Weil 3 kleiner ist\nb) 4\n\nAufgabe 4\na) x = 3\nb) x = 5'));
  assert.deepEqual(g.map((q) => [q.main, q.items.map((i) => i.v)]), [['1', ['1/2 + 1/4 = 3/4', '2/3']], ['2', ['1/5', '2 1/7', '3']]]);
});

test('Gedruckte Rechnung nicht wiederholen, Rechenweg behalten, bei wenig Platz nur das Ergebnis', () => {
  const it = (...v) => v.map((q) => ({ v: q }));
  assert.deepEqual(calcValues(it('11/14 + 9/14 = 20/14 = 1 3/7', '2/3 (gekürzt mit 6)'), [200, 200]), ['20/14 = 1 3/7', '2/3']);
  assert.deepEqual(calcValues(it('11/14 + 9/14 = 20/14 = 1 3/7'), [50]), ['1 3/7']);
  assert.deepEqual(calcValues(it('97/194 = 1/2', '3/9 = 1/3'), [90, 90]), ['1/2', '1/3']);
  assert.deepEqual(calcValues(it('10/7 = 1 3/7', '2/3'), [200, 200]), ['10/7 = 1 3/7', '2/3']);
});

const spots = (...l) => l.map(([x0, y]) => ({ x0, y }));
const A = calcGroups(zeilen('Aufgabe 1\na) 1/2\nb) 1/3\nc) 1/4\nd) 1/5'));
test('Reihenfolge: nebeneinander, außer die Buchstaben zeigen, dass untereinander nummeriert ist', () => {
  const S = spots([100, 50], [300, 50], [100, 90], [300, 90]);
  assert.deepEqual(wo(placeCalc(A, S, [], [], [])), ['1: 100/50 300/50 100/90 300/90']);
  assert.deepEqual(wo(placeCalc(A, S, [{ k: 1, x: 40, y: 90 }], [], [])), ['1: 100/50 100/90 300/50 300/90']);
});

test('Zwei Aufgaben: Nummern und Zwischentext trennen sie, eine fremde Rechnung davor bleibt leer', () => {
  const g = calcGroups(zeilen('Aufgabe 1\na) 1/2\nb) 1/3\n\nAufgabe 2\na) 3/4\nb) 4/5'));
  const S = spots([100, 20], [100, 80], [100, 110], [100, 200], [100, 230]);
  assert.deepEqual(wo(placeCalc(g, S, [{ k: 0, x: 40, y: 80 }, { k: 1, x: 40, y: 230 }], [{ main: '1', y: 60 }, { main: '2', y: 180 }], [{ y: 60 }, { y: 180 }])), ['1: 100/80 100/110', '2: 100/200 100/230']);
});

test('Ohne lesbaren Hinweis und ohne genaue Übereinstimmung wird nichts verteilt', () => {
  assert.deepEqual(placeCalc(A, spots([100, 50], [100, 90], [100, 130], [100, 170], [100, 210]), [], [], []), []);
});

const bild = (striche, w = 200, h = 80) => { const g = new Uint8Array(w * h).fill(255); for (const [x0, y0, x1, y1, v = 40] of striche) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * w + x] = v; return [g, w, h, 0.5]; };
test('„=“ im Bild: zwei gleiche kurze Striche; Bruchstrich, Minus und lange Doppellinie sind keines', () => {
  const r = findEquals(...bild([[100, 38, 112, 39], [100, 43, 112, 44]]));
  assert.equal(r.length, 1);
  assert.ok(Math.abs(r[0].x0 - 50) < 1 && Math.abs(r[0].x1 - 56.5) < 1);
  assert.equal(findEquals(...bild([[100, 38, 112, 39]])).length, 0);
  assert.equal(findEquals(...bild([[20, 38, 150, 39], [20, 43, 150, 44]])).length, 0);
  assert.equal(findEquals(...bild([[100, 38, 112, 39], [100, 43, 130, 44]])).length, 0);
  assert.equal(findEquals(...bild([[100, 38, 112, 39, 225], [100, 43, 112, 44, 225]])).length, 1); // blass
});

test('Der Buchstabe steht am Anfang der Rechnung, nicht vor der Nachbarspalte', () => {
  const w = 400, h = 40, dark = { w, h, data: new Uint8Array(w * h) };
  const ink = (x0, x1) => { for (let y = 16; y <= 24; y++) for (let x = x0; x <= x1; x++) dark.data[y * w + x] = 1; };
  ink(20, 28); ink(45, 60); ink(200, 208); ink(225, 240); // a) Bruch …… b) Bruch
  const b = labelBoxes([{ x0: 70, x1: 76, y0: 18, y1: 22 }, { x0: 250, x1: 256, y0: 18, y1: 22 }], dark);
  assert.deepEqual(b.map((q) => q.x0), [19, 199]);
});
