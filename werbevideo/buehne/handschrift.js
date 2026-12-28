// Handschrift auf der Bühne: setzen (mit der echten Layout-Engine der App) und Strich für Strich zeichnen.
import { layoutText } from '/js/layout.js';
import { toQuads } from '/js/geom.js';
import { pts } from './werkzeug.js';

/** Begrenzungsrahmen von Strichen */
export function rahmen(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) {
    for (let i = 0; i < s.length; i += 3) {
      if (s[i] < x0) x0 = s[i];
      if (s[i] > x1) x1 = s[i];
      if (s[i + 1] < y0) y0 = s[i + 1];
      if (s[i + 1] > y1) y1 = s[i + 1];
    }
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/**
 * Einen Text in der Handschrift setzen (Maße in mm wie in der App, Grundlinie der ersten Zeile bei y = 0).
 * o: { cap (mm), breite (mm), zeilen (Zeilenabstand mm), seed, mess (0..1), slant, letter, word, align }
 */
export function setze(font, text, o = {}) {
  const cap = o.cap ?? 5;
  const spacing = o.zeilen ?? cap * 1.9;
  const breite = o.breite ?? 400;
  const geo = { spacing, left: 0, right: breite, bottom: 1e5, firstBaseline: spacing };
  const res = layoutText(text, font, {
    page: { w: breite, h: 1e5 },
    geo,
    capHeight: cap,
    messiness: o.mess ?? 0.35,
    slant: o.slant ?? 0,
    letterSpacing: o.letter ?? 1,
    wordSpacing: o.word ?? 1,
    seed: o.seed ?? 7,
    align: o.align || 'left',
  });
  const strokes = res.pages.flatMap((p) => p.strokes).map((s) => {
    const m = s.slice();
    for (let i = 1; i < m.length; i += 3) m[i] -= spacing;
    if (s.color) m.color = s.color;
    return m;
  });
  return { strokes, missing: res.missing, lines: res.lines };
}

/** Striche verschieben/skalieren (neues Feld) */
export function bewege(strokes, dx, dy, k = 1) {
  return strokes.map((s) => {
    const m = new Array(s.length);
    for (let i = 0; i < s.length; i += 3) {
      m[i] = (s[i] + dx) * k;
      m[i + 1] = (s[i + 1] + dy) * k;
      m[i + 2] = s[i + 2];
    }
    if (s.color) m.color = s.color;
    return m;
  });
}

function laengen(s) {
  const n = pts(s);
  const L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(s[i * 3] - s[i * 3 - 3], s[i * 3 + 1] - s[i * 3 - 2]));
  return L;
}

/**
 * Zeitplan zum Schreiben: Striche nacheinander, Dauer ∝ Länge, Absetzen (Weg zum nächsten Strich) schneller.
 * o.reihenfolge: 'original' | 'zeilen' (oben → unten, links → rechts)
 */
export function plane(strokes, o = {}) {
  const lift = o.lift ?? 0.35;
  const list = strokes.slice();
  if (o.reihenfolge === 'zeilen') {
    const c = (s) => {
      const r = rahmen([s]);
      return [r.y0 + r.h / 2, r.x0];
    };
    const rowH = o.zeile ?? 6;
    list.sort((a, b) => {
      const [ay, ax] = c(a), [by, bx] = c(b);
      const ra = Math.round(ay / rowH), rb = Math.round(by / rowH);
      return ra - rb || ax - bx;
    });
  }
  const items = [];
  let t = 0;
  let prev = null;
  for (const s of list) {
    const L = laengen(s);
    const len = L[L.length - 1];
    if (prev) t += Math.hypot(s[0] - prev[0], s[1] - prev[1]) * lift + (o.pause ?? 0);
    items.push({ s, L, len, t0: t, t1: t + Math.max(len, o.minLen ?? 0.2) });
    t = items[items.length - 1].t1;
    prev = [s[s.length - 3], s[s.length - 2]];
  }
  const total = t || 1;
  for (const it of items) {
    it.k0 = it.t0 / total;
    it.k1 = it.t1 / total;
  }
  return { items, total };
}

function teilstrich(it, f) {
  const s = it.s;
  if (f >= 1) return s;
  const want = it.len * f;
  const L = it.L;
  let i = 1;
  while (i < L.length && L[i] < want) i++;
  if (i >= L.length) return s;
  const g = (want - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1]);
  const out = s.slice(0, i * 3);
  out.push(s[i * 3 - 3] + (s[i * 3] - s[i * 3 - 3]) * g, s[i * 3 - 2] + (s[i * 3 + 1] - s[i * 3 - 2]) * g, s[i * 3 + 2]);
  return out;
}

function pfad(ctx, s, k, ox, oy) {
  const q = toQuads(s);
  ctx.moveTo(ox + q.start[0] * k, oy + q.start[1] * k);
  for (const [cx, cy, x, y] of q.segs) ctx.quadraticCurveTo(ox + cx * k, oy + cy * k, ox + x * k, oy + y * k);
}

/**
 * Geplante Striche bis zum Fortschritt p (0..1) zeichnen.
 * o: { k (px je mm), x, y (Ursprung px), breite (px), farbe, weg (Set von Strich-Objekten, die ausgelassen werden) }
 * Rückgabe: Stiftspitze { x, y, schreibt } in px oder null
 */
export function zeichne(ctx, plan, p, o) {
  const { k, x = 0, y = 0, breite = 3, farbe = '#1f2f6b' } = o;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = breite;
  let tip = null;
  const groups = new Map();
  for (const it of plan.items) {
    if (p <= it.k0) {
      if (!tip) tip = { x: x + it.s[0] * k, y: y + it.s[1] * k, schreibt: false };
      break;
    }
    if (o.weg && o.weg.has(it.s)) continue;
    const f = p >= it.k1 ? 1 : (p - it.k0) / Math.max(1e-9, it.k1 - it.k0);
    const part = teilstrich(it, f);
    const c = it.s.color || farbe;
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(part);
    if (f < 1) tip = { x: x + part[part.length - 3] * k, y: y + part[part.length - 2] * k, schreibt: true };
  }
  for (const [c, list] of groups) {
    ctx.strokeStyle = c;
    ctx.beginPath();
    for (const s of list) pfad(ctx, s, k, x, y);
    ctx.stroke();
  }
  ctx.restore();
  if (!tip && plan.items.length && p >= 1) {
    const s = plan.items[plan.items.length - 1].s;
    tip = { x: x + s[s.length - 3] * k, y: y + s[s.length - 2] * k, schreibt: false };
  }
  return tip;
}

/** Alle Striche ganz zeichnen */
export function zeichneAlle(ctx, strokes, o) {
  const { k, x = 0, y = 0, breite = 3, farbe = '#1f2f6b' } = o;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = breite;
  const groups = new Map();
  for (const s of strokes) {
    if (o.weg && o.weg.has(s)) continue;
    const c = s.color || farbe;
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(s);
  }
  for (const [c, list] of groups) {
    ctx.strokeStyle = c;
    ctx.beginPath();
    for (const s of list) pfad(ctx, s, k, x, y);
    ctx.stroke();
  }
  ctx.restore();
}
