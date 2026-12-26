// Text → positioned handwriting strokes (page coordinates in mm).
//
// Glyph coordinates (as drawn in the editor): baseline y = 0, cap line y = -1,
// x-height y = -0.5, descender y = +0.5; y grows downwards.

import { mulberry32 } from './util.js';
import { bbox, wobble, cleanStroke } from './geom.js';

// Glyphs drawn on iPad may contain late duplicate Pencil points – clean once per stroke.
const cleaned = new WeakMap();
const clean = (strokes) => {
  let c = cleaned.get(strokes);
  if (!c) cleaned.set(strokes, (c = strokes.map(cleanStroke)));
  return c;
};
import { COMPOSE, PAIRS } from './charset.js';
import { symbolStrokes } from './symbols.js';
import { composeStrokes, scriptOf } from './ersatz.js';
import { atomAt } from './mathtext.js';

// Inline-Stile je UTF-16-Einheit von `text` (o.styles), Bits wie in js/board-doc.js
const SUP = 1, SUB = 2, UNDER = 4, STRIKE = 8;
const SCRIPT = 0.62; // Größe hoch-/tiefgestellter Zeichen
const SUP_RAISE = 0.46, SUB_DROP = 0.2; // in Großbuchstabenhöhen

const DEG = Math.PI / 180;

/** Striche aus der Beispielschrift (o.fallback) tragen `ghost`; das bleibt beim Verschieben und Strecken erhalten. */
const keep = (out, s) => {
  if (s.ghost) out.ghost = true;
  return out;
};

// ---- letter heights
// Capitals, digits and ascender letters must stand clearly taller than "a, c, e, …".
// Glyphs that were drawn too small (e.g. capitals as small as lower-case letters)
// are enlarged at layout time, measured against the user's own x-height.
const SMALL = 'acemnorsuvwxz';
const TALL = new Set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789bdhkl']);
const MIN_TALL = 1.45; // tall glyph must be at least this × x-height …
const TARGET_TALL = 1.75; // … otherwise it is enlarged to this × x-height
const heightAbove = (strokes) => {
  const bb = bbox(strokes);
  return bb ? -bb.y0 : 0;
};

/** Median height of the small letters of a glyph set (glyph units), 0.5 if unknown. */
export function xHeightOf(glyphs) {
  const hs = [];
  for (const ch of SMALL) for (const v of glyphs[ch] || []) {
    const h = heightAbove(clean(v.s));
    if (h > 0.05) hs.push(h);
  }
  if (!hs.length) return 0.5;
  hs.sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)];
}

/** Scale factor that makes a too-small tall glyph tall enough (1 = keep). */
export function tallFix(ch, strokes, xh) {
  if (![...ch].some((c) => TALL.has(c))) return 1;
  const h = heightAbove(strokes);
  if (h <= 0.05 || h >= xh * MIN_TALL) return 1;
  return Math.min(2.2, (xh * TARGET_TALL) / h);
}

const LETTER = /^[A-Za-zÀ-ÖØ-öø-ž]+$/; // einzelne Buchstaben und gezeichnete Paare („ch“)

// ---- Schreibschrift: where a letter is left (exit) and entered (entry)
const strokeLen = (s) => {
  let l = 0;
  for (let i = 3; i < s.length; i += 3) l += Math.hypot(s[i] - s[i - 3], s[i + 1] - s[i - 2]);
  return l;
};
function direction(s, fromEnd) {
  const n = s.length / 3;
  const k = Math.min(n - 1, 3);
  if (k < 1) return [1, 0];
  const a = fromEnd ? n - 1 - k : 0, b = fromEnd ? n - 1 : k;
  const dx = s[b * 3] - s[a * 3], dy = s[b * 3 + 1] - s[a * 3 + 1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}
/**
 * Exit = end of the main (longest) stroke if it ends on the right, else the stroke
 * ending furthest right; entry = start of the first stroke if it starts on the left.
 * Dots, accents and t-bars are drawn later and are short, so they are skipped.
 * Only joins in the lower zone (baseline … a bit above the x-height) count.
 */
function joints(strokes, x0, x1, cap) {
  if (!strokes.length) return {};
  const lens = strokes.map(strokeLen);
  const max = Math.max(...lens);
  const cands = strokes.map((s, i) => i).filter((i) => lens[i] >= max * 0.3 && strokes[i].length >= 6);
  if (!cands.length) return {};
  const w = x1 - x0 || 1;
  const endX = (i) => strokes[i][strokes[i].length - 3];
  const main = lens.indexOf(max);
  let ex = endX(main) >= x0 + 0.55 * w ? main : cands.reduce((a, b) => (endX(b) > endX(a) ? b : a));
  let en = cands.includes(0) && strokes[0][0] <= x0 + 0.45 * w ? 0 : cands.reduce((a, b) => (strokes[b][0] < strokes[a][0] ? b : a));
  const inZone = (y) => y <= 0.2 * cap && y >= -0.85 * cap;
  const out = {};
  const se = strokes[ex], n = se.length;
  if (inZone(se[n - 2]) && se[n - 3] >= x0 + 0.5 * w) out.exit = { x: se[n - 3], y: se[n - 2], p: se[n - 1], dir: direction(se, true) };
  const sn = strokes[en];
  if (inZone(sn[1]) && sn[0] <= x0 + 0.5 * w) out.entry = { x: sn[0], y: sn[1], p: sn[2], dir: direction(sn, false) };
  return out;
}

/** Smooth hand-drawn join from the exit of one letter to the entry of the next. */
function joinStroke(a, b) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  // never shoot backwards: blend odd directions towards "to the right"
  const fix = (d) => {
    let [x, y] = d;
    if (x < 0.3) x = 0.3 + Math.max(0, x) * 0.5;
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const da = fix(a.dir), db = fix(b.dir);
  const L = Math.max(dist * 0.42, 0.01);
  const p1 = [a.x + da[0] * L, a.y + da[1] * L], p2 = [b.x - db[0] * L, b.y - db[1] * L];
  const n = Math.max(4, Math.round(dist * 2.5));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(
      u * u * u * a.x + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * b.x,
      u * u * u * a.y + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * b.y,
      a.p + (b.p - a.p) * t,
    );
  }
  return out;
}

const scaleStrokes = (strokes, f) => (f === 1 ? strokes : strokes.map((st) => st.map((v, i) => (i % 3 === 2 ? v : v * f))));

/**
 * @param {string} text  normalised text
 * @param {object} font  { glyphs: { [char]: [{ s: number[][] }] } }
 * @param {object} o     { page:{w,h}, geo:{spacing,left,right,bottom,firstBaseline},
 *                         capHeight, messiness(0..1), slant(deg), letterSpacing, wordSpacing, seed,
 *                         align?: 'left'|'center'|'right' (within geo.left..geo.right),
 *                         cursive?: true → Schreibschrift: font.cursive.glyphs, letters joined,
 *                         styles?: Uint8Array je UTF-16-Einheit von text (SUP/SUB/UNDER/STRIKE, s. board-doc.js),
 *                         symbols?: true → fehlende Formelzeichen (→ × ≈ π …) aus eigenen Glyphen/Ersatzformen,
 *                         fallback?: Glyphen der Beispielschrift für fehlende Zeichen (nur wenn ausdrücklich gewünscht):
 *                                    ihre Striche tragen `ghost: true`, das Zeichen steht weiter in `missing`,
 *                         atoms?: Brüche, Wurzeln … zu den Platzhaltern im Text (s. mathtext.js),
 *                         display?: true → Brüche groß setzen (Formel in eigener Zeile) }
 * @returns {{ pages: { strokes: number[][] }[], missing: Set<string>, sampled: Set<string>, lines: number,
 *             rows: { y, x0, x1, page, strokes, up?, down? }[], substituted: Set<string>, placed: number }}
 *          rows[].up/down = zusätzliche Schreiblinien, die eine hohe Formel über/unter ihrer Zeile braucht
 *          missing = Zeichen, die in der Schrift fehlen; sampled = davon mit der Beispielschrift gesetzt
 *          substituted = Zeichen in Ersatzform (nicht ganz aus eigenen Glyphen), placed = gesetzte Zeichen
 */
export function layoutText(text, font, o) {
  const rng = mulberry32(o.seed || 1);
  const m = o.messiness;
  const cap = o.capHeight;
  const missing = new Set();
  const substituted = new Set();
  const sampled = new Set();
  const sample = o.fallback || null;
  let placed = 0;
  const styles = o.styles && o.styles.length >= text.length ? o.styles : null;
  const lastVariant = new Map(); // Zeichen → je Variante, wann sie zuletzt dran war
  let tick = 0;
  const slantTan = Math.tan((o.slant || 0) * DEG);
  // Schreibschrift uses its own glyph set; digits, punctuation and letters not drawn
  // yet come from the Druckschrift (missing letters are still reported).
  const cursive = !!o.cursive;
  const glyphs = cursive ? (font.cursive && font.cursive.glyphs) || {} : font.glyphs;
  const xh = xHeightOf(Object.keys(glyphs).some((c) => SMALL.includes(c)) ? glyphs : font.glyphs);
  // Beispielschrift auf die Größe der eigenen Kleinbuchstaben bringen
  const sampleScale = sample ? Math.min(1.3, Math.max(0.75, xh / xHeightOf(sample))) : 1;
  // how strongly line starts and word heights vary: 1 at the default messiness (35 %)
  const vary = Math.min(1.8, m / 0.35) * (o.indentJitter ?? 1);

  const pages = [{ strokes: [] }];
  let page = pages[0];
  let lineIdx = 0;
  let lineCount = 0;
  const rows = [];
  // Optional: feste Schreibzeilen (z. B. Linien auf einem Arbeitsblatt), jede mit eigener Grundlinie und
  // eigenem linken/rechten Rand. Danach geht es mit `spacing` unter der letzten Zeile weiter.
  const slots = o.geo.slots && o.geo.slots.length ? o.geo.slots : null;
  // calm < 1: weniger Schräglauf und springende Wörter (auf vorgedruckten Linien schreibt man gerader)
  const calm = o.calm ?? 1;

  const baselineY = () => {
    if (!slots) return o.geo.firstBaseline + lineIdx * o.geo.spacing;
    if (lineIdx < slots.length) return slots[lineIdx].y;
    return slots[slots.length - 1].y + (lineIdx - slots.length + 1) * o.geo.spacing;
  };
  const slotOf = () => (slots ? slots[Math.min(lineIdx, slots.length - 1)] : null);
  const leftEdge = () => (slots ? slotOf().left : o.geo.left);
  const rightEdge = () => (slots ? slotOf().right : o.geo.right);
  let below = 0; // Linien, die eine hohe Formel in der letzten Zeile nach unten mitbenutzt
  const newLine = () => {
    lineIdx += 1 + below;
    below = 0;
    if (baselineY() > o.geo.bottom) {
      page = { strokes: [] };
      pages.push(page);
      lineIdx = 0;
    }
  };

  // ---- build one glyph instance (strokes in mm, relative to baseline origin)
  function variantsFor(ch) {
    const v = glyphs[ch];
    if (v && v.length) return v;
    if (!cursive) return null;
    if (COMPOSE[ch] && glyphs[COMPOSE[ch][0]]) return null; // ä from the cursive a + dots
    const p = font.glyphs[ch];
    if (!p || !p.length) return null;
    if (LETTER.test(ch)) missing.add(ch); // only drawn in Druckschrift so far
    return p;
  }

  // Abwechslung: nie dieselbe Variante zweimal hintereinander, und was lange nicht dran war, kommt eher dran.
  // Bei drei Varianten sieht ein Wort wie „Kaffeetassen“ so nicht nach Schriftart aus.
  function pickVariant(ch, list) {
    if (list.length === 1) return list[0];
    let last = lastVariant.get(ch);
    if (!last || last.length !== list.length) lastVariant.set(ch, (last = new Array(list.length).fill(-3)));
    tick++;
    const newest = Math.max(...last);
    let i = -1, best = -Infinity;
    for (let k = 0; k < list.length; k++) {
      if (last[k] === newest && newest > 0) continue;
      const age = Math.min(6, last[k] < 0 ? 4 : tick - last[k]);
      const score = age * 0.35 + rng() * 2.2;
      if (score > best) (best = score), (i = k);
    }
    last[i] = tick;
    return list[i];
  }

  function rawStrokesFor(ch) {
    const list = variantsFor(ch);
    if (list) {
      const st = clean(pickVariant(ch, list).s);
      return scaleStrokes(st, tallFix(ch, st, xh));
    }
    const comp = COMPOSE[ch];
    if (comp) {
      const base = variantsFor(comp[0]);
      const dots = variantsFor(comp[1]);
      if (base && dots) {
        let b = clean(pickVariant(comp[0], base).s);
        b = scaleStrokes(b, tallFix(comp[0], b, xh));
        const d = clean(pickVariant(comp[1], dots).s);
        const bb = bbox(b), db = bbox(d);
        const dx = (bb.x0 + bb.x1) / 2 - (db.x0 + db.x1) / 2;
        // dots are drawn above a small letter; over a capital they go up by the height difference
        const dy = comp[2] ? Math.min(0, bb.y0 + xh) : 0;
        const moved = d.map((s) => s.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)));
        return [...b, ...moved];
      }
    }
    const own = (c) => {
      const l = glyphs[c] && glyphs[c].length ? glyphs[c] : font.glyphs[c];
      return l && l.length ? clean(pickVariant(c, l).s) : null;
    };
    // é, ñ, ç, ø, $ … aus dem eigenen Buchstaben und einem eigenen Strich
    const built = composeStrokes(ch, (c) => {
      const st = own(c);
      return st && scaleStrokes(st, tallFix(c, st, xh));
    });
    if (built) return built;
    // fehlt in der eigenen Schrift: Beispielschrift, gekennzeichnet
    const borrowed = sample && fromSample(ch);
    if (borrowed && sample[ch]) return borrowed;
    if (o.symbols) {
      // Formelzeichen aus den eigenen Glyphen zusammensetzen (→ aus „-“ und „>“ …), sonst Ersatzform
      const r = symbolStrokes(ch, own);
      if (r) {
        if (!r.own) substituted.add(ch);
        return r.strokes;
      }
    }
    return borrowed || null;
  }

  /** Striche der Beispielschrift, mit `ghost` gekennzeichnet; é, Ä … auch dort aus Buchstabe und Akzent. */
  function fromSample(ch) {
    const get = (c) => (sample[c] && sample[c].length ? clean(sample[c][Math.floor(rng() * sample[c].length)].s) : null);
    const st = get(ch) || composeStrokes(ch, get);
    if (!st) return null;
    missing.add(ch);
    sampled.add(ch);
    const out = st.map((s) => s.map((v, i) => (i % 3 === 2 ? v : v * sampleScale)));
    out.ghost = true;
    return out;
  }

  /** st = Inline-Stil: SUP/SUB → kleiner und höher/tiefer gesetzt */
  function makeGlyph(ch, style = 0, size = 1) {
    const raw = rawStrokesFor(ch);
    if (!raw) {
      missing.add(ch);
      return null;
    }
    placed += [...ch].length;
    const sc = (style & (SUP | SUB) ? SCRIPT : 1) * size;
    const lift = (style & SUP ? -SUP_RAISE * cap : style & SUB ? SUB_DROP * cap : 0) * size;
    const s = cap * sc * (1 + (rng() - 0.5) * 2 * 0.06 * m);
    const rot = (rng() - 0.5) * 2 * 2.5 * DEG * m;
    const dy = (rng() - 0.5) * 2 * 0.035 * m; // in cap units
    const wob = wobble(rng, 0.018 * m);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    // Je weniger Varianten gezeichnet sind, desto mehr unterscheiden sich die Kopien voneinander: Breite, Höhe,
    // Neigung und ein leichter Bogen ändern sich so, wie sie es beim Schreiben von selbst tun.
    const few = m * Math.min(1.6, 4 / ((variantsFor(ch) || []).length + 1));
    const wx = 1 + (rng() - 0.5) * 0.2 * few, hy = 1 + (rng() - 0.5) * 0.13 * few;
    const lean = (rng() - 0.5) * 0.16 * few, bow = (rng() - 0.5) * 0.12 * few;
    const strokes = raw.map((st) => {
      const out = new Array(st.length);
      for (let i = 0; i < st.length; i += 3) {
        let x = st[i], y = st[i + 1];
        const w = wob(x, y);
        x = x * wx + w[0] - y * lean + bow * y * (y + 1);
        y = y * hy + w[1] + dy;
        x -= y * slantTan; // slant (y is negative above the baseline)
        const rx = x * cr - y * sr, ry = x * sr + y * cr;
        out[i] = rx * s;
        out[i + 1] = lift ? ry * s + lift : ry * s;
        out[i + 2] = st[i + 2];
      }
      if (raw.ghost) out.ghost = true;
      return out;
    });
    const bb = bbox(strokes);
    const g = { strokes, x0: bb.x0, x1: bb.x1, y0: bb.y0, y1: bb.y1 };
    if (cursive && LETTER.test(ch) && !lift) Object.assign(g, joints(strokes, bb.x0, bb.x1, cap));
    return g;
  }

  // ---- words → glyph runs
  const letterGap = () => cap * (0.11 * (o.letterSpacing ?? 1) + (rng() - 0.5) * 0.06 * m);
  const spaceWidth = () => cap * 0.5 * (o.wordSpacing ?? 1) * (1 + (rng() - 0.5) * 0.35 * m);
  // Every line starts a little left or right of the margin – a ruler along the
  // line starts would give away that it's generated.
  const lineStart = () => leftEdge() + (rng() - 0.4) * cap * 0.55 * vary * (slots ? 0.5 : 1);
  // Words sit slightly higher or lower; now and then one jumps a bit more.
  const wordShift = () => {
    let d = (rng() - 0.5) * 2 * 0.045 * cap;
    if (rng() < 0.22) d += (rng() < 0.5 ? -1 : 1) * (0.05 + 0.05 * rng()) * cap * calm;
    return d * vary;
  };

  // Schreibschrift: letters sit closer, the join bridges the small gap
  const joinGap = () => cap * (0.07 * (o.letterSpacing ?? 1) + (rng() - 0.5) * 0.04 * m);

  // Unter-/Durchstreichen: zusammenhängende Läufe (über Leerzeichen hinweg, wenn die mit gestylt sind)
  let uRun = 0, uOpen = false, kRun = 0, kOpen = false;
  const track = (st) => {
    let u = 0, k = 0;
    if (st & UNDER) {
      if (!uOpen) (uRun++, (uOpen = true));
      u = uRun;
    } else uOpen = false;
    if (st & STRIKE) {
      if (!kOpen) (kRun++, (kOpen = true));
      k = kRun;
    } else kOpen = false;
    return u || k ? [u, k] : null;
  };

  // Gezeichnete Paare („ch“, „ei“, „tt“ in einem Zug) – nicht jedes Mal, sonst wiederholen sie sich selbst
  const pairs = PAIRS.filter((p) => glyphs[p] && glyphs[p].length);
  const pairAt = (chars, i, st, k) => {
    for (const p of pairs) {
      if (chars[i] !== p[0] || chars.slice(i, i + p.length).join('') !== p) continue;
      if (st && [...p].some((_, j) => st[k + j] !== st[k])) continue;
      if (rng() < 0.55 + 0.1 * Math.min(4, glyphs[p].length)) return p;
    }
    return null;
  };

  /**
   * offset = Position des Worts in ctx.text (für ctx.styles)
   * ctx = Umgebung: ganzer Text oder Inhalt eines Bruchs/einer Wurzel { styles, atoms, size, parens }
   */
  function buildWord(word, offset = 0, ctx = main) {
    const { styles, atoms, size } = ctx;
    const items = [];
    let x = 0;
    let prev = null; // previous item, if the next letter may join it
    let k = offset;
    const chars = [...word];
    for (let ci = 0; ci < chars.length; ci++) {
      let ch = chars[ci];
      const at = k;
      let style = styles ? styles[k] : 0;
      const pair = pairs.length ? pairAt(chars, ci, styles, k) : null;
      if (pair) {
        ch = pair;
        ci += pair.length - 1;
      }
      k += ch.length;
      const deco = styles && ctx === main ? track(style) : null;
      const script = glyphs[ch] ? null : scriptOf(ch); // ² ³ ₂ aus der eigenen Ziffer, kleiner und höher/tiefer
      if (script) (ch = script.ch), (style |= script.style);
      const atom = atomAt(ch, atoms);
      let g = atom ? makeAtom(atom, style, ctx, at) : makeGlyph(ch, style, size);
      if (g && ctx.parens.has(at)) g = stretch(g, ctx.parens.get(at));
      // Hochzahl hinter etwas Hohem (Klammer um einen Bruch) sitzt an dessen Oberkante
      if (g && style & SUP && items.length) {
        const p = items[items.length - 1];
        const top = p.style & SUP ? p.lift : Math.min(0, p.g.y0 + 1.15 * cap * size);
        if (top < 0) (g = shiftGlyph(g, top)), (g.lift = top);
      }
      if (!g) {
        x += cap * 0.55 * size * (style & (SUP | SUB) ? SCRIPT : 1);
        prev = null;
        continue;
      }
      // Wechsel normal ↔ hoch/tief: nicht verbinden, etwas enger setzen
      if (prev && (prev.style & (SUP | SUB)) !== (style & (SUP | SUB))) prev = null;
      const gap = items.length ? letterGap() * size * (style & (SUP | SUB) ? 0.6 : 1) + (atom || (items[items.length - 1].atom && !(style & (SUP | SUB))) ? cap * 0.1 * size : 0) : 0;
      let shift = x + gap - g.x0;
      let join = null;
      if (prev && prev.g.exit && g.entry) {
        const ex = prev.shift + prev.g.exit.x;
        // join point a little right of the exit, but the letters' bodies must not collide
        shift = Math.max(ex + joinGap() - g.entry.x, x - cap * 0.12 - g.x0);
        const a = { ...prev.g.exit, x: ex };
        const b = { ...g.entry, x: g.entry.x + shift };
        if (Math.hypot(b.x - a.x, b.y - a.y) > cap * 0.02) join = joinStroke(a, b);
        if (join && (g.strokes[0]?.ghost || prev.g.strokes[0]?.ghost)) join.ghost = true;
      }
      const it = { g, shift, join, style, deco, atom: !!atom, lift: g.lift || 0 };
      items.push(it);
      x = shift + g.x1;
      prev = it;
    }
    return { items, width: x };
  }

  // ---- Brüche, Wurzeln, Vektorpfeile (Platzhalter im Text, s. mathtext.js)
  const shiftGlyph = (g, dy, dx = 0) => ({
    ...g,
    strokes: g.strokes.map((s) => keep(s.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)), s)),
    x0: g.x0 + dx, x1: g.x1 + dx, y0: g.y0 + dy, y1: g.y1 + dy, exit: null, entry: null,
  });
  /** Klammer so hoch ziehen, dass sie ihren Inhalt umschließt. */
  function stretch(g, { y0, y1 }) {
    const h = g.y1 - g.y0 || 1;
    if (y1 - y0 <= h) return g;
    const f = (y1 - y0) / h;
    return { ...g, strokes: g.strokes.map((s) => keep(s.map((v, i) => (i % 3 === 1 ? y0 + (v - g.y0) * f : v)), s)), y0, y1 };
  }
  /** Von Hand gezogener Linienzug mit echten Ecken (dicht genug, damit die Kurven sie nicht verrunden). */
  function handPoly(pts) {
    const out = [];
    const j = cap * 0.014 * (0.5 + m);
    pts.forEach(([x, y], i) => {
      if (i) {
        const [px, py] = pts[i - 1];
        const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (cap * 0.12)));
        const bend = (rng() - 0.5) * cap * 0.05 * m;
        for (let k = 1; k < n; k++) out.push(px + ((x - px) * k) / n + (rng() - 0.5) * j, py + ((y - py) * k) / n + bend * Math.sin((Math.PI * k) / n) + (rng() - 0.5) * j, 0.5);
      }
      out.push(x, y, 0.5);
    });
    return out;
  }
  /** Klammern, die etwas Hohes umschließen → Position im Text → Höhe. */
  function parenHeights(text, atoms, height) {
    const map = new Map();
    if (!atoms || !atoms.length) return map;
    const open = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\n') open.length = 0;
      else if ('([{'.includes(c)) open.push({ i, y0: 0, y1: 0 });
      else if (')]}'.includes(c) && open.length) {
        const p = open.pop();
        if (!p.y0) continue;
        const box = { y0: p.y0, y1: Math.max(p.y1, 0.12 * cap) };
        map.set(p.i, box);
        map.set(i, box);
        if (open.length) Object.assign(open[open.length - 1], { y0: Math.min(open[open.length - 1].y0, p.y0), y1: Math.max(open[open.length - 1].y1, p.y1) });
      } else if (open.length && atomAt(c, atoms)) {
        const h = height(i);
        const p = open[open.length - 1];
        if (h && h.y0 < -1.05 * cap) (p.y0 = Math.min(p.y0, h.y0)), (p.y1 = Math.max(p.y1, h.y1));
      }
    }
    return map;
  }
  /** Inhalt eines Bausteins in einer Zeile setzen (bricht nie um). */
  function layoutRun(run, size) {
    const ctx = { text: run.text, styles: run.styles, atoms: run.atoms, size, ready: new Map(), parens: new Map() };
    ctx.parens = parenHeights(run.text, run.atoms, (i) => prebuild(ctx, i));
    const strokes = [];
    let x = 0, first = true;
    let x0 = Infinity, x1 = -Infinity, y0 = 0, y1 = 0;
    for (const t of run.text.matchAll(/[^ ]+/g)) {
      const w = buildWord(t[0], t.index, ctx);
      if (!first) x += spaceWidth() * size * 0.75;
      first = false;
      for (const it of w.items) {
        const dx = x + it.shift;
        for (const s of it.join ? [it.join] : []) strokes.push(keep(s.map((v, i) => (i % 3 ? v : v + x)), s));
        for (const s of it.g.strokes) strokes.push(keep(s.map((v, i) => (i % 3 ? v : v + dx)), s));
        x0 = Math.min(x0, dx + it.g.x0);
        x1 = Math.max(x1, dx + it.g.x1);
        y0 = Math.min(y0, it.g.y0);
        y1 = Math.max(y1, it.g.y1);
      }
      x += w.width;
    }
    if (!strokes.length) (x0 = 0), (x1 = cap * size * 0.6), (y0 = -cap * size * 0.6);
    return { strokes, x0, x1, y0, y1 };
  }
  function prebuild(ctx, i) {
    if (!ctx.ready.has(i)) ctx.ready.set(i, makeAtom(atomAt(ctx.text[i], ctx.atoms), ctx.styles ? ctx.styles[i] : 0, ctx, -1));
    return ctx.ready.get(i);
  }
  function makeAtom(atom, style, ctx, at) {
    if (ctx.ready.has(at)) return ctx.ready.get(at);
    const size = ctx.size * (style & (SUP | SUB) ? SCRIPT : 1);
    const C = cap * size;
    let g;
    if (atom.t === 'frac') {
      // in der Zeile klein (passt zwischen zwei Linien), als eigene Formel und in Brüchen größer
      const f = Math.max(0.36, size * (ctx === main ? (o.display ? 0.86 : 0.6) : 0.78));
      const a = layoutRun(atom.a, f), b = layoutRun(atom.b, f);
      const axis = (ctx === main && !o.display ? -0.37 : -0.31) * C, gap = 0.12 * C + 0.05 * cap;
      const wa = a.x1 - a.x0, wb = b.x1 - b.x0;
      const W = Math.max(wa, wb) + 0.34 * cap * f;
      const na = shiftGlyph(a, axis - gap - Math.max(a.y1, 0), (W - wa) / 2 - a.x0 + (rng() - 0.5) * 0.1 * C * m);
      const nb = shiftGlyph(b, axis + gap - b.y0, (W - wb) / 2 - b.x0 + (rng() - 0.5) * 0.1 * C * m);
      const tilt = (rng() - 0.5) * 0.07 * C * m;
      g = { strokes: [...na.strokes, handPoly([[0, axis + tilt], [W, axis - tilt]]), ...nb.strokes], x0: 0, x1: W, y0: na.y0, y1: nb.y1 };
    } else if (atom.t === 'sqrt') {
      const a = layoutRun(atom.a, size);
      const top = Math.min(a.y0, -0.6 * C) - 0.17 * C;
      const bot = Math.max(0.03 * C, a.y1 - 0.12 * C);
      const h = bot - top;
      const foot = 0.24 * C, up = foot + Math.min(0.42 * C, 0.13 * h + 0.06 * C);
      let left = 0;
      const extra = [];
      if (atom.n) {
        const n = layoutRun(atom.n, Math.max(0.34, size * 0.5));
        left = Math.max(0, n.x1 - n.x0 - 0.16 * C);
        extra.push(...shiftGlyph(n, top + 0.42 * h - n.y1, -n.x0).strokes);
      }
      const inner = shiftGlyph(a, 0, left + up + 0.09 * C - a.x0);
      const end = inner.x1 + 0.12 * C;
      const hook = handPoly([[left, bot - 0.42 * h], [left + 0.09 * C, bot - 0.48 * h], [left + foot, bot], [left + up, top], [end, top + (rng() - 0.5) * 0.08 * C * m]]);
      g = { strokes: [...extra, hook, ...inner.strokes], x0: 0, x1: end, y0: top, y1: Math.max(bot, a.y1) };
    } else {
      const a = layoutRun(atom.a, size);
      const y = Math.min(a.y0, -0.5 * C) - 0.14 * C;
      const strokes = [...a.strokes, handPoly([[a.x0, y], [a.x1 + 0.04 * C, y]])];
      if (atom.kind === 'arrow') strokes.push(handPoly([[a.x1 - 0.12 * C, y - 0.09 * C], [a.x1 + 0.05 * C, y], [a.x1 - 0.12 * C, y + 0.09 * C]]));
      g = { strokes, x0: a.x0, x1: a.x1 + 0.05 * C, y0: y - 0.09 * C, y1: a.y1 };
    }
    // breiter als die Zeile: verkleinern statt über den Rand schreiben
    const room = o.geo.right - o.geo.left;
    if (ctx === main && !slots && g.x1 - g.x0 > room) {
      const f = room / (g.x1 - g.x0);
      g = { strokes: g.strokes.map((s) => keep(s.map((v, i) => (i % 3 === 2 ? v : v * f)), s)), x0: g.x0 * f, x1: g.x1 * f, y0: g.y0 * f, y1: g.y1 * f };
    }
    const lift = (style & SUP ? -SUP_RAISE * cap : style & SUB ? SUB_DROP * cap : 0) * ctx.size;
    return lift ? shiftGlyph(g, lift) : g;
  }
  const main = { text, styles, atoms: o.atoms && o.atoms.length ? o.atoms : null, size: 1, ready: new Map(), parens: new Map() };
  if (main.atoms) main.parens = parenHeights(text, main.atoms, (i) => prebuild(main, i));

  // ---- place lines
  let lineItems = [];
  /** Hand-gezogene Linie unter/durch einen Lauf (Wortkoordinaten der Zeile, y relativ zur Grundlinie). */
  function handLine(x0, x1, y) {
    const n = Math.max(3, Math.ceil((x1 - x0) / 1.6));
    const tilt = (rng() - 0.5) * 0.06 * cap;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push(x0 + (x1 - x0) * t, y + tilt * (t - 0.5) + (rng() - 0.5) * 0.035 * cap * (0.4 + m), 0.5);
    }
    return out;
  }
  function decorate() {
    const runs = new Map();
    for (const it of lineItems) {
      if (!it.deco) continue;
      it.deco.forEach((id, j) => {
        if (!id) return;
        const key = j ? -id : id; // >0 unterstreichen, <0 durchstreichen
        const r = runs.get(key);
        if (r) (r.x0 = Math.min(r.x0, it.x0)), (r.x1 = Math.max(r.x1, it.x1)), (r.dy += it.dy), r.n++;
        else runs.set(key, { x0: it.x0, x1: it.x1, dy: it.dy, n: 1 });
      });
    }
    for (const [key, r] of runs) {
      const y = key > 0 ? 0.17 * cap : -0.27 * cap;
      const pad = cap * 0.06;
      const line = handLine(r.x0 - pad, r.x1 + pad, y);
      lineItems.push({ strokes: [line], dy: r.dy / r.n, x: 0, x0: r.x0 - pad, x1: r.x1 + pad });
    }
  }
  function flushLine() {
    if (!lineItems.length) return;
    if (styles) decorate();
    // Hohe Formeln: so viele Schreiblinien frei lassen, dass sie weder die Zeile davor noch die danach berühren
    let up = 0;
    const down = { n: 0 };
    if (main.atoms && !slots) {
      const sp = o.geo.spacing;
      const y0 = Math.min(...lineItems.map((it) => it.y0 ?? 0)), y1 = Math.max(...lineItems.map((it) => it.y1 ?? 0));
      up = Math.min(3, Math.max(0, Math.ceil((-y0 - sp * 0.97) / sp)));
      down.n = Math.min(3, Math.max(0, Math.ceil((y1 - Math.max(0.42 * sp, sp - cap * 1.05)) / sp)));
      if (up) {
        lineIdx += up;
        if (baselineY() > o.geo.bottom) {
          page = { strokes: [] };
          pages.push(page);
          lineIdx = up;
        }
      }
      below = down.n;
      lineCount += up + down.n;
    }
    const slope = (rng() - 0.5) * 2 * 0.012 * m * calm;
    const waveAmp = cap * 0.045 * m * calm;
    const waveLen = 60 + rng() * 80;
    const phase = rng() * 6.283;
    const by = baselineY();
    const left = leftEdge();
    let shift = 0;
    if (o.align === 'center' || o.align === 'right') {
      const x1 = Math.max(...lineItems.map((it) => it.x1));
      const free = rightEdge() - x1;
      if (free > 0) shift = o.align === 'center' ? free / 2 - (lineItems[0].x0 - left) / 2 : free;
    }
    const row = { y: by, x0: Math.min(...lineItems.map((it) => it.x0)) + shift, x1: Math.max(...lineItems.map((it) => it.x1)) + shift, page: pages.length - 1, strokes: [] };
    if (up) row.up = up;
    if (down.n) row.down = down.n;
    rows.push(row);
    for (const it of lineItems) {
      for (const st of it.strokes) {
        const out = new Array(st.length);
        for (let i = 0; i < st.length; i += 3) {
          const x = st[i] + it.x + shift;
          const rel = x - left;
          out[i] = x;
          out[i + 1] = st[i + 1] + it.dy + by + slope * rel + waveAmp * Math.sin((rel / waveLen) * 6.283 + phase);
          out[i + 2] = st[i + 2];
        }
        keep(out, st);
        page.strokes.push(out);
        row.strokes.push(out);
      }
    }
    lineItems = [];
  }

  let pos = 0; // Position in `text` (für o.styles)
  const paragraphs = text.split('\n');
  paragraphs.forEach((para, pi) => {
    if (pi > 0) newLine();
    const paraStart = pos;
    pos += para.length + 1;
    if (styles) track(0); // Läufe enden am Zeilenende
    lineCount++;
    let x = lineStart();
    let first = true;
    let spaceStyle = 0;
    const tokens = / +|[^ ]+/g;
    for (let t; (t = tokens.exec(para)); ) {
      const word = t[0];
      if (word[0] === ' ') {
        spaceStyle = styles ? styles[paraStart + t.index] : 0;
        continue;
      }
      if (styles) {
        if (first) track(0);
        else track(spaceStyle);
      }
      spaceStyle = 0;
      const w = buildWord(word, paraStart + t.index);
      const dy = wordShift();
      const gap = first ? 0 : spaceWidth();
      if (!first && x + gap + w.width > rightEdge()) {
        flushLine();
        newLine();
        lineCount++;
        x = lineStart();
      } else {
        x += gap;
      }
      // very long word: break it across lines letter by letter
      let broke = false; // a letter-wise line break cuts the join to the next letter
      for (const it of w.items) {
        const gx = x + it.shift;
        if (gx + it.g.x1 > rightEdge() && it !== w.items[0] && gx > leftEdge() + cap) {
          flushLine();
          newLine();
          lineCount++;
          x = leftEdge() - it.shift - it.g.x0;
          broke = true;
        }
        if (it.join && !broke) {
          // join strokes are in word coordinates
          let jx0 = Infinity, jx1 = -Infinity;
          for (let i = 0; i < it.join.length; i += 3) (jx0 = Math.min(jx0, it.join[i])), (jx1 = Math.max(jx1, it.join[i]));
          lineItems.push({ strokes: [it.join], dy, x, x0: x + jx0, x1: x + jx1, deco: it.deco });
        }
        broke = false;
        lineItems.push({ strokes: it.g.strokes, dy, x: x + it.shift, x0: x + it.shift + it.g.x0, x1: x + it.shift + it.g.x1, y0: it.g.y0, y1: it.g.y1, deco: it.deco });
      }
      x += w.width;
      first = false;
    }
    flushLine();
  });

  return { pages, missing, sampled, lines: lineCount, rows, substituted, placed };
}
