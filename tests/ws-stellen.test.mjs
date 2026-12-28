// Schreibstellen eines Arbeitsblatts (js/ws-stellen.js): Nummern, Verbesserungen der KI, Änderungen von Hand
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEdits, doubt, placesOf, report, takeFixes } from '../js/ws-stellen.js';
import { bbox } from '../js/geom.js';
import { rechne } from './arbeitsblatt-real/zuordnung.mjs';

function blatt(name) {
  const r = rechne(name), numbers = new Map();
  return { ...r, numbers, places: placesOf(r.sheet, r.res, numbers), opts: r.res.pageOpts };
}
const fix = (b, edits, fixes) => {
  const t = takeFixes(b.sheet, b.places, edits, fixes);
  return { ...t, places: applyEdits(b.sheet, b.places, t.edits, b.opts, b.numbers) };
};
const nr = (list, n) => list.find((p) => p.n === n);

test('jede Stelle hat eine eigene Nummer, die Liste nennt Text und Umgebung', () => {
  const b = blatt('de-06-artikel');
  assert.equal(new Set(b.places.map((p) => p.n)).size, b.places.length);
  assert.match(report(b.sheet, b.places), /^2\. gap: .*Mach bitte «das» Licht aus!$/m);
  assert.deepEqual(placesOf(b.sheet, b.res, b.numbers).map((p) => p.n), b.places.map((p) => p.n), 'Nummern bleiben');
  assert.ok(report(b.sheet, b.places, 500).length < 560, 'lange Listen werden gekürzt');
});

test('Verbesserungen: Text ersetzen, löschen, vertauschen, freie Stelle, unbekannte Nummer', () => {
  const b = blatt('de-06-artikel');
  const r = fix(b, {}, [{ place: 1, text: 'Ein' }, { place: 2, text: '' }, { place: 3, to_place: 4 }, { place: 4, to_place: 3 }, { place: 999, text: 'x' }, { text: 'Hallo', page: 1, x: 50, y: 95 }]);
  assert.deepEqual([r.done, r.unknown], [5, [999]]);
  assert.deepEqual([1, 2, 3, 4].map((n) => nr(r.places, n).text), ['Ein', '', nr(b.places, 4).text, nr(b.places, 3).text]);
  assert.equal(nr(r.places, 2).strokes.length, 0);
  const extra = r.places.find((p) => p.text === 'Hallo');
  const pg = b.sheet.pages[0];
  assert.ok(Math.abs(extra.bb.x0 * 72 / 25.4 - pg.wPt / 2) < 12 && Math.abs(extra.bb.y1 * 72 / 25.4 - pg.hPt * 0.95) < 14, JSON.stringify(extra.bb));
  // Neu geschriebenes sitzt in seiner Lücke
  const p = nr(r.places, 1);
  assert.ok(p.bb.x0 * 72 / 25.4 > p.box.x0 - 2 && p.bb.x1 * 72 / 25.4 < p.box.x1 + 4 && !doubt(b.sheet, p, r.places));
  // zweite Runde baut auf der ersten auf
  const again = fix(b, r.edits, [{ place: 2, text: 'das' }]);
  assert.deepEqual([nr(again.places, 1).text, nr(again.places, 2).text], ['Ein', 'das']);
});

test('von Hand: verschieben und größer', () => {
  const b = blatt('de-06-artikel'), p = nr(b.places, 1);
  const q = nr(applyEdits(b.sheet, b.places, { [p.key]: { dx: 5, dy: -3, k: 1.5 } }, b.opts, b.numbers), 1);
  assert.ok(Math.abs(q.bb.x0 - p.bb.x0 - 5) < 0.01 && Math.abs(q.bb.y1 - p.bb.y1 + 3) < 0.01);
  assert.ok(Math.abs((q.bb.x1 - q.bb.x0) / (p.bb.x1 - p.bb.x0) - 1.5) < 0.01);
  assert.deepEqual(bbox(p.strokes), p.bb, 'das Original bleibt, wie es ist');
});

test('jede Antwort lässt sich an ihrer Stelle neu schreiben (Lücken, Tabellen, Kreuze, Kreuzworträtsel)', () => {
  for (const name of ['de-10-adjektive-tabelle', 'sf-13-lehnswesen-kreuzwort', 'ma-03-runden', 'sf-12-pest-fragen', 'de-01-wortarten-kl2']) {
    const b = blatt(name), full = b.places.filter((p) => p.strokes.length);
    assert.ok(full.length > 0, name);
    const again = applyEdits(b.sheet, b.places, Object.fromEntries(full.map((p) => [p.key, { text: p.text }])), b.opts, b.numbers);
    assert.deepEqual(full.filter((p) => !nr(again, p.n).strokes.length).map((p) => p.text), [], name);
  }
});
