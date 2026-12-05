// Einstrich-Schrift (Hershey/EMS-SVG-Font, z. B. aus dem npm-Paket „hersheytext“, Lizenz OFL) → Schrift-JSON der App
// (Glyphen-Einheiten: Grundlinie 0, Großbuchstabenhöhe -1), für realistische Sichtprüfung im Prüfstand:
//   node makefont.mjs node_modules/hersheytext/svg_fonts/EMSAllure.svg /tmp/schrift.json
//   node run.mjs --font /tmp/schrift.json
import { readFileSync, writeFileSync } from 'node:fs';
const [,, src, out] = process.argv;
const svg = readFileSync(src, 'utf8');
const glyphs = {};
const dec = (u) => u.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'");
const raw = {};
for (const m of svg.matchAll(/<glyph unicode="([^"]*)"[^>]*?(?:d="([^"]*)")?\s*\/>/g)) {
  const ch = dec(m[1]);
  if ([...ch].length !== 1 || !m[2]) continue;
  const strokes = [];
  let cur = null;
  const tok = m[2].match(/[MLml]|-?[\d.]+(?:e-?\d+)?/g);
  let cmd = 'M';
  for (let i = 0; i < tok.length; ) {
    if (/[MLml]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'M' || cmd === 'm' || !cur) { cur = []; strokes.push(cur); cmd = 'L'; }
    cur.push(+tok[i++], +tok[i++]);
  }
  raw[ch] = strokes;
}
const H = raw.H.flat().filter((_, i) => i % 2 === 1);
const cap = Math.max(...H) - Math.min(0, Math.min(...H));
for (const [ch, strokes] of Object.entries(raw)) {
  const s = strokes.filter((st) => st.length >= 4).map((st) => {
    const o = [];
    for (let i = 0; i < st.length; i += 2) o.push(+(st[i] / cap).toFixed(4), +(-st[i + 1] / cap).toFixed(4), 0.5);
    return o;
  });
  if (!s.length) continue;
  // three slightly different variants
  const v = (k) => ({ s: s.map((st) => st.map((x, i) => (i % 3 === 0 ? x * (1 + 0.03 * k) : i % 3 === 1 ? x * (1 - 0.02 * k) : x))) });
  glyphs[ch] = [v(0), v(1), v(-1)];
}
writeFileSync(out, JSON.stringify({ version: 1, glyphs }));
console.log(Object.keys(glyphs).length, 'glyphs, cap units', cap);
