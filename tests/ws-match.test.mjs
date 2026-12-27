// Zuordnung über den Inhalt (js/ws-match.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchGaps, matchTables, sameLabel, ocrSame, lineKey } from '../js/ws-match.js';
import { charsOf } from '../js/worksheet.js';

const line = (text, x0, y1, cw = 6) => ({ text, x0, x1: x0 + text.length * cw, y0: y1 - 11, y1, h: 11, parts: [{ str: text, x0, x1: x0 + text.length * cw }] });
const gap = (x0, y, w = 60) => ({ x0, x1: x0 + w, y });
const fill = (page, gaps, raw) => { const m = matchGaps({ pages: [page] }, () => gaps, raw, charsOf); return gaps.map((g) => (m.fills.get(g) || {}).value); };

test('Lücken über die Nachbarwörter, auch in anderer Reihenfolge', () => {
  const page = { lines: [line('Der Hund', 50, 100), line('laut im Garten herum.', 170, 100), line('Die Katze', 50, 130), line('leise auf dem Sofa.', 170, 130)] };
  const g = [gap(104, 98), gap(108, 128)];
  assert.deepEqual(fill(page, g, 'Die Katze schläft leise auf dem Sofa.\nDer Hund bellt laut im Garten herum.'), ['bellt', 'schläft']);
});

test('Gleiche Nummer, zwei Lücken in einer Frage', () => {
  const page = { lines: [line('b) Cats hunt mice.', 40, 100), line('What', 250, 100), line('cats', 330, 100), line('?', 420, 100), line('c) She goes home.', 40, 120), line('Where', 250, 120), line('she', 340, 120), line('?', 420, 120)] };
  const g = [gap(278, 98, 48), gap(358, 98, 58), gap(284, 118, 52), gap(362, 118, 54)];
  assert.deepEqual(fill(page, g, 'b) What do cats hunt?\nc) Where does she go?'), ['do', 'hunt', 'does', 'go']);
});

test('Foto: einzelne falsch gelesene Buchstaben stören nicht', () => {
  assert.ok(ocrSame('ggs', 'eggs') && ocrSame('nostcards', 'postcards') && ocrSame('versichem', 'versichern'));
  assert.ok(!ocrSame('some', 'any') && !ocrSame('fein', 'feinde') && !ocrSame('264', '265'));
});

test('Tabelle über die Beschriftungen, Zeilen vertauscht', () => {
  const cells = [];
  ['Wal', 'Hai', 'Forelle'].forEach((t, i) => cells.push({ x0: 50, x1: 150, y0: 100 + 20 * i, y1: 120 + 20 * i, table: true, empty: false, text: t }, { x0: 150, x1: 300, y0: 100 + 20 * i, y1: 120 + 20 * i, table: true, empty: true, text: '' }));
  const [t] = matchTables({ pages: [{ lines: [] }] }, () => cells, '| Tier | Klasse |\n|---|---|\n| Forelle | Fisch |\n| Wal | Säugetier |\n| Hai | Knorpelfisch |');
  assert.deepEqual(t.fills.sort((a, b) => a.cell.y0 - b.cell.y0).map((f) => f.value), ['Säugetier', 'Knorpelfisch', 'Fisch']);
});

test('Beschriftungen und Zeilenschlüssel', () => {
  assert.equal(sameLabel('a) Energiequelle', 'Energiequelle'), 2);
  assert.equal(sameLabel('Wasser', 'Feuer'), 0);
  assert.equal(lineKey('**1. a)** Beschriftung: Zellwand'), lineKey('Beschriftung: Zellwand'));
});
