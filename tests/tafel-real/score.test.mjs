// Tests der Bewertung (node --test tests/tafel-real/score.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, parseRef, normalize, localAlign, markupToLines } from './score.mjs';
import { parseMarkup, renderInline } from '../../js/board-doc.js';

const L = (...t) => t.map((text) => ({ text }));
const REF = `# Kommentar
## Bereich: links
Holzplatte
4 Schrauben
## Bereich: rechts
Name
Hobbies
? 5 7
`;

test('Normalisierung: Anführungszeichen, Striche, Hoch-/Tiefzahlen, Doppelstrich-Buchstaben', () => {
  assert.equal(normalize('„Zukunft!“ – x² H₂O ℝ ×').text, '"Zukunft!" - x2 H2O R x');
  assert.deepEqual(normalize('a  b', [0, 1, 1, 0]).marks, [0, 1, 0]);
});

test('Referenz: Bereiche, optionale Zeilen, Muster, Varianten', () => {
  const r = parseRef(`## Bereich: A (ungeordnet)\nx\n? y\n?re R\\.\\s*D\\S*\n{a|b} c`);
  assert.equal(r.regions[0].unordered, true);
  assert.equal(r.lines.length, 3);
  assert.equal(r.lines[1].optional, true);
  assert.deepEqual(r.lines[2].variants, ['a c', 'b c']);
  assert.equal(r.patterns.length, 1);
});

test('Referenz: \\{ \\} sind Mengenklammern, keine Varianten', () => {
  const r = parseRef('L = \\{ x | x = γ (2 2 1) | γ∈R \\}\nL = \\{ \\} {a|b}');
  assert.deepEqual(r.lines[0].variants, ['L = { x | x = γ (2 2 1) | γ∈R }']);
  assert.deepEqual(r.lines[1].variants, ['L = { } a', 'L = { } b']);
  // ohne Escape wäre die Mengenschreibweise in drei kurze „Varianten“ zerfallen
  assert.equal(parseRef('L = { x | y }').lines[0].variants.length, 2);
});

test('lokale Ausrichtung findet das passende Stück', () => {
  const a = localAlign('Name', 'LampenfassungName');
  assert.equal(a.score, 4);
  assert.equal(a.b0, 13);
});

test('identisch → 0 Fehler, Reihenfolge egal', () => {
  const r = score(REF, L('Name', 'Hobbies', 'Holzplatte', '4 Schrauben'));
  assert.equal(r.cer, 0);
  assert.equal(r.wer, 0);
  assert.equal(r.linesFound, 4);
  assert.equal(r.structure.merged, 0);
  assert.equal(r.structure.order, 0); // Bereiche getrennt bewertet
});

test('Lesefehler, fehlendes und erfundenes Wort', () => {
  const r = score(REF, L('Holzplatte', '4 Schranben', 'Nome', 'Kaktus'));
  assert.ok(r.cer > 0);
  assert.deepEqual(r.missingWords, ['Hobbies']);
  assert.equal(r.inventedUnmarked, 1);
  assert.equal(r.wrongUnmarked, 2);
  // Zeichen: 2 Ersetzungen + 7 fehlend + 6 eingefügt
  assert.equal(r.edits.sub, 2);
  assert.equal(r.edits.del, 7);
  assert.equal(r.edits.ins, 6);
  assert.equal(r.refChars, 10 + 10 + 4 + 7);
});

test('markierte unsichere Wörter werden getrennt gezählt', () => {
  const r = score(REF, [
    { text: 'Holzplatte' },
    { text: '4 Schranben', marks: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
    { text: 'Name Hobbies' },
  ]);
  assert.equal(r.wrongMarked, 1);
  assert.equal(r.wrongUnmarked, 0);
});

test('zusammengelegte Zeilen über Bereiche hinweg = Strukturfehler, kein Zeichenfehler', () => {
  const r = score(REF, L('Holzplatte Name', '4 Schrauben Hobbies'));
  assert.equal(r.cer, 0);
  assert.equal(r.structure.merged, 2);
  assert.equal(r.structure.crossRegion, 2);
});

test('geteilte Zeile und vertauschte Reihenfolge', () => {
  const r = score(REF, L('4 Schrauben', 'Holz', 'platte', 'Name', 'Hobbies'));
  assert.equal(r.cer, 0);
  assert.equal(r.structure.split, 1);
  assert.equal(r.structure.orderErrors, 1);
});

test('optionale Zeilen: weder Pflicht noch erfunden', () => {
  const r = score(REF, L('Holzplatte', '4 Schrauben', 'Name', 'Hobbies', '5 7'));
  assert.equal(r.cer, 0);
  assert.equal(r.inventedUnmarked, 0);
  assert.equal(r.hypWords, 5);
});

test('Muster entfernt freigestellte Stellen (Unterschrift)', () => {
  const r = score('Vorsitzender\n?re R\\.?\\s*D\\S*', L('R. Dxyz', 'Vorsitzender'));
  assert.equal(r.cer, 0);
  assert.equal(r.inventedUnmarked, 0);
});

test('Varianten: die passende Schreibweise zählt', () => {
  const r = score('{N×N|IN×IN}', L('IN×IN'));
  assert.equal(r.cer, 0);
});

test('Markup der App → Zeilen mit Markierungen', () => {
  const lines = markupToLines('# Titel\n- [?Wort?] da\n[?] Rest', { parseMarkup, renderInline });
  assert.equal(lines.length, 3);
  assert.equal(lines[1].text, 'Wort da');
  assert.deepEqual(lines[1].marks.slice(0, 5), [1, 1, 1, 1, 0]);
  assert.equal(lines[2].placeholders, 1);
  const r = score('Titel\nWort da\nRest', lines);
  assert.equal(r.cer, 0);
  assert.equal(r.placeholders, 1);
});
