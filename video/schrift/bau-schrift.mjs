// Baut die Handschrift für das Video aus zwei freien Strichschriften (nur Linien, wie mit dem Stift gezogen):
//   Druckschrift:  EMS Felix        (SIL Open Font License, Lizenz steht in EMSFelix.svg)
//   Schreibschrift: Hershey Script 1 (Hershey-Lizenz, Hinweise stehen in HersheyScript1.svg)
// Ergebnis im Format der App ({version, glyphs, cursive:{glyphs}}, wie „Schrift sichern“), je Zeichen drei
// leicht verschiedene Varianten – so, als hätte jemand jedes Zeichen dreimal gezeichnet.
//
//   node video/schrift/bau-schrift.mjs            → video/out/schrift.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ALL_CHARS } from '../../js/charset.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'out');

const ent = (u) =>
  u.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** SVG-Schrift (nur M/L) → { ch: [[[x,y],…],…] } in Schrift-Einheiten der App: Grundlinie 0, Oberlinie −1 (Höhe von „H“), y nach unten. */
export function parseSvgFont(file, { tuck = false } = {}) {
  const src = readFileSync(file, 'utf8');
  const raw = {};
  for (const m of src.matchAll(/<glyph\s+([^>]*?)\/?>/g)) {
    const a = m[1];
    const u = /unicode="([^"]*)"/.exec(a)?.[1];
    if (u == null) continue;
    const ch = ent(u);
    if ([...ch].length !== 1) continue;
    const d = /\sd="([^"]*)"/.exec(a)?.[1] || '';
    const strokes = [];
    let cur = null;
    let cmd = 'M';
    const tok = d.match(/[MLml]|-?[\d.]+(?:e-?\d+)?/g) || [];
    for (let i = 0; i < tok.length; ) {
      if (/[MLml]/.test(tok[i])) { cmd = tok[i++]; continue; }
      const x = +tok[i++], y = +tok[i++];
      if (cmd === 'M' || cmd === 'm') { cur = [[x, y]]; strokes.push(cur); cmd = 'L'; } else cur.push([x, y]);
    }
    raw[ch] = strokes.filter((s) => s.length > 1);
  }
  // Ober- und Unterlängen, die weit zur Seite schwingen (f, j, p …), etwas einziehen: Die App rückt die Buchstaben
  // nach ihrer Breite ab – sonst stünde zum Beispiel „Au f satz“ da.
  if (tuck) {
    // x-Höhe aus dem „x“ selbst (die Angabe im Kopf der Schriftdatei stimmt nicht immer)
    const xh = Math.max(...raw.x.flat().map((p) => p[1]));
    for (const ch of 'bdfhkltgjpqyß') {
      const s = raw[ch];
      if (!s) continue;
      const band = s.flat().filter(([, y]) => y >= 0 && y <= xh * 1.05).map(([x]) => x);
      if (band.length < 2) continue;
      const bx0 = Math.min(...band), bx1 = Math.max(...band);
      raw[ch] = s.map((st) => st.map(([x, y]) => {
        if (y >= 0 && y <= xh * 1.05) return [x, y];
        if (x > bx1) return [bx1 + (x - bx1) * 0.4, y];
        if (x < bx0) return [bx0 + (x - bx0) * 0.4, y];
        return [x, y];
      }));
    }
  }
  // Höhe: „H“ reicht genau von der Grundlinie bis zur Oberlinie
  const ys = raw.H.flat().map((p) => p[1]);
  const base = Math.min(...ys), top = Math.max(...ys);
  const k = 1 / (top - base);
  const g = {};
  for (const [ch, s] of Object.entries(raw)) g[ch] = s.map((st) => st.map(([x, y]) => [x * k, -(y - base) * k]));
  return g;
}

/** Punkte entlang langer Geraden auffüllen, damit das leichte Zittern der Varianten natürlich wirkt. */
function densify(s, step = 0.035) {
  const out = [s[0]];
  for (let i = 1; i < s.length; i++) {
    const [x0, y0] = s[i - 1], [x1, y1] = s[i];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let j = 1; j <= n; j++) out.push([x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n]);
  }
  return out;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Drei Varianten wie beim echten Zeichnen: etwas andere Größe, Neigung, Lage und ein leichtes Zittern. */
function variants(strokes, ch, salt) {
  return [0, 1, 2].map((v) => {
    const r = rng((ch.codePointAt(0) * 2654435761 + v * 97 + salt) >>> 0);
    const sc = 1 + (r() - 0.5) * 0.07, sk = (r() - 0.5) * 0.07, dx = (r() - 0.5) * 0.04, dy = (r() - 0.5) * 0.03;
    const ph = r() * 6.28, fr = 2.2 + r() * 3, am = 0.007;
    return {
      s: strokes.map((st) => densify(st).flatMap(([x, y], i) => [
        Math.round((x * sc - sk * y + dx + Math.sin(ph + i / fr) * am) * 1e4) / 1e4,
        Math.round((y * sc + dy + Math.cos(ph * 1.3 + i / fr) * am) * 1e4) / 1e4,
        0.5,
      ])),
    };
  });
}

/** § gibt es in EMS Felix nicht: zwei kleine s übereinander, wie man es von Hand schreibt. */
function paragraph(P) {
  const s = P.s;
  const xs = s.flat().map((p) => p[0]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const up = s.map((st) => st.map(([x, y]) => [cx + (x - cx) * 0.9, y * 0.9 - 0.5]));
  const down = s.map((st) => st.map(([x, y]) => [cx + (x - cx) * 0.9, y * 0.9 + 0.02]));
  return [...up, ...down];
}

/** Punkte einer quadratischen Kurve a → b mit Kontrollpunkt c. */
const quad = (a, c, b, n = 8) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
  });

/** Das „K“ von EMS Felix liest sich wie „]C“ – deshalb ein schlichtes K mit derselben Neigung. */
function plainK() {
  const sl = 0.18; // Neigung wie die übrigen Großbuchstaben
  const k = (pts) => pts.map(([x, y]) => [x + sl * -y, y]);
  const stem = k(quad([0.12, -1.0], [0.06, -0.5], [0.1, 0.0]));
  const arm = k([...quad([0.66, -0.99], [0.4, -0.72], [0.14, -0.45], 6), ...quad([0.14, -0.45], [0.42, -0.2], [0.6, -0.02], 6).slice(1), [0.7, -0.05]]);
  return [stem, arm];
}

export function buildVideoFont() {
  const P = parseSvgFont(join(HERE, 'EMSFelix.svg'), { tuck: true });
  const C = parseSvgFont(join(HERE, 'HersheyScript1.svg'));
  if (!P['§']) P['§'] = paragraph(P);
  P.K = plainK();
  const font = { version: 1, glyphs: {}, cursive: { glyphs: {} } };
  const missing = [];
  for (const ch of ALL_CHARS) {
    if (P[ch]?.length) font.glyphs[ch] = variants(P[ch], ch, 0);
    else missing.push(ch);
  }
  for (const ch of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZäöüÄÖÜß¨') {
    if (C[ch]?.length) font.cursive.glyphs[ch] = variants(C[ch], ch, 7);
    else missing.push('Schreibschrift ' + ch);
  }
  return { font, missing, print: P };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { font, missing } = buildVideoFont();
  if (missing.length) {
    console.error('Es fehlen Zeichen:', missing.join(' '));
    process.exit(1);
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'schrift.json'), JSON.stringify(font));
  console.log(`Schrift: ${Object.keys(font.glyphs).length} Zeichen Druckschrift, ${Object.keys(font.cursive.glyphs).length} Schreibschrift → video/out/schrift.json`);
}
