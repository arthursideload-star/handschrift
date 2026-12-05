// Layout / paper / charset regressions (QA findings).
import test from 'node:test';
import assert from 'node:assert/strict';
import { paperGeometry, paperOps, effectiveLineSpacing } from '../js/paper.js';
import { layoutText } from '../js/layout.js';
import { normalizeText, stripMarkdown } from '../js/charset.js';
import { cleanGlyphs } from '../js/fontcheck.js';

const A4 = { w: 210, h: 297 };
const box = (y0, y1) => ({ s: [[0, y0, 1, 0.6, y0, 1, 0.6, y1, 1, 0, y1, 1]] });
const font = { glyphs: {} };
for (const ch of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-0123456789') {
  font.glyphs[ch] = [
    ch < 'a' ? box(-1, 0) : 'gjpqy'.includes(ch) ? box(-0.5, 0.5) : 'bdfhkl'.includes(ch) ? box(-1, 0) : box(-0.5, 0),
  ];
}
const text = Array.from({ length: 400 }, () => 'Haus gelb Typ').join(' ');

test('liniert: jede Grundlinie einer vollen Seite liegt auf einer Linie (Rand 3..30)', () => {
  for (const key of ['liniert', 'liniert-eng', 'liniert-weit', 'liniert-rand']) {
    for (let margin = 3; margin <= 30; margin++) {
      const geo = paperGeometry(key, A4, 0, margin);
      const rules = paperOps(key, 'weiss', A4, 0, margin)
        .ops.filter((o) => o.t === 'line' && o.y1 === o.y2 && o.x1 === 0)
        .map((o) => o.y1);
      for (let b = geo.firstBaseline; b <= geo.bottom + 0.01; b += geo.spacing) {
        assert.ok(rules.some((y) => Math.abs(y - b) < 0.02), `${key} Rand ${margin}: Grundlinie ${b} ohne Linie`);
      }
    }
  }
});

test('Zeilenabstand: Mindestwert und effektiver Wert', () => {
  assert.equal(effectiveLineSpacing('liniert', 0), 8.5);
  assert.equal(effectiveLineSpacing('liniert', 0.5), 5);
  assert.equal(effectiveLineSpacing('liniert', 12), 12);
  assert.equal(effectiveLineSpacing('kariert', 12), 10);
  assert.equal(paperGeometry('liniert', A4, 0.5, 8).spacing, 5);
});

test('Tinte bleibt auf der Seite (groß, Rand 3, unordentlich); Hinweis bei zu großer Schrift', () => {
  const geo = paperGeometry('liniert', A4, 16, 3);
  const res = layoutText(text, font, { page: A4, geo, capHeight: geo.spacing * 0.62 * 1.6, messiness: 1, slant: 0, seed: 7 });
  for (const p of res.pages) for (const st of p.strokes) for (let i = 0; i < st.length; i += 3) {
    assert.ok(st[i] >= 0.9, `x ${st[i]}`);
    assert.ok(st[i + 1] <= A4.h, `y ${st[i + 1]}`);
  }
  const small = layoutText('abc', font, { page: A4, geo: paperGeometry('liniert', A4, 0, 8), capHeight: 5, messiness: 0.3, seed: 1 });
  assert.equal(small.notes.length, 0);
  const big = layoutText('abc', font, { page: A4, geo: paperGeometry('liniert', A4, 8, 8), capHeight: 8 * 0.62 * 1.3, messiness: 0.3, seed: 1 });
  assert.ok(big.notes.length > 0);
});

test('Einrückung bleibt erhalten', () => {
  const geo = paperGeometry('liniert', A4, 0, 8);
  const minX = (t) => {
    const r = layoutText(t, font, { page: A4, geo, capHeight: 5, messiness: 0, slant: 0, seed: 1 });
    return Math.min(...r.pages[0].strokes.flatMap((s) => s.filter((_, i) => i % 3 === 0)));
  };
  assert.ok(minX('    abc') > minX('abc') + 5);
});

test('unsichtbare Zeichen werden entfernt, ZWSP ist kein Leerzeichen', () => {
  assert.equal(normalizeText('ab­c﻿d​e‌f‍g⁠h'), 'abcdefgh');
  assert.equal(normalizeText('a b'), 'a b');
});

test('Markdown: bis zu 3 Leerzeilen bleiben, Einrückung bleibt', () => {
  assert.equal(stripMarkdown('a\n\n\n\nb'), 'a\n\n\n\nb');
  assert.equal(stripMarkdown('a\n\n\n\n\n\n\nb'), 'a\n\n\n\nb');
  assert.equal(normalizeText('x\n  - drei'), 'x\n  - drei');
});

test('Schriftdatei: absurde Koordinaten werden verworfen', () => {
  const r = cleanGlyphs({ a: [{ s: [[0, 0, 1, 1e308, 0, 1]] }, { s: [[0, -1, 0.5, 1, 0, 0.5]] }] });
  assert.equal(r.kept, 1);
  assert.equal(r.dropped, 1);
});
