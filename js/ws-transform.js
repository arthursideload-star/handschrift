// Antworten auf dem Arbeitsblatt von Hand korrigieren (wie ein Textfeld in GoodNotes):
// jede Antwort hat eine Transformation { dx, dy, sx, sy } relativ zu ihrem ursprünglichen Rahmen `bb`.
// Skaliert wird um die linke obere Ecke des Rahmens, danach verschoben. Alles in mm.
// Reine Mathematik ohne DOM, damit sie sich testen lässt.

export const IDENT = Object.freeze({ dx: 0, dy: 0, sx: 1, sy: 1 });
export const MIN_SCALE = 0.25, MAX_SCALE = 4;

const clampS = (s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
export const norm = (t) => ({ dx: t?.dx ?? 0, dy: t?.dy ?? 0, sx: t?.sx ?? 1, sy: t?.sy ?? 1 });
export const isIdentity = (t) => {
  const n = norm(t);
  return Math.abs(n.dx) < 1e-6 && Math.abs(n.dy) < 1e-6 && Math.abs(n.sx - 1) < 1e-6 && Math.abs(n.sy - 1) < 1e-6;
};

/** Striche (flache Tripel [x,y,pen,...]) transformieren. */
export function applyTransform(strokes, bb, t) {
  const { dx, dy, sx, sy } = norm(t);
  if (isIdentity(t)) return strokes;
  return strokes.map((s) =>
    Object.assign(s.map((v, i) => (i % 3 === 0 ? bb.x0 + (v - bb.x0) * sx + dx : i % 3 === 1 ? bb.y0 + (v - bb.y0) * sy + dy : v)), s.ghost && { ghost: true }),
  );
}

/** Rahmen der Antwort nach der Transformation. */
export function boxOf(bb, t) {
  const { dx, dy, sx, sy } = norm(t);
  return { x0: bb.x0 + dx, y0: bb.y0 + dy, x1: bb.x0 + (bb.x1 - bb.x0) * sx + dx, y1: bb.y0 + (bb.y1 - bb.y0) * sy + dy };
}

/** Transformation, die den Ursprungsrahmen `bb` auf den Rahmen `r` abbildet. */
export function fromBox(bb, r) {
  const w = Math.max(1e-6, bb.x1 - bb.x0), h = Math.max(1e-6, bb.y1 - bb.y0);
  return { dx: r.x0 - bb.x0, dy: r.y0 - bb.y0, sx: clampS((r.x1 - r.x0) / w), sy: clampS((r.y1 - r.y0) / h) };
}

/** Die acht Griffe; hx/hy: -1 links/oben, 0 Mitte, 1 rechts/unten. */
export const HANDLES = [
  { id: 'nw', hx: -1, hy: -1 }, { id: 'n', hx: 0, hy: -1 }, { id: 'ne', hx: 1, hy: -1 },
  { id: 'w', hx: -1, hy: 0 }, { id: 'e', hx: 1, hy: 0 },
  { id: 'sw', hx: -1, hy: 1 }, { id: 's', hx: 0, hy: 1 }, { id: 'se', hx: 1, hy: 1 },
];
export const handlePos = (r, h) => ({ x: h.hx < 0 ? r.x0 : h.hx > 0 ? r.x1 : (r.x0 + r.x1) / 2, y: h.hy < 0 ? r.y0 : h.hy > 0 ? r.y1 : (r.y0 + r.y1) / 2 });

/** Griff unter dem Punkt p (Radius rad in mm) oder null. Ecken haben Vorrang vor Seitenmitten. */
export function hitHandle(r, p, rad) {
  let best = null, bd = rad * rad;
  for (const h of HANDLES) {
    const q = handlePos(r, h);
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d <= bd) { best = h; bd = d; }
  }
  return best;
}

/**
 * Neuer Rahmen, wenn Griff `h` auf Punkt p gezogen wird; `r0` = Rahmen beim Anfassen.
 * Ecken skalieren gleichmäßig (größer/kleiner), Seitenmitten nur in einer Richtung (enger/breiter bzw. niedriger/höher).
 * Die gegenüberliegende Seite/Ecke bleibt fest. Mit lockRatio=false skalieren Ecken frei.
 */
export function resizeBox(r0, h, p, { minMm = 2, lockRatio = true } = {}) {
  const w0 = Math.max(minMm, r0.x1 - r0.x0), h0 = Math.max(minMm, r0.y1 - r0.y0);
  const ax = h.hx < 0 ? r0.x1 : r0.x0, ay = h.hy < 0 ? r0.y1 : r0.y0; // fester Anker
  let w = h.hx === 0 ? w0 : Math.max(minMm, h.hx > 0 ? p.x - r0.x0 : r0.x1 - p.x);
  let hh = h.hy === 0 ? h0 : Math.max(minMm, h.hy > 0 ? p.y - r0.y0 : r0.y1 - p.y);
  if (h.hx !== 0 && h.hy !== 0 && lockRatio) {
    const fx = w / w0, fy = hh / h0;
    const f = Math.abs(fx - 1) >= Math.abs(fy - 1) ? fx : fy;
    w = w0 * f;
    hh = h0 * f;
  }
  const x0 = h.hx < 0 ? ax - w : h.hx > 0 ? ax : r0.x0;
  const y0 = h.hy < 0 ? ay - hh : h.hy > 0 ? ay : r0.y0;
  return { x0, y0, x1: x0 + w, y1: y0 + hh };
}

/** Schritt-Änderungen für Knöpfe/Tastatur. Skaliert um die Mitte des Rahmens. */
export function scaleAbout(bb, t, fx, fy) {
  const r = boxOf(bb, t);
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  const w = (r.x1 - r.x0) * fx, h = (r.y1 - r.y0) * fy;
  return fromBox(bb, { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 });
}
export const nudge = (t, ddx, ddy) => ({ ...norm(t), dx: norm(t).dx + ddx, dy: norm(t).dy + ddy });

/** Kleinster Rahmen unter Punkt p (mit Rand pad), damit verschachtelte Antworten wählbar bleiben. */
export function pickAt(items, p, pad = 3) {
  let best = null, ba = Infinity;
  for (const it of items) {
    const r = it.box;
    if (p.x < r.x0 - pad || p.x > r.x1 + pad || p.y < r.y0 - pad || p.y > r.y1 + pad) continue;
    const a = (r.x1 - r.x0 + 2 * pad) * (r.y1 - r.y0 + 2 * pad);
    if (a <= ba) { best = it; ba = a; }
  }
  return best;
}

// ---------------------------------------------------------------- Textfeld-Modus (Umbruch)
// Für Antworten, die als Text in einem Rahmen stehen: ein Rahmen { x, y (Oberkante), w, k } in mm.
// Seitenpunkte ändern nur die Breite (der Text bricht neu um, Schriftgröße bleibt), Eckpunkte skalieren
// Schrift und Breite zusammen, Ziehen im Rahmen verschiebt – wie bei einem Textfeld in GoodNotes.
export const TEXT_HANDLES = HANDLES.filter((h) => h.hx !== 0); // keine Griffe oben/unten: die Höhe ergibt sich aus dem Text
export const K_MIN = 0.35, K_MAX = 3.5;
const clampK = (k) => Math.min(K_MAX, Math.max(K_MIN, k));

/** Sichtbarer Rahmen eines Textfelds; `bottom` = unterste Strichkante des gesetzten Textes. */
export const textFrame = (ov, bottom) => ({ x0: ov.x, x1: ov.x + ov.w, y0: ov.y, y1: Math.max(ov.y + 2, bottom) });

export function hitTextHandle(frame, p, rad) {
  let best = null, bd = rad * rad;
  for (const h of TEXT_HANDLES) {
    const q = handlePos(frame, h);
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d <= bd) { best = h; bd = d; }
  }
  return best;
}

/** Neuer Rahmen beim Ziehen von Griff h auf p. frame0/ov0 = Zustand beim Anfassen, capMm = Zeilenhöhe-Maß für die Mindestbreite. */
export function resizeText(ov0, frame0, h, p, capMm = 4) {
  const minW = Math.max(6, capMm * 2.2);
  const w0 = ov0.w, hh0 = frame0.y1 - frame0.y0;
  if (h.hy === 0) {
    // Seite: nur Breite; gegenüberliegende Kante bleibt
    const w = Math.max(minW, h.hx > 0 ? p.x - ov0.x : ov0.x + w0 - p.x);
    return { ...ov0, w, x: h.hx > 0 ? ov0.x : ov0.x + w0 - w };
  }
  // Ecke: Schrift und Breite gemeinsam
  const wn = h.hx > 0 ? p.x - ov0.x : ov0.x + w0 - p.x;
  const hn = h.hy > 0 ? p.y - ov0.y : frame0.y1 - p.y;
  const fx = wn / w0, fy = hn / Math.max(1, hh0);
  const f = Math.abs(fx - 1) >= Math.abs(fy - 1) ? fx : fy;
  const k = clampK(ov0.k * f), fe = k / ov0.k;
  const w = w0 * fe;
  return { ...ov0, k, w, x: h.hx > 0 ? ov0.x : ov0.x + w0 - w, y: h.hy > 0 ? ov0.y : frame0.y1 - hh0 * fe };
}

/** Knopf-/Tastaturschritte. */
export function textOp(ov, op) {
  if (op.scale) {
    const k = clampK(ov.k * op.scale), f = k / ov.k;
    return { ...ov, k, w: ov.w * f };
  }
  if (op.width) return { ...ov, w: Math.max(6, ov.w * op.width) };
  if (op.move) return { ...ov, x: ov.x + op.move[0], y: ov.y + op.move[1] };
  return ov;
}

/** Y-Verschiebung, damit die erste Grundlinie auf einer gedruckten Linie landet (sonst 0). */
export function snapBaseline(baseline, lines, tol = 1.4) {
  let best = 0, bd = tol;
  for (const y of lines) {
    const d = Math.abs(y - baseline);
    if (d <= bd) { bd = d; best = y - baseline; }
  }
  return best;
}
