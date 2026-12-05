// Demo-Handschrift für das Video: Einstrich-Schriften (npm „hersheytext“, EMS-Fonts von Evil Mad Scientist)
// → Schrift-JSON der App (wie „Schrift sichern“). Druckschrift: EMSFelix, Schreibschrift: HersheyScript1.
// Glyphen-Einheiten wie in der App: Grundlinie 0, Großbuchstabenhöhe -1. Drei Varianten je Zeichen,
// jede leicht anders (Drehung, Breite, sanftes Wackeln), so wie drei echte Versuche.
//   node makefont.mjs <svg_fonts-Ordner> <ausgabe.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , dir, out] = process.argv;
const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZäöüÄÖÜß0123456789.,;:!?-()"\'/+=%&*<>[]{}@€§#_°^|~';

function parseFont(file) {
  const svg = readFileSync(file, 'utf8');
  const dec = (u) => u.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'");
  const raw = {};
  for (const m of svg.matchAll(/<glyph\b([^>]*?)\/>/g)) {
    const u = m[1].match(/unicode="([^"]*)"/);
    const d = m[1].match(/\bd="([^"]*)"/);
    if (!u || !d) continue;
    const ch = dec(u[1]);
    if ([...ch].length !== 1) continue;
    const strokes = [];
    let cur = null;
    let cmd = 'M';
    const tok = d[1].match(/[MLml]|-?[\d.]+(?:e-?\d+)?/g);
    for (let i = 0; i < tok.length; ) {
      if (/[MLml]/.test(tok[i])) cmd = tok[i++];
      const x = +tok[i++];
      const y = +tok[i++];
      if (cmd === 'M' || cmd === 'm' || !cur) {
        cur = [];
        strokes.push(cur);
        cmd = 'L';
      }
      cur.push([x, y]);
    }
    raw[ch] = strokes.filter((s) => s.length >= 2);
  }
  return raw;
}

// deterministic pseudo random
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function toGlyphs(raw, wantCursiveUmlautCompose) {
  const H = raw.H.flat().map((p) => p[1]);
  const cap = Math.max(...H) - Math.min(0, ...H);
  const glyphs = {};
  for (const ch of CHARS) {
    let strokes = raw[ch];
    if (!strokes) continue;
    if (wantCursiveUmlautCompose && 'äöüÄÖÜ'.includes(ch)) continue; // App setzt sie aus Buchstabe + ¨ zusammen
    const base = strokes.map((s) => s.map(([x, y]) => [x / cap, -y / cap]));
    const variants = [];
    for (let k = 0; k < 3; k++) {
      const rot = (rnd() - 0.5) * 0.06;
      const sx = 1 + (rnd() - 0.5) * 0.08;
      const sy = 1 + (rnd() - 0.5) * 0.05;
      const ph = rnd() * 6.28;
      const amp = 0.008 + rnd() * 0.006;
      const s = base.map((st) => {
        const o = [];
        st.forEach(([x, y], i) => {
          const wob = Math.sin(ph + i * 0.9) * amp;
          const X = x * sx;
          const Y = y * sy;
          const xr = X * Math.cos(rot) - Y * Math.sin(rot) + wob;
          const yr = X * Math.sin(rot) + Y * Math.cos(rot) + wob * 0.6;
          o.push(+xr.toFixed(4), +yr.toFixed(4), +(0.5 + 0.08 * Math.sin(i / Math.max(1, st.length - 1) * Math.PI)).toFixed(3));
        });
        return o;
      });
      variants.push({ s });
    }
    glyphs[ch] = variants;
  }
  // „¨“ (Umlaut-Punkte) aus dem ä der Druckschrift ableiten, falls vorhanden
  return { glyphs, cap };
}

const print = toGlyphs(parseFont(join(dir, 'EMSFelix.svg')), false);
// f: der Bogen holt weit nach links aus → in der App entsteht eine Lücke vor dem f. Waagerecht um den Stamm stauchen.
for (const v of print.glyphs.f) v.s = v.s.map((st) => st.map((x, i) => (i % 3 === 0 ? +(0.12 + (x - 0.12) * 0.62).toFixed(4) : x)));
// Umlaut-Punkte: Striche des ä, die über der x-Höhe liegen
if (print.glyphs['ä'] && !print.glyphs['¨']) {
  print.glyphs['¨'] = print.glyphs['ä'].map((v) => ({ s: v.s.filter((st) => Math.max(...st.filter((_, i) => i % 3 === 1)) < -0.62) }));
}
const cursive = toGlyphs(parseFont(join(dir, 'HersheyScript1.svg')), true);
const font = { version: 1, glyphs: print.glyphs, cursive: { glyphs: Object.fromEntries(Object.entries(cursive.glyphs).filter(([c]) => /\p{L}/u.test(c))) } };
writeFileSync(out, JSON.stringify(font));
const missing = [...CHARS].filter((c) => !font.glyphs[c]);
console.log('Druckschrift', Object.keys(font.glyphs).length, 'Zeichen, fehlen:', missing.join(''), '| Schreibschrift', Object.keys(font.cursive.glyphs).length);
