// Foto → Handschrift: Bildvorverarbeitung für Tafel-, Whiteboard-, Buch- und Heftfotos.
//
//  1. Tafel/Blatt im Foto finden (grüne/schwarze Tafel, Whiteboard: Farbfläche um die Bildmitte, robuste
//     Geraden an den Rändern; Papier: findSheetQuad aus ws-scan.js) → Ecken, die man in der Oberfläche
//     verschieben kann.
//  2. Perspektive entzerren (homography/warpPerspective aus ws-scan.js) – das richtet auch schiefe Fotos aus.
//  3. Hintergrund ebnen: Schatten, Lichtverlauf und Farbstich der Tafel werden je Bildblock herausgerechnet,
//     Kontrast gestreckt, Rauschen nur bei verrauschten Fotos leicht geglättet. Alle Schritte wirken je Pixel
//     gleichförmig (keine Morphologie, kein Schärfen) – Buchstabenformen bleiben, wie sie sind.
//  4. Schriftgröße schätzen: sind die Buchstaben bei der Auflösung, die die KI sieht, sehr klein, werden
//     zusätzlich vergrößerte Ausschnitte (überlappend) mitgeschickt.
//
// Die Rechenfunktionen arbeiten auf RGBA-Arrays und laufen auch in Node (Tests); nur prepareBoardPhoto &
// Co. am Ende brauchen den Browser (Canvas).

import { findSheetQuad, warpPerspective } from './ws-scan.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Bildgröße für die KI: lange Kante ≤ 2576 px und ≤ 4784 Bild-Token (je angefangene 28 × 28 px eins). */
export const VISION = { maxEdge: 2576, maxTokens: 4784, patch: 28 };
export const visionTokens = (w, h) => Math.ceil(w / VISION.patch) * Math.ceil(h / VISION.patch);
export function fitVision(w, h) {
  let s = Math.min(1, VISION.maxEdge / Math.max(w, h));
  let W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s));
  while (visionTokens(W, H) > VISION.maxTokens) {
    s *= 0.99;
    W = Math.max(1, Math.round(w * s));
    H = Math.max(1, Math.round(h * s));
  }
  return { w: W, h: H, scale: W / w };
}

// ------------------------------------------------------------------ Hilfen auf Rohdaten
/** RGBA → Graustufen (Float32, 0..255) */
export function toGray(rgba, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = lum(rgba[j], rgba[j + 1], rgba[j + 2]);
  return g;
}

/** RGBA verkleinern (Flächenmittel), für Analysen auf kleinem Bild. */
export function downscale(rgba, w, h, maxEdge) {
  const s = Math.min(1, maxEdge / Math.max(w, h));
  if (s === 1) return { data: rgba, w, h, scale: 1 };
  const W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s));
  const out = new Uint8ClampedArray(W * H * 4);
  const fx = w / W, fy = h / H;
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * w + xx) * 4;
          r += rgba[i];
          g += rgba[i + 1];
          b += rgba[i + 2];
          a += rgba[i + 3];
          n++;
        }
      }
      const o = (y * W + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = a / n;
    }
  }
  return { data: out, w: W, h: H, scale: W / w };
}

const median = (arr) => {
  const a = Float64Array.from(arr).sort();
  return a.length ? a[a.length >> 1] : 0;
};

/**
 * Ist die Schrift heller oder dunkler als ihr Grund? Je Block (16 px bei 640 px Bildkante) in der Bildmitte zählen die
 * Abweichungen vom Median des Blocks: Kreide liegt darüber, Stift und Druck darunter. Schatten und Lichtverläufe
 * ändern sich über einen Block kaum und zählen darum nicht.
 * @returns {{ pol: number, ink: number }} pol: Anteil heller Abweichungen (1 = helle Schrift auf dunklem Grund,
 *   0 = dunkle Schrift auf hellem Grund); ink: Menge an Schrift (mittlere Abweichung je Pixel, 0 = leere Fläche)
 */
export function strokePolarity(rgba, w, h) {
  const s = downscale(rgba, w, h, 640);
  const g = toGray(s.data, s.w, s.h);
  const W = s.w, H = s.h, B = 16, T = 18;
  const v = new Float32Array(B * B);
  let up = 0, dn = 0, n = 0;
  for (let by = Math.floor((H * 0.2) / B); by < Math.floor((H * 0.8) / B); by++) {
    for (let bx = Math.floor((W * 0.2) / B); bx < Math.floor((W * 0.8) / B); bx++) {
      let k = 0;
      for (let y = by * B; y < by * B + B; y++) for (let x = bx * B; x < bx * B + B; x++) v[k++] = g[y * W + x];
      const med = v.slice().sort()[k >> 1];
      for (let i = 0; i < k; i++) {
        const d = v[i] - med;
        if (d > T) up += d - T;
        else if (d < -T) dn += -d - T;
      }
      n += k;
    }
  }
  return { pol: up + dn > 0 ? up / (up + dn) : 0.5, ink: n ? (up + dn) / n : 0 };
}

/** Farbe der Fläche in der Bildmitte (Median je Kanal), Art der Fläche und ob die Schrift heller ist als der Grund. */
export function boardColor(rgba, w, h) {
  const rs = [], gs = [], bs = [];
  const step = Math.max(1, Math.round(Math.min(w, h) / 120));
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y += step) {
    for (let x = Math.floor(w * 0.3); x < w * 0.7; x += step) {
      const i = (y * w + x) * 4;
      rs.push(rgba[i]);
      gs.push(rgba[i + 1]);
      bs.push(rgba[i + 2]);
    }
  }
  const c = [median(rs), median(gs), median(bs)];
  const L = lum(...c);
  const sat = Math.max(...c) - Math.min(...c);
  // grüner Farbton auch bei blasser, hell fotografierter Tafel (gemessen an 18 echten Tafelfotos)
  const greenish = c[1] > c[0] + 6 && c[1] >= c[2] - 4 && sat > 8;
  // Helligkeit allein reicht nicht: gut ausgeleuchtete grüne Tafeln sind oft heller als 115 und wurden dann wie ein
  // Whiteboard behandelt (Kreide verschwand im Ebnen). Ist genug Schrift zu sehen, entscheidet ihre Richtung;
  // Whiteboards und Papier (sehr hell, farblos) bleiben hell.
  const p = strokePolarity(rgba, w, h);
  let dark = L < 115;
  if (p.ink >= 0.15) {
    if (!dark && p.pol >= 0.6 && L < 200 && (greenish || L < 150)) dark = true;
    else if (dark && p.pol <= 0.2) dark = false; // dunkle Schrift auf grauem Grund: Blatt bei wenig Licht
  }
  const kind = dark ? (greenish ? 'green' : 'black') : 'white'; // white: Whiteboard, Papier, Buch
  return { color: c, L, kind, dark, polarity: p.pol, ink: p.ink };
}

// ------------------------------------------------------------------ Tafel finden
/**
 * Ecken der Tafel/des Blatts.
 * @returns {{ quad: number[][] | null, kind: 'green'|'black'|'white', dark: boolean, method: string }}
 *   quad = [oben links, oben rechts, unten rechts, unten links] in Pixeln von (w, h); null = ganzes Bild
 */
export function findBoardQuad(rgba, w, h) {
  const small = downscale(rgba, w, h, 640);
  const k = 1 / small.scale;
  const info = boardColor(small.data, small.w, small.h);
  const up = (q) => q && q.map(([x, y]) => [x * k, y * k]);
  // helle Fläche: erst als Blatt versuchen (Kanten gegen dunkleren Untergrund)
  if (!info.dark) {
    const q = findSheetQuad(toGray(small.data, small.w, small.h), small.w, small.h);
    if (q) return { quad: up(q), ...info, method: 'sheet' };
  }
  let q = null;
  if (info.dark) {
    q = regionQuad(small.data, small.w, small.h, info.color);
    // Fläche reicht bis an alle Ränder: blasse Tafel vor heller Wand (Farbton fast gleich) – Helligkeit stärker
    // gewichten. Nur einmal und nur mäßig: noch strenger zerfällt eine Tafel mit Lichtfleck in Teile
    // (an 18 echten Tafelfotos gemessen).
    if (!q) q = regionQuad(small.data, small.w, small.h, info.color, { lw: 45 });
  } else {
    // Whiteboard/helle Fläche vor heller Wand: Helligkeit zählt stärker, kleine Lücken (der Rahmen ist oft nur
    // wenige Pixel breit und darf nicht überbrückt werden). Von locker nach streng: die erste gültige Fläche
    // ist die größte plausible – lieber etwas Wand mit im Bild als abgeschnittener Inhalt.
    // Liegt eine Seite am Bildrand, ist das oft ausgelaufene Wand: dann zählt eine strengere Fläche ohne Randseite,
    // wenn sie noch mindestens halb so groß ist; sonst die lockerste gültige (Tafel füllt das Foto an einer Seite).
    const gap = Math.max(3, Math.round(Math.max(small.w, small.h) / 200));
    let first = null;
    for (const minT of [26, 18, 12]) {
      const r = regionQuad(small.data, small.w, small.h, info.color, { lw: 55, minT, gap });
      if (!r) continue;
      if (!first) first = r;
      if (!r.borders) {
        if (r === first || quadArea(r) >= 0.5 * quadArea(first)) q = r;
        break;
      }
    }
    q = q || first;
  }
  return { quad: up(q), ...info, method: q ? 'region' : 'none' };
}

/** Zusammenhängende Fläche in der Farbe der Bildmitte → Viereck (oder null, wenn sie das Bild füllt). */
function regionQuad(rgba, w, h, color, { lw = 30, minT = 26, gap: gapPx } = {}) {
  const n = w * h;
  // Abstand zur Tafelfarbe: Farbton (Anteile r, g) und Helligkeit getrennt – Schatten ändern vor allem die
  // Helligkeit, darum zählt die nur logarithmisch und schwach
  const chroma = (r, g, b) => {
    const s = r + g + b + 30;
    return [(r + 10) / s, (g + 10) / s];
  };
  const c0 = chroma(...color);
  const L0 = lum(...color) + 10;
  const dist = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const c = chroma(rgba[j], rgba[j + 1], rgba[j + 2]);
    const dl = Math.log((lum(rgba[j], rgba[j + 1], rgba[j + 2]) + 10) / L0);
    dist[i] = Math.hypot((c[0] - c0[0]) * 500, (c[1] - c0[1]) * 500, dl * lw);
  }
  // Schwelle aus der Streuung in der Mitte (Kreide/Schrift = Ausreißer, darum ein hohes Quantil)
  const cd = [];
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y += 2) for (let x = Math.floor(w * 0.3); x < w * 0.7; x += 2) cd.push(dist[y * w + x]);
  cd.sort((a, b) => a - b);
  const T = clamp(cd[Math.floor(cd.length * 0.7)] * 2.2 + minT - 8, minT, 70);
  // Maske, Lücken (Schrift) schließen: in Zeilen und Spalten kurze Unterbrechungen füllen
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = dist[i] < T ? 1 : 0;
  const gap = gapPx ?? Math.max(4, Math.round(Math.max(w, h) / 30));
  const fillRuns = (get, set, len, count) => {
    for (let a = 0; a < count; a++) {
      let last = -1;
      for (let b = 0; b < len; b++) {
        if (!get(a, b)) continue;
        if (last >= 0 && b - last > 1 && b - last <= gap) for (let c = last + 1; c < b; c++) set(a, c);
        last = b;
      }
    }
  };
  const closed = mask.slice();
  fillRuns((y, x) => mask[y * w + x], (y, x) => (closed[y * w + x] = 1), w, h);
  fillRuns((x, y) => mask[y * w + x], (x, y) => (closed[y * w + x] = 1), h, w);
  // Fläche, die die Bildmitte enthält (Flutfüllung)
  const comp = new Uint8Array(n);
  const stack = [];
  const seed = (Math.floor(h / 2) * w + Math.floor(w / 2)) | 0;
  // Startpunkt: nächster Maskenpunkt nahe der Mitte
  let start = -1;
  for (let r = 0; r < Math.min(w, h) / 4 && start < 0; r++) {
    for (let dy = -r; dy <= r && start < 0; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = seed + dy * w + dx;
        if (closed[i]) {
          start = i;
          break;
        }
      }
    }
  }
  if (start < 0) return null;
  comp[start] = 1;
  stack.push(start);
  let area = 0;
  while (stack.length) {
    const i = stack.pop();
    area++;
    const x = i % w, y = (i / w) | 0;
    if (x > 0 && closed[i - 1] && !comp[i - 1]) (comp[i - 1] = 1), stack.push(i - 1);
    if (x < w - 1 && closed[i + 1] && !comp[i + 1]) (comp[i + 1] = 1), stack.push(i + 1);
    if (y > 0 && closed[i - w] && !comp[i - w]) (comp[i - w] = 1), stack.push(i - w);
    if (y < h - 1 && closed[i + w] && !comp[i + w]) (comp[i + w] = 1), stack.push(i + w);
  }
  if (area < 0.12 * n) return null;
  // Randpunkte je Zeile/Spalte → robuste Geraden: erst die Gerade mit den meisten Punkten nahe dran (Paare aus beiden Hälften,
  // fest verteilt – kein Zufall), dann kleinste Quadrate über diese Punkte. Ein angrenzendes Schild oder ein
  // Wandstück zieht die Kante so nicht schief.
  const tol = Math.max(2, Math.max(w, h) * 0.006);
  const fit = (pts) => {
    const m = pts.length;
    if (m < 6) return null;
    const half = m >> 1, K = 24;
    let best = null, bestN = -1;
    for (let u = 0; u < K; u++) {
      const [t1, p1] = pts[Math.floor(((u + 0.5) / K) * half)];
      for (let v = 0; v < K; v++) {
        const [t2, p2] = pts[half + Math.floor(((v + 0.5) / K) * (m - half))];
        if (t2 === t1) continue;
        const a = (p2 - p1) / (t2 - t1);
        if (Math.abs(a) >= 0.5) continue;
        const b = p1 - a * t1;
        let c = 0;
        for (const [t, p] of pts) if (Math.abs(p - (a * t + b)) <= tol) c++;
        if (c > bestN) (bestN = c), (best = { a, b });
      }
    }
    if (!best) return null;
    let { a, b } = best;
    for (let it = 0; it < 2; it++) {
      const use = pts.filter(([t, p]) => Math.abs(p - (a * t + b)) <= tol * 1.5);
      if (use.length < 6) return null;
      let st = 0, sp = 0, stt = 0, stp = 0;
      for (const [t, p] of use) (st += t), (sp += p), (stt += t * t), (stp += t * p);
      const n2 = use.length, den = n2 * stt - st * st;
      if (!den) break;
      a = (n2 * stp - st * sp) / den;
      b = (sp - a * st) / n2;
    }
    const inl = pts.filter(([t, p]) => Math.abs(p - (a * t + b)) <= tol * 1.5).length;
    return inl >= 0.45 * m && Math.abs(a) < 0.5 ? { a, b, border: false } : null;
  };
  const sides = { left: [], right: [], top: [], bottom: [] };
  let ys0 = h, ys1 = 0, xs0 = w, xs1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (comp[y * w + x]) (ys0 = Math.min(ys0, y)), (ys1 = Math.max(ys1, y)), (xs0 = Math.min(xs0, x)), (xs1 = Math.max(xs1, x));
  for (let y = Math.round(ys0 + (ys1 - ys0) * 0.12); y <= ys0 + (ys1 - ys0) * 0.88; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < w; x++) if (comp[y * w + x]) ((l = x), (x = w));
    for (let x = w - 1; x >= 0; x--) if (comp[y * w + x]) ((r = x), (x = -1));
    if (l >= 0) sides.left.push([y, l]), sides.right.push([y, r]);
  }
  for (let x = Math.round(xs0 + (xs1 - xs0) * 0.12); x <= xs0 + (xs1 - xs0) * 0.88; x++) {
    let t = -1, b = -1;
    for (let y = 0; y < h; y++) if (comp[y * w + x]) ((t = y), (y = h));
    for (let y = h - 1; y >= 0; y--) if (comp[y * w + x]) ((b = y), (y = -1));
    if (t >= 0) sides.top.push([x, t]), sides.bottom.push([x, b]);
  }
  // Seite am Bildrand (Tafel füllt das Foto dort) → Bildrand selbst
  const atBorder = (pts, edge) => pts.filter(([, p]) => Math.abs(p - edge) <= 2).length > pts.length * 0.5;
  const line = (pts, edge) => (atBorder(pts, edge) ? { a: 0, b: edge, border: true } : fit(pts));
  const L = line(sides.left, 0), R = line(sides.right, w - 1), Tp = line(sides.top, 0), B = line(sides.bottom, h - 1);
  if (!L || !R || !Tp || !B) return null;
  if (L.border && R.border && Tp.border && B.border) return null; // füllt das ganze Bild
  const cross = (v, hz) => {
    const y = (hz.a * v.b + hz.b) / (1 - hz.a * v.a);
    return [v.a * y + v.b, y];
  };
  const q = [cross(L, Tp), cross(R, Tp), cross(R, B), cross(L, B)];
  if (q.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || x < -0.05 * w || x > 1.05 * w || y < -0.05 * h || y > 1.05 * h)) return null;
  const qa = Math.abs(q.reduce((s, p, i) => s + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2;
  if (qa < 0.2 * n) return null;
  const len = (p, r) => Math.hypot(r[0] - p[0], r[1] - p[1]);
  const [t1, b1, l1, r1] = [len(q[0], q[1]), len(q[3], q[2]), len(q[0], q[3]), len(q[1], q[2])];
  if (Math.min(t1, b1) / Math.max(t1, b1) < 0.55 || Math.min(l1, r1) / Math.max(l1, r1) < 0.55) return null;
  const res = q.map(([x, y]) => [clamp(x, 0, w - 1), clamp(y, 0, h - 1)]);
  res.borders = [L, R, Tp, B].filter((s) => s.border).length; // Seiten, die am Bildrand liegen
  return res;
}

const quadArea = (q) => Math.abs(q.reduce((s, p, i) => s + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2;

/** Zielgröße des entzerrten Bildes (Seitenverhältnis aus den Kantenlängen). */
export function warpSize(quad, maxEdge) {
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  let dw = Math.max(len(quad[0], quad[1]), len(quad[3], quad[2]));
  let dh = Math.max(len(quad[0], quad[3]), len(quad[1], quad[2]));
  const s = Math.min(1, maxEdge / Math.max(dw, dh));
  return { w: Math.max(8, Math.round(dw * s)), h: Math.max(8, Math.round(dh * s)) };
}

export function warpBoard(rgba, w, h, quad, maxEdge = 3200) {
  const size = warpSize(quad, maxEdge);
  return { data: warpPerspective(rgba, w, h, quad, size.w, size.h), ...size };
}

// ------------------------------------------------------------------ Hintergrund ebnen, Kontrast
/**
 * Hintergrund (Tafel/Papier) je Block schätzen: Quantil der Helligkeit (Tafel dunkel → niedriges Quantil,
 * Schrift ist dort hell), je Kanal; Blöcke mit viel Schrift über den Median der Nachbarn glätten;
 * bilinear auf volle Größe.
 */
function backgroundMap(rgba, w, h, dark) {
  const B = Math.max(12, Math.round(Math.max(w, h) / 56));
  const gw = Math.ceil(w / B), gh = Math.ceil(h / B);
  const q = dark ? 0.35 : 0.7;
  const grid = [new Float32Array(gw * gh), new Float32Array(gw * gh), new Float32Array(gw * gh)];
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const step = B > 24 ? 2 : 1;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      hist.forEach((hh) => hh.fill(0));
      let cnt = 0;
      for (let y = gy * B; y < Math.min(h, (gy + 1) * B); y += step) {
        for (let x = gx * B; x < Math.min(w, (gx + 1) * B); x += step) {
          const i = (y * w + x) * 4;
          hist[0][rgba[i]]++;
          hist[1][rgba[i + 1]]++;
          hist[2][rgba[i + 2]]++;
          cnt++;
        }
      }
      const target = cnt * q;
      for (let c = 0; c < 3; c++) {
        let acc = 0, v = 0;
        for (; v < 255; v++) if ((acc += hist[c][v]) >= target) break;
        grid[c][gy * gw + gx] = v;
      }
    }
  }
  // Ausreißer-Blöcke (große Schrift, Lichtreflex) durch den Median der 3×3-Nachbarn ersetzen, dann mitteln
  const smooth = grid.map((g) => {
    const med = new Float32Array(g.length);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const nb = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = gx + dx, y = gy + dy;
          if (x >= 0 && y >= 0 && x < gw && y < gh) nb.push(g[y * gw + x]);
        }
        nb.sort((a, b) => a - b);
        med[gy * gw + gx] = nb[nb.length >> 1];
      }
    }
    return med;
  });
  return { grid: smooth, gw, gh, B };
}

const sampleGrid = (g, gw, gh, B, x, y) => {
  const fx = clamp(x / B - 0.5, 0, gw - 1), fy = clamp(y / B - 0.5, 0, gh - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  return (g[y0 * gw + x0] * (1 - tx) + g[y0 * gw + x1] * tx) * (1 - ty) + (g[y1 * gw + x0] * (1 - tx) + g[y1 * gw + x1] * tx) * ty;
};

/** Rauschen schätzen: Median der Nachbarunterschiede (0..255). */
export function noiseLevel(gray, w, h) {
  const d = [];
  const step = Math.max(1, Math.round(Math.sqrt((w * h) / 40000)));
  for (let y = 1; y < h - 1; y += step) for (let x = 1; x < w - 1; x += step) d.push(Math.abs(gray[y * w + x] - gray[y * w + x + 1]));
  return median(d);
}

/** Sanftes Glätten nur innerhalb gleicher Helligkeit (Sigma-Filter, 3×3): Kanten von Buchstaben bleiben. */
function sigmaFilter(rgba, w, h, sigma) {
  const out = new Uint8ClampedArray(rgba);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4;
      const L0 = lum(rgba[o], rgba[o + 1], rgba[o + 2]);
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const i = o + (dy * w + dx) * 4;
          if (Math.abs(lum(rgba[i], rgba[i + 1], rgba[i + 2]) - L0) > sigma) continue;
          r += rgba[i];
          g += rgba[i + 1];
          b += rgba[i + 2];
          n++;
        }
      }
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  }
  return out;
}

/**
 * Hintergrund ebnen und Kontrast strecken – Farben der Schrift bleiben erhalten, die Polarität auch
 * (Tafel: dunkler, neutraler Grund mit heller Kreide; Whiteboard/Papier: weißer Grund, dunkle Schrift).
 * @returns {{ data: Uint8ClampedArray, dark: boolean, noise: number, denoised: boolean }}
 */
export function enhanceBoard(rgba, w, h, { dark } = {}) {
  if (dark == null) dark = boardColor(rgba, w, h).dark;
  const { grid, gw, gh, B } = backgroundMap(rgba, w, h, dark);
  const out = new Uint8ClampedArray(rgba.length);
  // Bezugshelligkeit der Tafel (Median aller Blöcke): Schatten werden darauf hochgerechnet
  const gl = new Float32Array(gw * gh);
  for (let i = 0; i < gl.length; i++) gl[i] = lum(grid[0][i], grid[1][i], grid[2][i]);
  const Lref = median(gl);
  // Hintergrund herausrechnen
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const bg = [sampleGrid(grid[0], gw, gh, B, x, y), sampleGrid(grid[1], gw, gh, B, x, y), sampleGrid(grid[2], gw, gh, B, x, y)];
      if (dark) {
        // Kreide = heller als die Tafel: Helligkeit über dem Tafelgrund, im Schatten mit dem Verhältnis der
        // Helligkeiten hochgerechnet (Licht wirkt als Faktor); der Farbton kommt aus dem Pixel selbst –
        // weiße Kreide bleibt weiß, gelbe gelb, das Grün der Tafel verschwindet
        const bgL = lum(bg[0], bg[1], bg[2]);
        const pL = lum(rgba[i], rgba[i + 1], rgba[i + 2]);
        const d = Math.max(0, pL - bgL) * clamp(Lref / Math.max(8, bgL), 0.5, 4);
        const inv = 1 / Math.max(1, pL);
        out[i] = clamp(d * Math.min(2.5, rgba[i] * inv), 0, 255);
        out[i + 1] = clamp(d * Math.min(2.5, rgba[i + 1] * inv), 0, 255);
        out[i + 2] = clamp(d * Math.min(2.5, rgba[i + 2] * inv), 0, 255);
      } else {
        // Papier/Whiteboard: durch den Hintergrund teilen → überall weiß, Schatten weg, Stiftfarben bleiben
        out[i] = clamp((255 * rgba[i]) / Math.max(24, bg[0]), 0, 255);
        out[i + 1] = clamp((255 * rgba[i + 1]) / Math.max(24, bg[1]), 0, 255);
        out[i + 2] = clamp((255 * rgba[i + 2]) / Math.max(24, bg[2]), 0, 255);
      }
      out[i + 3] = 255;
    }
  }
  // Kontrast: Tafel → Kreide hell (helles Quantil auf ~240), Grund dunkelgrau; Papier → Schrift dunkel
  const g2 = toGray(out, w, h);
  const sorted = Float32Array.from(g2.filter((_, i) => i % 7 === 0)).sort();
  const qv = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
  if (dark) {
    const white = Math.max(40, qv(0.995));
    const gain = clamp(215 / white, 1, 4);
    for (let i = 0; i < out.length; i += 4) {
      out[i] = clamp(28 + out[i] * gain, 0, 255);
      out[i + 1] = clamp(28 + out[i + 1] * gain, 0, 255);
      out[i + 2] = clamp(28 + out[i + 2] * gain, 0, 255);
    }
  } else {
    const black = Math.min(150, qv(0.004));
    const k = 255 / Math.max(60, 255 - black);
    for (let i = 0; i < out.length; i += 4) {
      out[i] = clamp(255 - (255 - out[i]) * k, 0, 255);
      out[i + 1] = clamp(255 - (255 - out[i + 1]) * k, 0, 255);
      out[i + 2] = clamp(255 - (255 - out[i + 2]) * k, 0, 255);
    }
  }
  const noise = noiseLevel(toGray(out, w, h), w, h);
  const denoised = noise > 7;
  return { data: denoised ? sigmaFilter(out, w, h, Math.min(28, noise * 2.2)) : out, dark, noise, denoised };
}

/** Graustufen für die Texterkennung auf dem Gerät: immer dunkle Schrift auf hellem Grund. */
export function ocrGray(enhanced, w, h, dark) {
  let g = toGray(enhanced, w, h);
  if (dark) {
    // Kreide ist körnig: leicht glätten (3×3), sonst zerfallen Striche für Tesseract in Punkte („ll“ → „il“)
    const b = new Float32Array(g.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0, k = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            s += g[yy * w + xx];
            k++;
          }
        }
        b[y * w + x] = s / k;
      }
    }
    g = b;
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < g.length; i++) {
    const v = dark ? 255 - (g[i] - 28) * 1.1 : g[i];
    const c = clamp(v, 0, 255);
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = c;
    out[i * 4 + 3] = 255;
  }
  return out;
}

// ------------------------------------------------------------------ Schriftgröße, Ausschnitte
/**
 * Typische Buchstabenhöhe (px) im ebenen Bild: Schrift von Grund trennen (Otsu auf der „Tinte“),
 * zusammenhängende Flächen zählen, Median der Höhen plausibler Flächen.
 * @returns {{ letterPx: number, components: number, ink: number }}  letterPx 0 = unbekannt
 */
export function estimateLetterSize(enhanced, w, h, dark) {
  const s = downscale(enhanced, w, h, 1400);
  const W = s.w, H = s.h, n = W * H;
  const g = toGray(s.data, W, H);
  const ink = new Uint8Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const v = clamp(Math.round(dark ? g[i] : 255 - g[i]), 0, 255);
    ink[i] = v;
    hist[v]++;
  }
  // Otsu
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += v * hist[v];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) (best = between), (thr = v);
  }
  thr = Math.max(thr, 40);
  const mask = new Uint8Array(n);
  let inkCount = 0;
  for (let i = 0; i < n; i++) if (ink[i] > thr) (mask[i] = 1), inkCount++;
  // Flächen (4er-Nachbarschaft)
  const seen = new Uint8Array(n);
  const heights = [];
  const stack = [];
  for (let i = 0; i < n; i++) {
    if (!mask[i] || seen[i]) continue;
    seen[i] = 1;
    stack.push(i);
    let y0 = H, y1 = 0, x0 = W, x1 = 0, area = 0;
    while (stack.length) {
      const j = stack.pop();
      const x = j % W, y = (j / W) | 0;
      area++;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (x > 0 && mask[j - 1] && !seen[j - 1]) (seen[j - 1] = 1), stack.push(j - 1);
      if (x < W - 1 && mask[j + 1] && !seen[j + 1]) (seen[j + 1] = 1), stack.push(j + 1);
      if (y > 0 && mask[j - W] && !seen[j - W]) (seen[j - W] = 1), stack.push(j - W);
      if (y < H - 1 && mask[j + W] && !seen[j + W]) (seen[j + W] = 1), stack.push(j + W);
    }
    const bh = y1 - y0 + 1, bw = x1 - x0 + 1;
    // Punkte, Rauschen, lange Linien (Unterstreichungen, Tafelrand) und riesige Flächen auslassen
    if (area < 6 || bh < 4 || bh > H * 0.25 || bw > W * 0.3 || bw / bh > 8) continue;
    heights.push(bh);
  }
  const letterPx = heights.length >= 5 ? median(heights) / s.scale : 0;
  return { letterPx, components: heights.length, ink: inkCount / n };
}

/**
 * Wie das Bild an die KI geht: immer eine Übersicht in der größten erlaubten Größe; sind die Buchstaben darin
 * kleiner als ~18 px und hat das Foto mehr Auflösung, zusätzlich 2 oder 4 überlappende Ausschnitte.
 * @returns {{ overview:{w,h,scale}, tiles: {x,y,w,h, out:{w,h}}[], letterAtOverview:number }}
 */
export function planImages(w, h, letterPx, { minLetter = 18, maxTiles = 4 } = {}) {
  const overview = fitVision(w, h);
  const atOverview = letterPx * overview.scale;
  const tiles = [];
  if (letterPx && atOverview < minLetter && overview.scale < 0.8 && maxTiles >= 2) {
    const need = Math.min(1 / overview.scale, minLetter / Math.max(1, atOverview));
    const four = need > 1.45 && maxTiles >= 4;
    const cols = four ? 2 : w >= h ? 2 : 1, rows = four ? 2 : w >= h ? 1 : 2;
    const ov = 0.1; // Überlappung, damit keine Zeile genau auf der Schnittkante liegt
    const tw = Math.min(w, Math.round((w / cols) * (1 + ov))), th = Math.min(h, Math.round((h / rows) * (1 + ov)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = cols === 1 ? 0 : Math.round(((w - tw) * c) / (cols - 1));
        const y = rows === 1 ? 0 : Math.round(((h - th) * r) / (rows - 1));
        tiles.push({ x, y, w: tw, h: th, out: fitVision(tw, th) });
      }
    }
  }
  return { overview, tiles, letterAtOverview: atOverview };
}

/** Schätzung der Bild-Token einer Anfrage (für die Kostenanzeige). */
export const imageTokens = (plan) => visionTokens(plan.overview.w, plan.overview.h) + plan.tiles.reduce((a, t) => a + visionTokens(t.out.w, t.out.h), 0);

// ------------------------------------------------------------------ Browser
/** Foto (File/Blob) laden – Ausrichtung aus den EXIF-Daten wird vom Browser angewendet. */
export async function loadPhoto(file, maxEdge = 4000) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bmp = await new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => (URL.revokeObjectURL(url), res(img));
      img.onerror = () => (URL.revokeObjectURL(url), rej(new Error('Das Bild konnte nicht geöffnet werden. Bitte ein JPG-, PNG- oder HEIC-Foto wählen.')));
      img.src = url;
    });
  }
  const w0 = bmp.width, h0 = bmp.height;
  if (!w0 || !h0) throw new Error('Das Bild ist leer oder beschädigt.');
  const s = Math.min(1, maxEdge / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s);
  c.height = Math.round(h0 * s);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return c;
}

const pixels = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
const toCanvas = (data, w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').putImageData(new ImageData(data instanceof Uint8ClampedArray ? data : new Uint8ClampedArray(data), w, h), 0, 0);
  return c;
};
const resized = (src, w, h, sx = 0, sy = 0, sw = src.width, sh = src.height) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  return c;
};
const jpeg = (c, q = 0.88) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Bild konnte nicht komprimiert werden.'))), 'image/jpeg', q));

/** Graustufenbild für Tesseract aus dem aufbereiteten Bild – erst dann bauen, wenn es wirklich gebraucht wird. */
export function ocrCanvasFrom(canvas, dark) {
  const im = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  return toCanvas(ocrGray(im.data, canvas.width, canvas.height, dark), canvas.width, canvas.height);
}

/** Ecken finden (auf dem geladenen Foto). → { quad|null, kind, dark } */
export function detectBoard(photo) {
  return findBoardQuad(pixels(photo), photo.width, photo.height);
}

/**
 * Tafelfarbe (helle Schrift auf dunklem Grund?) für den gewählten Ausschnitt. Unverändert übernommene Ecken: die
 * Erkennung des Fotos (`det.dark`). Hat der Nutzer die Ecken verschoben, liegt die Tafel oft nicht mehr dort, wo das
 * ganze Foto gemessen wurde (z. B. grüne Tafel zwischen hellen Gegenständen → als Whiteboard erkannt, die Kreide
 * wird dann weggeebnet): `undefined`, d. h. processBoard bestimmt sie im entzerrten Ausschnitt neu.
 * @param {{ quad: number[][]|null, dark: boolean }|null|undefined} det  Ergebnis von detectBoard
 * @param {number[][]|null} quad  gewählte Ecken (null = ganzes Foto)
 * @param {number} [tol]  Pixel, um die eine Ecke abweichen darf und trotzdem als unverändert gilt
 * @returns {boolean|undefined}
 */
export function darkForQuad(det, quad, tol = 2) {
  if (!det) return undefined;
  const a = det.quad || null, b = quad || null;
  if (!a && !b) return det.dark;
  if (!a || !b || a.length !== b.length) return undefined;
  return a.every((p, i) => Math.abs(p[0] - b[i][0]) <= tol && Math.abs(p[1] - b[i][1]) <= tol) ? det.dark : undefined;
}

/**
 * Entzerren, ebnen und – je nach Weg – Bilder für die KI bzw. ein Graustufenbild für die Erkennung auf dem Gerät bauen.
 * @param {HTMLCanvasElement} photo
 * @param {number[][]|null} quad  Ecken in Foto-Pixeln (null = ganzes Bild)
 * @param {{ enhance?: boolean, dark?: boolean, forAI?: boolean, forOCR?: boolean, keepRaw?: boolean, maxEdge?: number }} opt
 *   keepRaw: zusätzlich das nur entzerrte Bild (rawCanvas) – PaddleOCR liest Kreide darauf besser als auf dem
 *   aufbereiteten (gemessen an 18 echten Tafelfotos, tests/tafel-real)
 * @returns {Promise<{ canvas, rawCanvas, ocrCanvas, dark, letterPx, plan, images: {blob:Blob, w, h, role:'overview'|'tile', x?, y?, tw?, th?}[], noise, denoised }>}
 */
export async function processBoard(photo, quad, { enhance = true, dark, forAI = true, forOCR = false, keepRaw = false, maxEdge = 3200 } = {}) {
  let data = pixels(photo), w = photo.width, h = photo.height;
  if (quad) ({ data, w, h } = warpBoard(data, w, h, quad, maxEdge));
  else if (Math.max(w, h) > maxEdge) ({ data, w, h } = downscale(data, w, h, maxEdge));
  if (dark == null) dark = boardColor(data, w, h).dark;
  const enh = enhance ? enhanceBoard(data, w, h, { dark }) : { data, dark };
  const canvas = toCanvas(enh.data, w, h);
  const rawCanvas = keepRaw ? (enh.data === data ? canvas : toCanvas(data, w, h)) : null;
  data = null;
  const ocrCanvas = forOCR ? toCanvas(ocrGray(enh.data, w, h, dark), w, h) : null;
  const size = estimateLetterSize(enh.data, w, h, dark);
  const plan = planImages(w, h, size.letterPx);
  const images = [];
  if (forAI) {
    images.push({ blob: await jpeg(resized(canvas, plan.overview.w, plan.overview.h)), w: plan.overview.w, h: plan.overview.h, role: 'overview' });
    for (const t of plan.tiles) images.push({ blob: await jpeg(resized(canvas, t.out.w, t.out.h, t.x, t.y, t.w, t.h)), w: t.out.w, h: t.out.h, role: 'tile', x: t.x / w, y: t.y / h, tw: t.w / w, th: t.h / h });
  }
  return { canvas, rawCanvas, ocrCanvas, dark, letterPx: size.letterPx, plan, images, noise: enh.noise ?? null, denoised: !!enh.denoised };
}
