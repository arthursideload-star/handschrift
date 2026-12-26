// „Nie Löcher“: Was ein Text an Zeichen mitbringt, die niemand einzeln zeichnet, wird aus den EIGENEN Zeichen gebaut
// (é aus e und einem Strich, ñ aus n und der eigenen Tilde, ä aus a und zwei Punkten) oder vorher aufgeräumt
// (Emojis und unsichtbare Zeichen). js/layout.js nutzt composeStrokes, js/main.js und js/worksheet-ui.js nutzen tidy.
//
// Glyphen-Einheiten wie im Editor: Grundlinie y = 0, Großbuchstabenhöhe y = -1, y nach unten.

import { bbox } from './geom.js';
import { hasSymbol } from './symbols.js';
import { SUP, SUB, SUP_MAP, SUB_MAP } from './board-doc.js';

// ---------------------------------------------------------------- Hoch- und Tiefzahlen
/** ² → { ch: '2', style: SUP }, ₂ → { ch: '2', style: SUB }, sonst null. */
export function scriptOf(ch) {
  if (SUP_MAP[ch]) return { ch: SUP_MAP[ch], style: SUP };
  if (SUB_MAP[ch]) return { ch: SUB_MAP[ch], style: SUB };
  if (ch === 'ª') return { ch: 'a', style: SUP };
  if (ch === 'º') return { ch: 'o', style: SUP };
  return null;
}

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
/** Striche mittig auf (cx, cy) setzen und auf Breite/Höhe bringen (0 = Seite nicht anpassen). */
function put(strokes, cx, cy, w, h, flipX = false, flipY = false) {
  const bb = bbox(strokes);
  if (!bb) return [];
  const sx = w ? w / Math.max(0.03, bb.w) : 1, sy = h ? h / Math.max(0.03, bb.h) : 1;
  const mx = (bb.x0 + bb.x1) / 2, my = (bb.y0 + bb.y1) / 2;
  return map(strokes, (x, y) => [cx + (x - mx) * sx * (flipX ? -1 : 1), cy + (y - my) * sy * (flipY ? -1 : 1)]);
}
/** Gerader Strich, dicht genug für die Kurven in geom.toQuads. */
function lineTo(...pts) {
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
}
const DOT = [lineTo([0, 0], [0.03, 0.02])];

// ---------------------------------------------------------------- Akzente
// Zeichen → [Höhe, bauen(eigenes Zeichen holen, Mitte x, Mitte y)]
const ABOVE = {
  '\u0300': [0.17, (get, x, y) => put(get('/') || [lineTo([0.1, 0], [0, 0.15])], x, y, 0.12, 0.17, true)], // è
  '\u0301': [0.17, (get, x, y) => put(get('/') || [lineTo([0.1, 0], [0, 0.15])], x, y, 0.12, 0.17)], // é
  '\u0302': [0.13, (get, x, y) => put(get('^') || [lineTo([0, 0.12], [0.12, 0], [0.24, 0.12])], x, y, 0.24, 0.13)], // ê
  '\u030c': [0.13, (get, x, y) => put(get('^') || [lineTo([0, 0.12], [0.12, 0], [0.24, 0.12])], x, y, 0.24, 0.13, false, true)], // č
  '\u0303': [0.09, (get, x, y) => put(get('~') || [lineTo([0, 0.06], [0.08, 0], [0.18, 0.07], [0.27, 0.01])], x, y, 0.28, 0.09)], // ñ
  '\u0304': [0.04, (get, x, y) => put(get('-') || [lineTo([0, 0], [0.26, 0])], x, y, 0.26, 0)], // ā
  '\u0306': [0.1, (get, x, y) => put([lineTo([0, 0], [0.05, 0.08], [0.13, 0.1], [0.21, 0.08], [0.26, 0])], x, y, 0.24, 0.1)], // ă
  '\u0307': [0.05, (get, x, y) => put(get('.') || DOT, x, y, 0, 0)], // ż
  '\u0308': [0.06, (get, x, y) => [...put(get('.') || DOT, x - 0.1, y, 0, 0), ...put(get('.') || DOT, x + 0.1, y, 0, 0)]], // ë
  '\u030a': [0.15, (get, x, y) => put(get('°') || [lineTo([0.08, 0], [0.02, 0.03], [0, 0.08], [0.03, 0.14], [0.08, 0.15], [0.14, 0.13], [0.15, 0.07], [0.12, 0.01], [0.07, 0])], x, y, 0.15, 0.15)], // å
  '\u030b': [0.16, (get, x, y) => [-0.07, 0.07].flatMap((d) => put(get('/') || [lineTo([0.1, 0], [0, 0.15])], x + d, y, 0.1, 0.16))], // ő
};
const BELOW = {
  '\u0327': (x) => [lineTo([x, 0], [x - 0.02, 0.08], [x + 0.07, 0.13], [x + 0.03, 0.22], [x - 0.08, 0.22])], // ç
  '\u0328': (x, bb) => [lineTo([bb.x1 - 0.06, 0], [bb.x1 - 0.13, 0.1], [bb.x1 - 0.09, 0.19], [bb.x1, 0.18])], // ą
  '\u0323': (x) => put(DOT, x, 0.16, 0, 0), // ạ
  '\u0326': (x) => [lineTo([x + 0.02, 0.1], [x - 0.04, 0.24])], // ș
};

/** i und j verlieren ihren Punkt, wenn ein Akzent darüber kommt. */
function undot(strokes) {
  if (strokes.length < 2) return strokes;
  const boxes = strokes.map((s) => bbox([s]));
  const main = boxes.reduce((a, b) => (b.h > a.h ? b : a));
  return strokes.filter((_, i) => boxes[i] === main || boxes[i].y1 > main.y0 + main.h * 0.12 || boxes[i].h > main.h * 0.4);
}

function accented(ch, get) {
  const [base, ...marks] = [...ch.normalize('NFD')];
  if (!marks.length || !/^\p{L}$/u.test(base)) return null;
  let strokes = get(base);
  if (!strokes) return null;
  if ('ij'.includes(base) && marks.some((m) => ABOVE[m])) strokes = undot(strokes);
  const bb = bbox(strokes);
  if (!bb) return null;
  const cx = (bb.x0 + bb.x1) / 2;
  let top = bb.y0;
  const out = [...strokes];
  for (const m of marks) {
    if (m === '\u0308' && get('¨')) {
      // die eigenen Umlaut-Punkte: so hoch, wie sie gezeichnet wurden, über hohen Buchstaben entsprechend höher
      const d = get('¨'), db = bbox(d);
      const dy = Math.min(0, top - 0.06 - db.y1);
      out.push(...map(d, (x, y) => [x + cx - (db.x0 + db.x1) / 2, y + dy]));
      top = db.y0 + dy;
    } else if (ABOVE[m]) {
      const [h, make] = ABOVE[m];
      out.push(...make(get, cx + 0.02, top - 0.09 - h / 2));
      top -= 0.09 + h;
    } else if (BELOW[m]) out.push(...BELOW[m](cx, bb));
    // unbekanntes Zeichen darüber/darunter: dann eben nur der Grundbuchstabe
  }
  return out;
}

// ---------------------------------------------------------------- Zeichen mit Querstrich und Verwandte
const over = (get, base, c, w, h, y) => {
  const b = get(base);
  if (!b) return null;
  const bb = bbox(b);
  return [...b, ...put(get(c) || [c === '/' ? lineTo([0.2, 0], [0, 0.4]) : c === '|' ? lineTo([0, 0], [0, 1]) : lineTo([0, 0], [0.3, 0])], (bb.x0 + bb.x1) / 2, y ?? (bb.y0 + bb.y1) / 2, w, h)];
};
const turned = (get, c) => {
  const s = get(c);
  const bb = s && bbox(s);
  return bb ? map(s, (x, y) => [bb.x0 + bb.x1 - x, bb.y0 + bb.y1 - y]) : null;
};
const OTHER = {
  ø: (get) => over(get, 'o', '/', 0.42, 0.62),
  Ø: (get) => over(get, 'O', '/', 0.6, 1.15),
  ł: (get) => over(get, 'l', '/', 0.26, 0.2),
  Ł: (get) => over(get, 'L', '/', 0.3, 0.24),
  đ: (get) => over(get, 'd', '-', 0.3, 0, -0.78),
  Đ: (get) => over(get, 'D', '-', 0.34, 0),
  ð: (get) => over(get, 'd', '-', 0.3, 0, -0.78),
  Ð: (get) => over(get, 'D', '-', 0.34, 0),
  ı: (get) => get('i') && undot(get('i')),
  $: (get) => over(get, 'S', '|', 0, 1.25),
  '£': (get) => over(get, 'L', '-', 0.34, 0),
  '¥': (get) => over(get, 'Y', '=', 0.36, 0.14, -0.28),
  '¢': (get) => over(get, 'c', '|', 0, 0.75),
  '\\': (get) => {
    const s = get('/');
    const bb = s && bbox(s);
    return bb ? map(s, (x, y) => [bb.x0 + bb.x1 - x, y]) : null;
  },
  '¿': (get) => turned(get, '?'),
  '¡': (get) => turned(get, '!'),
};

/**
 * Striche für ein Zeichen, das sich aus anderen Zeichen derselben Schrift bauen lässt.
 * @param {string} ch
 * @param {(c:string)=>number[][]|null} get  Zeichen der Schrift (Glyphen-Einheiten) oder null
 * @returns {number[][]|null}
 */
export function composeStrokes(ch, get) {
  const cached = new Map(); // ein Zeichen, eine Variante: beide Punkte sehen aus wie aus einem Zug
  const g = (c) => {
    if (!cached.has(c)) {
      const s = get(c);
      cached.set(c, s && s.length ? s : null);
    }
    return cached.get(c);
  };
  return Object.hasOwn(OTHER, ch) ? OTHER[ch](g) : accented(ch, g);
}

// ---------------------------------------------------------------- Emojis und unsichtbare Zeichen
// Emojis, für die es ein Zeichen gibt, das man von Hand schreibt
const WRITTEN = {
  '➡': '→', '⬅': '←', '⬆': '↑', '⬇': '↓', '✖': '×', '❌': '×', '✗': '×', '✘': '×', '❎': '×', '✔': '✓', '✅': '✓', '☑': '✓', '➕': '+', '➖': '-', '➗': ':',
  '❗': '!', '❕': '!', '❓': '?', '❔': '?', '‼': '!!', '⁉': '!?', '©': '(c)', '®': '(R)', '™': '(TM)',
};
const HIDDEN = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffc\u{e0000}-\u{e01ef}]/gu;
const PART = String.raw`\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?`;
const EMOJI = new RegExp(String.raw`(\p{Regional_Indicator}{2}|[0-9#*]\ufe0f?\u20e3|${PART}(?:\u200d${PART})*[\u{e0020}-\u{e007f}]*|[✗✘]|\p{Emoji_Modifier}|\p{Regional_Indicator})( ?)`, 'gu');

/**
 * Emojis und unsichtbare Zeichen aus einem Text nehmen, den Rest vereinheitlichen (NFC).
 * @returns {{ text: string, omitted: string[], hidden: number }}  omitted = weggelassene Emojis (jedes einmal), hidden = Anzahl unsichtbarer Zeichen
 */
export function tidy(raw) {
  const src = String(raw ?? '').normalize('NFC');
  const omitted = new Set();
  let text = src.replace(EMOJI, (m, e, sp, at) => {
    if (/^[0-9#*]/.test(e)) return e[0] + sp; // 1️⃣ → 1
    const c = [...e][0];
    if ([...e.replace(/\ufe0f/g, '')].length === 1) {
      if (WRITTEN[c]) return WRITTEN[c] + sp;
      if (hasSymbol(c)) return c + sp;
    }
    omitted.add(e);
    return at === 0 || /\s/.test(src[at - 1]) ? '' : sp; // kein doppeltes Leerzeichen, wo das Emoji stand
  });
  let hidden = 0;
  text = text.replace(HIDDEN, (c) => {
    if (!/[\ufe00-\ufe0f]/.test(c)) hidden++;
    return '';
  });
  return { text, omitted: [...omitted], hidden };
}
