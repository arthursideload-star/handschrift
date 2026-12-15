// Formel- und Pfeilzeichen, die nicht im Zeichensatz zum Zeichnen stehen (→ × ≈ ≤ π Δ …).
// Wo es geht, werden sie aus den EIGENEN Glyphen zusammengesetzt: → aus dem eigenen „-“ und „>“,
// × aus dem eigenen „+“, ≈ aus „~“, ≤ aus „<“ und „-“ … So bleibt die Schrift persönlich.
// Für griechische Buchstaben und ein paar Sonderzeichen gibt es eine einfache Ersatzform, bis man sie
// unter „Meine Schrift → Formelzeichen“ selbst zeichnet (eine eigene Glyphe gewinnt immer).
//
// Glyphen-Einheiten wie im Editor: Grundlinie y = 0, Großbuchstabenhöhe y = -1, x-Höhe y = -0.5, y nach unten.

import { bbox } from './geom.js';

// gleichbedeutende Zeichen → eine Form
const ALIAS = {
  '∆': 'Δ', // INCREMENT
  'µ': 'μ', // MICRO SIGN
  'Ω': 'Ω', // OHM SIGN
  '∑': 'Σ',
  '⇋': '⇌', '⇆': '⇄', '⟶': '→', '➔': '→', '➜': '→', '⇾': '→', '⟹': '⇒', '⟵': '←', '⟷': '↔', '⟺': '⇔',
  '∙': '·', '⋅': '·', '✕': '×', '⨯': '×',
};
export const canonical = (ch) => ALIAS[ch] || ch;

const MID = -0.27; // Höhe von Minus, Pfeilschaft, Malpunkt (Mitte der x-Höhe)

// ---------------------------------------------------------------- Hilfen
const map = (strokes, f) =>
  strokes.map((s) => {
    const o = new Array(s.length);
    for (let i = 0; i < s.length; i += 3) {
      const [x, y] = f(s[i], s[i + 1]);
      o[i] = x;
      o[i + 1] = y;
      o[i + 2] = s[i + 2];
    }
    return o;
  });

/**
 * Striche in ein Zielrechteck einpassen.
 * mode 'x'     → nur die Breite anpassen, Strichhöhe bleibt (mittig auf die Rechteckmitte)
 * mode 'ratio' → Seitenverhältnis bleibt, mittig ins Rechteck
 * sonst        → auf das Rechteck strecken
 */
function fit(strokes, { x0, x1, y0, y1 }, mode) {
  const bb = bbox(strokes);
  if (!bb) return [];
  const sx = (x1 - x0) / Math.max(1e-6, bb.w);
  const mx = (bb.x0 + bb.x1) / 2, my = (bb.y0 + bb.y1) / 2;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (mode === 'x') return map(strokes, (x, y) => [x0 + (x - bb.x0) * sx, cy + (y - my)]);
  const sy = (y1 - y0) / Math.max(1e-6, bb.h);
  if (mode === 'ratio') {
    const s = Math.min(sx, sy);
    return map(strokes, (x, y) => [cx + (x - mx) * s, cy + (y - my) * s]);
  }
  return map(strokes, (x, y) => [x0 + (x - bb.x0) * sx, y0 + (y - bb.y0) * sy]);
}

/** Um die Rahmenmitte drehen (Grad; positiv = im Uhrzeigersinn, weil y nach unten zeigt). */
function rotate(strokes, deg) {
  const bb = bbox(strokes);
  if (!bb) return [];
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return map(strokes, (x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}

/** Polylinie mit Druck 0.5 (Ersatzformen). */
// Linienzug, entlang der Geraden verdichtet: gezeichnet wird mit Kurven durch die Mittelpunkte (geom.toQuads) –
// mit nur wenigen Punkten würden aus Ecken runde Bögen (Δ sähe aus wie 0, > wie eine Klammer)
const P = (...pts) => {
  const o = [];
  pts.forEach(([x, y], i) => {
    if (i) {
      const [px, py] = pts[i - 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 0.035));
      for (let k = 1; k < n; k++) o.push(px + ((x - px) * k) / n, py + ((y - py) * k) / n, 0.5);
    }
    o.push(x, y, 0.5);
  });
  return o;
};
const curve = (fx, fy, n = 18) => {
  const o = [];
  for (let i = 0; i <= n; i++) o.push(fx(i / n), fy(i / n), 0.5);
  return o;
};
/** Ellipsenbogen von a0 bis a1 (Grad; 0° = rechts, 90° = unten). */
const arc = (cx, cy, rx, ry, a0, a1, n = 18) =>
  curve(
    (t) => cx + rx * Math.cos(((a0 + (a1 - a0) * t) * Math.PI) / 180),
    (t) => cy + ry * Math.sin(((a0 + (a1 - a0) * t) * Math.PI) / 180),
    n,
  );

// ---------------------------------------------------------------- Ersatzformen (keine eigene Glyphe)
const FALLBACK = {
  // Bausteine, falls auch die nicht gezeichnet sind
  '-': () => [P([0.02, MID], [0.38, MID])],
  '>': () => [P([0, -0.5], [0.36, -0.25], [0, 0])],
  '<': () => [P([0.36, -0.5], [0, -0.25], [0.36, 0])],
  '+': () => [P([0.2, -0.47], [0.2, -0.07]), P([0, MID], [0.4, MID])],
  '=': () => [P([0.02, -0.36], [0.4, -0.36]), P([0.02, -0.18], [0.4, -0.18])],
  '~': () => [curve((t) => t * 0.45, (t) => MID - 0.06 * Math.sin(t * Math.PI * 2))],
  '/': () => [P([0.32, -0.95], [0.02, 0.05])],
  '.': () => [arc(0.04, -0.03, 0.025, 0.025, 0, 360, 8)],
  // Mathe
  '√': () => [P([0, -0.36], [0.08, -0.42], [0.2, 0.02], [0.38, -0.92], [0.78, -0.92])],
  '∞': () => [curve((t) => 0.36 + 0.34 * Math.sin(t * 2 * Math.PI), (t) => MID - 0.16 * Math.sin(t * 4 * Math.PI), 32)],
  '∫': () => [P([0.36, -1.0], [0.3, -1.08], [0.24, -1.0], [0.16, 0.18], [0.1, 0.26], [0.04, 0.2])],
  '∈': () => [arc(0.34, MID, 0.28, 0.25, -90, -270, 16), P([0.06, MID], [0.36, MID])],
  '∠': () => [P([0.42, -0.62], [0, 0], [0.5, 0])],
  '⊥': () => [P([0.25, -0.75], [0.25, 0]), P([0, 0], [0.5, 0])],
  '∥': () => [P([0.1, -0.8], [0.1, 0.05]), P([0.26, -0.8], [0.26, 0.05])],
  '°': () => [arc(0.1, -0.86, 0.08, 0.08, 0, 360, 12)],
  // griechische Buchstaben (vereinfacht)
  'π': () => [P([0.02, -0.46], [0.12, -0.5], [0.58, -0.5]), P([0.18, -0.5], [0.15, -0.2], [0.1, 0]), P([0.42, -0.5], [0.42, -0.1], [0.48, 0], [0.56, -0.04])],
  'Δ': () => [P([0.36, -1], [0, 0], [0.74, 0], [0.36, -1])],
  'Σ': () => [P([0.62, -0.92], [0.6, -1], [0.02, -1], [0.34, -0.5], [0.02, 0], [0.6, 0], [0.64, -0.08])],
  'Ω': () => [P([0.04, 0], [0.26, 0], [0.22, -0.12]).concat(arc(0.4, -0.52, 0.3, 0.42, 125, 415, 26).slice(3)), P([0.58, -0.12], [0.54, 0], [0.76, 0])],
  'α': () => [arc(0.24, -0.25, 0.2, 0.24, -20, 330, 22), P([0.44, -0.5], [0.4, -0.18], [0.46, -0.02], [0.56, 0])],
  'β': () => [P([0.1, 0.42], [0.1, -0.78], [0.14, -0.92], [0.28, -0.98], [0.4, -0.88], [0.38, -0.66], [0.2, -0.54], [0.42, -0.42], [0.48, -0.22], [0.36, -0.02], [0.2, 0], [0.1, -0.08])],
  'γ': () => [P([0, -0.5], [0.08, -0.48], [0.26, -0.05], [0.24, 0.3], [0.18, 0.4], [0.14, 0.3], [0.26, -0.05], [0.48, -0.5])],
  'δ': () => [P([0.42, -0.95], [0.18, -0.95], [0.16, -0.8], [0.4, -0.56]).concat(arc(0.27, -0.27, 0.22, 0.28, -60, 300, 22))],
  'ε': () => [arc(0.28, -0.37, 0.2, 0.13, -40, -270, 10).concat(arc(0.28, -0.12, 0.24, 0.12, -90, -310, 12).slice(3))],
  'η': () => [P([0.04, -0.5], [0.08, 0]), P([0.07, -0.3], [0.18, -0.48], [0.38, -0.48], [0.44, -0.3], [0.44, 0.42])],
  'θ': () => [arc(0.26, -0.5, 0.22, 0.5, 0, 360, 26), P([0.05, -0.5], [0.47, -0.5])],
  'λ': () => [P([0.04, -1], [0.14, -0.96], [0.48, 0]), P([0.26, -0.5], [0, 0])],
  'μ': () => [P([0.06, 0.42], [0.06, -0.5]), P([0.06, -0.14], [0.14, -0.02], [0.3, 0], [0.42, -0.14], [0.42, -0.5]), P([0.42, -0.14], [0.46, -0.02], [0.54, 0])],
  'ρ': () => [P([0.08, 0.42], [0.08, -0.25]).concat(arc(0.26, -0.25, 0.18, 0.25, 180, 540, 22))],
  'σ': () => [arc(0.24, -0.24, 0.22, 0.24, -90, 270, 22).concat(P([0.62, -0.5]))],
  'τ': () => [P([0, -0.46], [0.08, -0.5], [0.5, -0.5]), P([0.26, -0.5], [0.24, -0.08], [0.32, 0], [0.4, -0.04])],
  'φ': () => [arc(0.3, -0.25, 0.26, 0.25, 0, 360, 22), P([0.3, -0.75], [0.3, 0.42])],
  'ω': () => [P([0.06, -0.48], [0.02, -0.28], [0.06, -0.08], [0.16, 0], [0.26, -0.08], [0.3, -0.26], [0.34, -0.08], [0.44, 0], [0.54, -0.08], [0.58, -0.28], [0.54, -0.48])],
};

// ---------------------------------------------------------------- Akzente (Ersatzformen für é è ê ñ ç ï …)
// So gezeichnet, wie der Akzent über einem KLEINEN Buchstaben sitzt (x-Höhe y = -0.5); über Großbuchstaben schiebt ihn
// layout.js nach oben. Die Cedille hängt unter der Grundlinie. Eine eigene Glyphe des Akzents (Meine Schrift → Akzente) gewinnt immer.
const MARKS = {
  '´': () => [P([0.0, -0.6], [0.15, -0.84])],
  '`': () => [P([0.0, -0.84], [0.15, -0.6])],
  'ˆ': () => [P([0.0, -0.62], [0.14, -0.84], [0.28, -0.62])],
  '˜': () => [curve((t) => 0.36 * t, (t) => -0.72 - 0.07 * Math.sin(t * Math.PI * 2), 14)],
  '¨': () => [arc(0.04, -0.74, 0.03, 0.03, 0, 360, 8), arc(0.26, -0.74, 0.03, 0.03, 0, 360, 8)],
  '¸': () => [P([0.12, 0.0], [0.12, 0.1], [0.2, 0.15], [0.21, 0.24], [0.13, 0.3], [0.03, 0.27])],
};
/** Einfache Akzent-Form (Glyphen-Einheiten) oder null. */
export const markStrokes = (mark) => (MARKS[mark] ? MARKS[mark]() : null);

/** Zahlbereiche ℕ ℤ ℚ ℝ ℂ: eigener Großbuchstabe mit doppeltem Grundstrich. */
const DOUBLE = { 'ℕ': 'N', 'ℤ': 'Z', 'ℚ': 'Q', 'ℝ': 'R', 'ℂ': 'C' };

/** Zusammengesetzte Zeichen (aus eigenen Glyphen gebaut). */
const COMPOSED = '→←↔⇒⇐⇔⇌⇄↑↓↗↘×·÷≈≠≤≥±∓' + Object.keys(DOUBLE).join('');

/** Kann symbolStrokes dieses Zeichen liefern? */
export const hasSymbol = (ch) => COMPOSED.includes(canonical(ch)) || canonical(ch) in FALLBACK;

// ---------------------------------------------------------------- Zusammensetzen
/**
 * Striche für ein Zeichen, das nicht als eigene Glyphe vorliegt.
 * @param {string} ch
 * @param {(c:string)=>number[][]|null} get  eigene Glyphe (Glyphen-Einheiten, schon bereinigt) oder null
 * @returns {{ strokes:number[][], own:boolean } | null}  own = nur aus eigenen Glyphen zusammengesetzt
 */
export function symbolStrokes(ch, get) {
  const c0 = canonical(ch);
  if (c0 !== ch) {
    const d = get(ch);
    if (d && d.length) return { strokes: d, own: true };
  }
  ch = c0;
  const direct = get(ch);
  if (direct && direct.length) return { strokes: direct, own: true };

  let own = true;
  // Baustein: eigene Glyphe, sonst Ersatzform (dann ist das Zeichen nicht mehr ganz „eigen“)
  const g = (c) => {
    const s = get(c);
    if (s && s.length) return s;
    own = false;
    return FALLBACK[c] ? FALLBACK[c]() : [];
  };
  const shaft = (x0, x1, y = MID) => fit(g('-'), { x0, x1, y0: y, y1: y }, 'x');
  const headR = (xTip, y = MID, size = 0.3) => fit(g('>'), { x0: xTip - size * 0.8, x1: xTip, y0: y - size / 2, y1: y + size / 2 });
  const headL = (xTip, y = MID, size = 0.3) => fit(g('<'), { x0: xTip, x1: xTip + size * 0.8, y0: y - size / 2, y1: y + size / 2 });
  const dbl = (x0, x1) => fit(g('='), { x0, x1, y0: MID - 0.12, y1: MID + 0.1 });
  const dotAt = (cx, cy) => {
    const d = g('.');
    const bb = bbox(d);
    return bb ? map(d, (x, y) => [x - (bb.x0 + bb.x1) / 2 + cx, y - (bb.y0 + bb.y1) / 2 + cy]) : [];
  };

  let strokes = null;
  switch (ch) {
    case '→':
      strokes = [...shaft(0, 0.86), ...headR(0.9)];
      break;
    case '←':
      strokes = [...headL(0), ...shaft(0.04, 0.9)];
      break;
    case '↔':
      strokes = [...headL(0), ...shaft(0.04, 1.0), ...headR(1.04)];
      break;
    case '⇒':
      strokes = [...dbl(0, 0.84), ...headR(0.94, MID - 0.01, 0.42)];
      break;
    case '⇐':
      strokes = [...headL(0, MID - 0.01, 0.42), ...dbl(0.1, 0.94)];
      break;
    case '⇔':
      strokes = [...headL(0, MID - 0.01, 0.42), ...dbl(0.1, 1.04), ...headR(1.14, MID - 0.01, 0.42)];
      break;
    case '⇌': // Gleichgewichtspfeil (Chemie): wie meist von Hand – Pfeil nach rechts über Pfeil nach links
    case '⇄':
      strokes = [...shaft(0, 0.86, MID - 0.12), ...headR(0.9, MID - 0.12, 0.22), ...headL(0, MID + 0.12, 0.22), ...shaft(0.04, 0.9, MID + 0.12)];
      break;
    case '↑':
    case '↓':
    case '↗':
    case '↘': {
      const r = symbolStrokes('→', get);
      if (!r) return null;
      own = r.own;
      const rot = rotate(r.strokes, { '↑': -90, '↓': 90, '↗': -45, '↘': 45 }[ch]);
      strokes = ch === '↑' || ch === '↓' ? fit(rot, { x0: 0, x1: 0.32, y0: -0.95, y1: 0.02 }, 'ratio') : fit(rot, { x0: 0, x1: 0.62, y0: -0.75, y1: 0 }, 'ratio');
      break;
    }
    case '×':
      strokes = fit(rotate(g('+'), 45), { x0: 0.02, x1: 0.36, y0: MID - 0.17, y1: MID + 0.17 }, 'ratio');
      break;
    case '·':
      strokes = dotAt(0.08, MID);
      break;
    case '÷':
      strokes = [...shaft(0.02, 0.4), ...dotAt(0.21, MID - 0.18), ...dotAt(0.21, MID + 0.18)];
      break;
    case '≈': {
      const t = g('~');
      strokes = [...fit(t, { x0: 0.02, x1: 0.46, y0: MID - 0.17, y1: MID - 0.05 }), ...fit(t, { x0: 0.02, x1: 0.46, y0: MID + 0.03, y1: MID + 0.15 })];
      break;
    }
    case '≠':
      strokes = [...fit(g('='), { x0: 0.02, x1: 0.42, y0: MID - 0.1, y1: MID + 0.1 }), ...fit(g('/'), { x0: 0.12, x1: 0.32, y0: MID - 0.3, y1: MID + 0.3 })];
      break;
    case '≤':
    case '≥':
      strokes = [...fit(g(ch === '≤' ? '<' : '>'), { x0: 0.04, x1: 0.38, y0: -0.62, y1: -0.2 }), ...shaft(0.04, 0.38, -0.06)];
      break;
    case '±':
      strokes = [...fit(g('+'), { x0: 0.04, x1: 0.4, y0: -0.66, y1: -0.22 }, 'ratio'), ...shaft(0.04, 0.4, -0.06)];
      break;
    case '∓':
      strokes = [...shaft(0.04, 0.4, -0.58), ...fit(g('+'), { x0: 0.04, x1: 0.4, y0: -0.42, y1: 0.02 }, 'ratio')];
      break;
    case 'ℕ':
    case 'ℤ':
    case 'ℚ':
    case 'ℝ':
    case 'ℂ': {
      const base = get(DOUBLE[ch]);
      if (!base || !base.length) return null;
      // längsten, eher senkrechten Strich (bei Z/C den längsten überhaupt) leicht versetzt doppeln
      const len = (st) => {
        let l = 0;
        for (let i = 3; i < st.length; i += 3) l += Math.hypot(st[i] - st[i - 3], st[i + 1] - st[i - 2]);
        return l;
      };
      const vert = (st) => Math.abs(st[st.length - 2] - st[1]) > Math.abs(st[st.length - 3] - st[0]);
      const pool = base.filter(vert).length && 'NR'.includes(DOUBLE[ch]) ? base.filter(vert) : base;
      const main = pool.reduce((a, st) => (len(st) > len(a) ? st : a));
      strokes = [...base, ...map([main], (x, y) => [x + 0.09, y])];
      break;
    }
    default:
      if (!FALLBACK[ch]) return null;
      own = false;
      strokes = FALLBACK[ch]();
  }
  strokes = (strokes || []).filter((s) => s && s.length >= 3);
  return strokes.length ? { strokes, own } : null;
}
