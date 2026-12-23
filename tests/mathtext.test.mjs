// Brüche, Wurzeln, Abwechslung, Buchstabenpaare: node --test tests/mathtext.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { atomAt, extractMath, prepareText } from '../js/mathtext.js';
import { layoutText } from '../js/layout.js';
import { layoutNotes } from '../js/notes-layout.js';
import { paperGeometry } from '../js/paper.js';
import { bbox } from '../js/geom.js';
import { buildFont } from './bots/lib/glyphs.mjs';

const font = buildFont({ variants: 3 });
const page = { w: 210, h: 297 };
const geo = paperGeometry('liniert', page, 0, 15);
const opts = { page, geo, capHeight: geo.spacing * 0.62, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 3, symbols: true };
const write = (raw, f = font, o = {}) => {
  const p = prepareText(raw);
  return layoutText(p.text, f, { ...opts, styles: p.styles, atoms: p.atoms, ...o });
};
const kinds = (raw) => prepareText(raw).atoms.map((a) => a.type ?? a.kind);

test('erkennt Brüche und Wurzeln, auch verschachtelt', () => {
  assert.equal(extractMath('\\frac{1}{2}').atoms.length, 1);
  assert.equal(extractMath('\\sqrt{\\frac{a}{b}}').atoms.length, 1);
  assert.equal(kinds('Das ist ½ und \\(\\frac{3}{4}\\).').length, 2);
  const { text, atoms } = extractMath('x \\frac{1}{2}');
  assert.ok(atomAt([...text].at(-1), atoms));
});

test('kaputtes LaTeX stürzt nicht ab', () => {
  for (const s of ['\\frac{1', '\\sqrt', '\\frac{}{}', '\\frac{\\frac{\\frac{\\frac{1}{2}}{3}}{4}}{5}', '$$', '\\'.repeat(50), '{'.repeat(200), '\\sqrt['.repeat(60)]) {
    assert.ok(write(s).pages.length >= 0, s);
    assert.ok(layoutNotes(`$$ ${s} $$`, font, opts).pages.length >= 0, s);
  }
});

test('Bruch ist höher als eine Ziffer, und Zeilen überdecken sich nicht', () => {
  const h = (raw) => bbox(write(raw).pages[0].strokes).h;
  assert.ok(h('\\(\\frac{1}{2}\\)') > h('1') * 1.4);
  const two = write('\\(\\frac{1}{2}\\)\n\\(\\frac{3}{4}\\)');
  assert.equal(two.missing.size, 0);
  const [a, b] = [0, 3].map((i) => bbox(two.pages[0].strokes.slice(i, i + 3))); // je Bruch: Zähler, Strich, Nenner
  assert.ok(b.y0 > a.y1 - 0.5, `${b.y0} > ${a.y1}`);
});

test('normaler Text bleibt normaler Text', () => {
  assert.equal(prepareText('5 $ und 10 $').atoms.length, 0);
  assert.equal(prepareText('Das ist ein Satz.').text, 'Das ist ein Satz.');
  assert.equal(prepareText('datei_name').text, 'datei_name');
});

test('gleiche Buchstaben hintereinander sehen nie gleich aus', () => {
  const shape = (s) => {
    const x0 = Math.min(...s.filter((_, i) => i % 3 === 0));
    const y0 = Math.min(...s.filter((_, i) => i % 3 === 1));
    return s.map((v, i) => (i % 3 === 0 ? v - x0 : i % 3 === 1 ? v - y0 : 0).toFixed(3)).join();
  };
  const one = { glyphs: { l: font.glyphs.l.slice(0, 1) } }; // selbst mit nur einer Variante
  const st = layoutText('llllllll', one, opts).pages[0].strokes.map(shape);
  assert.equal(new Set(st).size, st.length);
});

test('gezeichnetes Buchstabenpaar wird benutzt', () => {
  const pair = { s: [[0, -0.5, 0.5, 0.4, 0, 0.5, 0.9, -1, 0.5]] };
  const f = { glyphs: { ...font.glyphs, ch: [pair] } };
  // nicht bei jedem Mal (sonst wiederholt sich das Paar selbst), aber oft
  const flat = layoutText('ich '.repeat(40), f, { ...opts, messiness: 0 }).pages.flatMap((p) => p.strokes);
  const count = flat.length;
  const without = layoutText('ich '.repeat(40), font, { ...opts, messiness: 0 }).pages.flatMap((p) => p.strokes).length;
  assert.ok(count < without - 20 && count > without - 40 * 3, `${count} statt ${without}`);
});

test('Tabelle, Mindmap und Zeitstrahl schreiben Brüche und Hochzahlen', async () => {
  const { parseTable, parseMindmap, parseTimeline } = await import('../js/diagrams.js');
  assert.equal(parseTable('| Bruch | Dezimal |\n|---|---|\n| \\frac{1}{2} | 0,5 |').rows[1][0], '\\frac{1}{2}');
  assert.equal(parseMindmap('Potenzen\n- x^2\n- **fett**').children[0].label, 'x^2');
  assert.equal(parseMindmap('Potenzen\n- x^2\n- **fett**').children[1].label, 'fett');
  assert.equal(parseTimeline('1. Stunde: \\sqrt{16} = 4').events[0].text, '\\sqrt{16} = 4');
});
