// Lücken mitten im Wort („Wei__en“): Striche finden (ws-scan.js), Wortstücke vermessen und Wörter einpassen (ws-wort.js), Schutz anderer Blätter
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fern, insertOptions, matchParts, partBoxes, textParts } from '../js/ws-wort.js';
import { findWordLines } from '../js/ws-scan.js';
import { wordPartsFor } from '../js/ws-match.js';
import { analyzeSheet, charsOf, fillSheet, groupLines } from '../js/worksheet.js';
import { makeFont } from './fixtures.mjs';

const W = (...l) => l.map((w) => ({ w, seg: null }));
const exakt = (...l) => l.map((t) => { const [a, z] = t.split('_'); return { exact: true, em: 12, pre: a ? { t: a } : null, post: z ? { t: z } : null }; });
const setze = (parts, words, opt) => { const r = parts.map(() => null); for (const q of matchParts(parts, words, opt)) r[q.i] = words[q.j].w + ':' + q.value; return r; };

test('Buchstaben zum Einsetzen: aus der Aufgabe, aber keine gewöhnlichen kurzen Wörter', () => {
  assert.deepEqual(insertOptions(['Setze „k“ oder „ck“ ein.']), ['k', 'ck']);
  assert.deepEqual(insertOptions(['Ergänze: s, ss oder ß']), ['s', 'ss', 'ß']);
  assert.deepEqual(insertOptions(['Hast du es gesehen und gehört?']), []);
});

test('genau bekannte Wortstücke (PDF): jedes Wort kommt an seine Lücke, auch in anderer Reihenfolge', () => {
  assert.deepEqual(setze(exakt('Pä_chen', 'star_', 'Ha_en', 'he_en'), W('hecken', 'stark', 'Haken', 'Päckchen'), ['k', 'ck']), ['Päckchen:ck', 'stark:k', 'Haken:k', 'hecken:ck']);
});

test('verlesene Wortstücke (Foto): die beste gemeinsame Verteilung gewinnt, die Buchstaben zum Einsetzen helfen', () => {
  // „Ro__e“ und „Rei__e“, „Fu__“ und „Spa__“: einzeln mehrdeutig, dazu Lesefehler
  const foto = (...l) => l.map((t) => { const [a, z] = t.split('_'), w = (s) => 6 * s.length; return { em: 12, j: a + z, pre: a ? { t: a, x0: 0, x1: w(a) } : null, post: z ? { t: z, x0: 0, x1: w(z) } : null, x0: 50, x1: 80, y: 0 }; }).map((p, i) => ({ ...p, y: i * 25 }));
  const r = setze(foto('Ro_e', 'Reı_e', 'Fu_', 'Sıra_e', 'Wa_ar'), W('Rose', 'Reise', 'Fuß', 'Straße', 'Wasser'), ['s', 'ss', 'ß']);
  assert.deepEqual(r, ['Rose:s', 'Reise:s', 'Fuß:ß', 'Straße:ß', 'Wasser:ss']);
});

test('hervorgehobene Buchstaben in der Lösung („Wei**z**en“) legen fest, was eingesetzt wird', () => {
  const words = [{ w: 'Weizen', seg: ['Wei', 'z', 'en'] }, { w: 'Katze', seg: ['Ka', 'tz', 'e'] }, { w: 'Holz', seg: ['Hol', 'z', ''] }];
  assert.deepEqual(setze(exakt('Hol_', 'Wei_en', 'Ka_e'), words), ['Holz:z', 'Weizen:z', 'Katze:tz']);
});

/** Bild mit Wörtern aus Blöcken: „#“-Blöcke als Buchstaben, dazwischen ein Strich, der die Buchstaben berührt */
function bild(zeilen, { schraeg = 0, w = 400, h = 60 + zeilen * 40 } = {}) {
  const g = new Uint8Array(w * h).fill(255), P = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) g[y * w + x] = 20; };
  for (let i = 0; i < zeilen; i++) {
    const y = 60 + i * 40;
    for (const x0 of [60, 72, 84, 140, 152]) for (let dx = 0; dx < 9; dx++) for (let dy = 0; dy < 14; dy++) P(x0 + dx, y - dy);
    for (let x = 92; x <= 141; x++) { const v = Math.round((x - 92) * schraeg); P(x, y + v), P(x, y + 1 + v); }
  }
  return { g, w, h };
}
test('Striche, die an Buchstaben hängen, werden gefunden – auch leicht schräg; eine einzelne Linie nicht', () => {
  for (const schraeg of [0, 0.03]) {
    const b = bild(5, { schraeg }), s = findWordLines(b.g, b.w, b.h, 0.6);
    assert.equal(s.length, 5);
    for (const q of s) assert.ok(q.x0 >= 90 && q.x0 <= 98 && q.x1 >= 134 && q.x1 <= 143, JSON.stringify(q));
  }
  const b = bild(2);
  assert.deepEqual(findWordLines(b.g, b.w, b.h, 0.6), []);
});

test('Wortstücke links und rechts der Lücke werden im Bild vermessen', () => {
  const b = bild(4), ink = (x, y) => b.g[y * b.w + x] < 180, segs = Array.from({ length: 4 }, (_, i) => ({ x0: 93 * 0.6, x1: 140 * 0.6, y: (60.5 + i * 40) * 0.6 }));
  const p = partBoxes(ink, ink, b.w, b.h, segs, 1 / 0.6);
  assert.equal(p.length, 4);
  for (const q of p) {
    assert.ok(Math.abs(q.pre.x0 - 60 * 0.6) < 1.5 && Math.abs(q.pre.x1 - 92 * 0.6) < 1.5, JSON.stringify(q.pre));
    assert.ok(Math.abs(q.post.x0 - 141 * 0.6) < 1.5 && Math.abs(q.post.x1 - 160 * 0.6) < 1.5, JSON.stringify(q.post));
  }
});

// ---- ganzes Blatt
const zeile = (str, x, y) => ({ str, x0: x, x1: x + str.length * 6, y0: y, y1: y + 12 });
const karte = () => ({ w: 595, h: 842, data: new Uint8Array(595 * 842) });
const blatt = (woerter, extra = {}) => {
  const items = [zeile('Setze k oder ck ein.', 60, 60)], hsegs = [];
  woerter.forEach((t, i) => {
    const [a, z] = t.split('_'), y = 100 + i * 30, x1 = 60 + a.length * 6;
    items.push(zeile(a, 60, y));
    if (z) items.push(zeile(z, x1 + 30, y));
    hsegs.push({ x0: x1, x1: x1 + 30, y: y + 11, above: 0, below: 0, thick: 1 });
  });
  return { pages: [{ wPt: 595, hPt: 842, lines: groupLines(items), rules: [], scan: { hsegs, vsegs: [], cells: [], occ: karte(), dark: karte() }, ...extra }] };
};
test('getippte Unterstriche: Buchstaben direkt daneben gehören zum Wort, auch wenn ihre Stelle nur geschätzt ist', () => {
  const l = groupLines([zeile('R_____ber', 60, 100)]);
  const [p] = textParts(l, [{ x0: 64, x1: 91, y: 111 }], charsOf, false);
  assert.equal(p.pre.t + '_' + p.post.t, 'R_ber');
});

test('Blatt mit Lücken im Wort: die fehlenden Buchstaben stehen in ihrer Lücke, sonst nichts', () => {
  const s = blatt(['Bä_er', 'Ha_en', 'Glü_', 'Ke_s']);
  const r = fillSheet(s, analyzeSheet(s), 'Hier sind die Wörter:\nBäcker, Haken, Glück, Keks', { font: makeFont(), size: 1, messiness: 0, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1, stripMd: true });
  const t = [...r.layouts.values()].flatMap((l) => (l.pieces || []).map((p) => p.text));
  assert.deepEqual(t.sort(), ['ck', 'ck', 'k', 'k']);
});

test('Foto einer Tabelle mit kurzen Strichen: passt die Lösung nur ungefähr, bleibt das Blatt unberührt', () => {
  const teil = (a, z, i) => ({ x0: 100, x1: 130, y: 100 + i * 25, em: 11, j: a + z, pre: a ? { t: a, x0: 99 - 6 * a.length, x1: 99 } : null, post: z ? { t: z, x0: 131, x1: 131 + 6 * z.length } : null });
  const foto = (parts) => ({ ...blatt([]).pages[0], ocr: true, scan: { ...blatt([]).pages[0].scan, parts } });
  const raw = 'Berlin\nHamburg\nMünchen\nStuttgart\nDresden\nBremen';
  assert.equal(wordPartsFor(foto([teil('KA', '', 0), teil('zZH', 'ER', 1), teil('5D', 'AS', 2), teil('|', 'n', 3), teil('>', 'l', 4)]), raw, charsOf).length, 0);
  // freistehende Striche vor ganzen Wörtern („____ hörst“) sind Lücken im Satz
  const frei = ['Haus', 'Maus', 'Laus', 'raus'].map((w, i) => ({ ...teil('', w.slice(1), i), post: { t: w.slice(1), x0: 136, x1: 154 } }));
  assert.equal(wordPartsFor(foto(frei), 'Haus\nMaus\nLaus\nraus', charsOf).length, 0);
  // hängt der Strich am Wort und ergibt die Einsetzung das Lösungswort, sind es Lücken im Wort
  assert.equal(wordPartsFor(foto([teil('Bä', 'er', 0), teil('Ha', 'en', 1), teil('Glü', '', 2), teil('Ke', 's', 3)]), 'Bäcker\nHaken\nGlück\nKeks', charsOf).length, 4);
});

test('Das Nachbarwort („Wal__ ist“) steht weiter weg als der Wortrest und stört nicht', () => {
  const t = (a, z, i) => ({ x0: 100, x1: 140, y: 100 + i * 25, em: 12, j: a + z, pre: { t: a, x0: 99 - 6 * a.length, x1: 99 }, post: { t: z, x0: 145, x1: 145 + 6 * z.length } });
  const parts = [t('Wal', 'ist', 0), t('Ra', 'ist', 1), t('Kin', 'lacht', 2), t('Bro', 'ist', 3), t('Aben', 'lese', 4)];
  assert.ok(fern(parts[0], 'post') && !fern(parts[0], 'pre'));
  const words = W('Kind', 'Wald', 'Brot', 'Rad', 'Abend');
  assert.deepEqual(setze(parts, words, ['d', 't']), ['Wald:d', 'Rad:d', 'Kind:d', 'Brot:t', 'Abend:d']);
  assert.equal(wordPartsFor({ ...blatt([]).pages[0], lines: groupLines([zeile('Setze d oder t ein.', 60, 60)]), ocr: true, scan: { ...blatt([]).pages[0].scan, parts } }, 'Kind\nWald\nBrot\nRad\nAbend', charsOf).length, 5);
});
