// Lokale Texterkennung mit PaddleOCR PP-OCRv6 (Apache-2.0) über ONNX Runtime.
// Der Kern hier braucht kein DOM: er läuft im Browser (Web Worker, ONNX Runtime Web) und in Node (Tests).
// Ablauf: Textzeilen finden (DB-Detektor, bei dunklen Tafeln auf dem invertierten Bild) → jede Zeile ausschneiden und
// gerade ziehen → lesen (CTC-Erkenner; unsichere Zeilen liest ein zweiter, größerer Erkenner noch einmal, beide Ausgaben
// werden gemittelt) → Zeilen in Lesereihenfolge bringen (Bereiche/Spalten der Tafel) → Wörter mit Sicherheitswerten.
// Es wird nichts erfunden: jedes Zeichen kommt aus dem Erkenner; unsichere Wörter behalten ihren Sicherheitswert,
// damit die Gliederung sie als [?…?] markieren kann.

// ------------------------------------------------------------------ Bild → Tensor
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Bilinear abtasten mit Überabtastung (n×n Punkte je Zielpixel) – verkleinert ohne Treppen/Alias.
 * Abbildung Ziel (u,v) → Quelle: p = o + u·ex + v·ey (affin; deckt Skalieren und gedrehte Zeilen ab).
 * Schreibt planare Kanäle in `out` (Float32Array, 3·W·H) über `norm(r,g,b,c)`.
 */
function sampleAffine(rgba, w, h, o, ex, ey, W, H, n, out, outW, offX, map) {
  const inv = 1 / (n * n);
  const plane = outW * H;
  const W1 = w - 1, H1 = h - 1;
  for (let v = 0; v < H; v++) {
    for (let u = 0; u < W; u++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < n; sy++) {
        const fv = v + (sy + 0.5) / n;
        for (let sx = 0; sx < n; sx++) {
          const fu = u + (sx + 0.5) / n;
          let x = o[0] + fu * ex[0] + fv * ey[0] - 0.5;
          let y = o[1] + fu * ex[1] + fv * ey[1] - 0.5;
          x = x < 0 ? 0 : x > W1 ? W1 : x;
          y = y < 0 ? 0 : y > H1 ? H1 : y;
          const x0 = x | 0, y0 = y | 0;
          const x1 = x0 < W1 ? x0 + 1 : x0, y1 = y0 < H1 ? y0 + 1 : y0;
          const fx = x - x0, fy = y - y0;
          const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          r += rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
          g += rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
          b += rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;
        }
      }
      const k = v * outW + u + offX;
      // PaddleOCR arbeitet in BGR-Reihenfolge: Kanal 0 = Blau
      out[k] = map(b * inv, 0);
      out[k + plane] = map(g * inv, 1);
      out[k + 2 * plane] = map(r * inv, 2);
    }
  }
}

const DET_MEAN = [0.406, 0.456, 0.485]; // in BGR-Reihenfolge (wie das Modell trainiert wurde)
const DET_STD = [0.225, 0.224, 0.229];
const detNorm = (v, c) => (v / 255 - DET_MEAN[c]) / DET_STD[c];
const detNormInv = (v, c) => ((255 - v) / 255 - DET_MEAN[c]) / DET_STD[c];
const recNorm = (v) => v / 127.5 - 1;

/**
 * Detektor-Eingabe: Bild auf höchstens `maxSide` verkleinern, Seiten auf Vielfache von 32.
 * `invert`: Farben umkehren (helle Kreide auf dunkler Tafel → dunkle Schrift auf hellem Grund, wie die Trainingsbilder
 * des Detektors). An den 18 echten Tafelfotos fand der Detektor so deutlich mehr Zeilen (Zeichenfehler 25,2 → 21,2 %).
 * @returns {{ data: Float32Array, rw:number, rh:number, sx:number, sy:number }}
 */
export function detInput(rgba, w, h, maxSide = 1600, { invert = false } = {}) {
  const k = Math.min(1, maxSide / Math.max(w, h));
  const rw = Math.max(32, Math.round((w * k) / 32) * 32);
  const rh = Math.max(32, Math.round((h * k) / 32) * 32);
  const data = new Float32Array(3 * rw * rh);
  const n = Math.max(1, Math.min(4, Math.ceil(Math.max(w / rw, h / rh) - 0.01)));
  sampleAffine(rgba, w, h, [0, 0], [w / rw, 0], [0, h / rh], rw, rh, n, data, rw, 0, invert ? detNormInv : detNorm);
  return { data, rw, rh, sx: rw / w, sy: rh / h };
}

// ------------------------------------------------------------------ Geometrie
function cross(o, a, b) {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}
/** Konvexe Hülle (Monotone Chain). */
export function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lo = [], up = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
/** Kleinstes umschließendes (gedrehtes) Rechteck einer Hülle: { cx, cy, w, h, angle } (w entlang angle). */
export function minAreaRect(hull) {
  if (hull.length === 1) return { cx: hull[0][0], cy: hull[0][1], w: 0, h: 0, angle: 0 };
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of hull) {
      const pu = p[0] * ux + p[1] * uy, pv = -p[0] * uy + p[1] * ux;
      if (pu < minU) minU = pu;
      if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv;
      if (pv > maxV) maxV = pv;
    }
    const area = (maxU - minU) * (maxV - minV);
    if (!best || area < best.area - 1e-9) best = { area, ux, uy, minU, maxU, minV, maxV };
  }
  if (!best) return { cx: hull[0][0], cy: hull[0][1], w: 0, h: 0, angle: 0 };
  let { ux, uy, minU, maxU, minV, maxV } = best;
  let w = maxU - minU, h = maxV - minV;
  const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
  const cx = cu * ux - cv * uy, cy = cu * uy + cv * ux;
  let angle = Math.atan2(uy, ux);
  // Winkel auf (-45°, 45°] normieren, damit w die „waagerechte“ Seite ist
  while (angle > Math.PI / 4) (angle -= Math.PI / 2), ([w, h] = [h, w]);
  while (angle <= -Math.PI / 4) (angle += Math.PI / 2), ([w, h] = [h, w]);
  return { cx, cy, w, h, angle };
}
/** Ecken eines gedrehten Rechtecks in der Reihenfolge oben-links, oben-rechts, unten-rechts, unten-links. */
export function rectCorners({ cx, cy, w, h, angle }) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const ex = [(c * w) / 2, (s * w) / 2], ey = [(-s * h) / 2, (c * h) / 2];
  return [
    [cx - ex[0] - ey[0], cy - ex[1] - ey[1]],
    [cx + ex[0] - ey[0], cy + ex[1] - ey[1]],
    [cx + ex[0] + ey[0], cy + ex[1] + ey[1]],
    [cx - ex[0] + ey[0], cy - ex[1] + ey[1]],
  ];
}

// ------------------------------------------------------------------ DB-Nachbearbeitung
/**
 * Wahrscheinlichkeitskarte des Detektors → Textzeilen-Rechtecke (wie PaddleOCR DBPostProcess, score_mode „fast“).
 * @param {Float32Array} prob  Karte (pw×ph, Werte 0…1)
 * @returns {{ rect:{cx,cy,w,h,angle}, score:number, area:number }[]} Koordinaten in Karten-Pixeln
 */
export function dbBoxes(prob, pw, ph, { thresh = 0.2, boxThresh = 0.45, unclip = 1.4, minSize = 3, maxCandidates = 3000 } = {}) {
  const n = pw * ph;
  const lab = new Uint8Array(n);
  const stack = new Int32Array(n);
  const rowMin = new Int32Array(ph).fill(-1), rowMax = new Int32Array(ph);
  const out = [];
  for (let start = 0; start < n && out.length < maxCandidates; start++) {
    if (lab[start] || prob[start] <= thresh) continue;
    // Flutfüllung (8er-Nachbarschaft), je Zeile linker und rechter Rand
    let sp = 0;
    stack[sp++] = start;
    lab[start] = 1;
    let y0 = ph, y1 = -1, cnt = 0;
    while (sp) {
      const i = stack[--sp];
      const x = i % pw, y = (i / pw) | 0;
      cnt++;
      if (rowMin[y] < 0) (rowMin[y] = x), (rowMax[y] = x);
      else {
        if (x < rowMin[y]) rowMin[y] = x;
        if (x > rowMax[y]) rowMax[y] = x;
      }
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= ph) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= pw) continue;
          const j = yy * pw + xx;
          if (!lab[j] && prob[j] > thresh) {
            lab[j] = 1;
            stack[sp++] = j;
          }
        }
      }
    }
    const pts = [];
    for (let y = y0; y <= y1; y++) {
      if (rowMin[y] < 0) continue;
      pts.push([rowMin[y], y], [rowMax[y] + 1, y], [rowMin[y], y + 1], [rowMax[y] + 1, y + 1]);
      rowMin[y] = -1;
    }
    if (cnt < 2) continue;
    const r = minAreaRect(convexHull(pts));
    if (Math.min(r.w, r.h) < minSize) continue;
    const score = rectMean(prob, pw, ph, r);
    if (score < boxThresh) continue;
    // „unclip“: Rechteck um d = Fläche·Verhältnis/Umfang vergrößern (DB schrumpft die Textflächen beim Training)
    const d = (r.w * r.h * unclip) / (2 * (r.w + r.h));
    const big = { ...r, w: r.w + 2 * d, h: r.h + 2 * d };
    if (Math.min(big.w, big.h) < minSize + 2) continue;
    out.push({ rect: big, score, area: cnt });
  }
  return out;
}

/** Mittlere Wahrscheinlichkeit innerhalb eines gedrehten Rechtecks. */
function rectMean(prob, pw, ph, r) {
  const cs = rectCorners(r);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of cs) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  x0 = clamp(Math.floor(x0), 0, pw - 1);
  x1 = clamp(Math.ceil(x1), 0, pw - 1);
  y0 = clamp(Math.floor(y0), 0, ph - 1);
  y1 = clamp(Math.ceil(y1), 0, ph - 1);
  const c = Math.cos(r.angle), s = Math.sin(r.angle);
  const hw = r.w / 2 + 0.5, hh = r.h / 2 + 0.5;
  let sum = 0, cnt = 0;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - r.cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - r.cx;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      if (u >= -hw && u <= hw && v >= -hh && v <= hh) {
        sum += prob[y * pw + x];
        cnt++;
      }
    }
  }
  return cnt ? sum / cnt : 0;
}

// ------------------------------------------------------------------ Erkennung (CTC)
export const REC_H = 48;

/**
 * Eine Zeile (Viereck tl,tr,br,bl im Bild) gerade ausschneiden und auf Höhe 48 bringen.
 * @returns {{ W:number, write:(out:Float32Array, outW:number, offX:number)=>void }}
 */
export function recCrop(rgba, w, h, quad, { maxW = 2400 } = {}) {
  const [tl, tr, , bl] = quad;
  const cw = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
  const ch = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  const W = clamp(Math.round((REC_H * cw) / Math.max(1, ch)), 8, maxW);
  const ex = [(tr[0] - tl[0]) / W, (tr[1] - tl[1]) / W];
  const ey = [(bl[0] - tl[0]) / REC_H, (bl[1] - tl[1]) / REC_H];
  const n = Math.max(1, Math.min(4, Math.ceil(ch / REC_H - 0.01)));
  return { W, write: (out, outW, offX) => sampleAffine(rgba, w, h, tl, ex, ey, W, REC_H, n, out, outW, offX, recNorm) };
}

/**
 * CTC-Ausgabe einer Zeile dekodieren (gierig): Index 0 = Leer, 1…N = Wörterbuch, N+1 = Leerzeichen.
 * @param {Float32Array} probs  T×C (Softmax)
 * @returns {{ text:string, conf:number, chars:{c:string, p:number, t:number}[] }}
 */
export function ctcDecode(probs, T, C, dict, offset = 0, mask = null) {
  const chars = [];
  let prev = -1;
  for (let t = 0; t < T; t++) {
    const base = offset + t * C;
    let best = 0, bp = probs[base];
    for (let c = 1; c < C; c++) {
      const v = probs[base + c];
      if (v > bp && (!mask || mask[c])) (bp = v), (best = c);
    }
    if (best !== 0 && best !== prev) {
      const ch = best === C - 1 || best > dict.length ? ' ' : dict[best - 1];
      chars.push({ c: ch, p: bp, t });
    } else if (best !== 0 && best === prev && chars.length) {
      // gleiches Zeichen über mehrere Zeitschritte: höchste Sicherheit merken
      const last = chars[chars.length - 1];
      if (bp > last.p) last.p = bp;
    }
    prev = best;
  }
  // Leerzeichen am Rand und doppelte Leerzeichen entfernen
  const keep = [];
  for (const ch of chars) {
    if (ch.c === ' ' && (!keep.length || keep[keep.length - 1].c === ' ')) continue;
    keep.push(ch);
  }
  while (keep.length && keep[keep.length - 1].c === ' ') keep.pop();
  const real = keep.filter((x) => x.c !== ' ');
  const conf = real.length ? real.reduce((a, x) => a + x.p, 0) / real.length : 0;
  return { text: keep.map((x) => x.c).join(''), conf, chars: keep };
}

/** Zeichen mit Zeitschritten → Wörter mit x-Bereich (Anteile 0…1 der Zeilenbreite) und Sicherheit. */
export function charsToWords(chars, T) {
  const words = [];
  let cur = null;
  for (const ch of chars) {
    if (ch.c === ' ') {
      if (cur) words.push(cur);
      cur = null;
      continue;
    }
    if (!cur) cur = { text: '', ps: [], t0: ch.t, t1: ch.t };
    cur.text += ch.c;
    cur.ps.push(ch.p);
    cur.t1 = ch.t;
  }
  if (cur) words.push(cur);
  return words.map((wd) => ({
    text: wd.text,
    conf: Math.min(...wd.ps),
    mean: wd.ps.reduce((a, b) => a + b, 0) / wd.ps.length,
    f0: Math.max(0, (wd.t0 - 0.5) / T),
    f1: Math.min(1, (wd.t1 + 1.5) / T),
  }));
}

/**
 * Welche Zeichen darf der Erkenner auf einer (deutschsprachigen) Tafel ausgeben? Lateinische Schrift mit Umlauten,
 * Griechisch/Kyrillisch, Satzzeichen, Hoch-/Tiefzahlen, Pfeile, Mathematik- und Technikzeichen. Chinesisch, Japanisch,
 * Koreanisch usw. werden ausgeblendet: das Modell kennt sie, auf unseren Tafeln wären sie aber immer Fehllesungen.
 * @returns {Uint8Array} Maske über die Ausgabeklassen (0 = Leer und letzte Klasse = Leerzeichen sind erlaubt)
 */
export function latinMask(dict) {
  const ok = (cp) =>
    (cp >= 0x20 && cp < 0x250) || // Latein inkl. Umlaute, ß, Akzente
    (cp >= 0x370 && cp < 0x500) || // Griechisch, Kyrillisch
    (cp >= 0x2000 && cp < 0x2400) || // Satzzeichen, Hoch/Tief, Währung, Buchstabenartige, Zahlformen, Pfeile, Mathematik, Technik
    (cp >= 0x2460 && cp < 0x2500) || // ① …
    (cp >= 0x25a0 && cp < 0x2600) || // geometrische Formen
    (cp >= 0x2713 && cp <= 0x2717) || // ✓ ✗
    (cp >= 0x27e8 && cp <= 0x27ef); // ⟨ ⟩
  const m = new Uint8Array(dict.length + 2);
  m[0] = 1;
  m[dict.length + 1] = 1;
  dict.forEach((ch, i) => (m[i + 1] = ok(ch.codePointAt(0)) ? 1 : 0));
  return m;
}

// ------------------------------------------------------------------ Lesereihenfolge
const box4 = (q) => {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/**
 * Erkannte Stücke → Zeilen in Lesereihenfolge.
 * Stücke derselben Zeile (gleiche Höhe, kleiner Abstand) werden verbunden; die Tafel wird rekursiv an
 * breiten Lücken in Bereiche geteilt (XY-Schnitt), damit Spalten nacheinander gelesen werden.
 * @param {{ quad:number[][], text:string, conf:number, words:object[] }[]} items
 * @returns {{ text, conf, x0,y0,x1,y1, region:number, words:{text,conf,x0,y0,x1,y1}[] }[]}
 */
export function assembleLines(items, { joinGap = 0.8, minGutter = 0.9, minBreak = 0.8 } = {}) {
  const segs = items
    .filter((it) => it.text && it.text.trim())
    .map((it) => {
      const b = box4(it.quad);
      const [tl, tr, br, bl] = it.quad;
      const words = (it.words || []).map((wd) => {
        // Wortbereich entlang der Zeile in Bildkoordinaten
        const lerp = (a, b2, f) => [a[0] + (b2[0] - a[0]) * f, a[1] + (b2[1] - a[1]) * f];
        const q = [lerp(tl, tr, wd.f0), lerp(tl, tr, wd.f1), lerp(bl, br, wd.f1), lerp(bl, br, wd.f0)];
        return { text: wd.text, conf: wd.conf, mean: wd.mean, ...box4(q) };
      });
      return { ...b, h: Math.hypot(bl[0] - tl[0], bl[1] - tl[1]), cy: (b.y0 + b.y1) / 2, text: it.text.trim(), conf: it.conf, words };
    });
  if (!segs.length) return [];
  const hs = segs.map((s) => s.h).sort((a, b) => a - b);
  const medH = hs[Math.floor(hs.length / 2)] || 1;

  // 1) Bereiche (rekursiver XY-Schnitt an Lücken, die breiter als minGutter·Zeilenhöhe sind)
  const regions = [];
  const cut = (list, depth) => {
    if (list.length <= 1 || depth > 12) return regions.push(list);
    const tryAxis = (axis) => {
      const a0 = axis ? 'y0' : 'x0', a1 = axis ? 'y1' : 'x1';
      const sorted = list.slice().sort((p, q) => p[a0] - q[a0]);
      let reach = sorted[0][a1];
      let best = null;
      for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i][a0] - reach;
        if (gap > (best ? best.gap : 0)) best = { gap, at: i, pos: (reach + sorted[i][a0]) / 2 };
        reach = Math.max(reach, sorted[i][a1]);
      }
      return best && { ...best, sorted };
    };
    const vx = tryAxis(0), hy = tryAxis(1);
    const gx = vx && vx.gap >= minGutter * medH ? vx : null;
    const gy = hy && hy.gap >= minBreak * medH ? hy : null;
    // Spalten zuerst (Tafelflügel/Bereiche nebeneinander), sonst waagerechte Blöcke
    const pick = gx || gy;
    if (!pick) return regions.push(list);
    cut(pick.sorted.slice(0, pick.at), depth + 1);
    cut(pick.sorted.slice(pick.at), depth + 1);
  };
  cut(segs, 0);

  // 2) In jedem Bereich: Stücke zu Zeilen verbinden (überlappende Höhe), Zeilen von oben nach unten
  const lines = [];
  regions.forEach((list, ri) => {
    const rows = [];
    for (const s of list.slice().sort((a, b) => a.cy - b.cy || a.x0 - b.x0)) {
      let row = null;
      for (const r of rows) {
        const ov = Math.min(r.y1, s.y1) - Math.max(r.y0, s.y0);
        const hmin = Math.min(r.y1 - r.y0, s.y1 - s.y0);
        if (ov > 0.5 * hmin && Math.abs(r.cy - s.cy) < 0.7 * Math.max(r.h, s.h)) {
          row = r;
          break;
        }
      }
      if (row) {
        row.segs.push(s);
        row.y0 = Math.min(row.y0, s.y0);
        row.y1 = Math.max(row.y1, s.y1);
        row.cy = (row.y0 + row.y1) / 2;
        row.h = Math.max(row.h, s.h);
      } else rows.push({ segs: [s], y0: s.y0, y1: s.y1, cy: s.cy, h: s.h });
    }
    rows.sort((a, b) => a.cy - b.cy);
    for (const r of rows) {
      const ss = r.segs.sort((a, b) => a.x0 - b.x0);
      // weit auseinanderliegende Stücke einer Zeile bleiben getrennte Zeilen (eigene Bereiche innerhalb der Zeile)
      let group = [ss[0]];
      const flush = () => {
        const words = group.flatMap((g) => g.words.length ? g.words : [{ text: g.text, conf: g.conf, x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 }]);
        const confs = group.map((g) => g.conf);
        lines.push({
          text: group.map((g) => g.text).join(' '),
          conf: confs.reduce((a, b) => a + b, 0) / confs.length,
          x0: Math.min(...group.map((g) => g.x0)),
          y0: Math.min(...group.map((g) => g.y0)),
          x1: Math.max(...group.map((g) => g.x1)),
          y1: Math.max(...group.map((g) => g.y1)),
          h: Math.max(...group.map((g) => g.h)),
          region: ri,
          words,
        });
      };
      for (let i = 1; i < ss.length; i++) {
        const gap = ss[i].x0 - group[group.length - 1].x1;
        if (gap > joinGap * medH) {
          flush();
          group = [ss[i]];
        } else group.push(ss[i]);
      }
      flush();
    }
  });
  return lines;
}

// ------------------------------------------------------------------ Zwei Detektionen bereichsweise zusammenführen
/** Mittlere Zeichensicherheit einer Lesung (0…1; über alle Zeichen der Wörter). */
function meanConf(it) {
  let n = 0, s = 0;
  for (const w of it.words || []) (n += w.text.length), (s += w.mean * w.text.length);
  return n ? s / n : 0;
}

/**
 * Textstellen aus zwei Detektionen desselben Bildes (z. B. Original und invertiert) bereichsweise wählen.
 * Überlappende Stellen beider Seiten bilden eine Gruppe; je Gruppe gewinnt die Seite, die mehr sicher gelesene Zeichen
 * liefert (Wörter mit mittlerer Sicherheit ≥ `good`), bei Gleichstand die erste. Stellen ohne Gegenstück zählen, wenn
 * sie im Mittel mindestens `solo` sicher gelesen sind. Es wird nur ausgewählt – nichts verändert oder ergänzt.
 * @param {{quad:number[][], text:string, words:{text:string, mean:number}[]}[]} a  Lesungen der ersten Detektion
 * @param {typeof a} b  Lesungen der zweiten Detektion
 * @returns {typeof a}
 */
export function chooseRegions(a, b, { cont = 0.3, solo = 0.5, good = 0.9 } = {}) {
  const all = [...a.map((it) => ({ it, side: 0 })), ...b.map((it) => ({ it, side: 1 }))];
  const bb = all.map((x) => box4(x.it.quad));
  const area = (r) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
  const parent = all.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < a.length; i++) {
    for (let j = a.length; j < all.length; j++) {
      const A = bb[i], B = bb[j];
      const iw = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), ih = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      if (iw <= 0 || ih <= 0) continue;
      // Anteil der kleineren Box, der in der anderen liegt
      if ((iw * ih) / (Math.min(area(A), area(B)) || 1) > cont) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  all.forEach((x, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(x);
  });
  const quality = (it) => (it.words || []).reduce((s, w) => s + (w.mean >= good ? w.text.length : 0), 0);
  const out = [];
  for (const g of groups.values()) {
    const ga = g.filter((x) => x.side === 0), gb = g.filter((x) => x.side === 1);
    if (!ga.length || !gb.length) {
      for (const x of g) if (meanConf(x.it) >= solo) out.push(x.it);
      continue;
    }
    const qa = ga.reduce((s, x) => s + quality(x.it), 0), qb = gb.reduce((s, x) => s + quality(x.it), 0);
    for (const x of qb > qa ? gb : ga) out.push(x.it);
  }
  return out;
}

// ------------------------------------------------------------------ Motor
/**
 * Erkenner-Läufe je Zeile zusammenführen: die Lesung mit der höheren mittleren Zeichensicherheit gewinnt.
 * Beide Lesungen stammen vom Bild (verschiedene Erkenner), es wird nichts gemischt oder ergänzt.
 * @param {{text:string, conf:number}[]} first  Lesungen des ersten Erkenners (alle Zeilen)
 * @param {number[]} idx  Zeilen, die der zweite Erkenner gelesen hat
 * @param {{text:string, conf:number}[]} second  dessen Lesungen (gleiche Reihenfolge wie idx)
 * @returns {number} wie oft die zweite Lesung übernommen wurde
 */
export function pickReadings(first, idx, second) {
  let used = 0;
  idx.forEach((i, k) => {
    const b = second[k];
    if (b && b.text && b.conf > first[i].conf) {
      first[i] = b;
      used++;
    }
  });
  return used;
}

/**
 * Spalten der Erkenner-Ausgabe, die ctcDecode (mit Maske) überhaupt wählen kann: Leer (0), erlaubte Zeichen, Leerzeichen
 * (C−1). Nur diese werden zum Mitteln aufbewahrt – das Ergebnis ist dasselbe wie mit allen Spalten (gleiche Reihenfolge,
 * gleiche Gleichstand-Regel), braucht aber bei PP-OCRv6 rund 15× weniger Speicher (1208 statt 18710 Spalten).
 * @returns {{ cols: Int32Array, dict: string[] }}  dict: Zeichen der Spalten 1…K−2 (für ctcDecode mit K Spalten)
 */
export function keptColumns(C, dict, mask = null) {
  const use = mask && mask.length === C ? mask : null;
  const cols = [];
  for (let c = 0; c < C; c++) if (c === 0 || c === C - 1 || !use || use[c]) cols.push(c);
  return { cols: Int32Array.from(cols), dict: cols.slice(1, -1).map((c) => (c > dict.length ? ' ' : dict[c - 1])) };
}

/** Zeitschritte einer Zeile (ab `off`, T×C) auf die Spalten `cols` verkleinert kopieren. */
export function compactRows(data, off, T, C, cols) {
  const K = cols.length, out = new Float32Array(T * K);
  for (let t = 0; t < T; t++) {
    const b = off + t * C, o = t * K;
    for (let j = 0; j < K; j++) out[o + j] = data[b + cols[j]];
  }
  return out;
}

/**
 * Zwei Erkenner-Ausgaben derselben Zeile Zeitschritt für Zeitschritt gewichtet mitteln und dekodieren
 * ((1−w)·a + w·b). Beide PP-OCRv6-Erkenner haben dieselbe Schrittweite (8 Pixel je Zeitschritt) und dasselbe
 * Wörterbuch; verschieden breit aufgefüllte Stapel ändern nur die Zahl der Schritte → gemeinsame Schritte nehmen.
 * Jedes Zeichen bleibt eines, das beide Erkenner an dieser Stelle für möglich halten; nichts wird ergänzt.
 * @param {{T:number, data:Float32Array}} a  erste Ausgabe (kompakt, K Spalten)
 * @param {{T:number, data:Float32Array}} b  zweite Ausgabe (kompakt, gleiche Spalten)
 */
export function mixDecode(a, b, w, kept) {
  const K = kept.cols.length, T = Math.min(a.T, b.T), p = new Float32Array(T * K);
  for (let j = 0; j < p.length; j++) p[j] = (1 - w) * a.data[j] + w * b.data[j];
  return ctcDecode(p, T, K, kept.dict, 0, null);
}

const nonSpace = (t) => t.replace(/\s/g, '').length;

/**
 * Lesungen des zweiten Erkenners einarbeiten. Hat er eine gemittelte Lesung geliefert, zählt diese – außer sie ist
 * deutlich kürzer als die längere Einzellesung (unter `guard` × deren Zeichenzahl): dann sind beim Mitteln Zeichen
 * verloren gegangen (die Erkenner setzen dasselbe Zeichen manchmal einen Zeitschritt versetzt, oder nur einer sieht
 * überhaupt etwas), und es zählt wie bisher die sicherere Einzellesung – lieber unsicher markiert als weggelassen.
 * Ohne gemittelte Lesung: wie pickReadings.
 * @param {object[]} first  Lesungen des ersten Erkenners (werden ersetzt)
 * @param {number[]} idx  Zeilen, die der zweite Erkenner gelesen hat
 * @param {{text, conf, words, own?:{text, conf, words}}[]} second  dessen Ergebnis (own = eigene Lesung, wenn gemittelt)
 * @returns {number} wie viele Lesungen sich geändert haben
 */
export function mergeReadings(first, idx, second, { guard = 0.5 } = {}) {
  let changed = 0;
  idx.forEach((i, k) => {
    const a = first[i], b = second[k];
    if (!b) return;
    const own = b.own || b;
    const pick = own.text && own.conf > a.conf ? own : a;
    let out = b.own ? b : pick;
    if (b.own && nonSpace(b.text) < guard * Math.max(nonSpace(a.text), nonSpace(own.text))) out = pick;
    if (out === a) return;
    if (out.text !== a.text) changed++;
    first[i] = { quad: a.quad, text: out.text, conf: out.conf, words: out.words };
  });
  return changed;
}

/**
 * @param {object} o
 * @param {any} o.ort  ONNX-Runtime-Modul (onnxruntime-web oder onnxruntime-node)
 * @param {any} o.det  InferenceSession des Detektors
 * @param {any} o.rec  InferenceSession des Erkenners
 * @param {any} [o.rec2]  zweiter, größerer Erkenner (PP-OCRv6 medium): liest die Zeilen noch einmal, bei denen der
 *   erste unter `rec2Below` mittlerer Sicherheit blieb; je Zeile werden beide Ausgaben gemittelt (mergeReadings). Entweder
 *   eine InferenceSession oder eine async Funktion, die sie erst bei Bedarf liefert (nach Zeilensuche und erstem Lesen –
 *   die Speicher-Spitze ist so deutlich geringer); liefert sie null, bleibt es bei der ersten Lesung (second = null)
 * @param {string[]} o.dict  Zeichenliste des Erkenners (beide PP-OCRv6-Erkenner haben dieselbe)
 * @param {number} [o.minRecW]  Zeilenbilder auf mindestens diese Breite auffüllen (wie PaddleOCR: 320 bei Höhe 48) –
 *   kurze Wörter und Einzelzeichen werden so deutlich besser gelesen
 * @param {number|null} [o.mixWeight]  Gewicht des zweiten Erkenners beim Mitteln der beiden Ausgaben (mergeReadings);
 *   null = nicht mitteln, nur die sicherere Lesung nehmen. 0,6 war an beiden Fotosätzen am besten: weniger Zeichenfehler
 *   und rund 60 % weniger unmarkiert falsche Wörter (wo die Erkenner uneins sind, sinkt die Sicherheit → Markierung)
 * @param {number} [o.mixGuard]  Sicherung gegen beim Mitteln verlorene Zeichen (mergeReadings `guard`)
 */
export function createEngine({ ort, det, rec, rec2 = null, dict, detOpts = {}, recBatch = 8, maxRecW = 2400, minRecW = 320, rec2Below = 0.98, mixWeight = 0.6, mixGuard = 0.5, mask = latinMask(dict) }) {
  const keptFor = new Map(); // Spaltenauswahl je Spaltenzahl C
  const kept = (C) => keptFor.get(C) || keptFor.set(C, keptColumns(C, dict, mask)).get(C);
  async function detect(img, { maxSide = 1600, invert = false } = {}) {
    const inp = detInput(img.data, img.width, img.height, maxSide, { invert });
    const t = new ort.Tensor('float32', inp.data, [1, 3, inp.rh, inp.rw]);
    const res = await det.run({ [det.inputNames[0]]: t });
    const out = res[det.outputNames[0]];
    const [, , ph, pw] = out.dims;
    const boxes = dbBoxes(out.data, pw, ph, detOpts);
    if (out.dispose) out.dispose();
    // zurück in Bildkoordinaten (Karte hat die Größe der Eingabe)
    const fx = img.width / pw, fy = img.height / ph;
    return boxes.map((b) => ({ quad: rectCorners(b.rect).map(([x, y]) => [x * fx, y * fy]), score: b.score }));
  }

  /**
   * Zeilen lesen. `keepBelow`: bei Lesungen unter dieser Sicherheit die (kompakte) Ausgabe als `probs` behalten.
   * `mixWith[i]`: frühere Lesung derselben Zeile mit `probs` → Ergebnis ist die gemittelte Lesung, die eigene steht in `own`.
   */
  async function recognize(img, quads, { onProgress, signal, session = rec, keepBelow = 0, mixWith = null } = {}) {
    const crops = quads.map((q, i) => ({ i, q, ...recCrop(img.data, img.width, img.height, q, { maxW: maxRecW }) }));
    const order = crops.slice().sort((a, b) => a.W - b.W);
    const results = new Array(crops.length);
    for (let s = 0; s < order.length; s += recBatch) {
      if (signal && signal.aborted) throw Object.assign(new Error('abgebrochen'), { code: 'aborted' });
      const batch = order.slice(s, s + recBatch);
      const maxW = Math.max(minRecW, ...batch.map((c) => c.W));
      const data = new Float32Array(batch.length * 3 * REC_H * maxW); // Rand = 0 (mittelgrau), wie PaddleOCR
      batch.forEach((c, k) => c.write(data.subarray(k * 3 * REC_H * maxW, (k + 1) * 3 * REC_H * maxW), maxW, 0));
      const t = new ort.Tensor('float32', data, [batch.length, 3, REC_H, maxW]);
      const res = await session.run({ [session.inputNames[0]]: t });
      const out = res[session.outputNames[0]];
      const [, T, C] = out.dims;
      batch.forEach((c, k) => {
        const off = k * T * C;
        const d = ctcDecode(out.data, T, C, dict, off, mask && mask.length === C ? mask : null);
        // Zeitschritte beziehen sich auf die aufgefüllte Breite maxW → auf die eigene Breite umrechnen
        const Tc = (T * c.W) / maxW;
        const r = { quad: c.q, text: d.text, conf: d.conf, words: charsToWords(d.chars, Tc) };
        const prev = mixWith && mixWith[c.i] && mixWith[c.i].probs;
        if (prev && prev.C === C && mixWeight != null) {
          const m = mixDecode(prev, { T, data: compactRows(out.data, off, T, C, kept(C).cols) }, mixWeight, kept(C));
          results[c.i] = { quad: c.q, text: m.text, conf: m.conf, words: charsToWords(m.chars, Tc), own: r };
        } else {
          if (d.conf < keepBelow) r.probs = { C, T, data: compactRows(out.data, off, T, C, kept(C).cols) };
          results[c.i] = r;
        }
      });
      if (out.dispose) out.dispose();
      onProgress && onProgress(Math.min(1, (s + batch.length) / order.length));
    }
    return results;
  }

  /**
   * Ganzes Bild lesen. `dark` (helle Kreide auf dunkler Tafel): zusätzlich auf dem invertierten Bild suchen und je
   * Bereich die besser lesbare Detektion nehmen (chooseRegions) – an den Tafelfotos fand mal die eine, mal die andere
   * mehr Zeilen; beide zusammen waren auf beiden Fotosätzen besser als jede allein.
   */
  async function read(img, { maxSide = 1600, dark = false, onProgress, signal } = {}) {
    const t0 = Date.now();
    const boxesO = await detect(img, { maxSide });
    const boxesI = dark ? await detect(img, { maxSide, invert: true }) : [];
    const t1 = Date.now();
    const nO = boxesO.length, nI = boxesI.length;
    // Fortschritt über alle Leseschritte: der zweite Erkenner braucht je Zeile etwa viermal so lange wie der erste;
    // bis feststeht, wie viele Zeilen er liest, wird mit 70 % gerechnet (Mittel an den Tafelfotos). Nie rückwärts.
    let shown = 0, n2 = rec2 ? Math.ceil(nO * 0.7) : 0;
    const report = (done1, done2) => {
      const p = (done1 + 4 * done2) / Math.max(1, nO + nI + 4 * n2);
      if (p > shown) shown = Math.min(1, p);
      onProgress && onProgress(shown);
    };
    // Ausgaben unsicherer Zeilen behalten, damit der zweite Erkenner mit ihnen mitteln kann (wenige MB je Foto)
    const keepBelow = rec2 && mixWeight != null ? rec2Below : 0;
    const itemsO = await recognize(img, boxesO.map((b) => b.quad), { signal, keepBelow, onProgress: (p) => report(p * nO, 0) });
    const itemsI = nI ? await recognize(img, boxesI.map((b) => b.quad), { signal, keepBelow, onProgress: (p) => report(nO + p * nI, 0) }) : [];
    const items = dark ? chooseRegions(itemsO, itemsI) : itemsO;
    const t2 = Date.now();
    let second = null;
    if (rec2) {
      const idx = [];
      items.forEach((it, i) => it.conf < rec2Below && idx.push(i));
      n2 = idx.length;
      const s2 = idx.length ? (typeof rec2 === 'function' ? await rec2() : rec2) : null;
      if (!idx.length) second = { lines: 0, used: 0 };
      else if (s2) {
        const items2 = await recognize(img, idx.map((i) => items[i].quad), { signal, session: s2, mixWith: idx.map((i) => items[i]), onProgress: (p) => report(nO + nI, p * n2) });
        second = { lines: idx.length, used: mergeReadings(items, idx, items2, { guard: mixGuard }) };
      } else n2 = 0; // zweiter Erkenner nicht verfügbar: erste Lesung bleibt
    }
    for (const it of items) delete it.probs;
    report(nO + nI, n2);
    const t3 = Date.now();
    // Sicherheit wie bei Tesseract in Prozent (0–100): Wort = schwächstes Zeichen, mean = Mittel der Zeichen
    const pct = (v) => Math.round(v * 1000) / 10;
    const lines = assembleLines(items).map((l) => ({ ...l, conf: pct(l.conf), words: l.words.map((w) => ({ ...w, conf: pct(w.conf), mean: w.mean == null ? undefined : pct(w.mean) })) }));
    // boxes: die gelesenen Textstellen (bei zwei Detektionen die gewählten)
    const boxes = dark ? items.map((it) => ({ quad: it.quad })) : boxesO;
    return { lines, items, boxes, second, ms: { det: t1 - t0, rec: t2 - t1, ...(rec2 ? { rec2: t3 - t2 } : {}) } };
  }

  return { detect, recognize, read };
}
