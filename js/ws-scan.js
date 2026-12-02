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
function scanRuns(bin, ctx, w, h, { minLen, maxGap, minFill, maxThick, band, gray = null, maxMean = 255, minContrast = 0 }, transpose = false) {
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
  const thinPiece = (x0, x1, y) => {
    const ya = y - maxThick, yb = y + maxThick;
    const len = x1 - x0 + 1;
    const end = Math.min(4, Math.floor(len / 4)); // Ecken eines Kastens: Seitenlinie am Ende
    let bad = 0, cross = 0;
    const allow = Math.max(1, Math.floor(len * 0.1));
    for (let x = x0; x <= x1; x++) {
      const a = ya >= 0 && near(x, ya), b = yb < H && near(x, yb);
      if (!a && !b) continue;
      if (a && b) {
        if (++cross > len * 0.3) return false; // senkrechte Linie kreuzt
      } else if (x - x0 >= end && x1 - x >= end && ++bad > allow) return false;
    }
    return true;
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
      const thin = thinPiece(p0, p1, y);
      if (!thin) close();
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
      const seg = active.find((a) => !a.used && Math.min(a.x1, r.x1) - Math.max(a.x0, r.x0) >= 0.5 * Math.min(a.x1 - a.x0, r.x1 - r.x0));
      if (seg) {
        seg.used = true;
        seg.y1 = y;
        seg.x0 = Math.min(seg.x0, r.x0);
        seg.x1 = Math.max(seg.x1, r.x1);
        seg.sy += y * r.ink;
        seg.ink += r.ink;
        seg.rows++;
        seg.best = Math.max(seg.best, r.x1 - r.x0);
        next.push(seg);
      } else next.push({ x0: r.x0, x1: r.x1, y0: y, y1: y, sy: y * r.ink, ink: r.ink, rows: 1, best: r.x1 - r.x0, used: true });
    }
    for (const a of active) if (!a.used) done.push(a);
    for (const a of next) a.used = false;
    active = next;
  }
  done.push(...active);
  const out = [];
  for (const sgm of done) {
    if (sgm.y1 - sgm.y0 + 1 > maxThick) continue;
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

/**
 * Ganze Seite auswerten.
 * @param gray Uint8Array (w*h), 0 = schwarz, 255 = Papier (am besten schon mit normalizeBackground)
 * @param ptPerPx Umrechnung Bildpunkt → pt
 * @returns {{ hsegs, vsegs, cells, occ: { w, h, data: Uint8Array } }}  (pt)
 */
export function scanPage(gray, w, h, ptPerPx, { threshold = 228, occThreshold = 242, lineMean = 255, lineContrast = 0, thinLight = 0 } = {}) {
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
  const ctx = binarize(gray, w, h, Math.min(threshold, 200));
  const opts = { minLen: P(6), maxGap: P(3.6), minFill: 0.28, maxThick: P(3.2), band: P(2.8), gray, maxMean: lineMean, minContrast: lineContrast };
  const hRaw = scanRuns(bin, ctx, w, h, opts).filter((s) => s.above < 0.45 && s.below < 0.45);
  const vRaw = scanRuns(bin, ctx, w, h, { ...opts, maxGap: P(2) }, true).filter((s) => s.above < 0.45 && s.below < 0.45);
  const toPt = (s, vertical) =>
    vertical
      ? { y0: s.x0 * ptPerPx, y1: (s.x1 + 1) * ptPerPx, x: (s.y + 0.5) * ptPerPx, thick: (s.y1 - s.y0 + 1) * ptPerPx, fill: s.fill, left: s.above, right: s.below, raw: s }
      : { x0: s.x0 * ptPerPx, x1: (s.x1 + 1) * ptPerPx, y: (s.y + 0.5) * ptPerPx, thick: (s.y1 - s.y0 + 1) * ptPerPx, fill: s.fill, above: s.above, below: s.below, raw: s };
  // Text erzeugt keine dünnen Striche; was oben UND unten dicht belegt ist, ist keine Linie
  const hAll = hRaw.map((s) => toPt(s, false)).sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const vAll = vRaw.map((s) => toPt(s, true)).sort((a, b) => a.x - b.x || a.y0 - b.y0);
  const cells = findCells(hAll, vAll);
  const onCell = (s, vertical) =>
    cells.some((c) =>
      vertical
        ? (Math.abs(s.x - c.x0) < 2.5 || Math.abs(s.x - c.x1) < 2.5) && s.y0 < c.y1 + 2 && s.y1 > c.y0 - 2
        : (Math.abs(s.y - c.y0) < 2.5 || Math.abs(s.y - c.y1) < 2.5) && s.x0 < c.x1 + 2 && s.x1 > c.x0 - 2,
    );
  // echte Linien: lang oder Rand eines Kastens (kurze Striche sind Teile von Buchstaben)
  const hsegs = hAll.filter((s) => s.x1 - s.x0 >= 18 || onCell(s, false));
  const vsegs = vAll.filter((s) => s.y1 - s.y0 >= 18 || onCell(s, true));
  // Belegung ohne Linien – empfindlicher als die Linienerkennung: auch helle Bildflächen sind belegt
  const mask = binarize(gray, w, h, occThreshold);
  const clear = (x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) mask.fill(0, y * w + Math.max(0, x0), y * w + Math.min(w, x1 + 1));
  };
  // (Linien sind mit Kantenglättung etwas breiter als ihr dunkler Kern: 2 Pixel Rand mitlöschen)
  for (const { raw: s } of hsegs) clear(s.x0 - 2, s.y0 - 2, s.x1 + 2, s.y1 + 2);
  for (const { raw: s } of vsegs) clear(s.y0 - 2, s.x0 - 2, s.y1 + 2, s.x1 + 2);
  for (const s of [...hAll, ...vAll]) delete s.raw;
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
  return { hsegs, vsegs, cells, occ: { w: ow, h: oh, data }, dark: { w: ow, h: oh, data: dark } };
}

/**
 * Rechtecke aus waagerechten und senkrechten Linien: Kästen, Tabellenzellen, Ankreuzkästchen.
 * Runde Ecken: Linien enden vor der Ecke, deshalb großzügige Toleranz.
 */
export function findCells(hsegs, vsegs, tol = 7) {
  const cells = [];
  const H = hsegs.filter((s) => s.x1 - s.x0 >= 5).sort((a, b) => a.y - b.y);
  const V = vsegs.filter((v) => v.y1 - v.y0 >= 5);
  for (const A of H) {
    // senkrechte Linien, die an A beginnen oder durch A gehen
    const t = Math.min(tol, Math.max(2.5, (A.x1 - A.x0) * 0.3));
    const vs = V.filter((v) => v.x >= A.x0 - t && v.x <= A.x1 + t && v.y0 <= A.y + t && v.y1 >= A.y + 4).sort((a, b) => a.x - b.x);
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
