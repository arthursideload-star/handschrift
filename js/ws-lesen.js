// Arbeitsblatt-Foto lesen: PP-OCRv6 auf dem Gerät (local-ocr.js), sonst Tesseract (ocr.js).
// PP-OCR liest gedruckten Text auf Fotos deutlich sicherer, liefert aber ganze Zeilen mit groben Kästen. Hier werden daraus Wörter mit genauen
// Kästen und Zeichenstellen: Die Tinte im Bild zeigt, wo ein Wort anfängt und aufhört, und trennt Wörter, zwischen denen das Leerzeichen fehlt.
// Ergebnis wie bei recognizeCanvas: { lines: [{ text, x0, y0, x1, y1, conf, words: [{ text, x0, y0, x1, y1, conf }] }] } in Bildpunkten.

import { charWidth } from './worksheet.js';

/**
 * Tinte des Bildes: 1 = deutlich dunkler als der Grund ringsum (auch in grauen Tabellenköpfen und farbigen Kästen; hellgraue Silben zählen mit).
 * g = Graustufen, 255 = Papier
 */
export function inkOf(g, W, H = 1) {
  const B = 16, bw = Math.ceil(W / B), bh = Math.ceil(H / B), top = new Uint8Array(bw * bh), a = new Uint8Array(g.length), hist = new Uint16Array(256);
  for (let v = 0; v < bh; v++) for (let u = 0; u < bw; u++) {
    hist.fill(0);
    let n = 0;
    for (let y = v * B; y < Math.min(H, v * B + B); y++) for (let x = u * B; x < Math.min(W, u * B + B); x++) hist[g[y * W + x]]++, n++;
    let k = 255;
    for (let c = 0; k > 0 && (c += hist[k]) < 0.15 * n; k--);
    top[v * bw + u] = k;
  }
  // Grund = hellster der Nachbarblöcke, gemittelt (ein Block kann ganz von einem dicken Buchstaben bedeckt sein)
  const base = new Uint8Array(bw * bh);
  for (let v = 0; v < bh; v++) for (let u = 0; u < bw; u++) {
    const q = [];
    for (let y = Math.max(0, v - 1); y <= Math.min(bh - 1, v + 1); y++) for (let x = Math.max(0, u - 1); x <= Math.min(bw - 1, u + 1); x++) q.push(top[y * bw + x]);
    q.sort((p, r) => p - r);
    base[v * bw + u] = q[q.length >> 1];
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] < 0.8 * base[((y / B) | 0) * bw + ((x / B) | 0)]) a[y * W + x] = 1;
  return a;
}

/**
 * Zeichen (Mitte x grob bekannt) auf die Tintenstücke einer Zeile verteilen, sodass Breite und Lage am besten passen.
 * Ein Stück kann mehrere Zeichen enthalten (berühren sich), ein Zeichen aus mehreren Stücken bestehen.
 * @returns freie Stellen zwischen zwei Zeichen [{ i, w, at }]: vor Zeichen i, w breit
 */
export function gapsBetween(ch, runs, em) {
  const n = ch.length, m = runs.length, wd = ch.map((c) => Math.max(120, charWidth(c.c) - 80));
  const k = runs.reduce((a, r) => a + r.x1 - r.x0, 0) / wd.reduce((a, b) => a + b, 0), N = m + 1;
  const best = new Float64Array((n + 1) * N).fill(Infinity), from = new Int32Array((n + 1) * N).fill(-1);
  best[0] = 0;
  const step = (i, j, a, b, c) => { const q = (i + a) * N + j + b, v = best[i * N + j] + c; if (v < best[q]) (best[q] = v), (from[q] = a * 8 + b); };
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (best[i * N + j] === Infinity) continue;
      if (j < m) step(i, j, 0, 1, 0.5 + (runs[j].x1 - runs[j].x0) / em); // Fleck ohne Zeichen
      if (i < n) step(i, j, 1, 0, 1.2); // Zeichen ohne Tinte
      for (let a = 1, w = 0, x = 0; a <= 6 && i + a <= n && j < m; a++) {
        (w += wd[i + a - 1] * k), (x += ch[i + a - 1].x);
        for (let b = 1; b <= (a > 1 ? 1 : 3) && j + b <= m; b++) {
          const x0 = runs[j].x0, x1 = runs[j + b - 1].x1;
          if (b > 1 && x1 - x0 > 1.1 * em) break;
          step(i, j, a, b, Math.abs(x1 - x0 - w) / em + (0.8 * Math.abs((x0 + x1) / 2 - x / a)) / em + 0.08 * (a - 1) + 0.12 * (b - 1));
        }
      }
    }
  }
  const out = [];
  for (let i = n, j = m, next = null; i > 0 || j > 0; ) {
    const f = from[i * N + j], a = f >> 3, b = f & 7;
    if (f < 0) break;
    if (a && b) {
      const x1 = runs[j - 1].x1;
      if (next) out.push({ i: next.i, w: next.x0 - x1, at: (next.x0 + x1) / 2 });
      next = { i: i - a, x0: runs[j - b].x0 };
    } else if (a && next) next = { i: i - 1, x0: next.x0 };
    (i -= a), (j -= b);
  }
  return out.reverse();
}

/**
 * Gelesene Zeilen (mit Zeichenstellen) → Wörter mit Kästen aus der Tinte.
 * @param items [{ quad, text, conf (0–1), chars: [{ c, p, f }] }] – f = Stelle in der Zeile (0…1)
 * @param ink Uint8Array W×H
 */
export function wordsFromInk(items, ink, W, H) {
  const out = [];
  for (const it of items) {
    const [tl, tr, br, bl] = it.quad;
    const X0 = Math.max(0, Math.floor(Math.min(tl[0], bl[0]))), X1 = Math.min(W - 1, Math.ceil(Math.max(tr[0], br[0])));
    const hBox = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]), slope = (tr[1] - tl[1]) / Math.max(1, tr[0] - tl[0]);
    const cs = (it.chars || []).filter((c) => c.c).map((c) => (c.c === 'β' ? { ...c, c: 'ß' } : c));
    if (!cs.length || X1 - X0 < 2) continue;
    // Mitte der Zeile an der Stelle x; der Kasten ist rundum etwas größer als die Schrift
    const mid = (x) => (tl[1] + bl[1]) / 2 + slope * (x - (tl[0] + bl[0]) / 2), half = hBox * 0.47;
    const col = new Uint16Array(X1 - X0 + 1);
    for (let x = X0; x <= X1; x++) { const m = mid(x); let n = 0; for (let y = Math.max(0, Math.round(m - half)); y <= Math.min(H - 1, Math.round(m + half)); y++) n += ink[y * W + x]; col[x - X0] = n; }
    const px = (c) => tl[0] + c.f * (tr[0] - tl[0]);
    // Höhe der Schrift aus der Tinte der ganzen Zeile
    const box = (a, b) => {
      let y0 = H, y1 = -1, x0 = b, x1 = a;
      for (let x = Math.max(X0, Math.floor(a)); x <= Math.min(X1, Math.ceil(b)); x++) {
        if (!col[x - X0]) continue;
        x0 = Math.min(x0, x), x1 = Math.max(x1, x);
        const m = mid(x);
        for (let y = Math.max(0, Math.round(m - half)); y <= Math.min(H - 1, Math.round(m + half)); y++) if (ink[y * W + x]) (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
      }
      return y1 < 0 ? null : { x0, x1: x1 + 1, y0, y1: y1 + 1 };
    };
    const all = box(X0, X1);
    if (!all) continue;
    const em = Math.min(hBox, (all.y1 - all.y0) * 1.05);
    // Tintenstücke der Zeile (durch freie Bildspalten getrennt) den Zeichen zuordnen: Zeichenstelle → freie Stelle davor
    const runs = [];
    for (let i = all.x0 - X0, from = -1; i <= all.x1 - X0; i++) {
      if (i < col.length && col[i]) { if (from < 0) from = i; } else if (from >= 0) { runs.push({ x0: X0 + from, x1: X0 + i }); from = -1; }
    }
    const ch = [], spaced = new Set();
    for (const c of cs) c.c === ' ' ? spaced.add(ch.length) : ch.push({ ...c, x: px(c) });
    if (!ch.length || !runs.length) continue;
    const gaps = gapsBetween(ch, runs, em), cut = new Map();
    const inner = gaps.filter((g) => !spaced.has(g.i)).map((g) => g.w).sort((p, q) => p - q), ws = gaps.filter((g) => spaced.has(g.i)).map((g) => g.w).sort((p, q) => p - q);
    // fehlende Leerzeichen: Lücken, die deutlich breiter sind als zwischen den Buchstaben dieser Zeile und so breit wie die anderen Wortabstände
    const min = Math.max((ws.length || ch.length > 8 ? 0.22 : 0.33) * em, inner.length > 1 ? 2.4 * inner[Math.floor(inner.length * 0.6)] : 0, ws.length ? 0.7 * ws[ws.length >> 1] : 0);
    for (const g of gaps) if (g.w >= min || spaced.has(g.i)) cut.set(g.i, g);
    // Leerzeichen gelesen, aber keine freie Stelle gefunden (Fleck dazwischen): in der Mitte trennen
    for (const i of spaced) if (i > 0 && i < ch.length && !cut.has(i)) cut.set(i, { i, w: 0, at: (ch[i - 1].x + ch[i].x) / 2 });
    const words = [], at = [...cut.keys()].sort((p, q) => p - q);
    [0, ...at].forEach((i, n) => {
      const q = ch.slice(i, at[n] ?? ch.length), b = box(n ? cut.get(i).at : X0, n < at.length ? cut.get(at[n]).at : X1);
      if (b && q.length) words.push({ text: q.map((c) => c.c).join(''), conf: Math.round(1000 * Math.min(...q.map((c) => c.p))) / 10, ...b });
    });
    if (words.length) out.push({ sicher: true, text: words.map((w) => w.text).join(' '), conf: Math.round(1000 * it.conf) / 10, x0: Math.min(...words.map((w) => w.x0)), y0: Math.min(...words.map((w) => w.y0)), x1: Math.max(...words.map((w) => w.x1)), y1: Math.max(...words.map((w) => w.y1)), words });
  }
  return out;
}

/**
 * Schrift, die in keiner gelesenen Zeile liegt (einzelne „a)“, „?“, Ziffern): zusammenhängende Tinte in Schriftgröße, zu Wörtern zusammengefasst.
 * @returns [{ x0, y0, x1, y1 }] Bildpunkte
 */
export function unreadInk(ink, W, H, lines, em) {
  const seen = new Uint8Array(ink);
  const p = Math.round(0.12 * em);
  for (const l of lines) for (const w of l.words) for (let y = Math.max(0, w.y0 - p); y < Math.min(H, w.y1 + p); y++) seen.fill(0, y * W + Math.max(0, w.x0 - p), y * W + Math.min(W, w.x1 + p));
  const blobs = [], stack = [];
  for (let s = 0; s < seen.length; s++) {
    if (!seen[s]) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0;
    stack.push(s), (seen[s] = 0);
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i / W) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy; if (u >= 0 && v >= 0 && u < W && v < H && seen[v * W + u]) (seen[v * W + u] = 0), stack.push(v * W + u); }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (h > 1.5 * em || w > 1.6 * em || n < 0.012 * em * em) continue;
    blobs.push({ x0, y0, x1: x1 + 1, y1: y1 + 1, n });
  }
  // Nachbarn auf gleicher Höhe verbinden (i-Punkt, Umlaute, Klammer)
  blobs.sort((a, b) => a.x0 - b.x0);
  const words = [];
  for (const b of blobs) {
    const w = words.find((q) => b.x0 - q.x1 < 0.3 * em && b.x0 - q.x1 > -1.2 * em && Math.min(b.y1, q.y1) - Math.max(b.y0, q.y0) > -0.45 * em && Math.max(b.y1, q.y1) - Math.min(b.y0, q.y0) < 1.6 * em);
    if (w) (w.x0 = Math.min(w.x0, b.x0)), (w.x1 = Math.max(w.x1, b.x1)), (w.y0 = Math.min(w.y0, b.y0)), (w.y1 = Math.max(w.y1, b.y1)), (w.n += b.n), (w.k++);
    else words.push({ ...b, k: 1 });
  }
  // (volle Flächen – Schatten in Kästchen, Farbfelder – sind keine Schrift)
  const text = (w) => w.y1 - w.y0 < 1.6 * em && w.x1 - w.x0 < 6 * em && w.x1 - w.x0 > 0.06 * em && !(w.x1 - w.x0 > 0.45 * em && w.y1 - w.y0 > 0.45 * em && w.n > 0.8 * (w.x1 - w.x0) * (w.y1 - w.y0));
  // „=“, „:“ und „–“ sind niedrig, zählen aber zwischen Ziffern (Rechenkästchen)
  const out = words.filter((w) => text(w) && w.y1 - w.y0 > 0.4 * em), low = words.filter((w) => text(w) && w.y1 - w.y0 <= 0.4 * em && w.x1 - w.x0 > 0.25 * em && w.x1 - w.x0 < 0.9 * em);
  for (const w of low) if (out.filter((o) => !o.low && Math.abs((o.y0 + o.y1) / 2 - (w.y0 + w.y1) / 2) < 0.3 * em && Math.abs(o.x0 - w.x0) < 5 * em).length >= 2) out.push({ ...w, low: true });
  return out;
}

/** Einzeln stehende Zeichen in gleichmäßigem Abstand („9 3 6 : 4 =“ in Rechenkästchen) → Reihen mit mindestens vier Zeichen */
export function spacedRuns(rest, em) {
  const runs = [], one = rest.filter((b) => b.x1 - b.x0 < 1.1 * em).sort((a, b) => a.x0 - b.x0);
  for (const b of one) {
    const r = runs.find((q) => { const l = q[q.length - 1]; return b.x0 - l.x1 > 0.2 * em && b.x0 - l.x1 < 1.9 * em && Math.abs((b.y0 + b.y1) / 2 - (l.y0 + l.y1) / 2) < 0.35 * em; });
    if (r) r.push(b); else runs.push([b]);
  }
  return runs.filter((r) => r.length >= 4);
}

/** Zeichen einer Reihe eng nebeneinander auf ein eigenes Bild kopieren und als eine Zeile lesen: so stimmen „:“, „=“ und „)“ */
async function readRuns(canvas, runs, em, quads) {
  const H = Math.round(1.5 * em), pad = Math.round(0.5 * em), c = document.createElement('canvas'), place = [];
  const wide = (r) => { const g = r.slice(1).map((b, i) => b.x0 - r[i].x1).sort((p, q) => p - q); return 1.6 * g[g.length >> 1] + 0.2 * em; };
  for (const r of runs) {
    const w = wide(r);
    let x = pad;
    place.push(r.map((b, i) => { if (i) x += Math.round((b.x0 - r[i - 1].x1 > w ? 0.6 : 0.16) * em); const at = x; x += b.x1 - b.x0 + 2; return at; }));
    place[place.length - 1].end = x + pad;
  }
  c.width = Math.max(...place.map((p) => p.end));
  c.height = runs.length * H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  runs.forEach((r, k) => {
    const mid = (Math.min(...r.map((b) => b.y0)) + Math.max(...r.map((b) => b.y1))) / 2;
    r.forEach((b, i) => ctx.drawImage(canvas, b.x0 - 1, b.y0 - 1, b.x1 - b.x0 + 2, b.y1 - b.y0 + 2, place[k][i], Math.round(k * H + H / 2 + b.y0 - mid), b.x1 - b.x0 + 2, b.y1 - b.y0 + 2));
  });
  const got = await quads(c, runs.map((_, k) => quadOf({ x0: 0, x1: place[k].end, y0: k * H + 0.12 * em, y1: (k + 1) * H - 0.12 * em }, 0, 0)));
  // jedes Zeichen auch einzeln: hilft, wo die Reihe ein Zeichen auslässt oder verwechselt
  const flat = runs.flat(), solo = await quads(canvas, flat.map((b) => around(b, em)));
  // jedes gelesene Zeichen zu dem Stück, auf dem es steht
  return runs.map((r, k) => {
    const g = got[k], t = r.map(() => ({ s: '', p: 1 }));
    if (!g || !g.text || g.conf < 0.6) return null;
    for (const q of (g.chars || []).filter((o) => o.c && o.c !== ' ')) {
      const x = q.f * place[k].end, i = r.map((b, n) => [Math.abs(place[k][n] + (b.x1 - b.x0) / 2 - x), n]).sort((a, b) => a[0] - b[0])[0][1];
      (t[i].s += q.c), (t[i].p = Math.min(t[i].p, q.p));
    }
    r.forEach((b, i) => {
      const o = solo[flat.indexOf(b)], s = ((o && o.text) || '').trim();
      if (!t[i].s && s.length === 1 && /[\p{L}\p{N})]/u.test(s) && o.conf >= 0.3) (t[i].s = s), (t[i].p = 0.7);
      if (b.k === 2 && b.x1 - b.x0 < 0.25 * em && /^[18i;!lI]?$/.test(t[i].s)) t[i] = { s: ':', p: 0.9 }; // zwei Punkte übereinander
      if (!/^[\p{Ll}\d:=+()·.,−–-]+$/u.test(t[i].s)) t[i].s = /^\d$/.test(s) && o.conf >= 0.25 ? s : { '€': '6', I: '1', l: '1', O: '0', S: '5', B: '8' }[t[i].s] || t[i].s;
    });
    // „5472 : 12 –“: vom Gleichheitszeichen ist nur ein Strich übrig
    if (/^[-–−]$/.test(t[r.length - 1].s) && t.some((q) => /[:+·]/.test(q.s))) t[r.length - 1].s = '=';
    // „a )“ → „a)“, unlesbarer Buchstabe: „!)“ (die Reihenfolge der Teilaufgaben ergibt ihn, siehe fixLabels)
    if (t[1].s === ')' && t[0].s.length <= 1) (t[1].s = `${t[0].s || '!'})`), (t[0].s = ''), (r = [r[0], { ...r[1], x0: r[0].x0 }, ...r.slice(2)]), (t[1].p = Math.max(0.7, t[1].p));
    const words = r.map((b, i) => ({ text: t[i].s, conf: Math.round(1000 * t[i].p) / 10, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 })).filter((w) => w.text);
    return words.length >= 0.8 * r.length ? { sicher: true, reihe: true, text: words.map((w) => w.text).join(' '), conf: Math.round(1000 * g.conf) / 10, x0: r[0].x0, x1: r[r.length - 1].x1, y0: Math.min(...r.map((b) => b.y0)), y1: Math.max(...r.map((b) => b.y1)), words } : null;
  });
}

const around = (b, em) => { const h = Math.max(0.95 * em, b.y1 - b.y0), c = (b.y0 + b.y1) / 2; return quadOf({ ...b, y0: c - h / 2, y1: c + h / 2 }, 0.18 * em, 0.1 * em); };
const quadOf = (b, dx, dy) => [[b.x0 - dx, b.y0 - dy], [b.x1 + dx, b.y0 - dy], [b.x1 + dx, b.y1 + dy], [b.x0 - dx, b.y1 + dy]];

/**
 * Seite lesen. canvas = Bild, gray = Graustufen ohne Linien und mit ausgeglichenem Grund (Uint8Array, gleiche Größe).
 * read/quads: Aufrufe der Erkennung (local-ocr.js), austauschbar für Tests.
 */
export async function readSheet(canvas, gray, { read, quads }, onProgress) {
  const W = canvas.width, H = canvas.height, ink = inkOf(gray, W, H);
  const r = await read(canvas, onProgress);
  let lines = wordsFromInk(r.items, ink, W, H);
  if (!lines.length) return { lines };
  const hs = lines.filter((l) => l.text.length > 6).map((l) => l.y1 - l.y0).sort((a, b) => a - b), em = hs.length ? hs[hs.length >> 1] : 30;
  let rest = unreadInk(ink, W, H, lines, em);
  const runs = spacedRuns(rest, em);
  if (runs.length && runs.length <= 60) {
    const got = await readRuns(canvas, runs, em, quads), done = new Set(runs.filter((_, i) => got[i]).flat());
    lines = lines.concat(got.filter(Boolean));
    rest = rest.filter((b) => !done.has(b) && !b.low);
  } else rest = rest.filter((b) => !b.low);
  if (rest.length && rest.length <= 160) {
    const got = await quads(canvas, rest.map((b) => around(b, em)));
    lines = lines.concat(wordsFromInk(got.filter((q) => q && q.text && q.conf >= 0.6), ink, W, H));
  }
  return { lines };
}

/** Einzelne Ausschnitte lesen: boxes [{ x0, y0, x1, y1 }] → [{ text, conf }] */
export async function readBoxes(canvas, boxes, { quads }) {
  return (await quads(canvas, boxes.map((b) => quadOf(b, 0, 0)))).map((q) => ({ text: ((q && q.text) || '').replace(/β/g, 'ß'), conf: q ? q.conf : 0 }));
}
