// Einstrich-SVG-Schrift (Hershey-Text-Format, z. B. EMS Casual Hand, SIL OFL) → Schrift-JSON der App
// (wie unter „Meine Schrift“ gezeichnet: Grundlinie y = 0, Großbuchstabenhöhe y = −1, y nach unten,
//  je Zeichen 3 Varianten, Striche als [x, y, Druck, …]).
// Anders als tests/arbeitsblatt-pruefstand/makefont.mjs versteht dieser Wandler auch Kurven (C) und baut
// drei wirklich verschiedene Varianten (sanfte Verformung wie beim mehrmaligen Schreiben von Hand).
//
//   node werbevideo/schrift/svgfont-to-json.mjs <schrift.svg> <aus.json> [seed]
import { readFileSync, writeFileSync } from 'node:fs';
import { ALL_CHARS } from '../../js/charset.js';

const [, , src, out, seedArg] = process.argv;
const svg = readFileSync(src, 'utf8');

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const dec = (u) => u.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'");

// ---- SVG-Pfad (M, L, C, absolut) → Polylinien
function parsePath(d) {
  const tok = d.match(/[MLCmlc]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const polys = [];
  let cur = null, cmd = 'M', i = 0, px = 0, py = 0;
  const num = () => +tok[i++];
  while (i < tok.length) {
    if (/^[MLCmlc]$/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'M') {
      const x = num() + (rel ? px : 0), y = num() + (rel ? py : 0);
      cur = [[x, y]]; polys.push(cur); px = x; py = y;
      cmd = rel ? 'l' : 'L';
    } else if (C === 'L') {
      const x = num() + (rel ? px : 0), y = num() + (rel ? py : 0);
      if (!cur) { cur = [[px, py]]; polys.push(cur); }
      cur.push([x, y]); px = x; py = y;
    } else if (C === 'C') {
      const ox = rel ? px : 0, oy = rel ? py : 0;
      const x1 = num() + ox, y1 = num() + oy, x2 = num() + ox, y2 = num() + oy, x = num() + ox, y = num() + oy;
      if (!cur) { cur = [[px, py]]; polys.push(cur); }
      const len = Math.hypot(x1 - px, y1 - py) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x - x2, y - y2);
      const n = Math.max(4, Math.ceil(len / 12));
      for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t;
        cur.push([u * u * u * px + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x,
                  u * u * u * py + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y]);
      }
      px = x; py = y;
    } else i++;
  }
  return polys.filter((p) => p.length >= 2);
}

const raw = {};
for (const m of svg.matchAll(/<glyph\b([^>]*?)\/?>/g)) {
  const attrs = m[1];
  const u = /unicode="([^"]*)"/.exec(attrs);
  const d = /\sd="([^"]*)"/.exec(attrs);
  if (!u || !d) continue;
  const ch = dec(u[1]);
  if ([...ch].length !== 1) continue;
  raw[ch] = parsePath(d[1]);
}

// Großbuchstabenhöhe aus „H“ (Schrift-Einheiten, y nach oben)
const capH = Math.max(...raw.H.flat().map((p) => p[1]));

// ---- gleichmäßig nachtasten (wie Stiftpunkte), Druckverlauf wie beim echten Schreiben
function resample(poly, step) {
  const outp = [poly[0]];
  let carry = 0;
  for (let i = 1; i < poly.length; i++) {
    const [ax, ay] = poly[i - 1], [bx, by] = poly[i];
    const seg = Math.hypot(bx - ax, by - ay);
    if (!seg) continue;
    let t = step - carry;
    while (t <= seg) { outp.push([ax + ((bx - ax) * t) / seg, ay + ((by - ay) * t) / seg]); t += step; }
    carry = seg - (t - step);
  }
  const last = poly[poly.length - 1];
  const pl = outp[outp.length - 1];
  if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > step * 0.25) outp.push(last);
  else outp[outp.length - 1] = last;
  return outp;
}

function variant(strokes, r, amount) {
  // sanfte, niederfrequente Verformung + leichte Scherung/Drehung/Streckung
  const sx = 1 + (r() - 0.5) * 0.08 * amount, sy = 1 + (r() - 0.5) * 0.06 * amount;
  const shear = (r() - 0.5) * 0.07 * amount, rot = (r() - 0.5) * 0.035 * amount;
  const waves = Array.from({ length: 3 }, () => ({ fx: 2 + r() * 4, fy: 2 + r() * 4, ph: r() * 6.283, ax: (r() - 0.5) * 0.028 * amount, ay: (r() - 0.5) * 0.028 * amount }));
  const cr = Math.cos(rot), sr = Math.sin(rot);
  return strokes.map((st, si) => {
    const len = st.length;
    // Strichenden leicht länger/kürzer (wie beim schnellen Schreiben)
    const cutA = Math.floor(Math.max(0, (r() - 0.6)) * 0.12 * len * amount);
    const cutB = Math.floor(Math.max(0, (r() - 0.6)) * 0.12 * len * amount);
    const pts = st.slice(cutA, Math.max(cutA + 2, len - cutB));
    const res = [];
    pts.forEach(([x, y], i) => {
      let X = x, Y = y;
      for (const w of waves) { X += w.ax * Math.sin(x * w.fx + y * w.fy + w.ph); Y += w.ay * Math.sin(y * w.fx - x * w.fy + w.ph * 1.3); }
      X = X * sx - Y * shear; Y = Y * sy;
      const rx = X * cr - Y * sr, ry = X * sr + Y * cr;
      const t = pts.length > 1 ? i / (pts.length - 1) : 0;
      // Druck: Aufsetzen, Mitte, Abheben (für den Füller; der Kuli zeichnet gleich breit)
      const p = 0.42 + 0.22 * Math.min(1, t / 0.12) - 0.18 * Math.max(0, (t - 0.82) / 0.18) + (r() - 0.5) * 0.03;
      res.push(+rx.toFixed(4), +ry.toFixed(4), +Math.max(0.15, Math.min(1, p)).toFixed(3));
    });
    return res;
  });
}

const base = {};
for (const [ch, polys] of Object.entries(raw)) {
  const st = polys.map((p) => resample(p.map(([x, y]) => [x / capH, -y / capH]), 0.022)).filter((p) => p.length >= 2);
  if (st.length) base[ch] = st;
}

// „§“ fehlt in vielen Einstrich-Schriften: aus zwei verkleinerten „s“ übereinander (wie von Hand)
if (!base['§'] && base.s) {
  const sc = 0.78;
  const ys = base.s.flat().map((p) => p[1]);
  const top = Math.min(...ys), bot = Math.max(...ys);
  const h = (bot - top) * sc;
  const up = base.s.map((st) => st.map(([x, y]) => [x * sc, (y - bot) * sc - h * 0.55]));
  const lo = base.s.map((st) => st.map(([x, y]) => [x * sc + 0.02, (y - bot) * sc + h * 0.15]));
  base['§'] = [...up, ...lo];
}

const r = rng(+(seedArg || 7));
const glyphs = {};
const missing = [];
for (const ch of ALL_CHARS) {
  const b = base[ch];
  if (!b) { missing.push(ch); continue; }
  glyphs[ch] = [{ s: variant(b, r, 0.35) }, { s: variant(b, r, 1) }, { s: variant(b, r, 1) }];
}
writeFileSync(out, JSON.stringify({ version: 1, glyphs }));
console.log(`${Object.keys(glyphs).length}/${ALL_CHARS.length} Zeichen, Großbuchstabenhöhe ${capH} Einheiten, fehlt: ${missing.join(' ') || '–'}`);
