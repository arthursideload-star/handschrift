// Arbeitsblatt: Seitenbild auswerten (ohne Browser, testbar).
// Aus einem Graustufenbild der Seite wird gewonnen:
//  - waagerechte Linien (Schreiblinien, Lücken, Rahmen – auch hell, gepunktet, gestrichelt) mit x-Ausdehnung
//  - senkrechte Linien (für Kästen und Tabellen)
//  - Zellen: Rechtecke aus Linien (Kästen, Tabellenzellen, Ankreuzkästchen)
//  - eine Belegungskarte (1 Feld = 1 pt): wo steht schon etwas (Text, Bilder) – ohne die Linien
//  - die Schräglage eines Fotos
// Alle Ergebnisse in pt (y nach unten), ausgehend von `ptPerPx`.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Hintergrund ausgleichen (Schatten, ungleichmäßiges Licht auf Fotos): jedes Pixel wird ins Verhältnis
 * zur hellen Umgebung gesetzt. Papier wird ~255, Tinte bleibt dunkel.
 */
export function normalizeBackground(gray, w, h, block = 32) {
  const bw = Math.ceil(w / block), bh = Math.ceil(h / block);
  const bg = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      hist.fill(0);
      let n = 0;
      const y1 = Math.min(h, (by + 1) * block), x1 = Math.min(w, (bx + 1) * block);
      for (let y = by * block; y < y1; y += 2) for (let x = bx * block; x < x1; x += 2) (hist[gray[y * w + x]]++, n++);
      // helles Papier: 80-%-Wert des Blocks (Schrift ist meist weniger als 20 %)
      let acc = 0, v = 255;
      for (let i = 255; i >= 0; i--) if ((acc += hist[i]) >= n * 0.2) { v = i; break; }
      bg[by * bw + bx] = Math.max(v, 40);
    }
  }
  // Papier finden: Start bei hellen Blöcken, dann in Nachbarblöcke „wachsen“, solange die Helligkeit nur
  // allmählich abnimmt (Schatten, Lichtverlauf haben weiche Kanten). Bilder und Flächen beginnen mit einer
  // harten Kante – dort wächst das Papier nicht hinein, sie bleiben dunkel und werden nicht weggebleicht.
  const n = bg.length;
  const sorted = Array.from(bg).sort((a, b) => a - b);
  const top = sorted[Math.floor(n * 0.95)];
  const P = new Float32Array(n);
  for (let i = 0; i < n; i++) if (bg[i] >= 0.88 * top) P[i] = bg[i];
  const nb4 = (i) => {
    const bx = i % bw, by = (i / bw) | 0, r = [];
    if (bx > 0) r.push(i - 1);
    if (bx < bw - 1) r.push(i + 1);
    if (by > 0) r.push(i - bw);
    if (by < bh - 1) r.push(i + bw);
    return r;
  };
  for (let changed = true, it = 0; changed && it < bw + bh + 4; it++) {
    changed = false;
    for (let i = 0; i < n; i++) {
      if (P[i]) continue;
      for (const j of nb4(i)) {
        if (P[j] && bg[i] >= 0.93 * P[j] && bg[i] <= 1.08 * P[j]) {
          P[i] = bg[i];
          changed = true;
          break;
        }
      }
    }
  }
  // Blöcke ohne Papier (Bilder, dichter Druck, Tisch): Papierhelligkeit aus der Umgebung übernehmen
  if (!P.some((v) => v)) P.set(bg);
  for (let left = true, it = 0; left && it < bw + bh + 4; it++) {
    left = false;
    const Q = P.slice();
    for (let i = 0; i < n; i++) {
      if (P[i]) continue;
      let s = 0, k = 0;
      const bx = i % bw, by = (i / bw) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = by + dy, xx = bx + dx;
        if (yy >= 0 && yy < bh && xx >= 0 && xx < bw && P[yy * bw + xx]) (s += P[yy * bw + xx]), k++;
      }
      if (k) Q[i] = s / k;
      else left = true;
    }
    P.set(Q);
  }
  const sm = new Float32Array(n);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let s = 0, k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = by + dy, xx = bx + dx;
      if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) (s += P[yy * bw + xx]), k++;
    }
    // leicht glätten, aber nie dunkler als der Block selbst (sonst würde Papier am Rand grau)
    sm[by * bw + bx] = Math.max(P[by * bw + bx], s / k);
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + 0.5) / block - 0.5, 0, bh - 1), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = clamp((x + 0.5) / block - 0.5, 0, bw - 1), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
      const b = (sm[y0 * bw + x0] * (1 - tx) + sm[y0 * bw + x1] * tx) * (1 - ty) + (sm[y1 * bw + x0] * (1 - tx) + sm[y1 * bw + x1] * tx) * ty;
      out[y * w + x] = clamp(Math.round((gray[y * w + x] / b) * 255), 0, 255);
    }
  }
  return out;
}

/**
 * Wo im Bild liegt Papier? Block (block×block Pixel) gilt als Papier, wenn er überwiegend hell ist –
 * und alle Nachbarblöcke auch (so fällt der Rand zum Tisch heraus). Für die Schräglage eines Fotos.
 */
export function paperBlocks(gray, w, h, block = 24) {
  const bw = Math.ceil(w / block), bh = Math.ceil(h / block);
  const bright = new Uint8Array(bw * bh);
  const hist = new Uint32Array(256);
  let all = 0;
  const vals = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hist.fill(0);
    let n = 0;
    for (let y = by * block; y < Math.min(h, (by + 1) * block); y += 2) for (let x = bx * block; x < Math.min(w, (bx + 1) * block); x += 2) (hist[gray[y * w + x]]++, n++);
    let acc = 0, v = 0;
    for (let i = 255; i >= 0; i--) if ((acc += hist[i]) >= n * 0.5) { v = i; break; }
    vals[by * bw + bx] = v;
    all = Math.max(all, v);
  }
  // hell = nah am hellsten Papier des Bildes (Licht fällt ungleich: großzügig)
  for (let i = 0; i < vals.length; i++) bright[i] = vals[i] >= all * 0.62 ? 1 : 0;
  const data = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let ok = 1;
    for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = by + dy, xx = bx + dx;
      if (yy < 0 || yy >= bh || xx < 0 || xx >= bw || !bright[yy * bw + xx]) { ok = 0; break; }
    }
    data[by * bw + bx] = ok;
  }
  return { block, bw, bh, data };
}

/** Schwelle: alles, was deutlich dunkler als Papier ist (auch hellgraue Linien), zählt als Tinte. */
export function binarize(gray, w, h, threshold = 228) {
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < bin.length; i++) bin[i] = gray[i] < threshold ? 1 : 0;
  return bin;
}

/**
 * Schräglage (Grad) aus der Tinte: die Drehung, bei der die Zeilen am schärfsten waagerecht liegen.
 * Positiv = Inhalt ist im Uhrzeigersinn gedreht (Bild muss gegen den Uhrzeigersinn zurückgedreht werden).
 */
export function estimateSkew(bin, w, h, { maxDeg = 6, paper = null } = {}) {
  // auf ~700 px Breite verkleinern
  const k = Math.max(1, Math.round(w / 700));
  const pts = [];
  // Bildrand (exakt waagerecht) und Tisch um das Blatt herum zählen nicht mit
  const mx = Math.round(w * 0.02), my = Math.round(h * 0.02);
  const ok = paper ? (x, y) => paper.data[Math.floor(y / paper.block) * paper.bw + Math.floor(x / paper.block)] : () => true;
  for (let y = my; y < h - my; y += k) for (let x = mx; x < w - mx; x += k) if (bin[y * w + x] && ok(x, y)) pts.push(x, y);
  if (pts.length < 200) return 0;
  const n = pts.length / 2;
  const step = Math.max(1, Math.floor(n / 60000)); // höchstens 60 000 Punkte
  const H = Math.ceil(Math.hypot(w, h) / k) + 4;
  const score = (deg) => {
    const t = Math.tan((deg * Math.PI) / 180);
    const hist = new Float32Array(H);
    for (let i = 0; i < n; i += step) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      const yy = Math.round((y - x * t) / k + H / 2 - h / (2 * k));
      if (yy >= 0 && yy < H) hist[yy]++;
    }
    let s = 0;
    for (let i = 1; i < H; i++) s += (hist[i] - hist[i - 1]) ** 2;
    return s;
  };
  let best = 0, bs = -1;
  for (let d = -maxDeg; d <= maxDeg + 1e-9; d += 0.25) {
    const s = score(d);
    if (s > bs) (bs = s), (best = d);
  }
  for (let d = best - 0.25; d <= best + 0.25 + 1e-9; d += 0.05) {
    const s = score(d);
    if (s > bs) (bs = s), (best = d);
  }
  return Math.abs(best) < 0.15 ? 0 : Math.round(best * 100) / 100;
}

/**
 * Waagerechte Striche (bin in Zeilenrichtung). Gibt Segmente in Pixeln zurück: { x0, x1, y, y0, y1, fill }.
 * maxGap überbrückt Punkte/Striche gepunkteter und gestrichelter Linien.
 */
function scanRuns(bin, ctx, w, h, { minLen, maxGap, minFill, maxThick, band, gray = null, maxMean = 255, minContrast = 0, trim = 0, long = 0, clear = long }, transpose = false) {
  const W = transpose ? h : w, H = transpose ? w : h;
  const at = transpose ? (x, y) => bin[x * w + y] : (x, y) => bin[y * w + x];
  // Umgebung: nur deutlich dunkle Tinte (Text) stört – helle Flächen (Bild, Hintergrundfarbe) nicht
  const near = transpose ? (x, y) => ctx[x * w + y] : (x, y) => ctx[y * w + x];
  const done = [];
  let active = [];
  // Ein Stück (zusammenhängende Tinte in der Zeile) ist „dünn“, wenn maxThick darüber UND darunter frei ist.
  // Nur dünne Stücke werden zu Linien verbunden: so verschmilzt eine Lücke auf der Grundlinie nicht mit
  // den Buchstaben daneben, und Buchstaben bilden keine Linien.
  // (Kreuzungen mit senkrechten Linien – Tabellen, Kästchenecken – sind erlaubt: wenige Spalten)
  // (Fotos: der doppelte Rahmen einer Tabelle verschwimmt zu einem dicken Strich – lange Linien dürfen dicker sein)
  const fat = Math.round(1.7 * maxThick);
  const thinPiece = (x0, x1, y, dist = maxThick) => {
    const ya = y - dist, yb = y + dist;
    const len = x1 - x0 + 1;
    const end = Math.min(4, Math.floor(len / 4)); // Ecken eines Kastens: Seitenlinie am Ende
    let bad = 0, cross = 0;
    const allow = Math.max(1, Math.floor(len * (long && len >= 1.5 * long ? 0.2 : 0.1)));
    // lange geschlossene Linie: etwas mit Abstand daneben, z. B. die Punktlinie oder die Kopfzeile dicht über der Tabellenlinie, stört nicht
    const mid = dist === maxThick && clear && len >= clear ? Math.ceil(maxThick / 2) : 0;
    for (let x = x0; x <= x1; x++) {
      const a = ya >= 0 && near(x, ya), b = yb < H && near(x, yb);
      if (!a && !b) continue;
      if (a && b) {
        if (++cross > len * 0.3) return false; // senkrechte Linie kreuzt
      } else if (x - x0 >= end && x1 - x >= end && !(mid && !(y >= mid && near(x, y - mid)) && !(y + mid < H && near(x, y + mid))) && ++bad > allow) return false;
    }
    return true;
  };
  // Fotos: durch die Unschärfe klebt eine Lücke im Wort („Wei____en“) an den Buchstaben daneben –
  // das längste oben und unten freie Stück davon ist der Strich
  const freePart = (x0, x1, y) => {
    let best = null, a = -1;
    for (let x = x0; x <= x1 + 1; x++) {
      const free = x <= x1 && !(y >= maxThick && near(x, y - maxThick)) && !(y + maxThick < H && near(x, y + maxThick));
      if (free) { if (a < 0) a = x; continue; }
      if (a >= 0 && (!best || x - 1 - a > best[1] - best[0])) best = [a, x - 1];
      a = -1;
    }
    return best && best[1] - best[0] + 1 >= trim ? best : null;
  };
  for (let y = 0; y < H; y++) {
    const runs = [];
    let s = -1, last = -1, ink = 0;
    const close = () => {
      if (s >= 0 && last - s + 1 >= minLen && ink / (last - s + 1) >= minFill) runs.push({ x0: s, x1: last, ink });
      s = -1;
    };
    let p0 = -1;
    for (let x = 0; x <= W; x++) {
      const on = x < W && at(x, y);
      if (on) {
        if (p0 < 0) p0 = x;
        continue;
      }
      if (p0 < 0) continue;
      // Stück p0 … x-1 (1 Pixel Lücke gehört noch dazu)
      if (x + 1 < W && at(x + 1, y)) continue;
      const p1 = x - 1;
      const thin = thinPiece(p0, p1, y) || (long && p1 - p0 + 1 >= long && thinPiece(p0, p1, y, fat));
      const part = !thin && trim ? freePart(p0, p1, y) : null;
      if (part) close(), runs.push({ x0: part[0], x1: part[1], ink: part[1] - part[0] + 1, cut: true });
      else if (!thin) close();
      else {
        if (s >= 0 && p0 - last - 1 > maxGap) close();
        if (s < 0) (s = p0), (ink = 0);
        last = p1;
        ink += p1 - p0 + 1;
      }
      p0 = -1;
    }
    close();
    const next = [];
    for (const r of runs) {
      // (Eine lange dünne Linie darf nicht in einer kurzen dicken Fläche aufgehen – graue Tabellenkopf-Zelle, durch die eine Spaltenlinie läuft)
      const seg = active.find((a) => !a.used && Math.min(a.x1, r.x1) - Math.max(a.x0, r.x0) >= 0.5 * Math.min(a.x1 - a.x0, r.x1 - r.x0) && Math.max(a.x1 - a.x0, r.x1 - r.x0) <= 3 * Math.max(1, Math.min(a.x1 - a.x0, r.x1 - r.x0)));
      if (seg) {
        seg.used = true;
        seg.y1 = y;
        seg.x0 = Math.min(seg.x0, r.x0);
        seg.x1 = Math.max(seg.x1, r.x1);
        seg.sy += y * r.ink;
        seg.ink += r.ink;
        seg.rows++;
        seg.cut = seg.cut || r.cut;
        seg.best = Math.max(seg.best, r.x1 - r.x0);
        next.push(seg);
      } else next.push({ x0: r.x0, x1: r.x1, y0: y, y1: y, sy: y * r.ink, ink: r.ink, rows: 1, best: r.x1 - r.x0, used: true, cut: r.cut });
    }
    for (const a of active) if (!a.used) done.push(a);
    for (const a of next) a.used = false;
    active = next;
  }
  done.push(...active);
  const out = [];
  for (const sgm of done) {
    if (sgm.y1 - sgm.y0 + 1 > (long && sgm.x1 - sgm.x0 + 1 >= long && sgm.ink / ((sgm.x1 - sgm.x0 + 1) * sgm.rows) > 0.8 ? fat : maxThick)) continue;
    if (sgm.cut && (sgm.y1 - sgm.y0 + 1 > 0.65 * maxThick || sgm.x1 - sgm.x0 + 1 > 3.6 * trim)) continue; // dicker oder länger: Teil einer Zeichnung
    // dünn: direkt darüber und darunter ist (fast) nichts
    const len = sgm.x1 - sgm.x0 + 1;
    const frac = (ya, yb) => {
      let hit = 0;
      for (let x = sgm.x0; x <= sgm.x1; x++) {
        for (let y = Math.max(0, ya); y <= Math.min(H - 1, yb); y++) if (near(x, y)) { hit++; break; }
      }
      return hit / len;
    };
    if (gray && (maxMean < 255 || minContrast > 0)) {
      // Kern der Linie muss deutlich dunkel sein (Fotos: Rauschen an hellen Flächen ist keine Linie)
      // (gestrichelt/gepunktet: nur die dunklere Hälfte zählt – die Striche, nicht die Lücken)
      const ms = [];
      for (let x = sgm.x0; x <= sgm.x1; x += 2) {
        let m = 255;
        for (let y = sgm.y0; y <= sgm.y1; y++) {
          const v = transpose ? gray[x * w + y] : gray[y * w + x];
          if (v < m) m = v;
        }
        ms.push(m);
      }
      ms.sort((a, b) => a - b);
      const half = ms.slice(0, Math.max(1, Math.ceil(ms.length / 2)));
      const core = half.reduce((a, b) => a + b, 0) / half.length;
      // Umgebung direkt darüber und darunter (helle Hälfte = Hintergrund)
      const env = [];
      for (let x = sgm.x0; x <= sgm.x1; x += 2) {
        for (const y of [sgm.y0 - 3, sgm.y1 + 3]) if (y >= 0 && y < H) env.push(transpose ? gray[x * w + y] : gray[y * w + x]);
      }
      env.sort((a, b) => b - a);
      const bgHalf = env.slice(0, Math.max(1, Math.ceil(env.length / 2)));
      const around = bgHalf.reduce((a, b) => a + b, 0) / bgHalf.length;
      if (core > maxMean || around - core < minContrast) continue;
    }
    const above = frac(sgm.y0 - band, sgm.y0 - 2), below = frac(sgm.y1 + 2, sgm.y1 + band);
    out.push({ x0: sgm.x0, x1: sgm.x1, y0: sgm.y0, y1: sgm.y1, y: sgm.sy / sgm.ink, fill: sgm.ink / (len * sgm.rows), above, below });
  }
  return out;
}

/** Öffnung (Erosion, dann Dilatation) mit Quadrat r: übrig bleibt nur, was dicker als 2r+1 ist. */
function openSquare(bin, w, h, r) {
  const pass = (src, horizontal, grow) => {
    const out = new Uint8Array(src.length);
    const L = horizontal ? w : h, N = horizontal ? h : w;
    for (let n = 0; n < N; n++) {
      const at = (i) => src[horizontal ? n * w + i : i * w + n];
      let cnt = 0;
      for (let i = 0; i < Math.min(L, r); i++) cnt += at(i);
      for (let i = 0; i < L; i++) {
        if (i + r < L) cnt += at(i + r);
        if (i - r - 1 >= 0) cnt -= at(i - r - 1);
        const lo = Math.max(0, i - r), hi = Math.min(L - 1, i + r);
        const on = grow ? cnt > 0 : cnt === hi - lo + 1 && i - r >= 0 && i + r < L;
        if (on) out[horizontal ? n * w + i : i * w + n] = 1;
      }
    }
    return out;
  };
  return pass(pass(pass(pass(bin, true, false), false, false), true, true), false, true);
}

/** Helle, flächige Bereiche (dicker als Linien): Tönung, kein Strich. */
function lightFills(bin, gray, w, h, r) {
  const op = openSquare(bin, w, h, r);
  let any = false;
  for (let i = 0; i < op.length; i++) {
    if (op[i] && gray[i] >= 200) any = true;
    else op[i] = 0;
  }
  return any ? op : null;
}

/**
 * Ganze Seite auswerten.
 * @param gray Uint8Array (w*h), 0 = schwarz, 255 = Papier (am besten schon mit normalizeBackground)
 * @param ptPerPx Umrechnung Bildpunkt → pt
 * @param sharp ungeglättetes Bild (Fotos) für kleine Zeichen: „=“
 * @returns {{ hsegs, vsegs, cells, occ: { w, h, data: Uint8Array } }}  (pt)
 */
export function scanPage(gray, w, h, ptPerPx, { threshold = 228, occThreshold = 242, lineMean = 255, lineContrast = 0, thinLight = 0, sharp = gray } = {}) {
  const pxPerPt = 1 / ptPerPx;
  const P = (pt) => Math.max(1, Math.round(pt * pxPerPt));
  const bin = binarize(gray, w, h, threshold);
  if (thinLight) {
    // hauchdünne helle Linien (Rechenkästchen, feine Lineatur): heller Pixel mit reinem Papier 2 px
    // darüber und darunter (oder links und rechts) – helle Flächen erfüllen das nie
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, v = gray[i];
      if (bin[i] || v >= thinLight) continue;
      if ((gray[i - 2 * w] >= 248 && gray[i + 2 * w] >= 248) || (gray[i - 2] >= 248 && gray[i + 2] >= 248)) bin[i] = 1;
    }
  }
  // Fotos: die lockere Schwelle macht helle Farbflächen (Lösungsspalte, getönte Zellen) zu „Tinte“ –
  // Flächen, die dicker als jede Linie sind und hell bleiben, sind Papierfarbe, keine Tinte
  const flat = threshold > 228 || thinLight ? lightFills(bin, gray, w, h, P(2)) : null;
  // (Fotos: der Rahmen um eine graue Tabellenkopf-Zelle ist kaum dunkler als sie – was nach beiden Seiten heller wird, bleibt Linie)
  if (flat && lineContrast) {
    const r = P(1.4);
    for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
      const i = y * w + x, v = gray[i] + 9;
      if (flat[i] && ((gray[i - r * w] > v && gray[i + r * w] > v) || (gray[i - r] > v && gray[i + r] > v))) flat[i] = 0;
    }
  }
  if (flat) for (let i = 0; i < bin.length; i++) if (flat[i]) bin[i] = 0;
  const ctx = binarize(gray, w, h, Math.min(threshold, 200));
  const opts = { minLen: P(6), maxGap: P(3.6), minFill: 0.28, maxThick: P(3.2), band: P(2.8), gray, maxMean: lineMean, minContrast: lineContrast, trim: lineContrast ? P(17) : 0, long: lineContrast ? P(60) : 0, clear: lineContrast ? P(60) : P(100) };
  // Doppelte Rahmenlinie (zwei parallele Striche dicht beieinander): jeder Strich sieht den anderen als „dicht belegten“ Nachbarn
  // (nur PDFs: auf Fotos erzeugt Papierstruktur parallele Striche)
  const notText = (all) => all.filter((s) => {
    if (s.above < 0.45 && s.below < 0.45) return true;
    // Linie dicht unter der Kopfzeile einer Tabelle: lang, durchgezogen und nur stellenweise steht Text darüber
    if (s.fill > 0.9 && s.x1 - s.x0 >= P(100) && s.y1 - s.y0 < P(2) && Math.max(s.above, s.below) < 0.8 && Math.min(s.above, s.below) < 0.2) return true;
    // Fotos: innere Linie eines doppelten Rahmens – daneben, durch Papier getrennt, liegt auf ganzer Länge die äußere Linie oder ihr Schatten (Text ist nie so dicht)
    if (lineContrast && s.fill > 0.93 && s.x1 - s.x0 >= P(40) && Math.max(s.above, s.below) > 0.93 && (Math.min(s.above, s.below) < 0.2 || Math.min(s.above, s.below) > 0.97)) return true;
    // (Fotos: nur lange, geschlossene Striche – die Tabellenlinie dicht unter der Punktlinie einer Zelle)
    if (!thinLight && (s.fill < 0.8 || s.x1 - s.x0 < P(60))) return false;
    const side = s.above >= 0.45 ? 'above' : 'below';
    if (s[side === 'above' ? 'below' : 'above'] >= 0.45) return false;
    const len = s.x1 - s.x0 + 1;
    return all.some((t) => t !== s && Math.abs(((t.y0 + t.y1) / 2) - ((s.y0 + s.y1) / 2)) <= opts.band + 3 && (side === 'above' ? t.y1 < s.y0 : t.y0 > s.y1) && Math.min(t.x1, s.x1) - Math.max(t.x0, s.x0) >= 0.8 * Math.min(len, t.x1 - t.x0 + 1) && len >= P(24) && t.x1 - t.x0 + 1 >= P(24));
  });
  const hRaw = notText(scanRuns(bin, ctx, w, h, opts));
  // Fotos: „hat ______ Ecken“ – der untere Balken des E liegt auf der Höhe des Strichs und wird über den Wortabstand
  // hinweg mitgenommen. Steht am Ende Tinte über dem Strich und ist er davor unterbrochen, endet er an der Unterbrechung.
  if (lineContrast) for (const g of hRaw) {
    if (g.x1 - g.x0 < P(28)) continue;
    const inked = (x) => { for (let y = g.y0; y <= g.y1; y++) if (bin[y * w + x]) return true; return false; };
    const letter = (x) => { for (let y = Math.max(0, g.y0 - P(7)); y <= g.y0 - P(2.5); y++) if (ctx[y * w + x]) return true; return false; };
    for (const d of [1, -1]) {
      const end = d > 0 ? g.x1 : g.x0;
      let hit = 0;
      for (let k = 0; k <= P(16); k++) {
        const x = end - d * k;
        if (inked(x)) { if (letter(x)) hit++; continue; }
        let gap = 0;
        while (!inked(x - d * gap) && gap < P(8)) gap++;
        if (gap < Math.max(2, P(1.2))) { k += gap - 1; continue; }
        if (k >= P(3) && hit >= 0.6 * k) g[d > 0 ? 'x1' : 'x0'] = x - d * gap;
        break;
      }
    }
  }
  const vRaw = notText(scanRuns(bin, ctx, w, h, { ...opts, maxGap: P(2), trim: 0, clear: opts.long }, true));
  const toPt = (s, vertical) =>
    vertical
      ? { y0: s.x0 * ptPerPx, y1: (s.x1 + 1) * ptPerPx, x: (s.y + 0.5) * ptPerPx, thick: (s.y1 - s.y0 + 1) * ptPerPx, fill: s.fill, left: s.above, right: s.below, raw: s }
      : { x0: s.x0 * ptPerPx, x1: (s.x1 + 1) * ptPerPx, y: (s.y + 0.5) * ptPerPx, thick: (s.y1 - s.y0 + 1) * ptPerPx, fill: s.fill, above: s.above, below: s.below, raw: s };
  // Text erzeugt keine dünnen Striche; was oben UND unten dicht belegt ist, ist keine Linie
  const hAll = hRaw.map((s) => toPt(s, false)).sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const vAll = vRaw.map((s) => toPt(s, true)).sort((a, b) => a.x - b.x || a.y0 - b.y0);
  const cells = splitLike(findCells(hAll, vAll), hAll);
  // Fotos: Unter einer grauen Kopfzeile fehlt oft die Linie (sie ist kaum dunkler als das Grau). In der Nachbarzelle ist sie zu sehen, und genau dort
  // springt die Helligkeit: Zelle dort teilen
  if (lineContrast) for (let i = 0; i < cells.length; i++) {
    const c = cells[i], tone = (y0, y1) => {
      const v = [];
      for (let y = Math.max(0, Math.round(y0)); y <= Math.min(h - 1, y1); y++) for (let x = Math.round((c.x0 + 2) * pxPerPt); x < Math.min(w, (c.x1 - 2) * pxPerPt); x += 2) v.push(gray[y * w + x]);
      return v.sort((a, b) => a - b)[Math.floor(v.length * 0.7)] || 0;
    };
    if (c.x1 - c.x0 < 30) continue;
    const y = cells.flatMap((d) => (Math.min(Math.abs(d.x0 - c.x1), Math.abs(d.x1 - c.x0)) < 2.5 ? [d.y0, d.y1] : [])).find((v) => v > c.y0 + 10 && v < c.y1 - 10 && tone((v + 2.5) * pxPerPt, (v + 6) * pxPerPt) - tone((v - 6) * pxPerPt, (v - 2.5) * pxPerPt) >= 10);
    if (y == null) continue;
    cells.splice(i, 1, { ...c, y1: y }, { ...c, y0: y });
    const p = Math.round(y * pxPerPt);
    hAll.push({ x0: c.x0, x1: c.x1, y, thick: 1, fill: 1, above: 0, below: 0, raw: { x0: Math.round(c.x0 * pxPerPt), x1: Math.round(c.x1 * pxPerPt), y0: p, y1: p } });
  }
  hAll.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  // Auswahlkreise (○ vor Antwortmöglichkeiten): kleine, runde, hohle Zeichen
  // (Fotos: der Kreis ist hellgrau gefüllt und wird mit der lockeren Schwelle zur vollen Scheibe, die Flächenentfernung frisst dann den Rand –
  // Kreise deshalb mit einer strengeren Schwelle auf dem unveränderten Bild suchen)
  const rings = findRings(bin, w, h, ptPerPx);
  if (threshold > 228) {
    for (const r of findRings(binarize(gray, w, h, 215), w, h, ptPerPx)) {
      if (!rings.some((q) => Math.abs(q.x0 - r.x0) < 3 && Math.abs(q.y0 - r.y0) < 3)) rings.push(r);
    }
  }
  // (Innenfläche eines Kreises ist kein eigenes Kästchen)
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i];
    if (c.x1 - c.x0 <= 12 && rings.some((r) => c.x0 >= r.x0 - 1 && c.x1 <= r.x1 + 1 && c.y0 >= r.y0 - 1 && c.y1 <= r.y1 + 1)) cells.splice(i, 1);
  }
  for (const r of rings) cells.push(r);
  // Fotos: „o“, „ä“ oder „e“ aus hellgrauer Schrift sieht aus wie ein winziges Kästchen – daneben steht aber gleich der nächste Buchstabe
  if (lineContrast) {
    const ink = (x0, x1, y0, y1) => { for (let y = Math.max(0, Math.round(y0)); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, Math.round(x0)); x <= Math.min(w - 1, x1); x++) if (gray[y * w + x] < 222) return true; return false; };
    for (let i = cells.length - 1; i >= 0; i--) {
      const c = cells[i], ch = c.y1 - c.y0;
      if (c.x1 - c.x0 > 10.5 || ch > 10.5 || cells.some((d) => d !== c && (Math.abs(d.x0 - c.x1) < 1.5 || Math.abs(d.x1 - c.x0) < 1.5) && Math.abs(d.y0 - c.y0) < 1.5)) continue;
      const y0 = c.y0 * pxPerPt, y1 = c.y1 * pxPerPt;
      if (ink((c.x0 - 2.4) * pxPerPt, (c.x0 - 1) * pxPerPt, y0, y1) || ink((c.x1 + 1) * pxPerPt, (c.x1 + 2.4) * pxPerPt, y0, y1)) cells.splice(i, 1);
    }
  }
  const onCell = (s, vertical) =>
    cells.some((c) =>
      vertical
        ? (Math.abs(s.x - c.x0) < 2.5 || Math.abs(s.x - c.x1) < 2.5) && s.y0 < c.y1 + 2 && s.y1 > c.y0 - 2
        : (Math.abs(s.y - c.y0) < 2.5 || Math.abs(s.y - c.y1) < 2.5) && s.x0 < c.x1 + 2 && s.x1 > c.x0 - 2,
    );
  // echte Linien: lang oder Rand eines Kastens (kurze Striche sind Teile von Buchstaben)
  // (Fotos: Mittellänge hellgrauer Silben – „Vergleichsstufe“ – sieht aus wie ein kurzer Strich: dicht darunter gehen die Buchstaben weiter)
  const grayText = (s) => {
    if (!lineContrast || s.x1 - s.x0 > 48 || onCell(s, false)) return false;
    const a = Math.round(s.x0 * pxPerPt), b = Math.round(s.x1 * pxPerPt), y = (s.y + s.thick / 2) * pxPerPt;
    let n = 0;
    for (let x = a; x < b; x++) for (let v = Math.round(y + P(0.7)); v <= Math.min(h - 1, y + P(3.4)); v++) if (gray[v * w + x] < 226) { n++; break; }
    return n >= 0.4 * (b - a);
  };
  const hsegs = hAll.filter((s) => (s.x1 - s.x0 >= 18 && !grayText(s)) || onCell(s, false));
  const vsegs = vAll.filter((s) => s.y1 - s.y0 >= 18 || onCell(s, true));
  // Lücken mitten im Wort genauer suchen. Eigene Liste: ob es wirklich welche sind, zeigt erst die Lösung (worksheet.js: withWordGaps)
  const wordLines = findWordLines(sharp, w, h, ptPerPx).map((t) => toPt({ ...t, fill: 1, above: 0, below: 0 }, false)).filter((s) => !onCell(s, false));
  // Belegung ohne Linien – empfindlicher als die Linienerkennung: auch helle Bildflächen sind belegt
  const mask = binarize(gray, w, h, occThreshold);
  if (flat) for (let i = 0; i < mask.length; i++) if (flat[i]) mask[i] = 0;
  const clear = (x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) mask.fill(0, y * w + Math.max(0, x0), y * w + Math.min(w, x1 + 1));
  };
  // (Linien sind mit Kantenglättung etwas breiter als ihr dunkler Kern: 2 Pixel Rand mitlöschen)
  for (const { raw: s } of hsegs) clear(s.x0 - 2, s.y0 - 2, s.x1 + 2, s.y1 + 2);
  for (const { raw: s } of vsegs) clear(s.y0 - 2, s.x0 - 2, s.y1 + 2, s.x1 + 2);
  for (const s of [...hAll, ...vAll, ...wordLines]) delete s.raw;
  const ow = Math.ceil(w * ptPerPx), oh = Math.ceil(h * ptPerPx);
  const cnt = new Uint16Array(ow * oh);
  for (let y = 0; y < h; y++) {
    const oy = Math.min(oh - 1, Math.floor(y * ptPerPx)) * ow;
    for (let x = 0; x < w; x++) if (mask[y * w + x]) cnt[oy + Math.min(ow - 1, Math.floor(x * ptPerPx))]++;
  }
  // einzelne Staubkörner (Fotos) zählen nicht: Feld belegt, wenn genug Tinte drin ist oder ein Nachbar auch belegt ist
  const need = Math.max(1, Math.round(0.35 * pxPerPt * pxPerPt));
  const data = new Uint8Array(ow * oh);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const c = cnt[y * ow + x];
    if (!c) continue;
    if (c >= need) { data[y * ow + x] = 1; continue; }
    let nb = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < oh && xx >= 0 && xx < ow && cnt[yy * ow + xx]) nb++;
    }
    if (nb >= 2) data[y * ow + x] = 1;
  }
  // dunkle Belegung (Text, Bilder): ohne helle Reste von Linien und Flächen
  const dark = new Uint8Array(ow * oh);
  for (let y = 0; y < h; y++) {
    const oy = Math.min(oh - 1, Math.floor(y * ptPerPx)) * ow;
    for (let x = 0; x < w; x++) if (ctx[y * w + x] && mask[y * w + x]) dark[oy + Math.min(ow - 1, Math.floor(x * ptPerPx))] = 1;
  }
  // Helligkeit direkt über und unter jeder Linie (ohne Text): unter einer Schreiblinie ist Papier wie darüber,
  // unter der Oberkante eines Bildes oder einer Farbfläche ist es dunkler
  // Fotos: „____ ____“ – zwei durchgezogene Striche mit Papier dazwischen sind zwei Lücken
  const open = lineContrast && ((x0, x1, y, thick) => {
    const mean = (a, b, d) => { let s = 0, n = 0; for (let x = a; x <= b; x++) { let v = 255; for (let q = Math.max(0, d - P(thick / 2)); q <= Math.min(h - 1, d + P(thick / 2)); q++) v = Math.min(v, sharp[q * w + x]); (s += v), n++; } return n ? s / n : 255; };
    const a = Math.round(x0 * pxPerPt), b = Math.round(x1 * pxPerPt), d = Math.round(y * pxPerPt - 0.5), l = P(8);
    const kern = (mean(Math.max(0, a - l), a - P(1.5), d) + mean(b + P(1.5), Math.min(w - 1, b + l), d)) / 2;
    let frei = 0;
    for (let x = a; x + 2 <= b; x++) frei = Math.max(frei, mean(x, x + 2, d));
    return kern < 225 && frei > kern + 0.72 * (250 - kern);
  });
  const merged = mergeSegs(open ? hsegs.flatMap((s) => splitAtGap(s, sharp, w, h, ptPerPx, pxPerPt)) : hsegs, open);
  const tone = (s, d0, d1) => {
    let sum = 0, n = 0;
    const X0 = Math.max(0, Math.round((s.x0 + 2) * pxPerPt)), X1 = Math.min(w - 1, Math.round((s.x1 - 2) * pxPerPt));
    for (let yy = Math.round((s.y + d0) * pxPerPt); yy <= Math.round((s.y + d1) * pxPerPt); yy++) {
      if (yy < 0 || yy >= h) continue;
      for (let x = X0; x <= X1; x += 2) {
        const v = gray[yy * w + x];
        if (v >= 200) (sum += v), n++;
      }
    }
    return n ? sum / n : 255;
  };
  for (const sg of merged) sg.fillBelow = Math.max(0, tone(sg, -8, -2.5) - tone(sg, 2.5, 8));
  return { hsegs: merged, vsegs, cells, ...(wordLines.length ? { wordLines } : {}), cross: findCrossword(gray, w, h, ptPerPx), eq: findEquals(sharp, w, h, ptPerPx), occ: { w: ow, h: oh, data }, dark: { w: ow, h: oh, data: dark } };
}

/** Zusammenhängende Flächen (4er-Nachbarschaft) mit mask[i] === on → [{ x0, y0, x1, y1, n }] in Pixeln */
export function blobs(mask, w, h, on = 1) {
  const par = [], box = [];
  const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  let prev = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    let k = 0;
    for (let x = 0, o = y * w; x < w; x++) {
      if (mask[o + x] !== on) continue;
      const a = x;
      while (x < w && mask[o + x] === on) x++;
      const b = x - 1;
      let id = -1;
      while (k < prev.length && prev[k].b < a) k++;
      for (let j = k; j < prev.length && prev[j].a <= b; j++) {
        const r = find(prev[j].id);
        if (id < 0) id = r;
        else if (r !== id) {
          const p = box[id], q = box[r];
          (p.x0 = Math.min(p.x0, q.x0)), (p.x1 = Math.max(p.x1, q.x1)), (p.y0 = Math.min(p.y0, q.y0)), (p.y1 = Math.max(p.y1, q.y1)), (p.n += q.n);
          par[r] = id;
        }
      }
      if (id < 0) (id = par.length), par.push(id), box.push({ x0: a, x1: b, y0: y, y1: y, n: b - a + 1 });
      else { const p = box[id]; (p.x0 = Math.min(p.x0, a)), (p.x1 = Math.max(p.x1, b)), (p.y1 = y), (p.n += b - a + 1); }
      row.push({ a, b, id });
    }
    prev = row;
  }
  return box.filter((_, i) => par[i] === i);
}

/**
 * Gitter eines Kreuzworträtsels: gleich große, helle Quadrate, die ringsum von Tinte umschlossen sind (Linien oder dunkler Grund)
 * und in einem gemeinsamen Raster liegen, das nicht voll besetzt ist (volles Raster = Tabelle, Rechenkästchen).
 * → [{ x0, y0, x1, y1, col, row, grid }] in pt (Zellmaß bis Linienmitte)
 */
function crosswordAt(gray, w, h, ptPerPx, threshold) {
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) if (gray[i] < threshold) ink[i] = 1;
  // Linien um einen Pixel verbreitern: eine Unterbrechung durch Rauschen verbindet sonst zwei Kästchen
  const fat = ink.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) if (!ink[i] && (ink[i - 1] || ink[i + 1] || ink[i - w] || ink[i + w])) fat[i] = 1;
  const lo = 9 / ptPerPx, hi = 36 / ptPerPx;
  const all = blobs(fat, w, h, 0).filter((b) => b.x1 - b.x0 >= lo && b.y1 - b.y0 >= lo && b.x1 - b.x0 < 400 / ptPerPx && b.y1 - b.y0 < 400 / ptPerPx && b.n >= 0.68 * (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1));
  const sq = all.filter((b) => { const a = b.x1 - b.x0, c = b.y1 - b.y0; return a <= hi && c <= hi && Math.abs(a - c) <= 0.14 * Math.max(a, c) + 1; });
  const out = [], used = new Set();
  let grid = 0;
  for (const s of sq) {
    if (used.has(s)) continue;
    const size = s.x1 - s.x0, same = all.filter((b) => !used.has(b));
    // Abstand zum nächsten Nachbarn in der Zeile/Spalte = Rastermaß
    const near = [];
    for (const b of sq) {
      const dx = Math.abs(b.x0 - s.x0), dy = Math.abs(b.y0 - s.y0);
      if (b !== s && Math.abs(b.x1 - b.x0 - size) <= 0.12 * size + 1 && ((dy < 0.15 * size && dx > size && dx < 1.35 * size) || (dx < 0.15 * size && dy > size && dy < 1.35 * size))) near.push(Math.max(dx, dy));
    }
    if (!near.length) continue;
    const P = Math.min(...near), cells = new Map([['0,0', s]]), todo = [[s, 0, 0]];
    while (todo.length) {
      const [c, cx, cy] = todo.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${cx + dx},${cy + dy}`;
        if (cells.has(k)) continue;
        const X = (c.x0 + c.x1) / 2 + dx * P, Y = (c.y0 + c.y1) / 2 + dy * P;
        // (zwei Kästchen, deren Trennlinie nicht zu sehen ist, sind eine längliche Fläche: aufteilen)
        const n = same.find((b) => X > b.x0 && X < b.x1 && Y > b.y0 && Y < b.y1 && [b.x1 - b.x0 - size, b.y1 - b.y0 - size].every((d) => Math.abs(d / P - Math.round(d / P)) < 0.2) && b.x1 - b.x0 > 0.8 * size && b.y1 - b.y0 > 0.8 * size && Math.max(b.x1 - b.x0, b.y1 - b.y0) < 6 * P);
        if (!n) continue;
        const nx = n.x1 - n.x0 > 1.5 * size, ny = n.y1 - n.y0 > 1.5 * size;
        const q = nx || ny ? { x0: X - size / 2, x1: X + size / 2, y0: Y - size / 2, y1: Y + size / 2, of: n } : n;
        cells.set(k, q);
        used.add(n);
        todo.push([q, cx + dx, cy + dy]);
      }
    }
    used.add(s);
    const L = [...cells].map(([k, b]) => { const [col, row] = k.split(',').map(Number); return { b, col, row }; });
    const c0 = Math.min(...L.map((q) => q.col)), r0 = Math.min(...L.map((q) => q.row));
    const W = Math.max(...L.map((q) => q.col)) - c0 + 1, H = Math.max(...L.map((q) => q.row)) - r0 + 1;
    if (L.length < 10 || W < 3 || H < 3 || L.length > 0.8 * W * H) continue;
    // (Kreuzworträtsel sind leer bis auf kleine Nummern oben links; Zahlen in der Mitte: Rechentabelle)
    const full = L.filter(({ b }) => {
      const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, r = 0.22 * size;
      let k = 0;
      for (let y = Math.round(my - 0.4 * r); y <= my + r; y++) for (let x = Math.round(mx - 0.4 * r); x <= mx + r; x++) k += ink[y * w + x];
      return k > 0.06 * (1.4 * r) ** 2;
    }).length;
    if (full > 0.3 * L.length) continue;
    for (const { b, col, row } of L) {
      const cx = ((b.x0 + b.x1 + 1) / 2) * ptPerPx, cy = ((b.y0 + b.y1 + 1) / 2) * ptPerPx, r = (P * ptPerPx) / 2;
      out.push({ x0: cx - r, x1: cx + r, y0: cy - r, y1: cy + r, col: col - c0, row: row - r0, grid });
    }
    grid++;
  }
  return out;
}

/** Feine oder blasse Linien reißen je nach Schwelle ab: die Schwelle mit den meisten Kästchen gilt. */
export function findCrossword(gray, w, h, ptPerPx) {
  let best = [];
  for (const t of [215, 235, 246, 190]) { const c = crosswordAt(gray, w, h, ptPerPx, t); if (c.length > best.length) best = c; }
  return best;
}

/** Gleichheitszeichen im Bild: zwei gleich breite, flache Striche dicht übereinander → [{ x0, x1, y0, y1 }] in pt */
export function findEquals(gray, w, h, ptPerPx) {
  const out = [];
  for (const t of [190, 215, 235, 160, 243]) for (const e of equalsAt(gray, w, h, ptPerPx, t)) if (!out.some((o) => o.x0 < e.x1 && o.x1 > e.x0 && o.y0 < e.y1 && o.y1 > e.y0)) out.push(e);
  return out.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}
function equalsAt(gray, w, h, ptPerPx, threshold) {
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) if (gray[i] < threshold) ink[i] = 1;
  const B = blobs(ink, w, h).map((b) => ({ x0: b.x0 * ptPerPx, x1: (b.x1 + 1) * ptPerPx, y0: b.y0 * ptPerPx, y1: (b.y1 + 1) * ptPerPx }))
    .filter((b) => b.x1 - b.x0 >= 3.2 && b.x1 - b.x0 <= 11 && b.y1 - b.y0 <= 2.2 && b.x1 - b.x0 >= 2.4 * (b.y1 - b.y0)).sort((a, b) => a.y0 - b.y0);
  const out = [];
  B.forEach((a, i) => {
    for (let j = i + 1; j < B.length && B[j].y0 - a.y0 < 6; j++) {
      const b = B[j], l = a.x1 - a.x0, gap = b.y0 - a.y1;
      if (gap < 0.4 || gap > 0.55 * l || Math.abs(a.x0 - b.x0) > 0.22 * l + 0.5 || Math.abs(a.x1 - b.x1) > 0.22 * l + 0.5) continue;
      out.push({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: a.y0, y1: b.y1 });
      break;
    }
  });
  return out;
}

/** Durchgezogener Strich mit ein bis drei klaren Unterbrechungen (Leerzeichen zwischen zwei Lücken) → Teilstriche; Punktlinien bleiben ganz */
function splitAtGap(s, g, w, h, pt, px) {
  const x0 = Math.round(s.x0 * px), x1 = Math.min(w - 1, Math.round(s.x1 * px)), yc = s.y * px - 0.5, r = Math.max(1, (s.thick * px) / 2), n = x1 - x0 + 1;
  if (s.x1 - s.x0 < 40) return [s];
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let v = 255; for (let y = Math.max(0, Math.floor(yc - r)); y <= Math.min(h - 1, Math.ceil(yc + r)); y++) v = Math.min(v, g[y * w + x0 + i]); m[i] = v; }
  const kern = [...m].sort((a, b) => a - b)[Math.floor(n * 0.4)], hell = kern + 0.72 * (250 - kern);
  if (kern > 225) return [s];
  const cuts = [];
  for (let i = 0, a = -1; i <= n; i++) {
    if (i < n && m[i] > hell) { if (a < 0) a = i; continue; }
    if (a > 0 && i < n) cuts.push([a, i]);
    a = -1;
  }
  // (Punktlinie „……., ……“: die Abstände zwischen den Punkten sind gleich, der zwischen zwei Lücken ist doppelt so breit)
  const typ = cuts.length > 5 ? cuts.map(([a, b]) => b - a).sort((a, b) => a - b)[cuts.length >> 1] : 0;
  const wide = cuts.filter(([a, b]) => (typ ? b - a >= Math.max(1.85 * typ, typ + 3) : (b - a) * pt >= 1.3));
  if (!wide.length || wide.length > 4 || (!typ && cuts.length > wide.length + 2)) return [s];
  let parts = [], a = 0;
  for (const [p, q] of [...wide, [n, n]]) (parts.push([a, p]), (a = q));
  // (am Anfang, am Ende und dazwischen steht manchmal ein Komma oder Anführungszeichen)
  parts = parts.filter(([a, b]) => (b - a) * pt >= 6);
  if (!parts.length || parts.some(([a, b]) => (b - a) * pt < 18)) return [s];
  return parts.map(([a, b]) => ({ ...s, x0: (x0 + a) * pt, x1: (x0 + b) * pt }));
}

/**
 * Unscharfe Linien (Fotos) zerfallen manchmal in mehrere fast deckungsgleiche Teilstriche, gestrichelte
 * in Stücke: was auf gleicher Höhe liegt und sich überlappt oder fortsetzt, ist eine Linie.
 */
export function mergeSegs(segs, open = null) {
  const out = [];
  for (const s of [...segs].sort((a, b) => a.x0 - b.x0)) {
    // (gleiche Höhe: auch über kleine Unterbrechungen hinweg, z. B. durch Rauschen zerrissene Linien)
    const m = out.find((o) => {
      const dy = Math.abs(o.y - s.y), gap = Math.max(s.x0 - o.x1, o.x0 - s.x1);
      if (open && gap > 1.3 && Math.min(s.x1 - s.x0, o.x1 - o.x0) >= 18 && open(Math.min(o.x1, s.x1), Math.max(o.x0, s.x0), (o.y + s.y) / 2, Math.max(o.thick, s.thick))) return false;
      return (dy < Math.max(2.5, (o.thick + s.thick) / 2) && s.x0 <= o.x1 + 4 && s.x1 >= o.x0 - 4) || (dy < 1.2 && s.x0 <= o.x1 + 9 && s.x1 >= o.x0 - 9);
    });
    if (!m) {
      out.push({ ...s });
      continue;
    }
    const lm = m.x1 - m.x0, ls = s.x1 - s.x0;
    m.y = (m.y * lm + s.y * ls) / (lm + ls);
    m.x0 = Math.min(m.x0, s.x0);
    m.x1 = Math.max(m.x1, s.x1);
    m.thick = Math.max(m.thick, s.thick);
    m.above = Math.min(m.above, s.above);
    m.below = Math.min(m.below, s.below);
  }
  return out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
}

/**
 * Rechtecke aus waagerechten und senkrechten Linien: Kästen, Tabellenzellen, Ankreuzkästchen.
 * Runde Ecken: Linien enden vor der Ecke, deshalb großzügige Toleranz.
 */
export function findCells(hsegs, vsegs, tol = 7) {
  const cells = [];
  const H = hsegs.filter((s) => s.x1 - s.x0 >= 5).sort((a, b) => a.y - b.y);
  // (kurzer Strich dicht neben einer langen Tabellenlinie – Rauschen, Knick im Foto – zerreißt sonst die Randzellen)
  const V0 = vsegs.filter((v) => v.y1 - v.y0 >= 5);
  const V = V0.filter((v) => !V0.some((u) => u !== v && Math.abs(u.x - v.x) <= 8 && u.y0 <= v.y0 + 2 && u.y1 >= v.y1 - 2 && u.y1 - u.y0 >= 4 * (v.y1 - v.y0)));
  for (const A of H) {
    // senkrechte Linien, die an A beginnen oder durch A gehen
    const t = Math.min(tol, Math.max(2.5, (A.x1 - A.x0) * 0.3));
    // Buchstabenschäfte („d“ in „stupid“) hängen nur kurz unter der Tabellenlinie: eine Zellgrenze reicht bis zur nächsten Linie, die durch sie geht
    const spans = (v) => {
      const Bv = H.find((b) => b !== A && b.y > A.y + 4 && b.x0 <= v.x + 2 && b.x1 >= v.x - 2);
      return !Bv || Math.min(v.y1, Bv.y) - Math.max(v.y0, A.y) >= 0.62 * (Bv.y - A.y);
    };
    const vs = V.filter((v) => v.x >= A.x0 - t && v.x <= A.x1 + t && v.y0 <= A.y + t && v.y1 >= A.y + 4 && spans(v)).sort((a, b) => a.x - b.x);
    if (vs.length < 2) continue;
    const cols = [];
    for (const v of vs) {
      const c = cols[cols.length - 1];
      if (c && v.x - c.x <= 2.5) c.vs.push(v);
      else cols.push({ x: v.x, vs: [v] });
    }
    for (let k = 0; k + 1 < cols.length; k++) {
      const xl = cols[k].x, xr = cols[k + 1].x;
      if (xr - xl < 4.5) continue;
      const tt = Math.min(tol, Math.max(2.5, (xr - xl) * 0.3));
      if (A.x0 > xl + tt || A.x1 < xr - tt) continue;
      const reach = Math.min(Math.max(...cols[k].vs.map((v) => v.y1)), Math.max(...cols[k + 1].vs.map((v) => v.y1)));
      // nächste waagerechte Linie darunter, die von Rand zu Rand geht
      const B = H.find((b) => b !== A && b.y > A.y + 4 && b.y <= reach + tt && b.x0 <= xl + tt && b.x1 >= xr - tt);
      if (!B) continue;
      if (!cells.some((c) => Math.abs(c.x0 - xl) < 2 && Math.abs(c.x1 - xr) < 2 && Math.abs(c.y0 - A.y) < 2 && Math.abs(c.y1 - B.y) < 2)) cells.push({ x0: xl, x1: xr, y0: A.y, y1: B.y });
    }
  }
  return cells;
}

/**
 * Schreiblinien in den Spalten einer Tabelle reichen nicht ganz bis zum Rand; mal sind sie dann Zellgrenzen, mal nicht. Hat die Nachbarspalte
 * auf denselben Höhen Grenzen und liegen hier fast durchgehende Linien, werden die Zellen genauso geteilt.
 */
export function splitLike(cells, hsegs) {
  const out = [];
  for (const c of cells) {
    const w = c.x1 - c.x0, near = w < 30 ? [] : cells.filter((d) => d !== c && Math.min(Math.abs(d.x0 - c.x1), Math.abs(d.x1 - c.x0)) < 2.5);
    const ys = [];
    for (const s of near.length ? hsegs : []) {
      if (s.y < c.y0 + 8 || s.y > c.y1 - 8 || s.x0 < c.x0 - 3 || s.x1 > c.x1 + 3 || s.x1 - s.x0 < 0.85 * w || ys.some((y) => Math.abs(y - s.y) < 8)) continue;
      if (near.some((d) => Math.abs(d.y0 - s.y) < 2 || Math.abs(d.y1 - s.y) < 2)) ys.push(s.y);
    }
    if (ys.length < 2) { out.push(c); continue; }
    ys.sort((a, b) => a - b);
    [c.y0, ...ys].forEach((y, i) => out.push({ ...c, y0: y, y1: ys[i] ?? c.y1 }));
  }
  return out;
}

/** Belegte Felder in einem Rechteck (pt) zählen. */
export function occCount(occ, x0, y0, x1, y1) {
  if (!occ) return 0;
  let n = 0;
  const X0 = clamp(Math.floor(x0), 0, occ.w), X1 = clamp(Math.ceil(x1), 0, occ.w);
  const Y0 = clamp(Math.floor(y0), 0, occ.h), Y1 = clamp(Math.ceil(y1), 0, occ.h);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) n += occ.data[y * occ.w + x];
  return n;
}

/** Pro pt-Zeile: erste belegte Spalte ab x0 (bis x1), sonst x1. */
export function freeRightOf(occ, x0, x1, y) {
  if (!occ) return x1;
  const Y = Math.floor(y);
  if (Y < 0 || Y >= occ.h) return x1;
  const X0 = clamp(Math.floor(x0), 0, occ.w), X1 = clamp(Math.ceil(x1), 0, occ.w);
  for (let x = X0; x < X1; x++) if (occ.data[Y * occ.w + x]) return x;
  return x1;
}

// ------------------------------------------------------------------ Blatt im Foto finden und entzerren
/**
 * Findet die vier Ecken des Blattes in einem Foto: Das Blatt ist heller als der Untergrund und seine Kanten
 * sind zu sehen. Jede Kante wird aus vielen Kantenpunkten als Gerade bestimmt (robust gegen Text am Rand).
 * @returns [[x,y] oben links, oben rechts, unten rechts, unten links] (Pixel) oder null
 */
export function findSheetQuad(gray, w, h) {
  const at = (x, y) => gray[y * w + x];
  const center = [];
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y += 4) for (let x = Math.floor(w * 0.3); x < w * 0.7; x += 4) center.push(at(x, y));
  center.sort((a, b) => a - b);
  const paper = center[Math.floor(center.length * 0.9)];
  if (!paper || paper < 70) return null;
  const R = Math.max(2, Math.round(w / 300)); // halbe Breite des Helligkeitssprungs
  const L = Math.max(8, Math.round(w / 45)); // Strecke dahinter, die hell bleiben muss
  const minStep = Math.max(20, paper * 0.18);
  // Kante in einem Profil (von außen nach innen): bis dorthin alles deutlich dunkler, dahinter hell
  const edgeIn = (p) => {
    const n = p.length;
    const pre = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + p[i];
    const mean = (a, b) => (pre[Math.min(n, b)] - pre[Math.max(0, a)]) / Math.max(1, Math.min(n, b) - Math.max(0, a));
    const limit = Math.floor(n * 0.42);
    for (let i = R + 2; i < limit; i++) {
      const inside = mean(i + R, i + R + L);
      if (inside < 0.55 * paper) continue;
      const outside = mean(i - R - L, i - R);
      if (inside - outside < minStep || outside > 0.82 * inside) continue;
      if (mean(0, i - R) > 0.85 * inside) continue; // auch ganz außen kein Papier
      let best = i, g = -1;
      for (let j = Math.max(1, i - R); j < Math.min(n - 1, i + R + L); j++) {
        const d = p[j + 1] - p[j - 1];
        if (d > g) (g = d), (best = j);
      }
      return best;
    }
    return -1;
  };
  const rowProfile = (y, rev) => {
    const p = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let d = -2; d <= 2; d++) s += at(rev ? w - 1 - x : x, clamp(y + d, 0, h - 1));
      p[x] = s / 5;
    }
    return p;
  };
  const colProfile = (x, rev) => {
    const p = new Float32Array(h);
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let d = -2; d <= 2; d++) s += at(clamp(x + d, 0, w - 1), rev ? h - 1 - y : y);
      p[y] = s / 5;
    }
    return p;
  };
  const side = (vertical, rev) => {
    const pts = [];
    const n = vertical ? h : w, step = Math.max(3, Math.round(n / 150));
    for (let t = Math.floor(n * 0.12); t < n * 0.88; t += step) {
      const e = edgeIn(vertical ? rowProfile(t, rev) : colProfile(t, rev));
      if (e < 0) continue;
      const pos = rev ? (vertical ? w : h) - 1 - e : e;
      pts.push([t, pos]); // Kante als pos = a*t + b
    }
    if (pts.length < 0.25 * ((n * 0.76) / step)) return null;
    // robuste Gerade: wiederholt anpassen und Ausreißer weglassen
    let use = pts;
    let a = 0, b = 0;
    for (let it = 0; it < 4; it++) {
      const m = use.length;
      if (m < 6) return null;
      let st = 0, sp = 0, stt = 0, stp = 0;
      for (const [t, p] of use) (st += t), (sp += p), (stt += t * t), (stp += t * p);
      const den = m * stt - st * st;
      a = den ? (m * stp - st * sp) / den : 0;
      b = (sp - a * st) / m;
      const res = use.map(([t, p]) => Math.abs(p - (a * t + b)));
      const lim = Math.max(1.5, [...res].sort((x, y) => x - y)[Math.floor(m * 0.6)] * 2.5);
      use = use.filter((_, i) => res[i] <= lim);
    }
    if (use.length < 0.6 * pts.length || Math.abs(a) > 0.36) return null;
    return { a, b };
  };
  const left = side(true, false), right = side(true, true), top = side(false, false), bottom = side(false, true);
  if (!left || !right || !top || !bottom) return null;
  // Schnittpunkte: senkrechte Kante x = a*y + b, waagerechte y = a*x + b
  const cross = (v, hz) => {
    const y = (hz.a * v.b + hz.b) / (1 - hz.a * v.a);
    return [v.a * y + v.b, y];
  };
  const q = [cross(left, top), cross(right, top), cross(right, bottom), cross(left, bottom)];
  // Plausibel? Ecken im Bild, Fläche groß genug, Winkel fast rechtwinklig, Gegenseiten ähnlich lang
  if (q.some(([x, y]) => x < -0.03 * w || x > 1.03 * w || y < -0.03 * h || y > 1.03 * h)) return null;
  const len = (p, r) => Math.hypot(r[0] - p[0], r[1] - p[1]);
  const area = Math.abs(q.reduce((s, p, i) => s + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2;
  if (area < 0.3 * w * h) return null;
  const [t1, b1, l1, r1] = [len(q[0], q[1]), len(q[3], q[2]), len(q[0], q[3]), len(q[1], q[2])];
  if (Math.min(t1, b1) / Math.max(t1, b1) < 0.75 || Math.min(l1, r1) / Math.max(l1, r1) < 0.75) return null;
  for (let i = 0; i < 4; i++) {
    const p = q[(i + 3) % 4], c = q[i], nx = q[(i + 1) % 4];
    const v1 = [p[0] - c[0], p[1] - c[1]], v2 = [nx[0] - c[0], nx[1] - c[1]];
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    if (Math.abs(cos) > 0.34) return null; // mehr als ~20° von rechtwinklig
  }
  return q;
}

/** Projektive Abbildung: Matrix H (3×3, h8 = 1), die Punkte `from` auf `to` abbildet (je 4 Punkte). */
export function homography(from, to) {
  const A = [], B = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    B.push(u);
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    B.push(v);
  }
  // Gauß mit Spaltenpivot
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [B[c], B[piv]] = [B[piv], B[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      B[r] -= f * B[c];
    }
  }
  return [...B.map((b, i) => b / A[i][i]), 1];
}

/**
 * Bild entzerren: das Viereck `quad` (oben links, oben rechts, unten rechts, unten links) aus src (RGBA)
 * wird zu einem Rechteck dw×dh. Bilinear abgetastet.
 */
export function warpPerspective(src, sw, sh, quad, dw, dh) {
  const H = homography([[0, 0], [dw - 1, 0], [dw - 1, dh - 1], [0, dh - 1]], quad);
  const out = new Uint8ClampedArray(dw * dh * 4);
  if (!H) return out;
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const z = H[6] * x + H[7] * y + 1;
      const u = (H[0] * x + H[1] * y + H[2]) / z, v = (H[3] * x + H[4] * y + H[5]) / z;
      const x0 = Math.floor(u), y0 = Math.floor(v), tx = u - x0, ty = v - y0;
      const o = (y * dw + x) * 4;
      const X0 = clamp(x0, 0, sw - 1), X1 = clamp(x0 + 1, 0, sw - 1), Y0 = clamp(y0, 0, sh - 1), Y1 = clamp(y0 + 1, 0, sh - 1);
      const i00 = (Y0 * sw + X0) * 4, i10 = (Y0 * sw + X1) * 4, i01 = (Y1 * sw + X0) * 4, i11 = (Y1 * sw + X1) * 4;
      for (let c = 0; c < 4; c++) {
        out[o + c] = (src[i00 + c] * (1 - tx) + src[i10 + c] * tx) * (1 - ty) + (src[i01 + c] * (1 - tx) + src[i11 + c] * tx) * ty;
      }
    }
  }
  return out;
}

/**
 * Hohle, kreisrunde Zeichen (Auswahlkreise ○) von 6,5–22 pt Durchmesser. Rückgabe wie Zellen
 * ({x0,y0,x1,y1}) mit `ring: true`. Füllungen (●, Symbole) und Buchstaben („o“, „O“) zählen nicht.
 */
export function findRings(bin, w, h, ptPerPx) {
  const pxPerPt = 1 / ptPerPx;
  const lo = Math.max(5, Math.round(6.5 * pxPerPt)), hi = Math.round(22 * pxPerPt);
  const lab = new Int32Array(w * h);
  const out = [];
  const stack = [];
  let id = 0;
  for (let y0 = 0; y0 < h; y0++) {
    for (let x0 = 0; x0 < w; x0++) {
      const i0 = y0 * w + x0;
      if (!bin[i0] || lab[i0]) continue;
      id++;
      let minX = x0, maxX = x0, minY = y0, maxY = y0, n = 0, big = false;
      stack.length = 0;
      stack.push(i0);
      lab[i0] = id;
      while (stack.length) {
        const i = stack.pop();
        const x = i % w, y = (i - x) / w;
        n++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (maxX - minX > hi || maxY - minY > hi) big = true;
        // (große Komponenten weiter markieren, aber nicht auswerten)
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (bin[j] && !lab[j]) (lab[j] = id), stack.push(j);
        }
      }
      if (big) continue;
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      if (bw < lo || bh < lo || Math.abs(bw - bh) > 0.14 * Math.max(bw, bh)) continue;
      const R = Math.min(bw, bh) / 2, cx = minX + bw / 2, cy = minY + bh / 2;
      const fill = n / (bw * bh);
      if (fill < 0.14 || fill > 0.62) continue;
      // Mitte leer
      let centre = 0, cn = 0;
      for (let y = Math.round(cy - 0.35 * R); y <= Math.round(cy + 0.35 * R); y++) for (let x = Math.round(cx - 0.35 * R); x <= Math.round(cx + 0.35 * R); x++) (cn++, bin[y * w + x] && centre++);
      if (centre > 0.08 * cn) continue;
      // Ring geschlossen: auf fast jedem Strahl ein Pixel dieser Komponente
      let hit = 0;
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * 2 * Math.PI;
        let ok = false;
        for (let r = 0.6 * R; r <= R + 0.5 && !ok; r += 0.5) {
          const x = Math.round(cx + Math.cos(ang) * r - 0.5), y = Math.round(cy + Math.sin(ang) * r - 0.5);
          if (x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id) ok = true;
        }
        if (ok) hit++;
      }
      if (hit < 22) continue;
      out.push({ x0: minX * ptPerPx, x1: (maxX + 1) * ptPerPx, y0: minY * ptPerPx, y1: (maxY + 1) * ptPerPx, ring: true });
    }
  }
  return out;
}

/**
 * Striche von Lücken mitten im Wort („Wei__en“). Sie berühren oft die Buchstaben daneben, auf unscharfen Fotos kleben sie daran und laufen
 * leicht schräg; die Liniensuche verliert sie dann. Hier wird Spalte für Spalte verfolgt, wo ein dünner dunkler Strich mit freiem Platz
 * darüber und darunter liegt.
 * Gilt nur, wenn mindestens vier solche Striche an einem Buchstaben hängen.
 * @returns [{ x0, x1, y0, y1, y }] in Bildpunkten
 */
export function findWordLines(gray, w, h, ptPerPx) {
  const P = (pt) => pt / ptPerPx, best = [];
  for (const thr of [225, 205, 180]) {
    const dark = (x, y) => gray[y * w + x] < thr;
    const thick = Math.max(2, Math.round(P(2.6))), over = Math.round(P(4)), under = Math.max(1, Math.round(P(1.3)));
    // je Spalte: Mitten dünner Striche
    const open = [], done = [];
    for (let x = 0; x < w; x++) {
      const at = [];
      for (let y = over; y < h - under - 1; y++) {
        if (!dark(x, y) || dark(x, y - 1)) continue;
        let e = y;
        while (e < h - 1 && dark(x, e + 1) && e - y <= thick) e++;
        if (e - y + 1 > thick) { while (e < h - 1 && dark(x, e + 1)) e++; y = e; continue; }
        let frei = true;
        for (let v = 2; frei && v <= over; v++) if (dark(x, y - v)) frei = false;
        for (let v = 2; frei && v <= under; v++) if (e + v < h && dark(x, e + v)) frei = false;
        if (frei) at.push((y + e) / 2);
        y = e;
      }
      for (const m of at) {
        const t = open.find((o) => o.last < x && Math.abs(o.y - m) <= 1.5);
        if (t) (t.last = x), (t.y = 0.6 * t.y + 0.4 * m), t.n++, (t.a = Math.min(t.a, m)), (t.b = Math.max(t.b, m)), (t.sum += m);
        else open.push({ x0: x, last: x, y: m, n: 1, a: m, b: m, sum: m });
      }
      for (let i = open.length - 1; i >= 0; i--) if (x - open[i].last > 2) done.push(...open.splice(i, 1));
    }
    done.push(...open);
    const got = done.map((t) => ({ x0: t.x0, x1: t.last, y: t.sum / t.n, a: t.a, b: t.b, n: t.n })).filter((t) => t.x1 - t.x0 >= P(9) && t.n >= 0.85 * (t.x1 - t.x0) && t.b - t.a <= Math.max(3, 0.08 * (t.x1 - t.x0)));
    // Buchstabe direkt daneben, und der Strich geht dahinter nicht weiter (Tabellenlinie)
    const letter = (t, d) => {
      const e = d < 0 ? t.x0 : t.x1;
      let cols = 0;
      for (let k = 1; k <= P(5); k++) { const x = e + d * k; if (x < 0 || x >= w) break; let n = 0; for (let y = Math.max(0, Math.round(t.y - P(8))); y < t.y - P(1.5); y++) if (dark(x, y)) n++; if (n >= P(1)) cols++; }
      return cols >= P(0.7);
    };
    const line = (t) => got.some((o) => o !== t && Math.abs(o.y - t.y) < P(2.5) && Math.max(o.x0 - t.x1, t.x0 - o.x1) < P(5) && Math.max(o.x1, t.x1) - Math.min(o.x0, t.x0) > P(75));
    const ok = got.filter((t) => t.x1 - t.x0 <= P(75) && !line(t) && (letter(t, -1) || letter(t, 1)));
    if (ok.length > best.length) best.splice(0, best.length, ...ok);
  }
  return best.length < 4 ? [] : best.map((t) => ({ x0: t.x0, x1: t.x1, y0: Math.round(t.a - 1), y1: Math.round(t.b + 1), y: t.y }));
}

/**
 * Screenshot vom Handy: Das Blatt steht zwischen dunklen Balken (Statusleiste, Rand der Fotos-App). → { x0, y0, x1, y1 } des Blatts oder null.
 * Nur wenn die Kante ganz gerade ist, also von dunkel auf Papier springt. Ein Blatt auf dunklem Tisch entzerrt findSheetQuad.
 */
export function screenshotCrop(g, W, H) {
  // heller Anteil je Zeile bzw. Spalte (nur innerhalb des bisherigen Ausschnitts)
  const share = (n, at) => Array.from({ length: n }, (_, i) => at(i));
  const trim = (v) => {
    const n = v.length, jump = Math.max(2, Math.round(n * 0.006)), run = Math.max(4, Math.round(n * 0.02));
    const edge = (get) => {
      if (get(0) > 0.25) return 0; // hell bis zum Rand
      for (let i = 1; i < n * 0.6; i++) {
        if (get(i) < 0.9) continue;
        let k = 0;
        while (k < run && get(i + k) >= 0.4) k++;
        if (k < run) continue;
        for (let j = 0; j < i - jump; j++) if (get(j) > 0.4) return 0; // davor war es nicht durchgehend dunkel
        return get(Math.max(0, i - jump)) < 0.25 ? i : 0;
      }
      return 0;
    };
    return [edge((i) => v[i]), n - edge((i) => v[n - 1 - i])];
  };
  const bright = (x0, x1, y0, y1) => { let n = 0, c = 0; for (let y = y0; y < y1; y += y1 - y0 > 1 ? 2 : 1) for (let x = x0; x < x1; x += x1 - x0 > 1 ? 2 : 1) { n++; if (g[y * W + x] > 165) c++; } return n ? c / n : 0; };
  const [y0, y1] = trim(share(H, (y) => bright(0, W, y, y + 1)));
  const [x0, x1] = trim(share(W, (x) => bright(x, x + 1, y0, y1)));
  if ((!x0 && !y0 && x1 === W && y1 === H) || (x1 - x0) * (y1 - y0) < 0.2 * W * H || x1 - x0 < 0.4 * W || y1 - y0 < 0.15 * H) return null;
  return { x0, y0, x1, y1 };
}
