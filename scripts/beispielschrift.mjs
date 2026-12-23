// Beispielschrift für „Ausprobieren ohne Konto“ (js/demo.js), die Anleitung und den Chat: erzeugt js/beispielschrift.json.
// Es ist eine echte Handschrift: Stiftstriche einer Person aus dem Datensatz „UJI Pen Characters (Version 2)“ von
// F. Prat, M. Castro, D. Llorens, A. Marzal und J. Vilar, UCI Machine Learning Repository, https://doi.org/10.24432/C5FG8S,
// Lizenz CC BY 4.0. Angepasst: auf Grundlinie und Größe gebracht, geglättet; ß, Rechen- und Sonderzeichen ergänzt.
// Neu erzeugen: Datensatz laden, entpacken und
//   node scripts/beispielschrift.mjs <Pfad>/ujipenchars2.txt [Person, Standard W18] [Ausgabe.json]
//   danach: node scripts/anleitung.mjs && node scripts/vorschau.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { buildFont } from '../tests/bots/lib/glyphs.mjs';
import { simplify } from '../js/geom.js';
import { ALL_CHARS, COMPOSE } from '../js/charset.js';

const [file, person = 'W18', target] = process.argv.slice(2);
if (!file) throw new Error('Pfad zu ujipenchars2.txt fehlt');

// ------------------------------------------------------------ Datensatz lesen: { Zeichen: [[Strich, …], …] }, y nach unten
const raw = {};
let cur = null;
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const w = /^WORD (\S+) \w+_\w+_(W\d+)-\d+/.exec(line);
  if (w) {
    cur = w[2] === person ? [] : null;
    if (cur) (raw[w[1]] ||= []).push(cur);
  } else if (cur && /POINTS/.test(line)) {
    const n = line.split('#')[1].trim().split(/\s+/).map(Number);
    const pts = [];
    for (let i = 0; i < n.length; i += 2) if (!pts.length || n[i] !== pts.at(-1)[0] || n[i + 1] !== pts.at(-1)[1]) pts.push([n[i], n[i + 1]]);
    if (pts.length < 2) pts.push([pts[0][0] + 14, pts[0][1] + 16]); // ein bloßer Tupfer braucht für die App zwei Punkte
    cur.push(pts);
  }
}
if (!raw.a) throw new Error(`${person} nicht gefunden`);

const range = (g, k) => { const v = g.flat().map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; };
const median = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)];
const all = (chars) => [...chars].flatMap((c) => raw[c] || []);
const base = median(all('acemnorsuvxzABDEHKLMNRX').map((g) => range(g, 1)[1])); // Grundlinie im Kästchen
const cap = median(all('ABDEHKLMNPRT').map((g) => range(g, 1)[1] - range(g, 1)[0]));
const xh = median(all('acemnorsuvxz').map((g) => range(g, 1)[1] - range(g, 1)[0]));

// Jedes Zeichen steht einzeln im Kästchen, also mal höher, mal tiefer: auf die Linie rücken, etwas Eigenleben lassen
const ON_LINE = new Set([...'abcdehiklmnorstuvwxzABCDEFGHIKLMNOPRSTUVWXYZ0123456789.!?%€']);
const HANG = new Set([...'gpqy']);
function place(ch, g) {
  const [x0] = range(g, 0);
  const [y0, y1] = range(g, 1);
  const shift = ON_LINE.has(ch) ? y1 - (y1 - base) * 0.15 : HANG.has(ch) ? y0 + xh : base;
  return g.map((s) => s.map(([x, y]) => [(x - x0) / cap + 0.08, (y - shift) / cap]));
}
/** Punkte gleichmäßig verdichten und leicht glätten (die Aufnahme ist an schnellen Stellen eckig) */
function smooth(s) {
  if (s.length < 4) return s;
  let p = s;
  for (let r = 0; r < 2; r++) p = p.map((q, i) => (i && i < p.length - 1 ? [0, 1].map((k) => (p[i - 1][k] + 2 * q[k] + p[i + 1][k]) / 4) : q));
  return p;
}
/** Zwei Aufnahmen pro Zeichen; zwei weitere entstehen durch leichtes Neigen und Strecken, damit sich weniger wiederholt */
const vary = (g, lean, wide, tall) => g.map((s) => s.map(([x, y]) => [x * wide - y * lean, y * tall]));

const glyphs = {};
for (const ch of ALL_CHARS) {
  if (!raw[ch] || COMPOSE[ch]) continue;
  const two = raw[ch].map((g) => place(ch, g).map(smooth));
  glyphs[ch] = [...two, vary(two[0], 0.045, 1.05, 0.97), vary(two[1 % two.length], -0.035, 0.96, 1.03)];
}

// Umlaut-Punkte: aus dem spanischen ü derselben Person (alles, was ganz über dem u steht)
const dots = [];
for (const [ch, drop] of [['ü', 0], ['Ü', (cap - xh) / cap]]) {
  for (const g of raw[ch] || []) {
    const top = place(ch, g).filter((s) => range([s], 1)[1] < -(ch === 'ü' ? xh / cap : 0.98));
    if (top.length === 2) dots.push(top.map((s) => s.map(([x, y]) => [x, y + drop])));
  }
}
if (!dots.length) dots.push([[[0.1, -xh / cap - 0.24], [0.12, -xh / cap - 0.18]], [[0.32, -xh / cap - 0.25], [0.34, -xh / cap - 0.19]]]);
glyphs['¨'] = dots.map((g) => { const [x0] = range(g, 0); return g.map((s) => s.map(([x, y]) => [x - x0 + 0.08, y])); });

// ß gibt es im Datensatz nicht: ein Zug, wie man ihn in der Schule lernt
const spline = (pts, n = 7) => pts.flatMap((p1, i) => {
  if (i === pts.length - 1) return [p1];
  const p0 = pts[i - 1] || p1, p2 = pts[i + 1], p3 = pts[i + 2] || p2;
  return Array.from({ length: n }, (_, k) => { const t = k / n; return [0, 1].map((d) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t ** 3)); });
});
glyphs['ß'] = [
  [[0.1, 0.12], [0.13, -0.3], [0.17, -0.72], [0.27, -0.96], [0.43, -0.93], [0.45, -0.75], [0.33, -0.56], [0.36, -0.45], [0.5, -0.29], [0.47, -0.07], [0.33, 0.01], [0.24, -0.04]],
  [[0.09, 0.08], [0.11, -0.34], [0.17, -0.77], [0.29, -0.99], [0.44, -0.9], [0.43, -0.71], [0.32, -0.53], [0.38, -0.42], [0.49, -0.24], [0.43, -0.03], [0.29, 0.02], [0.22, -0.05]],
  [[0.1, 0.15], [0.14, -0.28], [0.18, -0.7], [0.29, -0.93], [0.42, -0.91], [0.46, -0.76], [0.35, -0.58], [0.35, -0.47], [0.51, -0.31], [0.5, -0.1], [0.35, 0.0], [0.23, -0.02]],
].map((p) => [spline(p)]);

// Rest (+ = & [ ] § …) aus der gezeichneten Testschrift
const extra = buildFont({ variants: 3 }).glyphs;
for (const ch of ALL_CHARS) if (!glyphs[ch] && !COMPOSE[ch]) glyphs[ch] = extra[ch].map((v) => v.s.map((s) => { const o = []; for (let i = 0; i < s.length; i += 3) o.push([s[i], s[i + 1]]); return o; }));

// ------------------------------------------------------------ Speichern: ganze Zahlen (Tausendstel), ohne Druck
const out = {};
for (const ch of ALL_CHARS) {
  if (!glyphs[ch]) continue; // Umlaute setzt die App aus Buchstabe und Punkten zusammen
  out[ch] = glyphs[ch].map((g) => g.map((s) => {
    const k = simplify(s.flatMap(([x, y]) => [x, y, 0.5]), 0.004);
    const o = [];
    for (let i = 0; i < k.length; i += 3) o.push(Math.round(k[i] * 1000), Math.round(k[i + 1] * 1000));
    return o;
  }));
}
writeFileSync(target || new URL('../js/beispielschrift.json', import.meta.url), JSON.stringify(out));
console.log(person, Object.keys(out).length, 'Zeichen,', (JSON.stringify(out).length / 1024).toFixed(0), 'KB, x-Höhe', (xh / cap).toFixed(2));
