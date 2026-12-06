// Foto → Handschrift: Formelzeichen (symbols.js), Inline-Stile in layoutText und das Notizen-Layout.
//   node --test tests/notes-layout.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { symbolStrokes, hasSymbol } from '../js/symbols.js';
import { layoutText } from '../js/layout.js';
import { layoutNotes } from '../js/notes-layout.js';
import { renderInline, SUP, SUB, UNDER } from '../js/board-doc.js';
import { bbox } from '../js/geom.js';
import { makeFont } from './fixtures.mjs';

const font = makeFont();
// ein paar Mathe-Glyphen zusätzlich (wie vom Nutzer gezeichnet)
const glyph = (pts) => [{ s: [pts.flatMap(([x, y]) => [x, y, 0.5])] }];
font.glyphs['>'] = glyph([[0, -0.5], [0.35, -0.25], [0, 0]]);
font.glyphs['<'] = glyph([[0.35, -0.5], [0, -0.25], [0.35, 0]]);
font.glyphs['+'] = [{ s: [[0.2, -0.45, 0.5, 0.2, -0.05, 0.5], [0, -0.25, 0.5, 0.4, -0.25, 0.5]] }];
font.glyphs['='] = [{ s: [[0, -0.35, 0.5, 0.4, -0.35, 0.5], [0, -0.18, 0.5, 0.4, -0.18, 0.5]] }];
font.glyphs['['] = glyph([[0.2, -1], [0, -1], [0, 0.1], [0.2, 0.1]]);
font.glyphs[']'] = glyph([[0, -1], [0.2, -1], [0.2, 0.1], [0, 0.1]]);

const own = (f) => (c) => (f.glyphs[c] ? f.glyphs[c][0].s : null);
const page = { w: 210, h: 297 };
const geo = { spacing: 8, left: 20, right: 190, bottom: 282, firstBaseline: 30 };
const base = { page, geo, capHeight: 5, messiness: 0.35, slant: 0, seed: 3 };

test('Formelzeichen werden aus den eigenen Glyphen zusammengesetzt', () => {
  const arrow = symbolStrokes('→', own(font));
  assert.ok(arrow && arrow.strokes.length >= 2);
  assert.equal(arrow.own, true, '→ aus eigenem „-“ und „>“');
  const bb = bbox(arrow.strokes);
  assert.ok(bb.w > 0.6 && bb.h < 0.5, 'Pfeil ist waagerecht und breit');
  for (const ch of '←↔⇒⇔⇌⇄×≤≥±≠') assert.equal(symbolStrokes(ch, own(font))?.own, true, ch);
  // ohne „>“ in der Schrift: Ersatzform für die Spitze → nicht mehr ganz eigen
  const noHead = { glyphs: { ...font.glyphs } };
  delete noHead.glyphs['>'];
  assert.equal(symbolStrokes('→', own(noHead)).own, false);
  // griechische Buchstaben: Ersatzform, bis man sie selbst zeichnet
  assert.equal(symbolStrokes('π', own(font)).own, false);
  const mine = { glyphs: { ...font.glyphs, π: glyph([[0, -0.5], [0.5, -0.5]]) } };
  assert.equal(symbolStrokes('π', own(mine)).own, true);
  // gleichbedeutende Zeichen
  assert.ok(symbolStrokes('⟶', own(font)) && symbolStrokes('∆', own(font)));
  assert.equal(symbolStrokes('☺', own(font)), null);
  assert.equal(hasSymbol('≈'), true);
  assert.equal(hasSymbol('☺'), false);
});

test('layoutText: Hochstellung kleiner und höher, Tiefstellung tiefer, Unterstreichung als eigener Strich', () => {
  const plain = layoutText('a2', font, base);
  const sup = layoutText('a2', font, { ...base, styles: Uint8Array.from([0, SUP]) });
  const sub = layoutText('a2', font, { ...base, styles: Uint8Array.from([0, SUB]) });
  const two = (res) => bbox([res.pages[0].strokes[res.pages[0].strokes.length - 1]]);
  const p = two(plain), u = two(sup), d = two(sub);
  assert.ok(u.h < p.h * 0.75, 'hochgestellt ist kleiner');
  assert.ok(u.y0 < p.y0 - 0.3 && u.y1 < p.y1 - 1, 'hochgestellt sitzt höher');
  assert.ok(d.y1 > p.y1 + 0.5, 'tiefgestellt sitzt tiefer');
  const r = renderInline('__Merke__ gut');
  const under = layoutText(r.text, font, { ...base, styles: r.styles });
  const none = layoutText(r.text, font, base);
  assert.equal(under.pages[0].strokes.length, none.pages[0].strokes.length + 1, 'ein Unterstrich für das ganze Wort');
  assert.ok(r.styles[0] & UNDER);
});

test('layoutText: ohne Stile unverändert, Zeilen tragen ihre Striche, Formelzeichen nur mit symbols', () => {
  const a = layoutText('Hallo Welt → gut', font, base);
  const b = layoutText('Hallo Welt → gut', font, base);
  assert.deepEqual(a.pages, b.pages, 'deterministisch');
  assert.ok(a.missing.has('→'), 'ohne symbols bleibt → fehlend (Text-Modus wie bisher)');
  const rowStrokes = a.rows.reduce((n, r) => n + r.strokes.length, 0);
  assert.equal(rowStrokes, a.pages[0].strokes.length);
  const s = layoutText('Hallo Welt → gut', font, { ...base, symbols: true });
  assert.equal(s.missing.size, 0);
  assert.equal(s.placed, 'HalloWelt→gut'.length);
  assert.equal(s.substituted.size, 0, '→ ganz aus eigenen Glyphen');
});

const markupLong = [
  '# Kapitel 1: Bewegung',
  '## Geschwindigkeit',
  '> Definition: Die Geschwindigkeit gibt an, wie schnell sich ein Körper bewegt.',
  '$$ v = s / t $$',
  ...Array.from({ length: 70 }, (_, i) => `- Stichpunkt ${i + 1}: ein etwas längerer Satz, der auf schmalem Papier sicher umbrechen muss, damit es mehrere Zeilen gibt.`),
  '',
  '| Größe | Zeichen | Einheit |',
  '| --- | --- | --- |',
  '| Weg | s | Meter (m) |',
  '| Zeit | t | Sekunde (s) |',
  '',
  '1. Erster Schritt',
  '2. Zweiter Schritt',
  'a) Teilaufgabe',
  '[Skizze: Weg-Zeit-Diagramm | s | t]',
  '---',
  'Ende.',
].join('\n');

test('Notizen: alles gesetzt, mehrere Seiten, nichts außerhalb von Seite und Rändern', () => {
  const res = layoutNotes(markupLong, font, base);
  assert.ok(res.pages.length >= 3, `mehrere Seiten (${res.pages.length})`);
  assert.equal(res.missing.size, 0, `fehlend: ${[...res.missing].join('')}`);
  assert.equal(res.stats.placed, res.stats.chars, 'jedes Zeichen in Handschrift gesetzt');
  for (const [pi, p] of res.pages.entries()) {
    assert.ok(p.strokes.length > 0, `Seite ${pi + 1} ist nicht leer`);
    const bb = bbox(p.strokes);
    assert.ok(bb.x0 >= geo.left - 6 && bb.x1 <= geo.right + 6, `Seite ${pi + 1}: innerhalb der Ränder (${bb.x0.toFixed(1)}…${bb.x1.toFixed(1)})`);
    assert.ok(bb.y0 >= geo.firstBaseline - geo.spacing * 1.2 && bb.y1 <= geo.bottom + geo.spacing * 0.6, `Seite ${pi + 1}: innerhalb der Seite (${bb.y0.toFixed(1)}…${bb.y1.toFixed(1)})`);
  }
});

test('Notizen: Text liegt auf den Schreiblinien, Überschrift nie allein unten auf der Seite', () => {
  // so viele Zeilen, dass die Überschrift genau auf die letzte Linie fallen würde
  const perPage = Math.floor((geo.bottom - geo.firstBaseline) / geo.spacing) + 1;
  const fill = Array.from({ length: perPage - 1 }, (_, i) => `Zeile ${i + 1}`).join('\n');
  const res = layoutNotes(`${fill}\n## Neues Thema\nText dazu`, font, base);
  assert.equal(res.pages.length, 2);
  const hb = bbox(res.pages[1].strokes);
  assert.ok(hb.y0 < geo.firstBaseline, 'Überschrift steht oben auf Seite 2');
  // Grundlinien: jede Zeile endet (Glyphen der Testschrift enden auf y = 0) nahe einer Schreiblinie
  const one = layoutNotes('Eins\nZwei\nDrei', font, { ...base, messiness: 0 });
  const ys = one.pages[0].strokes.map((s) => Math.max(...s.filter((_, i) => i % 3 === 1)));
  for (const y of ys) {
    const k = Math.round((y - geo.firstBaseline) / geo.spacing);
    assert.ok(Math.abs(y - (geo.firstBaseline + k * geo.spacing)) < 0.6, `auf der Linie: ${y.toFixed(2)}`);
  }
});

test('Notizen: unsichere Stellen bleiben sichtbar markiert, fehlende Glyphen werden gemeldet', () => {
  const res = layoutNotes('Die [?Zelle?] teilt sich [?]. Ω', font, base);
  assert.equal(res.stats.unsure, 2);
  assert.equal(res.missing.size, 0);
  assert.ok(res.substituted.has('Ω'));
  const off = layoutNotes('Die [?Zelle?] teilt sich', font, { ...base, markUnsure: false });
  assert.ok(off.stats.chars < res.stats.chars);
  const noBrackets = { glyphs: { ...font.glyphs } };
  delete noBrackets.glyphs['['];
  const miss = layoutNotes('Wert [?]', noBrackets, base);
  assert.ok(miss.missing.has('['));
  assert.equal(miss.stats.placed, miss.stats.chars - 1);
});

test('Notizen: Tabelle – jede Zelle gesetzt, schmale Spalten brechen um statt abzuschneiden', () => {
  const t = '| Name | Beschreibung |\n| --- | --- |\n| Mitochondrium | Kraftwerk der Zelle, hier findet die Zellatmung statt und es wird Energie bereitgestellt |';
  const res = layoutNotes(t, font, base);
  assert.equal(res.stats.placed, res.stats.chars);
  const bb = bbox(res.pages[0].strokes);
  assert.ok(bb.x1 <= geo.right + 2);
  assert.ok(res.lines >= 3, 'lange Zelle bricht um');
});
