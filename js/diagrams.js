// Zeitstrahl + Mindmap: typed outline → handwriting strokes (page coordinates in mm).
//
// Every label is written with the user's own glyphs (layoutText), every line,
// arrow and ellipse is a hand-drawn stroke, so the result can be exported like
// normal handwriting (Bild, PDF, radierbar in GoodNotes).

import { layoutText } from './layout.js';
import { normalizeText } from './charset.js';
import { bbox } from './geom.js';
import { mulberry32 } from './util.js';

// Branch / accent colours (readable on white, yellow and grey paper).
export const PALETTE = ['#d1495b', '#2e86ab', '#3c9d5d', '#e08e0b', '#7b4fb0', '#00897b', '#c2185b', '#5d6d7e'];

const label = (s) => normalizeText(s, { stripMd: true }).replace(/\n+/g, ' ').trim();

// ------------------------------------------------------------------ parsing

const MONTH = '(?:Jan(?:uar)?|Feb(?:ruar)?|M[äa]r(?:z)?|Apr(?:il)?|Mai|Juni?|Juli?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Nov(?:ember)?|Dez(?:ember)?)\\.?';
// one date: "1789", "14.07.1789", "1. Mai 1945", "Mai 1945", "-500", "500 v. Chr.", "ca. 1200"
const DATE = `(?:ca\\.\\s*)?(?:(?:\\d{1,2}\\.\\s*)?${MONTH}\\s+)?[-\u2212\u2013]?\\d[\\d./]*(?:\\s*(?:v\\.|n\\.)\\s*Chr\\.)?`;
// date or date range at the start of a line, followed by ":", "|", tab, " - " or just a space
const LEAD = new RegExp(`^\\s*(${DATE})(?:\\s*[-\u2013\u2014]\\s*(${DATE}))?(?:(?:\\s*[:|]\\s*|\\t\\s*|\\s+[-\u2013\u2014]\\s+|\\s+)(.*))?$`, 'i');

/**
 * Timeline input: one event per line, "Datum: Ereignis" (also "Datum - Ereignis",
 * "Datum | Ereignis", tab, or "1789 Ereignis"). A Markdown heading becomes the title.
 * @returns {{ title: string, events: { date: string, text: string }[] }}
 */
export function parseTimeline(text) {
  let title = '';
  const events = [];
  for (let line of (text || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) continue;
    const h = line.match(/^\s*#{1,6}\s+(.+)$/);
    if (h) {
      if (!title) title = label(h[1]);
      continue;
    }
    // list bullets / numbering – but keep the day of "1. Mai 1945"
    line = line.replace(new RegExp(`^\\s*(?:[-*+•]|\\d+[.)](?!\\s*${MONTH}\\b))\\s+`, 'i'), '');
    line = line.replace(/\*\*(.+?)\*\*/g, '$1');
    let date = '', desc = '';
    const lead = line.match(LEAD);
    if (lead) {
      date = lead[2] ? `${lead[1]} – ${lead[2]}` : lead[1];
      desc = lead[3] || '';
    } else {
      const sep = line.match(/:(?=\s|$)|\s[-–—|]\s|\t/);
      if (sep) {
        date = line.slice(0, sep.index);
        desc = line.slice(sep.index + sep[0].length);
      } else desc = line;
    }
    date = label(date);
    desc = label(desc);
    if (date || desc) events.push({ date, text: desc });
  }
  return { title, events };
}

/**
 * Mind map input: an indented outline. Indentation (spaces/tabs), list bullets
 * and Markdown headings define the levels. The first top-level line is the centre;
 * further top-level lines become main branches.
 * @returns {{ label: string, children: object[] } | null}
 */
export function parseMindmap(text) {
  const items = [];
  for (const raw of (text || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) continue;
    const ws = raw.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length;
    let rest = raw.trim();
    let rank;
    const h = rest.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      rank = h[1].length - 10; // headings sit above everything else
      rest = h[2];
    } else {
      const b = rest.match(/^(?:[-*+•–]|\d+[.)]|[a-z][.)])\s+(.*)$/);
      if (b) rest = b[1];
      rank = ws * 2 + (b ? 1 : 0); // "- x" directly under "Thema" is its child
    }
    const l = label(rest.replace(/:$/, ''));
    if (l) items.push({ rank, label: l, children: [] });
  }
  if (!items.length) return null;
  const roots = [];
  const stack = [];
  for (const it of items) {
    while (stack.length && stack[stack.length - 1].rank >= it.rank) stack.pop();
    (stack.length ? stack[stack.length - 1].children : roots).push(it);
    stack.push(it);
  }
  const center = roots[0];
  center.children.push(...roots.slice(1));
  return center;
}

// ------------------------------------------------------------------ helpers

const translate = (strokes, dx, dy) => strokes.map((s) => tag(s.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)), s.color));
const tag = (s, color) => {
  if (color) s.color = color;
  return s;
};
const paint = (strokes, color) => {
  if (color) strokes.forEach((s) => (s.color = color));
  return strokes;
};

function transformAll(strokes, f) {
  return strokes.map((s) => {
    const out = new Array(s.length);
    for (let i = 0; i < s.length; i += 3) {
      const [x, y] = f(s[i], s[i + 1]);
      out[i] = x;
      out[i + 1] = y;
      out[i + 2] = s[i + 2];
    }
    return tag(out, s.color);
  });
}

/** Writes labels with the user's handwriting and collects missing glyphs. */
function makeWriter(font, base, hard = false) {
  let n = 0;
  const missing = new Set();
  const widthOf = (t, cap) => raw(t, cap, 1e6, 'left', cap * 1.55).w;
  /** Breaks words that are wider than maxWidth into pieces ("Donau-" "dampf-" …). */
  function breakLong(text, cap, maxWidth) {
    return text
      .split(/\s+/)
      .map((w) => {
        if (w.length < 2 || widthOf(w, cap) <= maxWidth) return w;
        const parts = [];
        let cur = '';
        for (const ch of w) {
          if (cur && widthOf(cur + ch + '-', cap) > maxWidth) {
            parts.push(cur + '-');
            cur = ch;
          } else cur += ch;
        }
        parts.push(cur);
        return parts.join(' ');
      })
      .join(' ');
  }
  /**
   * Text block with its top-left at (0,0), wrapped to maxWidth.
   * @returns {{ strokes, w, h, x0, x1 }} x0/x1 = real ink extent, h = layout height
   */
  function block(text, cap, maxWidth, align = 'left') {
    const spacing = cap * 1.55;
    // never break inside a word: widen the block to the longest word
    const words = text.split(/\s+/).filter((w) => w.length > 3);
    if (hard) text = breakLong(text, cap, maxWidth);
    else if (words.length) {
      const longest = Math.max(...words.map((w) => raw(w, cap, 1e6, 'left', spacing).w));
      if (longest + cap * 0.4 > maxWidth + 0.5) W.widened = true;
      maxWidth = Math.max(maxWidth, longest + cap * 0.4);
    }
    const out = raw(text, cap, maxWidth, align, spacing);
    out.maxWidth = maxWidth;
    if (out.w > maxWidth + 0.5) W.widened = true;
    return out;
  }
  function raw(text, cap, maxWidth, align, spacing) {
    const res = layoutText(text, font, {
      page: { w: maxWidth, h: 1e9 },
      geo: { spacing, left: 0, right: maxWidth, bottom: 1e12, firstBaseline: cap },
      capHeight: cap,
      messiness: base.messiness,
      slant: base.slant,
      letterSpacing: base.letterSpacing,
      wordSpacing: base.wordSpacing,
      seed: (base.seed + ++n * 7919) >>> 0,
      align,
      indentJitter: 0.35, // labels: only a hint of the line-start wobble
      cursive: base.cursive,
    });
    res.missing.forEach((c) => missing.add(c));
    const strokes = res.pages.flatMap((p) => p.strokes);
    const bb = bbox(strokes);
    const lines = text ? Math.max(1, res.lines) : 0;
    return {
      strokes,
      h: lines ? cap + (lines - 1) * spacing + cap * 0.45 : 0,
      x0: bb ? bb.x0 : 0,
      x1: bb ? bb.x1 : 0,
      w: bb ? bb.x1 - bb.x0 : 0,
    };
  }
  const W = { block, missing, widthOf, widened: false };
  return W;
}

/** Hand-drawn polyline: resampled with a soft, smooth wobble. */
function handPath(pts, rng, m, step = 1.2) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(l);
    total += l;
  }
  if (!total) return [pts[0][0], pts[0][1], 0.5];
  const amp = (0.12 + 0.35 * m) * Math.min(1, total / 25);
  const l1 = 18 + rng() * 30, l2 = 7 + rng() * 9, p1 = rng() * 6.28, p2 = rng() * 6.28;
  const count = Math.max(2, Math.ceil(total / step));
  const out = [];
  let si = 0, acc = 0;
  for (let k = 0; k <= count; k++) {
    const d = (k / count) * total;
    while (si < seg.length - 1 && acc + seg[si] < d) acc += seg[si++];
    const t = seg[si] ? (d - acc) / seg[si] : 0;
    const a = pts[si], b = pts[si + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const fade = Math.sin((Math.PI * d) / total); // ends stay where they belong
    const off = amp * fade * (0.7 * Math.sin(d / l1 * 6.28 + p1) + 0.3 * Math.sin(d / l2 * 6.28 + p2));
    out.push(a[0] + dx * t - (dy / len) * off, a[1] + dy * t + (dx / len) * off, 0.5 + 0.12 * Math.sin(d / 9 + p1));
  }
  return out;
}

function bezier(p0, p1, p2, p3, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

/** Hand-drawn ellipse that overshoots its start a little, like a real pen loop. */
function handEllipse(cx, cy, rx, ry, rng, m) {
  const a0 = -2.4 + rng() * 0.5;
  const sweep = Math.PI * 2 + 0.3 + rng() * 0.25;
  const n = Math.max(36, Math.round((rx + ry) * 1.2));
  const f = 2 + Math.floor(rng() * 2), p = rng() * 6.28;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + sweep * t;
    const r = 1 + 0.035 * (0.4 + m) * Math.sin(f * a + p) + 0.05 * t; // spiral out slightly
    out.push(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r, 0.5);
  }
  return out;
}

/** Two short strokes forming an arrow tip at `tip`, pointing along (dx, dy). */
function arrowHead(tip, dx, dy, size, rng, m) {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  return [-1, 1].map((side) => {
    const ang = (27 + (rng() - 0.5) * 8) * (Math.PI / 180) * side;
    const c = Math.cos(ang), s = Math.sin(ang);
    const bx = -(ux * c - uy * s) * size, by = -(ux * s + uy * c) * size;
    return handPath([[tip[0] + bx, tip[1] + by], tip], rng, m * 0.3, 0.6);
  });
}

/** Small filled-looking dot: two nested loops. */
function handDot(x, y, r, rng) {
  return [handEllipse(x, y, r, r, rng, 0), handEllipse(x, y, r * 0.45, r * 0.45, rng, 0)];
}

const opts = (o) => ({
  messiness: o.messiness ?? 0.35,
  slant: o.slant || 0,
  letterSpacing: o.letterSpacing ?? 1,
  wordSpacing: o.wordSpacing ?? 1,
  seed: o.seed || 1,
  cursive: !!o.cursive,
});

// ------------------------------------------------------------------ timeline

/**
 * @param data  result of parseTimeline (title may be overridden by o.title)
 * @param o     { page:{w,h}, margin, cap (mm), direction:'auto'|'waagerecht'|'senkrecht',
 *                colorful, messiness, slant, letterSpacing, wordSpacing, seed }
 * @returns {{ pages: { strokes }[], missing: Set<string>, shrunk: boolean }}
 */
export function layoutTimeline(data, font, o) {
  const title = o.title != null && o.title.trim() ? label(o.title) : data.title;
  const events = data.events;
  // auto: across landscape pages, downwards on portrait pages or when there are many events
  const dir =
    o.direction === 'waagerecht' || o.direction === 'senkrecht'
      ? o.direction
      : o.page.w > o.page.h && events.length <= 8
        ? 'waagerecht'
        : 'senkrecht';
  const minCap = Math.max(2.2, o.cap * 0.55);
  const notes = [];
  const done = (res, cap, extra) => {
    if (extra) notes.push(extra);
    if (cap < o.cap * 0.95) notes.unshift('Schrift verkleinert, damit alles draufpasst');
    return { pages: res.pages, missing: res.missing, shrunk: cap < o.cap * 0.95 || notes.length > 0, notes, unfit: !res.fits };
  };
  // Shrink the writing (down to a readable size) until nothing leaves the page.
  const attempt = (fn, hard) => {
    let cap = o.cap, res;
    for (; cap >= minCap - 1e-6; cap *= 0.9) {
      res = fn(title, events, font, { ...o, cap, hard });
      if (res.fits) return { res, cap };
    }
    return { res, cap: cap / 0.9, fail: true };
  };
  if (dir === 'waagerecht') {
    const h = attempt(timelineHorizontal, false);
    if (!h.fail) return done(h.res, h.cap);
    notes.push('Waagerecht passt nicht lesbar – Zeitstrahl wurde senkrecht gelegt');
  }
  const v = attempt(timelineVertical, false);
  if (!v.fail) return done(v.res, v.cap);
  // last resort: break long words, keep shrinking
  let cap = minCap, res;
  for (let i = 0; i < 6; i++, cap *= 0.9) {
    res = timelineVertical(title, events, font, { ...o, cap, hard: true });
    if (res.fits) return done(res, cap, 'Lange Wörter wurden getrennt');
  }
  notes.push('Zeitstrahl passt nicht lesbar auf die Seite – bitte Texte kürzen');
  return done(res, cap / 0.9, null);
}

function timelineBox(o) {
  const m = Math.max(3, o.margin);
  return { left: m, right: o.page.w - m, top: m, bottom: o.page.h - m };
}

function writeTitle(title, W, box, cap, color, rng, m, strokes) {
  if (!title) return box.top;
  const t = W.block(title, cap * 1.45, box.right - box.left);
  strokes.push(...translate(t.strokes, box.left, box.top));
  const uy = box.top + t.h + 1.2;
  strokes.push(paint([handPath([[box.left, uy], [box.left + Math.max(20, t.x1 + 2), uy]], rng, m)], color)[0]);
  return uy + cap * 1.6;
}

function timelineVertical(title, events, font, o) {
  const base = opts(o);
  const W = makeWriter(font, base, o.hard);
  const rng = mulberry32((base.seed ^ 0x5bd1e995) >>> 0);
  const m = base.messiness;
  const cap = o.cap;
  const box = timelineBox(o);
  const cw = box.right - box.left;
  const accent = (i) => (o.colorful ? PALETTE[i % PALETTE.length] : null);

  const pages = [{ strokes: [] }];
  let strokes = pages[0].strokes;
  let y = writeTitle(title, W, box, cap, accent(0), rng, m, strokes);

  const dateCap = cap * 1.0;
  const textCap = cap * 0.95;
  const dateMax = cw * 0.32;
  const dates = events.map((e) => W.block(e.date, dateCap, dateMax, 'right'));
  const dateW = Math.min(dateMax, Math.max(cap * 2, ...dates.map((d) => d.w)));
  const axisX = box.left + dateW + cap * 1.1;
  const textX = axisX + cap * 1.3;
  const textW = box.right - textX;
  const gap = cap * 1.1;

  let axisTop = y - cap * 0.4;
  let lastBottom = y;
  const closeAxis = (bottom, final) => {
    const end = final ? bottom + cap * 1.4 : box.bottom;
    strokes.push(handPath([[axisX, axisTop], [axisX, end]], rng, m));
    if (final) strokes.push(...arrowHead([axisX, end], 0, 1, cap * 0.75, rng, m));
  };

  events.forEach((e, i) => {
    const d = dates[i];
    const t = W.block(e.text, textCap, textW);
    const rowH = Math.max(d.h, t.h);
    if (y + rowH > box.bottom && y > box.top + cap * 3) {
      closeAxis(lastBottom, false);
      pages.push({ strokes: [] });
      strokes = pages[pages.length - 1].strokes;
      y = box.top;
      axisTop = box.top - Math.min(box.top, cap);
    }
    const color = accent(i);
    // date: right-aligned against the axis (block was laid out in [0, dateMax])
    strokes.push(...paint(translate(d.strokes, axisX - cap * 1.1 - d.maxWidth, y), color));
    strokes.push(...paint(handDot(axisX, y + dateCap * 0.55, cap * 0.28, rng), color));
    strokes.push(...translate(t.strokes, textX, y + (dateCap - textCap))); // same baseline as the date
    lastBottom = y + rowH;
    y += rowH + gap;
  });
  if (events.length) closeAxis(lastBottom, true);
  return { pages, missing: W.missing, fits: !W.widened };
}

function timelineHorizontal(title, events, font, o) {
  const base = opts(o);
  const W = makeWriter(font, base, o.hard);
  const rng = mulberry32((base.seed ^ 0x5bd1e995) >>> 0);
  const m = base.messiness;
  const cap = o.cap;
  const box = timelineBox(o);
  const cw = box.right - box.left;
  const accent = (i) => (o.colorful ? PALETTE[i % PALETTE.length] : null);
  const strokes = [];
  const top = writeTitle(title, W, box, cap, accent(0), rng, m, strokes);

  const n = Math.max(1, events.length);
  const axisL = box.left, axisR = box.right;
  const slot = (axisR - axisL - cap * 2) / n;
  const xs = events.map((_, i) => axisL + cap * 0.5 + slot * (i + 0.5));
  const dateCap = cap * 1.0;
  const textCap = cap * 0.92;
  const dates = events.map((e) => W.block(e.date, dateCap, Math.max(cap * 2, slot - cap * 0.6), 'center'));
  // Neighbours on the same side are two slots apart; the outer ones must stay on the page.
  const descWs = xs.map((x) => Math.max(cap * 3, Math.min(slot * 1.9 - cap * 0.8, cw, 2 * (x - box.left), 2 * (box.right - x))));
  const texts = events.map((e, i) => W.block(e.text, textCap, descWs[i], 'center'));

  // even events: text above the axis, date below; odd events the other way round
  const side = (i) => (i % 2 === 0 ? -1 : 1);
  const maxOf = (arr, s, f) => Math.max(0, ...arr.filter((_, i) => side(i) === s).map(f));
  const dateZone = (s) => maxOf(dates, -s, (d) => d.h); // dates of the other parity sit on side s
  const pad = cap * 0.6;
  const above = pad + dateZone(-1) + pad + maxOf(texts, -1, (t) => t.h);
  const below = pad + dateZone(1) + pad + maxOf(texts, 1, (t) => t.h);
  const axisY = top + above + cap * 0.3;
  // labels must stay on the page and must not touch their neighbours on the same side
  const ext = (b, x) => [x - b.maxWidth / 2 + b.x0, x - b.maxWidth / 2 + b.x1];
  const inside = (b, x) => {
    if (!b.w) return true;
    const [l, r] = ext(b, x);
    return l >= box.left - 0.3 && r <= box.right + 0.3;
  };
  const clear = (arr) => arr.every((b, i) => {
    if (i < 2 || !b.w || !arr[i - 2].w) return true;
    return ext(arr[i - 2], xs[i - 2])[1] + cap * 0.3 <= ext(b, xs[i])[0];
  });
  const fits =
    axisY + below <= box.bottom &&
    texts.every((t, i) => inside(t, xs[i])) &&
    dates.every((d, i) => inside(d, xs[i])) &&
    clear(texts) &&
    clear(dates);

  if (events.length) {
    strokes.push(handPath([[axisL, axisY], [axisR, axisY]], rng, m));
    strokes.push(...arrowHead([axisR, axisY], 1, 0, cap * 0.8, rng, m));
  }
  events.forEach((e, i) => {
    const s = side(i);
    const x = xs[i];
    const color = accent(i);
    const d = dates[i], t = texts[i];
    strokes.push(...paint(handDot(x, axisY, cap * 0.28, rng), color));
    // date right next to the axis on the opposite side of the text
    const dy = -s > 0 ? axisY + pad : axisY - pad - d.h;
    strokes.push(...paint(translate(d.strokes, x - d.maxWidth / 2, dy), color));
    // text beyond the dates of the neighbours, joined to the axis by a stem
    const zone = dateZone(s);
    const ty = s < 0 ? axisY - pad - zone - pad - t.h : axisY + pad + zone + pad;
    const stemEnd = s < 0 ? ty + t.h + cap * 0.1 : ty - cap * 0.35;
    strokes.push(paint([handPath([[x, axisY + s * cap * 0.45], [x, stemEnd]], rng, m * 0.5)], color)[0]);
    strokes.push(...translate(t.strokes, x - t.maxWidth / 2, ty));
  });
  return { pages: [{ strokes }], missing: W.missing, fits };
}

// ------------------------------------------------------------------ mind map

/**
 * @param root  result of parseMindmap
 * @param o     { page:{w,h}, margin, cap (mm), colorful, messiness, slant, letterSpacing, wordSpacing, seed }
 * @returns {{ pages: { strokes }[], missing: Set<string>, shrunk: boolean }}
 */
export function layoutMindmap(root, font, o) {
  if (!root) return { pages: [{ strokes: [] }], missing: new Set(), shrunk: false, notes: [], unfit: false };
  // Narrower labels make the map taller and slimmer. Try a few widths and keep the
  // one that allows the biggest writing on this page (portrait pages profit most).
  const pick = (oneSided) => {
    let best = null;
    for (const wf of [1, 0.75, 0.55]) {
      const r = mindmapOnce(root, font, o, wf, oneSided, 1);
      if (!best || r.scale > best.scale * 1.12) best = r;
    }
    return best;
  };
  // Classic map with branches on both sides – unless that would make the writing
  // clearly smaller (narrow portrait pages); then all branches go to the right.
  let best = pick(false);
  if (best.scale < 0.9) {
    const one = pick(true);
    if (one.scale > best.scale) best = one;
  }
  // Use free height: spread the branches out as long as the writing keeps its size.
  for (const vg of [1.7, 2.5, 3.3]) {
    const r = mindmapOnce(root, font, o, best.wf, best.oneSided, vg);
    if (r.scale < best.scale * 0.99) break;
    best = r;
  }
  const notes = [];
  if (best.scale < 0.95) notes.push('Schrift verkleinert, damit alles draufpasst');
  // effective writing height after shrinking: below this it is hard to read
  const unfit = best.scale < 0.4 || best.scale * o.cap < 2.2;
  if (unfit) notes.push('Mindmap ist sehr klein geworden – weniger Äste oder kürzere Texte lesen sich besser');
  return { pages: best.pages, missing: best.missing, shrunk: best.scale < 0.95, notes, unfit };
}

function mindmapOnce(root, font, o, wf, oneSided, vg) {
  const base = opts(o);
  const W = makeWriter(font, base);
  const rng = mulberry32((base.seed ^ 0x2545f491) >>> 0);
  const m = base.messiness;
  const cap = o.cap;
  const strokes = [];

  // ---- measure
  const capAt = (d) => (d === 0 ? cap * 1.45 : d === 1 ? cap * 1.1 : cap * 0.92);
  const widthAt = (d) => (d === 0 ? capAt(0) * 9 : (d === 1 ? capAt(1) * 10 : capAt(d) * 12) * wf);
  const hgap = cap * 2.4;
  const vgap = cap * 0.8 * vg;
  const pre = (node, depth, side) => {
    node.depth = depth;
    node.side = side;
    node.cap = capAt(depth);
    node.text = W.block(node.label, node.cap, widthAt(depth), depth === 0 ? 'center' : side < 0 ? 'right' : 'left');
    node.ulen = node.text.w + node.cap * 0.7;
    node.h = node.text.h + node.cap * 0.35;
    node.children.forEach((c) => pre(c, depth + 1, side));
    const kids = node.children.reduce((a, c) => a + c.sh, 0) + vgap * Math.max(0, node.children.length - 1);
    node.sh = Math.max(node.h, kids);
  };

  // centre
  root.depth = 0;
  root.cap = capAt(0);
  root.text = W.block(root.label, root.cap, widthAt(0), 'center');
  const rx = root.text.w / 2 + root.cap * 0.9;
  const ry = root.text.h / 2 + root.cap * 0.65;

  // ---- split main branches: right side top→bottom, then left side bottom→top (clockwise)
  const branches = root.children;
  branches.forEach((c, i) => {
    c.color = o.colorful ? PALETTE[i % PALETTE.length] : null;
    pre(c, 1, 1);
  });
  const total = branches.reduce((a, c) => a + c.sh, 0);
  // first k branches go right: pick k so that both sides are about equally tall
  let k = Math.min(1, branches.length), acc = 0, bestDiff = Infinity;
  for (let i = 1; i <= Math.max(1, branches.length - 1) && i <= branches.length; i++) {
    acc += branches[i - 1].sh;
    const diff = Math.abs(total - 2 * acc);
    if (diff < bestDiff) [bestDiff, k] = [diff, i];
  }
  if (oneSided) k = branches.length;
  const right = branches.slice(0, k);
  const left = branches.slice(k).reverse();
  left.forEach((c) => pre(c, 1, -1)); // re-measure with right-aligned labels
  branches.forEach((c, i) => setColor(c, o.colorful ? PALETTE[i % PALETTE.length] : null));

  // ---- place
  const place = (node, xNear, yTop) => {
    const s = node.side;
    node.cy = yTop + node.sh / 2;
    node.yLine = node.cy + node.h / 2;
    node.xNear = xNear;
    node.xFar = xNear + s * node.ulen;
    const kids = node.children.reduce((a, c) => a + c.sh, 0) + vgap * Math.max(0, node.children.length - 1);
    let y = yTop + (node.sh - kids) / 2;
    for (const c of node.children) {
      place(c, node.xFar + s * hgap, y);
      y += c.sh + vgap;
    }
  };
  const sideHeight = (list) => list.reduce((a, c) => a + c.sh, 0) + vgap * Math.max(0, list.length - 1);
  const placeSide = (list, s) => {
    let y = -sideHeight(list) / 2;
    for (const c of list) {
      place(c, s * (rx + hgap * 1.2), y);
      y += c.sh + vgap;
    }
  };
  placeSide(right, 1);
  placeSide(left, -1);

  // ---- draw
  strokes.push(...translate(root.text.strokes, -root.text.maxWidth / 2, -root.text.h / 2 + root.cap * 0.1));
  strokes.push(handEllipse(0, 0, rx, ry, rng, m));
  const connect = (from, node) => {
    const to = [node.xNear, node.yLine];
    const dx = to[0] - from[0];
    const path = bezier(from, [from[0] + dx * 0.5, from[1]], [to[0] - dx * 0.45, to[1]], to);
    strokes.push(paint([handPath(path, rng, m * 0.6)], node.color)[0]);
  };
  const draw = (node, from) => {
    connect(from, node);
    strokes.push(paint([handPath([[node.xNear, node.yLine], [node.xFar, node.yLine]], rng, m * 0.5)], node.color)[0]);
    const tx = node.side > 0 ? node.xNear + node.cap * 0.35 : node.xNear - node.cap * 0.35 - node.text.maxWidth;
    strokes.push(...translate(node.text.strokes, tx, node.yLine - node.cap * 0.2 - node.text.h));
    for (const c of node.children) draw(c, [node.xFar, node.yLine]);
  };
  for (const c of branches) {
    // start on the ellipse, in the direction of the branch
    const dx = c.xNear, dy = c.yLine;
    const t = Math.atan2(dy / ry, dx / rx);
    draw(c, [Math.cos(t) * rx, Math.sin(t) * ry]);
  }

  // ---- fit to the page: shrink if needed, centre horizontally, start at the top margin
  const bb = bbox(strokes);
  const mg = Math.max(3, o.margin);
  const aw = o.page.w - 2 * mg, ah = o.page.h - 2 * mg;
  // small maps may grow a bit to use the page, big ones shrink until they fit
  const sc = bb ? Math.min(1.4, aw / bb.w, ah / bb.h) : 1;
  const ox = bb ? mg + (aw - bb.w * sc) / 2 - bb.x0 * sc : 0;
  const oy = bb ? mg - bb.y0 * sc : 0;
  const placed = transformAll(strokes, (x, y) => [x * sc + ox, y * sc + oy]);
  return { pages: [{ strokes: placed }], missing: W.missing, scale: sc, wf, oneSided };
}

function setColor(node, color) {
  node.color = color;
  node.children.forEach((c) => setColor(c, color));
}

// ------------------------------------------------------------------ table

/** Splits at unescaped "|" ("\\|" stays inside the cell); outer pipes of Markdown tables are dropped. */
function splitCells(line) {
  const cells = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') {
      cur += '\\|';
      i++;
    } else if (line[i] === '|') {
      cells.push(cur);
      cur = '';
    } else cur += line[i];
  }
  cells.push(cur);
  if (line.startsWith('|')) cells.shift();
  if (cells.length && line.endsWith('|') && !line.endsWith('\\|')) cells.pop();
  return cells;
}

/**
 * Table input: one row per line. Cells separated by "|" (also Markdown tables from
 * ChatGPT), tab or ";". A Markdown heading becomes the title.
 * @returns {{ title: string, rows: string[][] }}
 */
export function parseTable(text) {
  let title = '';
  const rows = [];
  for (const line of (text || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) continue;
    const h = line.match(/^\s*#{1,6}\s+(.+)$/);
    if (h) {
      if (!title) title = label(h[1]);
      continue;
    }
    if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)) continue; // |---|---|
    let cells;
    if (/(^|[^\\])\|/.test(line)) cells = splitCells(line.trim());
    else if (line.includes('\t')) cells = line.split('\t');
    else if (line.includes(';')) cells = line.split(';');
    else cells = [line];
    rows.push(cells.map((c) => label(c.replace(/\\\|/g, '|'))));
  }
  const cols = Math.max(0, ...rows.map((r) => r.length));
  rows.forEach((r) => {
    while (r.length < cols) r.push('');
  });
  return { title, rows };
}

/**
 * @param data  result of parseTable (title may be overridden by o.title)
 * @param o     { page, margin, cap, colorful, header (first row = heading row), … }
 * @returns {{ pages: { strokes }[], missing: Set<string>, shrunk: boolean }}
 */
export function layoutTable(data, font, o) {
  const title = o.title != null && o.title.trim() ? label(o.title) : data.title;
  const minCap = Math.max(2.2, o.cap * 0.55);
  const notes = [];
  const done = (res, cap, extra, unfit = false) => {
    if (cap < o.cap * 0.95) notes.unshift('Schrift verkleinert, damit alles draufpasst');
    if (extra) notes.push(extra);
    return { pages: res.pages, missing: res.missing, shrunk: cap < o.cap * 0.95 || !!extra, notes, unfit };
  };
  // 1. shrink the writing down to a readable size
  for (let cap = o.cap; cap >= minCap - 1e-6; cap *= 0.9) {
    const res = tableOnce(title, data.rows, font, { ...o, cap });
    if (res.fits) return done(res, cap);
  }
  // 2. break words that are wider than their column
  for (let cap = o.cap, i = 0; i < 14; i++, cap *= 0.9) {
    const res = tableOnce(title, data.rows, font, { ...o, cap, hard: true });
    if (res.fits) return done(res, cap, 'Lange Wörter wurden getrennt');
    if (cap < 1.6) break;
  }
  // 3. never export an empty page: draw it anyway and tell the caller
  const cap = minCap;
  const res = tableOnce(title, data.rows, font, { ...o, cap, hard: true, force: true });
  return done(res, cap, 'Tabelle passt nicht lesbar auf die Seite – weniger Spalten oder kürzere Texte nehmen', true);
}

function tableOnce(title, rows, font, o) {
  const base = opts(o);
  const W = makeWriter(font, base, o.hard);
  const rng = mulberry32((base.seed ^ 0x27d4eb2f) >>> 0);
  const m = base.messiness;
  const cap = o.cap;
  const box = timelineBox(o);
  const cw = box.right - box.left;
  const accent = o.colorful ? PALETTE[1] : null;
  const pages = [{ strokes: [] }];
  let strokes = pages[0].strokes;
  let y = writeTitle(title, W, box, cap, o.colorful ? PALETTE[0] : null, rng, m, strokes);
  if (!rows.length) return { pages, missing: W.missing, fits: true };

  const cols = rows[0].length;
  const header = o.header !== false && rows.length > 1;
  const capOf = (r) => (header && r === 0 ? cap * 1.05 : cap * 0.95);
  const padX = cap * 0.6, padY = cap * 0.5;

  // ---- column widths: natural (one line) and minimal (longest word) width
  const nat = new Array(cols).fill(cap * 2), min = new Array(cols).fill(cap * 2);
  rows.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (!cell) return;
      const one = W.block(cell, capOf(r), 1e6);
      nat[c] = Math.max(nat[c], one.w + 2 * padX + cap * 0.3);
      // with broken words the column only has to hold a few letters
      const longest = o.hard ? W.widthOf('Mm-', capOf(r)) : Math.max(0, ...cell.split(/\s+/).map((w) => W.block(w, capOf(r), 1e6).w));
      min[c] = Math.max(min[c], longest + 2 * padX + cap * 0.3);
    }),
  );
  const sumNat = nat.reduce((a, b) => a + b, 0), sumMin = min.reduce((a, b) => a + b, 0);
  let widths;
  if (sumMin > cw) widths = o.force ? nat.map((w) => (w * cw) / sumNat) : null; // does not fit: smaller writing
  else if (sumNat <= cw) widths = nat.map((w) => w + ((cw - sumNat) * w) / sumNat); // fill the width
  else {
    const extra = sumNat - sumMin || 1;
    widths = min.map((w, c) => w + ((cw - sumMin) * (nat[c] - min[c])) / extra);
  }
  if (!widths) return { pages, missing: W.missing, fits: false };
  const xs = [box.left];
  widths.forEach((w) => xs.push(xs[xs.length - 1] + w));

  // ---- rows
  const laid = rows.map((row, r) => {
    const cells = row.map((cell, c) => W.block(cell, capOf(r), widths[c] - 2 * padX));
    return { cells, h: Math.max(capOf(r) * 1.45, ...cells.map((b) => b.h)) + 2 * padY };
  });
  // a single row taller than a page cannot be split: shrink instead
  if (!o.force && laid.some((l) => l.h > box.bottom - box.top - cap * 4)) return { pages, missing: W.missing, fits: false };

  let top = y; // top line of the table on this page
  const hLine = (yy, color, mm = m) => strokes.push(paint([handPath([[xs[0], yy], [xs[cols], yy]], rng, mm * 0.6)], color)[0]);
  const vLines = (y0, y1) => xs.forEach((x) => strokes.push(handPath([[x, y0], [x, y1]], rng, m * 0.5)));
  const drawRow = (l, r) => {
    l.cells.forEach((b, c) => {
      const t = translate(b.strokes, xs[c] + padX, y + padY);
      strokes.push(...(header && r === 0 ? paint(t, accent) : t));
    });
    y += l.h;
    hLine(y, header && r === 0 ? accent : null);
    if (header && r === 0) hLine(y + cap * 0.18, accent, 0.2); // double line under the heading row
  };
  hLine(top, null);
  laid.forEach((l, r) => {
    if (y + l.h > box.bottom && r > 0) {
      vLines(top, y);
      pages.push({ strokes: [] });
      strokes = pages[pages.length - 1].strokes;
      y = top = box.top;
      hLine(top, null);
      if (header && r > 0) drawRow(laid[0], 0); // repeat the heading row
    }
    drawRow(l, r);
  });
  vLines(top, y);
  return { pages, missing: W.missing, fits: true };
}
