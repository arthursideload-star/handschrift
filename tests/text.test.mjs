// ChatGPT text → only characters that can be written by hand (no LaTeX/code left).
// Run: node --test tests/text.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, ALL_CHARS } from '../js/charset.js';

const drawable = (s) => [...s].every((c) => ALL_CHARS.includes(c) || /[\sA-Za-zÄÖÜäöüß0-9]/.test(c));

const CASES = [
  ['Die Fläche ist \\( A = \\pi r^2 \\approx 78{,}5\\,\\text{cm}^2 \\).', 'Die Fläche ist A = pi r^2 ~ 78,5 cm^2.'],
  ['$$\\frac{a}{b} \\leq \\frac{x+1}{2}$$', 'a/b <= (x+1)/2'],
  ['Lösung: $x_{1,2} = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$', 'Lösung: x1,2 = (-b +/- Wurzel(b^2-4ac))/(2a)'],
  ['\\[ \\sqrt[3]{27} = 3 \\]', '3. Wurzel(27) = 3'],
  ['```python\nprint("Hallo")\n```', 'print("Hallo")'],
  ['25 °C ⇒ x² + y² = r², H₂O, ½', '25 °C => x^2 + y^2 = r^2, H2O, 1/2'],
  ['\\[\n\\begin{aligned}\n2x + 3 &= 7 \\\\\nx &= 2\n\\end{aligned}\n\\]', '2x + 3 = 7\n\nx = 2'],
  ['Quelle【4:0†source】 und&nbsp;Text<br>neu 🎉', 'Quelle und Text\nneu'],
  ['| Planet | Monde |\n|---|---|\n| Erde | 1 |', 'Planet | Monde\nErde | 1'],
  ['v = \\Delta s / \\Delta t, \\quad \\boxed{v = 5\\,\\mathrm{m/s}}', 'v = Delta s / Delta t, v = 5 m/s'],
  ['Winkel $\\alpha = 90^\\circ$', 'Winkel alpha = 90°'],
  ['$\\lim_{x \\to \\infty} \\frac{1}{x} = 0$', 'lim x -> unendlich 1/x = 0'],
  ['**Wichtig:** Die *Zelle* ist `klein`.', 'Wichtig: Die Zelle ist klein.'],
];

for (const [input, want] of CASES) {
  test(`ChatGPT: ${JSON.stringify(input).slice(0, 50)}`, () => {
    const out = normalizeText(input);
    assert.equal(out, want);
    assert.ok(drawable(out), `only drawable characters: ${out}`);
  });
}

test('normal text stays as it is', () => {
  const plain = 'Hallo! Das kostet 5 $ oder 10 €.\n  - Punkt eins\n  - Punkt zwei (a+b)/2 = {x}';
  assert.equal(normalizeText(plain), plain);
  assert.equal(normalizeText('Preise: $5 und $10'), 'Preise: $5 und $10');
});

test('without "ChatGPT-Formatierung entfernen" only symbols are replaced', () => {
  assert.equal(normalizeText('x² ≈ 4 **fett**', { stripMd: false }), 'x^2 ~ 4 **fett**');
});
