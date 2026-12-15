// Akzente und Sonderbuchstaben (Französisch, Spanisch): freiwillig, aus dem eigenen Buchstaben + Akzent gebaut.
//   node --test tests/akzente.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUPS, ALL_CHARS, OPTIONAL_GROUPS, OPTIONAL_CHARS, ACCENT_MARKS, ACCENT_LOWER, ACCENT_UPPER, HINTS,
  splitAccent, normalizeText,
} from '../js/charset.js';
import { layoutText } from '../js/layout.js';
import { markStrokes } from '../js/symbols.js';
import { bbox } from '../js/geom.js';
import { makeFont } from './fixtures.mjs';

const page = { w: 210, h: 297 };
const geo = { spacing: 8, left: 20, right: 190, bottom: 282, firstBaseline: 30 };
const base = { page, geo, capHeight: 5, messiness: 0, slant: 0, seed: 3 };
const lay = (text, font, o = {}) => layoutText(text, font, { ...base, ...o });
const allStrokes = (res) => res.pages.flatMap((p) => p.strokes);
const box = (res) => bbox(allStrokes(res));

// i mit Punkt (Stiel + Punkt als eigener Strich), damit das Weglassen des Punkts prüfbar ist
function fontWithDottedI(font) {
  font.glyphs.i = [{ s: [[0.1, -0.5, 0.5, 0.1, 0, 0.5], [0.1, -0.78, 0.5, 0.1, -0.74, 0.5]] }];
  return font;
}

test('Zeichensatz: Akzentzeichen sind freiwillig – nicht im Haupttutorial, keine Doppelten', () => {
  for (const ch of OPTIONAL_CHARS) assert.ok(!ALL_CHARS.includes(ch), `${ch} steht nicht im Haupttutorial`);
  assert.equal(new Set([...OPTIONAL_CHARS]).size, [...OPTIONAL_CHARS].length, 'jedes freiwillige Zeichen nur einmal');
  assert.equal(GROUPS.map((g) => g.chars).join(''), ALL_CHARS.join(''));
  for (const g of OPTIONAL_GROUPS) assert.ok(g.optional && /freiwillig/.test(g.name), g.name);
  // Französisch: à â æ ç è é ê ë î ï ô œ ù û ü ÿ – ü ist schon bei den Umlauten
  for (const ch of 'àâæçèéêëîïôœùûÿ') assert.ok(ACCENT_LOWER.includes(ch), `klein: ${ch}`);
  // Spanisch: á é í ó ú ñ ü ¿ ¡
  for (const ch of 'áéíóúñ¿¡') assert.ok(OPTIONAL_CHARS.includes(ch), `spanisch: ${ch}`);
  for (const ch of 'ÀÂÆÇÈÉÊËÎÏÔŒÙÛŸÁÍÓÚÑ') assert.ok(ACCENT_UPPER.includes(ch), `groß: ${ch}`);
  for (const m of ACCENT_MARKS) assert.ok(HINTS[m], `Hinweis für ${m}`);
});

test('splitAccent zerlegt Akzentbuchstaben, sonst null', () => {
  assert.deepEqual(splitAccent('é'), ['e', '´']);
  assert.deepEqual(splitAccent('è'), ['e', '`']);
  assert.deepEqual(splitAccent('ê'), ['e', 'ˆ']);
  assert.deepEqual(splitAccent('ñ'), ['n', '˜']);
  assert.deepEqual(splitAccent('ç'), ['c', '¸']);
  assert.deepEqual(splitAccent('Ï'), ['I', '¨']);
  assert.deepEqual(splitAccent('ÿ'), ['y', '¨']);
  for (const ch of ['a', 'ß', 'œ', 'æ', '¿', '€', 'ǆ']) assert.equal(splitAccent(ch), null, ch);
  // alle Buchstaben der Listen (außer den Ligaturen) lassen sich zerlegen
  for (const ch of [...ACCENT_LOWER, ...ACCENT_UPPER].filter((c) => !'œæŒÆ'.includes(c))) assert.ok(splitAccent(ch), ch);
});

test('Ersatz-Akzente liegen über (Cedille unter) dem kleinen Buchstaben', () => {
  for (const m of '´`ˆ˜¨') {
    const bb = bbox(markStrokes(m));
    assert.ok(bb.y1 < -0.45 && bb.y0 > -1.05, `${m} über der x-Höhe (${bb.y0.toFixed(2)}…${bb.y1.toFixed(2)})`);
    assert.ok(bb.w < 0.45 && bb.w > 0.05, `${m} schmal`);
  }
  const c = bbox(markStrokes('¸'));
  assert.ok(c.y0 >= -0.01 && c.y1 > 0.15, 'Cedille hängt unter der Grundlinie');
  assert.equal(markStrokes('x'), null);
});

test('é ñ ç ï … ohne gezeichnete Akzente: aus dem eigenen Buchstaben + Ersatz-Akzent, nichts fehlt', () => {
  const font = makeFont();
  for (const ch of 'éèêëàáâùúûñçíîïóôÿ ÉÈÀÑÇÍÓ'.replace(/ /g, '')) {
    const res = lay(ch, font);
    assert.equal(res.missing.size, 0, `${ch} fehlt nicht`);
    const [b, m] = splitAccent(ch);
    assert.ok(res.substituted.has(m), `${ch}: Ersatz-Akzent ${m} gemeldet`);
    const plain = lay(b, font);
    assert.ok(allStrokes(res).length > allStrokes(plain).length - 1, `${ch} hat mindestens so viele Striche wie ${b}`);
  }
});

test('Akzent sitzt mittig über dem Buchstaben, bei Großbuchstaben höher; Cedille darunter', () => {
  const font = makeFont();
  const e = lay('e', font), eAcute = lay('é', font);
  const E = lay('E', font), EAcute = lay('É', font);
  assert.ok(box(eAcute).y0 < box(e).y0 - 0.1, 'é: Akzent über dem e');
  assert.ok(Math.abs((box(eAcute).x0 + box(eAcute).x1) / 2 - (box(e).x0 + box(e).x1) / 2) < 0.4, 'é: mittig');
  const accentTop = (res, plain) => box(plain).y0 - box(res).y0;
  assert.ok(accentTop(EAcute, E) > 0.1, 'É: Akzent über dem E');
  // Der Akzent über dem Großbuchstaben liegt höher als der über dem kleinen Buchstaben (je Zeile gemessen)
  assert.ok(box(EAcute).y0 < box(E).y0 - 1.0, 'É: über der Oberkante des E');
  const c = lay('c', font), cc = lay('ç', font);
  assert.ok(box(cc).y1 > box(c).y1 + 0.3, 'ç: Cedille unter der Grundlinie');
  assert.ok(Math.abs(box(cc).y0 - box(c).y0) < 0.2, 'ç: oben unverändert');
});

test('Eigener Akzent und eigener ganzer Buchstabe gewinnen', () => {
  const font = makeFont();
  font.glyphs['´'] = [{ s: [[0, -0.7, 0.5, 0.3, -0.9, 0.5]] }]; // eigener Akut, deutlich länger als die Ersatzform
  const own = lay('é', font);
  assert.equal(own.substituted.size, 0, 'kein Ersatz, wenn der Akzent selbst gezeichnet ist');
  assert.equal(own.missing.size, 0);
  // ganzer Buchstabe selbst gezeichnet → genau der (ein Strich, kein Zusammensetzen)
  font.glyphs['é'] = [{ s: [[0, -0.5, 0.5, 0.4, -0.5, 0.5, 0.4, 0, 0.5, 0, 0, 0.5]] }];
  const full = lay('é', font);
  assert.equal(allStrokes(full).length, 1);
  assert.equal(full.substituted.size, 0);
});

test('Punkt des i fällt bei í î ï weg, ein i ohne Punkt bleibt unverändert', () => {
  const font = fontWithDottedI(makeFont());
  assert.equal(allStrokes(lay('i', font)).length, 2, 'i: Stiel + Punkt');
  for (const ch of 'íîï') {
    const res = lay(ch, font);
    assert.equal(allStrokes(res).length, 1 + markStrokes(splitAccent(ch)[1]).length, `${ch}: Stiel + Akzent, ohne Punkt`);
  }
  const plain = makeFont(); // i hier ein einziger Strich
  assert.equal(allStrokes(lay('í', plain)).length, 1 + markStrokes('´').length);
});

test('Fehlt der Buchstabe, fehlt auch das Zeichen (und wird gemeldet)', () => {
  const font = makeFont();
  delete font.glyphs.e;
  const res = lay('é', font);
  assert.ok(res.missing.has('é'));
  assert.equal(allStrokes(res).length, 0);
});

test('œ æ Œ Æ aus zwei Buchstaben, eng zusammen', () => {
  const font = makeFont();
  for (const [lig, pair] of [['œ', 'oe'], ['æ', 'ae'], ['Œ', 'OE'], ['Æ', 'AE']]) {
    const res = lay(lig, font);
    assert.equal(res.missing.size, 0, lig);
    const sep = lay(pair, font);
    assert.equal(allStrokes(res).length, allStrokes(sep).length, `${lig}: Striche von ${pair}`);
    assert.ok(box(res).w < box(sep).w - 0.2, `${lig} ist enger als ${pair}`);
    assert.ok(box(res).w > bbox(allStrokes(lay(pair[0], font))).w, `${lig} ist breiter als ein Buchstabe`);
  }
});

test('¿ ¡ sind das umgedrehte ? bzw. !', () => {
  const font = makeFont();
  font.glyphs['?'] = [{ s: [[0.1, -1, 0.5, 0.3, -0.9, 0.5, 0.2, -0.5, 0.5], [0.2, -0.12, 0.5, 0.2, 0, 0.5]] }]; // oben Bogen, unten Punkt
  const q = lay('?', font), iq = lay('¿', font);
  assert.equal(iq.missing.size, 0);
  assert.equal(allStrokes(iq).length, allStrokes(q).length);
  // der Punkt (kleiner Strich) liegt bei ¿ oben statt unten
  const dotOf = (res) => bbox([allStrokes(res).reduce((a, s) => (bbox([s]).h < bbox([a]).h ? s : a))]);
  assert.ok(dotOf(iq).y1 < dotOf(q).y0, '¿: Punkt oben');
  assert.equal(lay('¡', font).missing.size, 0);
  delete font.glyphs['!'];
  assert.ok(lay('¡', font).missing.has('¡'), 'ohne ! kein ¡');
});

test('Schreibschrift: é wird aus dem Schreibschrift-e gebaut, nicht aus einer Druckschrift-Form', () => {
  const print = makeFont();
  const cursive = makeFont();
  const font = { ...print, cursive: { glyphs: { ...cursive.glyphs } } };
  for (const g of font.cursive.glyphs.e) g.s = g.s.map((st) => st.map((v, i) => (i % 3 === 0 ? v * 1.5 : v))); // breiteres e
  font.glyphs['é'] = [{ s: [[0, -0.5, 0.5, 0.4, -0.5, 0.5]] }]; // nur in Druckschrift gezeichnet
  const res = lay('é', font, { cursive: true });
  assert.equal(res.missing.size, 0);
  assert.ok(allStrokes(res).length >= 2, 'e + Akzent statt einem einzigen Druckschrift-Strich');
});

test('Wörter mit Akzenten: Zeilenumbruch und Seiten funktionieren wie sonst', () => {
  const font = makeFont();
  const text = 'Où est la bibliothèque? ¿Dónde está el baño? Él habló español: señor, año, mañana. Çà et là, naïve Noël!';
  const res = lay(text, font);
  assert.equal(res.missing.size, 0, [...res.missing].join(' '));
  assert.ok(res.lines >= 1 && allStrokes(res).length > 60);
  for (const s of allStrokes(res)) for (let i = 0; i < s.length; i++) assert.ok(Number.isFinite(s[i]));
});

test('normalizeText: e + kombinierender Akzent wird zu é', () => {
  assert.equal(normalizeText('Café niño'), 'Café niño');
  assert.equal(normalizeText('Élève'), 'Élève');
});

test('ä ö ü ohne gezeichnetes „¨“: Ersatz-Punkte statt fehlendem Zeichen', () => {
  const font = makeFont();
  delete font.glyphs['ä']; // nur a vorhanden, kein ¨
  const res = lay('ä', font);
  assert.equal(res.missing.size, 0);
  assert.ok(res.substituted.has('¨'));
  font.glyphs['¨'] = [{ s: [[0, -0.7, 0.5, 0.05, -0.7, 0.5], [0.25, -0.7, 0.5, 0.3, -0.7, 0.5]] }];
  assert.equal(lay('ä', font).substituted.size, 0, 'mit eigenem ¨ kein Ersatz');
});
