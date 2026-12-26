// „Nie Löcher“: Akzente, Hochzahlen, Emojis und Beispielschrift: node --test tests/ersatz.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tidy, composeStrokes } from '../js/ersatz.js';
import { normalizeText } from '../js/charset.js';
import { prepareText } from '../js/mathtext.js';
import { layoutText } from '../js/layout.js';
import { layoutNotes } from '../js/notes-layout.js';
import { parseMindmap, layoutMindmap, parseTable, layoutTable, parseTimeline, layoutTimeline, MAX_NODES } from '../js/diagrams.js';
import { paperGeometry } from '../js/paper.js';
import { bbox } from '../js/geom.js';
import { unpackGlyphs } from '../js/schriftformat.js';
import { makeFont } from './fixtures.mjs';

const font = makeFont(); // Buchstaben, Umlaute, Ziffern und . , : ; ! ? - ( ) " ' /
const sample = unpackGlyphs(JSON.parse(readFileSync(new URL('../js/beispielschrift.json', import.meta.url), 'utf8')));
const only = (chars) => ({ version: 1, glyphs: Object.fromEntries([...chars].map((c) => [c, font.glyphs[c]])) });
const page = { w: 210, h: 297 };
const geo = paperGeometry('liniert', page, 0, 15);
const opts = { page, geo, capHeight: geo.spacing * 0.62, messiness: 0, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 3, symbols: true };
const write = (raw, f = font, o = {}) => {
  const p = prepareText(raw);
  return layoutText(p.text, f, { ...opts, styles: p.styles, atoms: p.atoms, ...o });
};
const strokes = (r) => r.pages.flatMap((p) => p.strokes);

test('zerlegte Umlaute (Mac, PDF) werden zu einem Zeichen', () => {
  const nfd = 'Grüße für Käthe'.normalize('NFD');
  assert.equal(normalizeText(nfd), 'Grüße für Käthe');
  assert.equal(prepareText(nfd).text, 'Grüße für Käthe');
  assert.equal(write(nfd).missing.size, 0);
  assert.equal(layoutNotes(nfd, font, opts).missing.size, 0);
});

test('ä ö ü ohne eigene Punkte: aus a, o, u und zwei Punkten', () => {
  const r = write('ä', only('abc'));
  assert.equal(r.missing.size, 0);
  assert.equal(strokes(r).length, strokes(write('a', only('abc'))).length + 2);
  const [base, ...dots] = strokes(r).map((s) => bbox([s]));
  for (const d of dots) assert.ok(d.y1 < base.y0, 'Punkte stehen über dem a');
});

test('Akzente aus Buchstabe und Strich, nichts fehlt', () => {
  const r = write('Café Crème, Ñandú, ça va? Être à Kraków, Dvořák, Smørrebrød, Łódź, Œuvre, naïve, Çelik');
  assert.deepEqual([...r.missing], []);
  const e = bbox(strokes(write('e'))), acc = bbox(strokes(write('é'))), ced = bbox(strokes(write('ç')));
  assert.ok(acc.y0 < e.y0 - 0.3, 'é ist höher als e');
  assert.ok(ced.y1 > bbox(strokes(write('c'))).y1 + 0.3, 'ç reicht tiefer als c');
});

test('das i verliert seinen Punkt unter einem Akzent', () => {
  const i = [[0, -0.5, 0.5, 0, -0.25, 0.5, 0, 0, 0.5], [0, -0.75, 0.5, 0.02, -0.74, 0.5]];
  const out = composeStrokes('í', (c) => (c === 'i' ? i : null));
  assert.equal(out.length, 2, 'Strich und Akzent, kein Punkt');
});

test('² ³ ₂ aus der eigenen Ziffer, kleiner und höher oder tiefer', () => {
  for (const raw of ['x² y³ H₂O CO₂']) assert.deepEqual([...write(raw).missing], []);
  const two = bbox(strokes(write('2'))), up = bbox(strokes(write('²'))), down = bbox(strokes(write('₂')));
  assert.ok(up.h < two.h * 0.75 && up.y1 < two.y1 - 1, 'hoch');
  assert.ok(down.h < two.h * 0.75 && down.y1 > two.y1 + 0.3, 'tief');
  // auch ohne Stile (Arbeitsblatt, Text ohne „Formatierung entfernen“)
  assert.equal(layoutText('10 m²', font, opts).missing.size, 0);
});

test('Ligaturen, Bruchzeichen und Dollar', () => {
  assert.equal(normalizeText('ﬁnden, auﬀallend, œuvre, 2½ Liter, ¾'), 'finden, auffallend, oeuvre, 2 1/2 Liter, 3/4');
  assert.equal(normalizeText('Es kostet 5 $, $x+1$ ist eine Formel'), 'Es kostet 5 $, x+1 ist eine Formel');
  assert.equal(write('5 $').missing.size, 0);
});

test('tidy: Emojis und unsichtbare Zeichen weg, und zwar gezählt', () => {
  const r = tidy('Hallo 😀 Welt 👨‍👩‍👧 und 🇩🇪!\n🎉 Fertig\u200b\u00ad');
  assert.equal(r.text, 'Hallo Welt und !\nFertig');
  assert.deepEqual(r.omitted, ['😀', '👨‍👩‍👧', '🇩🇪', '🎉']);
  assert.equal(r.hidden, 2);
  assert.deepEqual(tidy('✅ gut, ❌ falsch ➡️ weiter 1️⃣').text, '✓ gut, × falsch → weiter 1');
  assert.deepEqual(tidy('✅ gut').omitted, []);
  assert.deepEqual(tidy('Zahlen 1 2 3 # * © bleiben').text, 'Zahlen 1 2 3 # * (c) bleiben');
  assert.equal(tidy('🎉🎉').text.trim(), '');
  const plain = '## Titel\n- **fett**\n  - Punkt  zwei\n| a | b |\n↔ ≤ π';
  assert.equal(tidy(plain).text, plain, 'normaler Text bleibt, wie er ist');
});

test('ohne ausdrücklichen Wunsch nie die Beispielschrift', () => {
  const r = write('Haus%', only('Has'));
  assert.deepEqual([...r.missing].sort(), ['%', 'u']);
  assert.equal(r.sampled.size, 0);
  assert.ok(strokes(r).every((s) => !s.ghost));
});

test('mit Beispielschrift: gekennzeichnet, gleich breit, gemeldet', () => {
  const r = write('Haus %', only('Has'), { fallback: sample });
  assert.deepEqual([...r.missing].sort(), ['%', 'u']);
  assert.deepEqual([...r.sampled].sort(), ['%', 'u']);
  const st = strokes(r);
  assert.ok(st.some((s) => s.ghost) && st.some((s) => !s.ghost));
  assert.equal(write('Haus', font, { fallback: sample }).sampled.size, 0, 'eigene Zeichen gewinnen immer');
  // Punkt: fehlendes Satzzeichen, kein Formelzeichen
  const dot = write('Haus.', only('Haus'), { fallback: sample });
  assert.ok(dot.sampled.has('.') && !dot.substituted.has('.'));
});

test('Kennzeichen bleibt in Notizen, Brüchen, Tabelle, Mindmap und Zeitstrahl', () => {
  const f = only('Hasu12'), o = { ...opts, margin: 8, cap: 5, fallback: sample };
  const all = {
    notizen: layoutNotes('# Haus\n- Zahl \\frac{1}{3}\n| a | b |\n|---|---|\n| 1 | 4 |', f, o),
    bruch: write('\\(\\frac{1}{3}\\)', f, { fallback: sample }),
    tabelle: layoutTable(parseTable('a | b\n1 | 4'), f, o),
    mindmap: layoutMindmap(parseMindmap('Haus\n- Baum'), f, o),
    zeitstrahl: layoutTimeline(parseTimeline('1945: Haus'), f, o),
  };
  for (const [name, r] of Object.entries(all)) {
    assert.ok(r.sampled.size > 0, `${name}: gemeldet`);
    assert.ok(strokes(r).some((s) => s.ghost), `${name}: Striche gekennzeichnet`);
  }
});

test('sehr große Mindmap: begrenzt, schnell und mit Zahl der weggelassenen Einträge', () => {
  const root = parseMindmap(`Thema\n${Array.from({ length: 3000 }, (_, i) => `- Punkt ${i}`).join('\n')}`);
  assert.equal(root.cut, 3001 - MAX_NODES);
  const t = performance.now();
  const r = layoutMindmap(root, font, { ...opts, margin: 8, cap: 5 });
  assert.equal(r.cut, root.cut);
  assert.ok(performance.now() - t < 5000, 'dauerte früher Minuten');
  assert.equal(parseMindmap('Thema\n- a').cut, undefined);
});
