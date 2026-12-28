// Schreibt die Handschrift für das Video einmal fest in daten/handschrift.json, mit der echten Schreib-Technik
// der App (js/layout.js) und ihrer Beispielschrift. Nur nötig, wenn sich der Text auf dem Blatt ändert.
//   node handschrift-backen.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { layoutText } from '../../../js/layout.js';
import { composeStrokes } from '../../../js/ersatz.js';
import { unpackGlyphs } from '../../../js/schriftformat.js';
const DIR = new URL('.', import.meta.url).pathname;
const glyphs = unpackGlyphs(JSON.parse(readFileSync(DIR + '../../../js/beispielschrift.json', 'utf8')));
const font = { version: 1, glyphs };

export const BLATT = [
  'Regenwald',
  'Im Regenwald ist es',
  'das ganze Jahr warm',
  'und nass. Viele Tiere',
  'leben nur dort.',
];
/** Striche eines Zeichens; Umlaute setzt die App aus Buchstabe und Punkten zusammen, wenn sie nicht eigens gezeichnet sind. */
const zeichen = (z, v = 0) => {
  const st = glyphs[z]?.[v]?.s || composeStrokes(z, (c) => glyphs[c]?.[0]?.s || null);
  if (!st) throw new Error('Zeichen fehlt: ' + z);
  return st.map(kurz);
};
const ABC = [...'abcdefghijklmnopqrstuvwxyzäöüß'];
/** Groß- und Kleinbuchstabe nebeneinander in einem Feld („Aa“), ß allein */
const paar = (z) => {
  const klein = zeichen(z); if (z === 'ß') return klein;
  const gross = zeichen(z.toUpperCase()), xs = (st) => st.flatMap((s) => s.filter((_, i) => i % 3 === 0));
  const dx = Math.max(...xs(gross)) + 0.26 - Math.min(...xs(klein));
  return [...gross, ...klein.map((s) => kurz(s.map((v, i) => (i % 3 === 0 ? v + dx : v))))];
};
const kurz = (s) => s.map((v, i) => (i % 3 === 2 ? 0.5 : Math.round(v * 1000) / 1000));

/** Eine Zeile setzen: Versalhöhe = 1, Grundlinie bei y = 0, linker Rand bei x = 0. */
function zeile(text, seed, mess = 0.3) {
  const cap = 5, spacing = 10;
  const geo = { spacing, left: 0, right: 900, bottom: 1e5, firstBaseline: spacing };
  const r = layoutText(text, font, { page: { w: 900, h: 1e5 }, geo, capHeight: cap, messiness: mess, slant: 0, letterSpacing: 1, wordSpacing: 1, seed, align: 'left' });
  if (r.missing?.length || r.missing?.size) throw new Error('Zeichen fehlen: ' + [...r.missing]);
  const st = r.pages.flatMap((p) => p.strokes);
  let x0 = Infinity;
  for (const s of st) for (let i = 0; i < s.length; i += 3) x0 = Math.min(x0, s[i]);
  return st.map((s) => kurz(s.map((v, i) => (i % 3 === 0 ? (v - x0) / cap : i % 3 === 1 ? (v - spacing) / cap : v))));
}

const daten = {
  blatt: BLATT.map((text, i) => ({ text, striche: zeile(text, 11 + i * 7) })),
  hallo: zeile('Hallo!', 3, 0.15),
  abc: ABC.map((z) => ({ z: z === 'ß' ? z : z.toUpperCase() + z, striche: paar(z) })),
  regenwald: [...'Regenwald'].map((z, i) => ({ z, striche: zeichen(z, i % glyphs[z].length) })),
};
mkdirSync(DIR + 'daten', { recursive: true });
writeFileSync(DIR + 'daten/handschrift.json', JSON.stringify(daten) + '\n');
const breite = (st) => Math.max(...st.flatMap((s) => s.filter((_, i) => i % 3 === 0)));
console.log('Breitestes Buchstabenpaar', Math.max(...daten.abc.map((q) => { const x = q.striche.flatMap((s) => s.filter((_, i) => i % 3 === 0)); return Math.max(...x) - Math.min(...x); })).toFixed(2));
for (const z of daten.blatt) console.log(z.text, z.striche.length, 'Striche, Breite', breite(z.striche).toFixed(1));
