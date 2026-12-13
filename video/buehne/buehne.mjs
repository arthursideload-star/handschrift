// Bühne für das TikTok „Sonntag, 21:47“: setzt jedes Einzelbild aus den App-Aufnahmen (video/out/aufnahme/) zusammen.
// window.zeige(t) zeichnet den Zustand zur Zeit t (Sekunden) – ohne eigene Uhr, ohne CSS-Animationen, damit jedes
// Bild beim Rendern genau gleich herauskommt. Seiten zeichnet der Zeichner der App (js/render.js) selbst.
import { drawPaper, drawStrokes } from '/js/render.js';
import { SZENEN, SAETZE, HAKEN, WISCHER, WISCH, DAUER, FPS, ABLAUF, szeneBei } from './zeitplan.mjs';
import { zackSvg, zackState, wippen, huepfer, PEEK_CUT } from './figur.mjs';

const A = '/video/out/aufnahme/';
const W = 992, H = 862, ASPECT = W / H;
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const easeIO = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const easeOut = (k) => 1 - (1 - k) ** 3;
const easeWrite = (k) => (k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2); // wie js/zack-writes.js
const backOut = (k) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ------------------------------------------------------------------ Laden
const meta = await (await fetch(A + 'aufnahme.json', { cache: 'no-store' })).json();
const loadImg = async (file) => { const i = new Image(); i.src = A + file; await i.decode(); return i; };
const shots = {};
await Promise.all(Object.entries(meta.shots).map(async ([k, s]) => { shots[k] = await loadImg(s.file); }));
const bilder = { tafel: await loadImg('tafel.jpg'), blatt: await loadImg('ws-blatt.png'), geloest: await loadImg('ws-export.png') };

function strokeBox(s) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.length; i += 3) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  return { x0, y0, x1, y1 };
}
const union = (bs) => bs.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const seiten = {};
await Promise.all(Object.keys(meta.seiten).map(async (k) => {
  const d = await (await fetch(A + meta.seiten[k].file, { cache: 'no-store' })).json();
  d.strokes = d.strokes.map((s) => { const a = s.p; if (s.c) a.color = s.c; return a; });
  d.counts = d.strokes.map((s) => Math.floor(s.length / 3));
  d.total = d.counts.reduce((a, b) => a + b, 0);
  d.boxes = d.strokes.map(strokeBox);
  d.bb = union(d.boxes);
  d.zeilen = zeilen(d);
  seiten[k] = d;
}));

/** Zeilen der Seite: Striche nach Höhe gruppieren (für Haken und Radierer). */
function zeilen(d) {
  const idx = d.boxes.map((b, i) => ({ i, cy: (b.y0 + b.y1) / 2, b })).filter((o) => o.b.y1 - o.b.y0 < 14).sort((a, b) => a.cy - b.cy);
  const out = [];
  for (const o of idx) {
    const z = out[out.length - 1];
    if (z && o.cy - z.cy < 3.2) { z.items.push(o); z.cy = z.items.reduce((a, b) => a + b.cy, 0) / z.items.length; } else out.push({ cy: o.cy, items: [o] });
  }
  return out.map((z) => ({ ...union(z.items.map((o) => o.b)), cy: z.cy, ids: z.items.map((o) => o.i) }));
}
/** Wörter einer Zeile: Striche nach x sortiert, getrennt an großen Lücken. */
function woerterIn(d, z, gap = 1.6) {
  const its = z.ids.map((i) => ({ i, b: d.boxes[i] })).sort((a, b) => a.b.x0 - b.b.x0);
  const ws = [];
  for (const o of its) {
    const w = ws[ws.length - 1];
    if (w && o.b.x0 - w.x1 < gap) { w.ids.push(o.i); w.x1 = Math.max(w.x1, o.b.x1); w.y0 = Math.min(w.y0, o.b.y0); w.y1 = Math.max(w.y1, o.b.y1); } else ws.push({ ids: [o.i], x0: o.b.x0, x1: o.b.x1, y0: o.b.y0, y1: o.b.y1 });
  }
  return ws;
}

// ------------------------------------------------------------------ Kamera und Zeichnen
const canvas = $('#bild');
const ctx = canvas.getContext('2d');
const vh = (v) => v.w / ASPECT;
/** Ausschnitt (x, y, Breite) so, dass die Box mit Rand ganz hineinpasst. */
function fit(b, pad = 6, { top = false, minW = 0 } = {}) {
  let w = Math.max(minW, b.x1 - b.x0 + 2 * pad), h = b.y1 - b.y0 + 2 * pad;
  if (w / h < ASPECT) w = h * ASPECT; else h = w / ASPECT;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return { x: cx - w / 2, y: top ? b.y0 - pad : cy - h / 2, w };
}
const rectBox = (r, pad = 0) => ({ x0: r.x - pad, y0: r.y - pad, x1: r.x + r.w + pad, y1: r.y + r.h + pad });
const zoom = (v, f) => ({ x: v.x + (v.w * (1 - 1 / f)) / 2, y: v.y + (vh(v) * (1 - 1 / f)) / 2, w: v.w / f });
const mix = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k) });
/** Kamerafahrt: [[t, Ausschnitt], …] mit weichen Übergängen. */
function cam(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [ta, a] = keys[i], [tb, b] = keys[i + 1];
    if (t <= tb) return mix(a, b, easeIO(seg(t, ta, tb)));
  }
  return keys[keys.length - 1][1];
}
const toCard = (v, x, y) => [((x - v.x) * W) / v.w, ((y - v.y) * W) / v.w];
/** Ausschnitt im Rechteck (0, 0)–(bw, bh) halten; ist er größer als das Rechteck, liegt es in der Mitte. */
function imRahmen(v, bw, bh) {
  const h = vh(v);
  return { x: v.w >= bw ? (bw - v.w) / 2 : clamp(v.x, 0, bw - v.w), y: h >= bh ? (bh - h) / 2 : clamp(v.y, 0, bh - h), w: v.w };
}
const imBlatt = (v, d) => imRahmen(v, d.page.w, d.page.h);
const imShot = (v, name) => imRahmen(v, meta.shots[name].w, meta.shots[name].h);
/** Zoom um einen festen Punkt (fx, fy) statt um die Mitte. */
const zoomAt = (v, f, fx, fy) => ({ x: fx - (fx - v.x) / f, y: fy - (fy - v.y) / f, w: v.w / f });

function clear(color = '#f4f2ec') {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
}
function strokesUpTo(d, k, hide) {
  const list = [];
  const want = k >= 1 ? Infinity : Math.floor(d.total * k);
  let acc = 0;
  for (let i = 0; i < d.strokes.length; i++) {
    const n = d.counts[i];
    if (acc + n <= want) { if (!hide || !hide.has(i)) list.push(d.strokes[i]); acc += n; continue; }
    const m = want - acc;
    if (m >= 2 && (!hide || !hide.has(i))) { const part = d.strokes[i].slice(0, m * 3); if (d.strokes[i].color) part.color = d.strokes[i].color; list.push(part); }
    break;
  }
  return list;
}
/** Seite der App im Ausschnitt v (mm) zeichnen; k = wie viel schon geschrieben ist. */
function drawSeite(d, v, { k = 1, hide = null, alpha = 1 } = {}) {
  const s = W / v.w;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.setTransform(1, 0, 0, 1, -v.x * s, -v.y * s);
  ctx.shadowColor = 'rgba(29,36,51,.18)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = d.paper.bg;
  ctx.fillRect(0, 0, d.page.w * s, d.page.h * s);
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.rect(0, 0, d.page.w * s, d.page.h * s);
  ctx.clip();
  drawPaper(ctx, d.paper, s);
  drawStrokes(ctx, strokesUpTo(d, k, hide), d.pen, s);
  ctx.restore();
}
/** Bildschirmfoto der App im Ausschnitt v (CSS-Pixel des Fotos). */
function drawShot(name, v, alpha = 1) {
  const im = shots[name], dsf = meta.shots[name].dsf;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, v.x * dsf, v.y * dsf, v.w * dsf, vh(v) * dsf, 0, 0, W, H);
  ctx.restore();
}
/** Bild mit ppu Pixeln je Einheit im Ausschnitt v (Einheiten), optional nur ein Rechteck (Einheiten). */
function drawImg(im, ppu, v, { clip = null, alpha = 1 } = {}) {
  const s = W / v.w;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingQuality = 'high';
  if (clip) {
    const [x0, y0] = toCard(v, clip.x0, clip.y0), [x1, y1] = toCard(v, clip.x1, clip.y1);
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
  }
  ctx.drawImage(im, 0, 0, im.width, im.height, -v.x * s, -v.y * s, (im.width / ppu) * s, (im.height / ppu) * s);
  ctx.restore();
}

// ------------------------------------------------------------------ Einblendungen (Karte)
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
/** Handgezogener Kringel wie js/zack-doodle.js (Kreis oder Rahmen), k = wie weit gezeichnet. */
function kringel(cx, cy, w, h, k, seed = 3, box = false) {
  const r = rng(seed);
  const pts = [];
  if (!box) {
    const rx = w / 2, ry = h / 2, n = 80, a0 = -Math.PI * (0.55 + r() * 0.2), wob = [r() * 6.28, r() * 6.28];
    for (let i = 0; i <= n; i++) {
      const q = i / n, a = a0 + q * 1.12 * Math.PI * 2;
      const g = 1 + q * 0.07 + Math.sin(a * 2 + wob[0]) * 0.02 + Math.sin(a * 3 + wob[1]) * 0.014;
      pts.push([cx + Math.cos(a) * rx * g, cy + Math.sin(a) * ry * g]);
    }
  } else {
    const x0 = cx - w / 2, y0 = cy - h / 2, j = () => (r() - 0.5) * 5;
    for (const [x, y] of [[x0 + 14, y0], [x0 + w, y0 + j()], [x0 + w + j(), y0 + h], [x0 + j(), y0 + h + j()], [x0, y0 + 6], [x0 + w * 0.14, y0 + 2]]) pts.push([x, y]);
  }
  const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  const off = (1 - clamp(k, 0, 1)).toFixed(4);
  return `<path d="${d}" fill="none" stroke="#f5c542" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" opacity=".55" pathLength="1" stroke-dasharray="1 2" stroke-dashoffset="${off}"/>` +
    `<path d="${d}" fill="none" stroke="#2b4acb" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 2" stroke-dashoffset="${off}"/>`;
}
/** Tippen: Fingerpunkt, dann ein Ring. since = Sekunden seit dem Tippen. */
function tipp(x, y, since) {
  if (since < -0.25 || since > 0.6) return '';
  const pre = since < 0 ? 1 - -since / 0.25 : 1;
  const dot = since < 0.25 ? `<circle cx="${x}" cy="${y}" r="${(30 - 6 * clamp(since, 0, 1)).toFixed(1)}" fill="rgba(29,36,51,.28)" stroke="#fff" stroke-width="4" opacity="${(since < 0 ? pre : 1 - seg(since, 0.12, 0.25)).toFixed(3)}"/>` : '';
  const k = seg(since, 0, 0.55);
  const ring = since >= 0 ? `<circle cx="${x}" cy="${y}" r="${(30 + 60 * easeOut(k)).toFixed(1)}" fill="none" stroke="#2b4acb" stroke-width="${(8 * (1 - k) + 1).toFixed(1)}" opacity="${(0.9 * (1 - k)).toFixed(3)}"/>` : '';
  return dot + ring;
}
/** Haken wie von Hand (blau), Größe s in Karten-Pixeln. */
function haken(x, y, s, k) {
  const d = `M${x - s * 0.5} ${y} L${x - s * 0.12} ${y + s * 0.4} L${x + s * 0.6} ${y - s * 0.55}`;
  return `<path d="${d}" fill="none" stroke="#2b4acb" stroke-width="${(s * 0.16).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 2" stroke-dashoffset="${(1 - clamp(k, 0, 1)).toFixed(4)}"/>`;
}
/** Etikett auf der Karte (Mitte x, y in Karten-Pixeln), springt ab since = 0 auf. */
function pill(text, x, y, since, { cls = '', ende = Infinity, anchor = 'center' } = {}) {
  if (since < 0 || since > ende) return '';
  const s = backOut(seg(since, 0, 0.22));
  const o = since > ende - 0.15 ? seg(ende - since, 0, 0.15) : 1;
  const tx = anchor === 'left' ? '0' : anchor === 'right' ? '-100%' : '-50%';
  return `<div class="pill ${cls}" style="left:${x}px;top:${y}px;transform:translate(${tx},-50%) scale(${s.toFixed(3)});opacity:${o.toFixed(3)}">${text}</div>`;
}
function textbox(html, y, since, ende = Infinity) {
  if (since < 0 || since > ende) return '';
  const s = since < 0.001 ? 1 : backOut(seg(since, 0, 0.25));
  const o = since > ende - 0.15 ? seg(ende - since, 0, 0.15) : 1;
  return `<div class="textbox" style="top:${y}px;transform:translate(-50%,0) scale(${s.toFixed(3)}) rotate(-1.5deg);opacity:${o.toFixed(3)}">${html}</div>`;
}
/** Kamera-Blitz beim Foto. */
const blitz = (since) => (since >= 0 && since < 0.35 ? `<rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="#fff" opacity="${(1 - since / 0.35).toFixed(3)}"/>` : '');

// ------------------------------------------------------------------ Szenen (zeichnen die Karte, liefern Einblendungen)
const S = (id) => SZENEN.find((s) => s.id === id);
const shotRect = (name, key) => meta.shots[name].rects[key];

const LISTE = seiten.liste;
const listeZeilen = LISTE.zeilen.filter((z) => z.x1 - z.x0 > 10);
// Liste unten in der Karte, oben ist Platz für den Text im TikTok-Stil
const listeView = (() => {
  const v = fit(LISTE.bb, 7);
  return { ...v, y: LISTE.bb.y0 - (262 * v.w) / W };
})();

function szeneStart(lt) {
  const v = zoom(listeView, lerp(1, 1.04, easeIO(seg(lt, 0, 3))));
  clear('#e9e6dd');
  drawSeite(LISTE, v);
  // schon im allerersten Bild zu sehen (Vorschaubild bei TikTok)
  return { labels: textbox('7 Hausaufgaben.<br>Alle handschriftlich. 😐', 34, 1, 2.95 - lt + 1) };
}

const SCHRIFT_FRAMES = meta.extra.schriftFrames;
function szeneVorher(lt) {
  const A_ = ABLAUF.vorher;
  clear();
  let deko = '', labels = '';
  if (lt < A_.zeichnen[1]) {
    const k = seg(lt, A_.zeichnen[0], A_.zeichnen[1] - 0.15);
    const name = SCHRIFT_FRAMES[Math.min(SCHRIFT_FRAMES.length - 1, Math.floor(k * (SCHRIFT_FRAMES.length - 1)))];
    const pad = shotRect(name, 'pad');
    const v = { x: 0, y: pad.y - 92, w: 820 };
    drawShot(name, cam([[0, zoom(v, 1.08)], [A_.zeichnen[1], v]], lt));
  } else if (lt < A_.schreibschrift) {
    const stufe = lt < A_.stufen[1] ? 'schrift-35' : lt < A_.stufen[2] ? 'schrift-70' : 'schrift-voll';
    const pr = shotRect(stufe, 'progress');
    const v = fit(rectBox({ x: pr.x, y: pr.y, w: pr.w, h: 420 }), 18);
    drawShot(stufe, v);
    const since = lt - A_.stufen[A_.stufen.length - 1];
    if (stufe === 'schrift-voll') labels += pill('Alle Zeichen ✓', W / 2, H - 90, since, { cls: 'gelb' });
  } else {
    // Umschalter „Druckschrift | Schreibschrift“ oben: um den Knopf zoomen, damit er beim Antippen im Bild ist
    const name = 'schrift-schreibschrift';
    const mode = shotRect(name, 'mode');
    const kx = mode.x + mode.w * 0.75, ky = mode.y + mode.h / 2;
    const v0 = { x: 0, y: mode.y - 38, w: 820 };
    const vv = cam([[A_.schreibschrift, imShot(zoomAt(v0, 1.25, kx, ky), name)], [A_.schreibschrift + 0.6, v0]], lt);
    drawShot(name, vv);
    const [bx, by] = toCard(vv, kx, ky);
    deko += tipp(bx, by, lt - A_.tipp);
    labels += pill('Auch Schreibschrift', W / 2, H - 90, lt - A_.tipp - 0.1, { cls: 'gelb' });
  }
  return { deko, labels };
}

const AUFSATZ_VIEW = imBlatt(fit(seiten.aufsatz.bb, 5), seiten.aufsatz);
function szeneAufsatz(lt) {
  const A_ = ABLAUF.aufsatz;
  clear('#e9e6dd');
  let deko = '', labels = '';
  if (lt < A_.ui[1]) {
    const r = shotRect('aufsatz-ui', 'text');
    const v0 = fit(rectBox({ x: r.x, y: r.y, w: r.w + 30, h: r.h + 60 }), 12);
    const v = cam([[0, imShot(zoom(v0, 0.92), 'aufsatz-ui')], [A_.ui[1], imShot(zoom(v0, 1.04), 'aufsatz-ui')]], lt);
    drawShot('aufsatz-ui', v);
    // die Sternchen aus ChatGPT in der ersten Zeile
    const [x0, y0] = toCard(v, r.x + 12, r.y + 13), [x1, y1] = toCard(v, r.x + 244, r.y + 37);
    deko += kringel((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 30, y1 - y0 + 26, seg(lt, A_.kringel, A_.kringel + 0.5), 11);
    labels += pill('aus ChatGPT kopiert', W / 2, H - 80, lt - 0.55, { cls: 'himmel' });
  } else {
    const k = easeWrite(seg(lt, A_.schreiben[0], A_.schreiben[1]));
    const page = lt < A_.kariert ? seiten.aufsatz : lt < A_.fueller ? seiten['aufsatz-kariert'] : lt < A_.unordentlich ? seiten['aufsatz-fueller'] : seiten['aufsatz-unordentlich'];
    const v = cam([[A_.schreiben[0], imBlatt(zoom(AUFSATZ_VIEW, 1.06), page)], [A_.schreiben[1], AUFSATZ_VIEW]], lt);
    drawSeite(page, v, { k: lt < A_.kariert ? k : 1 });
    const t = (lt >= A_.unordentlich) ? ['Unordentlich', A_.unordentlich] : (lt >= A_.fueller) ? ['Füller', A_.fueller] : (lt >= A_.kariert) ? ['Kariert', A_.kariert] : null;
    if (t) labels += pill(t[0], W / 2, H - 80, lt - t[1], { cls: 'gelb' });
    if (lt >= A_.schreiben[1] - 0.05 && lt < A_.kariert) labels += pill('ohne Sternchen ✓', W / 2, H - 80, lt - A_.schreiben[1] + 0.05, { cls: 'himmel' });
  }
  return { deko, labels };
}

function szeneDiagramm(lt, { ui, seite, A_, uiKey = 'text', pad = 6, labelsAt = null, zweite = null }) {
  clear('#e9e6dd');
  let deko = '', labels = '';
  if (lt < A_.ui[1]) {
    const r = shotRect(ui, uiKey);
    const v0 = fit(rectBox({ x: r.x - 8, y: r.y - 34, w: r.w + 16, h: r.h + 42 }), 10);
    drawShot(ui, cam([[0, imShot(zoom(v0, 0.94), ui)], [A_.ui[1], imShot(zoom(v0, 1.05), ui)]], lt));
  } else if (!zweite || lt < zweite.t) {
    const d = seiten[seite];
    const v0 = imBlatt(fit(d.bb, pad), d);
    const k = easeWrite(seg(lt, A_.schreiben[0], A_.schreiben[1]));
    drawSeite(d, cam([[A_.schreiben[0], imBlatt(zoom(v0, 1.05), d)], [A_.schreiben[1] + 0.8, v0]], lt), { k });
  } else {
    const d = seiten[zweite.seite];
    const v0 = imBlatt(zweite.view(d), d);
    drawSeite(d, cam([[zweite.t, imBlatt(zoom(v0, 0.96), d)], [zweite.t + 1.2, v0]], lt));
    labels += pill(zweite.label, W / 2, H - 80, lt - zweite.t, { cls: 'gelb' });
  }
  if (labelsAt) ({ deko, labels } = labelsAt(lt, deko, labels));
  return { deko, labels };
}

const WS = meta.extra.arbeitsblatt;
const WS_PPU_BLATT = bilder.blatt.width / WS.mmW, WS_PPU_LOES = bilder.geloest.width / WS.mmW;
// Kamera: erst das ganze Blatt (Titel und vier Aufgaben), dann nah an Aufgabe 1 und 2, dann hinunter zu 3 und 4
const imWS = (v) => imRahmen(v, WS.mmW, WS.mmH);
const WS_ALLE = imWS({ x: 14, y: 19, w: 184 });
const WS_OBEN = imWS(fit({ x0: 16, y0: 44, x1: 136, y1: 104 }, 4));
const WS_UNTEN = imWS(fit({ x0: 16, y0: 106, x1: 194, y1: 166 }, 4));
function szeneArbeitsblatt(lt) {
  const A_ = ABLAUF.arbeitsblatt;
  const an = A_.antworten;
  clear('#e9e6dd');
  let deko = '', labels = '';
  if (lt < A_.auswahl) {
    const v = cam([[0, imWS(zoom(WS_ALLE, 0.97))], [an[0] - 0.4, WS_ALLE], [an[0] - 0.02, WS_OBEN], [an[3] + A_.antwortDauer + 0.05, WS_OBEN],
      [an[4] - 0.02, WS_UNTEN], [A_.auswahl, imWS(zoom(WS_UNTEN, 1.02))]], lt);
    // Papier mit Schatten, dann das leere Blatt, dann jede Antwort, sobald sie „geschrieben“ ist (von links nach rechts)
    ctx.save();
    ctx.shadowColor = 'rgba(29,36,51,.18)';
    ctx.shadowBlur = 18;
    const [px0, py0] = toCard(v, 0, 0), [px1, py1] = toCard(v, WS.mmW, WS.mmH);
    ctx.fillStyle = '#fff';
    ctx.fillRect(px0, py0, px1 - px0, py1 - py0);
    ctx.restore();
    drawImg(bilder.blatt, WS_PPU_BLATT, v);
    WS.answers.forEach((a, i) => {
      const t0 = A_.antworten[i];
      if (t0 == null || lt < t0) return;
      const d = i === WS.answers.length - 1 ? A_.langDauer : A_.antwortDauer;
      const k = seg(lt, t0, t0 + d);
      const b = { x0: a.bb.x0 - 1.5, y0: a.bb.y0 - 2.5, x1: a.bb.x1 + 1.5, y1: a.bb.y1 + 2 };
      if (a.id === '4') { // zwei Zeilen: erst die obere, dann die untere
        const mid = (b.y0 + b.y1) / 2 + 0.5;
        const k1 = clamp(k * 1.6, 0, 1), k2 = clamp(k * 1.6 - 0.6, 0, 1);
        drawImg(bilder.geloest, WS_PPU_LOES, v, { clip: { x0: b.x0, y0: b.y0, x1: lerp(b.x0, b.x1, k1), y1: mid } });
        if (k2 > 0) drawImg(bilder.geloest, WS_PPU_LOES, v, { clip: { x0: b.x0, y0: mid, x1: lerp(b.x0, b.x1, k2), y1: b.y1 } });
      } else drawImg(bilder.geloest, WS_PPU_LOES, v, { clip: { x0: b.x0, y0: b.y0, x1: lerp(b.x0, b.x1, k), y1: b.y1 } });
      if (k >= 1) {
        const [cx, cy] = toCard(v, (a.bb.x0 + a.bb.x1) / 2, (a.bb.y0 + a.bb.y1) / 2);
        const since = lt - t0 - d;
        if (since < 0.45) deko += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(20 + 70 * easeOut(seg(since, 0, 0.45))).toFixed(1)}" fill="none" stroke="#f5c542" stroke-width="${(10 * (1 - since / 0.45) + 1).toFixed(1)}" opacity="${(1 - since / 0.45).toFixed(3)}"/>`;
      }
    });
    labels += pill('📄 Arbeitsblatt.pdf', W / 2, H - 80, lt, { cls: 'himmel', ende: an[0] - 0.05 });
    const kinds = [['Lücken', an[0]], ['Ankreuzen', an[4]], ['Linien', an[5]]];
    const cur = kinds.filter(([, t]) => lt >= t).pop();
    if (cur) labels += pill(cur[0], W / 2, H - 80, lt - cur[1], { cls: 'gelb' });
  } else {
    // eine Antwort antippen und an eine bessere Stelle ziehen (echte Bildschirmfotos der Auswahl)
    const z0 = shotRect('ws-auswahl', 'ziel'), z1 = shotRect('ws-verschoben', 'ziel');
    const from = [z0.x + z0.w / 2, z0.y + z0.h / 2], to = [z1.x + z1.w / 2, z1.y + z1.h / 2];
    const vZ = fit({ x0: from[0] - 120, y0: from[1] - 70, x1: from[0] + 150, y1: from[1] + 70 }, 0);
    const pg = shotRect('ws-verschoben', 'pages');
    const vAll = fit(rectBox({ x: pg.x, y: pg.y, w: pg.w, h: 330 }), 6);
    const v = cam([[A_.auswahl, zoom(vZ, 0.8)], [A_.auswahl + 0.35, vZ], [A_.fertig[0] + 0.2, vZ], [A_.fertig[0] + 0.9, vAll]], lt);
    const k = easeIO(seg(lt, A_.ziehen[0], A_.ziehen[1]));
    drawShot('ws-auswahl', v);
    if (k > 0) drawShot('ws-verschoben', v, k);
    const fx = lerp(from[0], to[0], k), fy = lerp(from[1], to[1], k);
    const [cx, cy] = toCard(v, fx, fy);
    if (lt < A_.ziehen[1] + 0.15) {
      deko += tipp(...toCard(v, from[0], from[1]), lt - A_.tipp);
      if (lt >= A_.ziehen[0] - 0.1) deko += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="26" fill="rgba(29,36,51,.28)" stroke="#fff" stroke-width="4"/>`;
    }
    labels += pill('antippen & verschieben', W / 2, H - 80, lt - A_.tipp, { cls: 'gelb', ende: A_.fertig[0] + 0.3 - A_.tipp });
  }
  return { deko, labels };
}

function szeneTafel(lt) {
  const A_ = ABLAUF.tafel;
  clear('#2a2f3a');
  let deko = '', labels = '';
  if (lt < A_.foto[1]) {
    // das Foto füllt die Karte (wie auf dem Handy), dann leicht auf die Schrift zu
    const im = bilder.tafel;
    const w = im.height * ASPECT;
    const v0 = { x: (im.width - w) / 2, y: 0, w };
    drawImg(im, 1, cam([[0, v0], [A_.foto[1], imRahmen(zoomAt(v0, 1.08, 670, 545), im.width, im.height)]], lt));
    deko += blitz(lt - A_.blitz);
    labels += pill('📷 Foto von Freitag', 40, 62, lt - 0.3, { cls: 'himmel', anchor: 'left' });
  } else if (lt < A_.pruefen[0]) {
    const r = shotRect('tafel-ecken', 'crop');
    const v = imShot(fit(rectBox(r), 4), 'tafel-ecken');
    drawShot('tafel-ecken', cam([[A_.ecken[0], imShot(zoom(v, 1.06), 'tafel-ecken')], [A_.ecken[1], v]], lt));
  } else if (lt < A_.pruefen[1]) {
    // nah an „6 Zeilen erkannt · keine unsicheren Stellen“ und die erkannte Gliederung; die Knöpfe darunter mit im
    // Bild, damit das Etikett unten auf ihnen liegt und nicht auf der letzten Zeile
    const s = shotRect('tafel-pruefen', 'summary'), dn = shotRect('tafel-pruefen', 'done');
    const v = imShot(fit({ x0: s.x - 6, y0: s.y - 8, x1: s.x + 470, y1: dn.y + dn.h + 6 }, 0), 'tafel-pruefen');
    drawShot('tafel-pruefen', cam([[A_.pruefen[0], imShot(zoom(v, 0.95), 'tafel-pruefen')], [A_.pruefen[1], v]], lt));
  } else {
    const d = seiten.tafel;
    const v0 = imBlatt(fit(d.bb, 5), d);
    const k = easeWrite(seg(lt, A_.schreiben[0], A_.schreiben[1]));
    drawSeite(d, cam([[A_.schreiben[0], imBlatt(zoom(v0, 1.05), d)], [A_.schreiben[1] + 0.5, v0]], lt), { k });
  }
  if (lt >= A_.geraet[0] && lt <= A_.geraet[1]) labels += pill('🔒 läuft auf deinem Gerät', W / 2, H - 80, lt - A_.geraet[0], { cls: 'dunkel', ende: A_.geraet[1] - A_.geraet[0] });
  return { deko, labels };
}

// Radieren: ein Wort aus der Mitte des Aufsatzes (wird aus den Strichen gesucht) – Strich für Strich weg, wie mit dem
// Radierer in GoodNotes. Nachgestellt in der Vorschau der App, ohne die Oberfläche von GoodNotes.
const EX = seiten['aufsatz-export'];
const ZIEL = (() => {
  for (const z of EX.zeilen) {
    const ws = woerterIn(EX, z);
    if (ws.length >= 4) {
      // das längste Wort in der Mitte einer der mittleren Zeilen
      const mid = ws.slice(1, -1).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))[0];
      if (mid && EX.zeilen.indexOf(z) >= 3) return { z, w: mid };
    }
  }
  const z = EX.zeilen[3];
  return { z, w: woerterIn(EX, z)[1] };
})();
function szeneGoodnotes(lt) {
  const A_ = ABLAUF.goodnotes;
  clear('#e9e6dd');
  let deko = '', labels = '';
  if (lt < A_.ui[1]) {
    // alle vier Knöpfe ganz im Bild (GoodNotes sitzt am rechten Rand der App), darunter die Seite
    const bar = shotRect('export-ui', 'bar'), gn = shotRect('export-ui', 'gn'), png = shotRect('export-ui', 'png');
    const v0 = imShot(fit({ x0: png.x - 12, y0: bar.y - 10, x1: 820, y1: bar.y + bar.h + 330 }, 0, { top: true }), 'export-ui');
    const gx = gn.x + gn.w / 2, gy = gn.y + gn.h / 2;
    const v = cam([[0, imShot(zoomAt(v0, 0.97, gx, gy), 'export-ui')], [A_.tipp, v0]], lt);
    drawShot('export-ui', v);
    const [x0, y0] = toCard(v, gn.x, gn.y), [x1, y1] = toCard(v, gn.x + gn.w, gn.y + gn.h);
    deko += kringel((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 4, y1 - y0 + 34, seg(lt, A_.kringel, A_.kringel + 0.45), 5);
    deko += tipp((x0 + x1) / 2, (y0 + y1) / 2, lt - A_.tipp);
    labels += pill('Bild · PDF · Nur Schrift · GoodNotes', W / 2, H - 80, lt - 0.2, { cls: 'himmel' });
  } else {
    const w = ZIEL.w;
    const box = { x0: w.x0 - 26, y0: w.y0 - 20, x1: w.x1 + 26, y1: w.y1 + 22 };
    const v0 = imBlatt(fit(box, 0), EX);
    const v = cam([[A_.seite[0], imBlatt(zoom(v0, 0.9), EX)], [A_.radieren[0], v0]], lt);
    // Radierer fährt von links nach rechts über das Wort; jeder Strich, den er berührt, ist weg
    const k = seg(lt, A_.radieren[0], A_.radieren[1]);
    const ex = lerp(w.x0 - 3, w.x1 + 3, easeIO(k));
    const wave = Math.sin(k * Math.PI * 6) * ((w.y1 - w.y0) * 0.35);
    const ey = (w.y0 + w.y1) / 2 + wave;
    const hide = new Set(lt >= A_.radieren[0] ? w.ids.filter((i) => EX.boxes[i].x0 < ex) : []);
    drawSeite(EX, v, { hide });
    if (lt >= A_.radieren[0] - 0.3 && lt < A_.radieren[1] + 0.4) {
      const [cx, cy] = toCard(v, ex, ey);
      const o = lt > A_.radieren[1] ? 1 - seg(lt, A_.radieren[1], A_.radieren[1] + 0.4) : seg(lt, A_.radieren[0] - 0.3, A_.radieren[0]);
      deko += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="44" fill="rgba(255,255,255,.55)" stroke="#1d2433" stroke-width="4" opacity="${o.toFixed(3)}"/>`;
    }
    labels += pill('radierbar', W / 2, H - 80, lt - A_.radieren[0] - 0.2, { cls: 'gelb' });
  }
  return { deko, labels };
}

// Haken hinter jeder Aufgabe (mm): Größe nach der Zeilenhöhe, mit Abstand zum letzten Buchstaben
const HAKEN_MM = listeZeilen.slice(1, 8).map((z) => {
  const s = clamp((z.y1 - z.y0) * 1.1, 5, 8);
  return { x: z.x1 + 2.5 + 0.5 * s, y: z.cy - 0.5, s };
});
// Ausschnitt mit Platz rechts für die Haken und oben für den Text
const fertigView = (() => {
  const v = fit({ ...LISTE.bb, x1: Math.max(LISTE.bb.x1, ...HAKEN_MM.map((h) => h.x + 0.7 * h.s)) }, 6);
  return { ...v, y: LISTE.bb.y0 - (262 * v.w) / W };
})();
function szeneFertig(lt) {
  const A_ = ABLAUF.fertig;
  const v = fertigView;
  clear('#e9e6dd');
  drawSeite(LISTE, v);
  let deko = '';
  HAKEN_MM.forEach((h, i) => {
    const t0 = A_.haken[i];
    if (lt < t0) return;
    const [x, y] = toCard(v, h.x, h.y);
    deko += haken(x, y, (h.s * W) / v.w, seg(lt, t0, t0 + 0.18));
  });
  const labels = textbox('16 Minuten.<br>Noch Zeit für ’ne Folge. 🍿', 34, lt - A_.text);
  return { deko, labels };
}

const SZ = {
  start: szeneStart,
  vorher: szeneVorher,
  aufsatz: szeneAufsatz,
  mindmap: (lt) => szeneDiagramm(lt, { ui: 'mindmap-ui', seite: 'mindmap', A_: ABLAUF.mindmap, pad: 5 }),
  zeitstrahl: (lt) => szeneDiagramm(lt, {
    ui: 'zeitstrahl-ui', seite: 'zeitstrahl-waagerecht', A_: ABLAUF.zeitstrahl, pad: 5,
    zweite: { t: ABLAUF.zeitstrahl.senkrecht, seite: 'zeitstrahl-senkrecht', label: 'Senkrecht', view: (d) => fit({ x0: d.bb.x0, y0: d.bb.y0, x1: d.bb.x1, y1: d.bb.y0 + (d.bb.x1 - d.bb.x0) / ASPECT }, 5, { top: true }) },
  }),
  vokabeln: (lt) => szeneDiagramm(lt, {
    ui: 'vokabeln-ui', seite: 'vokabeln', A_: ABLAUF.vokabeln, pad: 5,
    labelsAt: (lt2, deko, labels) => {
      if (lt2 >= ABLAUF.vokabeln.kringel) labels += pill('Kopfzeile doppelt unterstrichen', W / 2, H - 80, lt2 - ABLAUF.vokabeln.kringel, { cls: 'gelb' });
      return { deko, labels };
    },
  }),
  arbeitsblatt: szeneArbeitsblatt,
  tafel: szeneTafel,
  goodnotes: szeneGoodnotes,
  fertig: szeneFertig,
  ende: () => ({ deko: '', labels: '' }),
};

// ------------------------------------------------------------------ Kopfzeile, Spur, Wischer
const chip = $('#chip'), uhr = $('#uhr'), uhrZeit = $('#uhr .zeit'), okPath = $('#chip .ok path');
const spur = $('#spur .zz');
{
  const pts = [];
  for (let x = 6, i = 0; x <= 994; x += 22, i++) pts.push(`${x} ${i % 2 ? 22 : 6}`);
  spur.setAttribute('d', 'M' + pts.join(' L'));
}
const wischPath = $('#wisch path');
{
  const pts = [];
  for (let x = -140, i = 0; x <= W + 140; x += 118, i++) pts.push(`${x} ${i % 2 ? H + 80 : -80}`);
  wischPath.setAttribute('d', 'M' + pts.join(' L'));
}
let chipKey = '';
function kopf(t) {
  const sz = szeneBei(t);
  const key = sz.id;
  if (key !== chipKey) {
    chipKey = key;
    chip.querySelector('.nr').textContent = sz.nr ? `${sz.nr}/7` : '';
    chip.querySelector('.ti').textContent = sz.chip;
    chip.classList.toggle('ohne-nr', !sz.nr);
  }
  const since = t - sz.t0;
  const s = sz.id === 'start' ? 1 : backOut(seg(since, 0, 0.25)) * 0.15 + 0.85;
  chip.style.transform = `scale(${s.toFixed(3)})`;
  chip.style.display = sz.id === 'ende' ? 'none' : '';
  const h = HAKEN.find((x) => x.szene === sz.id);
  const kh = h ? seg(t, h.t, h.t + 0.22) : sz.id === 'fertig' ? seg(since, 0.3, 0.55) : 0;
  okPath.setAttribute('stroke-dashoffset', (1 - kh).toFixed(4));
  chip.querySelector('.ok').style.display = h || sz.id === 'fertig' ? '' : 'none';
  // Uhr: springt bei jedem Haken weiter, am Ende groß
  const done = HAKEN.filter((x) => x.t <= t);
  const last = done[done.length - 1];
  uhrZeit.textContent = last ? last.uhr : '21:47';
  let us = 1;
  if (last) us += 0.18 * (1 - easeOut(seg(t, last.t, last.t + 0.3)));
  const tu = szeneBei(t).id === 'fertig' || szeneBei(t).id === 'ende' ? SZENEN.find((x) => x.id === 'fertig').t0 + ABLAUF.fertig.uhr : Infinity;
  if (t >= tu) us += 0.35 * (1 - easeOut(seg(t, tu, tu + 0.5)));
  uhr.style.transform = `scale(${us.toFixed(3)})`;
  uhr.classList.toggle('gelb', t >= tu && t < tu + 1.1);
  uhr.style.display = sz.id === 'ende' ? 'none' : '';
  // Spur = Fortschritt (Zacks Zickzack-Spur als Balken)
  let f = done.length;
  if (last) f -= 1 - easeOut(seg(t, last.t, last.t + 0.45));
  spur.setAttribute('stroke-dashoffset', (1 - f / 7).toFixed(4));
  $('#spur').style.display = sz.id === 'ende' ? 'none' : '';
}
function wischer(t) {
  const tb = WISCHER.find((x) => Math.abs(t - x) <= WISCH / 2);
  if (tb == null) { wischPath.style.display = 'none'; return; }
  wischPath.style.display = '';
  const u = (t - (tb - WISCH / 2)) / WISCH;
  wischPath.setAttribute('stroke-dashoffset', (1 - 2 * easeIO(u)).toFixed(4));
}

// ------------------------------------------------------------------ Zack
const POSEN = SZENEN.map((s) => ({ t: s.t0, pose: s.pose, arm: s.pose === 'zeigen' ? -26 : null }));
const BLINKS = [1.5, 4.7, 8.1, 10.9, 14.2, 17.5, 20.6, 23.9, 27.1, 29.9, 33.4, 35.9, 39.4, 42.6, 44.6, 46.6];
const HOPS = [0.35, ...HAKEN.map((h) => h.t), ...SZENEN.filter((s) => s.id === 'fertig' || s.id === 'ende').map((s) => s.t0 + 0.05)];
const zackEl = $('#zack'), peek = $('#zack .peek'), fig = $('#zack .fig'), kante = $('#zack .kante');
let zackKey = '';
function zack(t) {
  const sz = szeneBei(t);
  const st = zackState(POSEN, t, BLINKS);
  const key = [st.pose, st.face, st.blink, st.arm, st.rot.toFixed(1), st.dy.toFixed(1), st.armIn.toFixed(2)].join('|');
  if (key !== zackKey) { zackKey = key; fig.innerHTML = zackSvg(st); }
  const ende = sz.id === 'ende';
  zackEl.style.zIndex = '5';
  const size = ende ? 430 : 310;
  zackEl.style.width = zackEl.style.height = `${size}px`;
  zackEl.style.left = `${ende ? 30 : 22}px`;
  zackEl.style.top = `${ende ? 1080 : 1200}px`;
  fig.style.width = fig.style.height = `${size}px`;
  // Spähen am Anfang: ragt über eine Kante, kommt kurz hoch
  const peeking = st.pose === 'spaehen';
  peek.classList.toggle('cut', peeking);
  peek.style.height = peeking ? `${60 + PEEK_CUT * size}px` : '';
  kante.style.display = peeking ? 'block' : 'none';
  kante.style.top = `${PEEK_CUT * size - 5}px`;
  const rise = peeking ? 38 * (1 - easeOut(seg(t, 0.0, 0.5))) : 0;
  // Wippen, Hüpfer, beim Flitzen hin und her
  const b = wippen(t);
  const hop = HOPS.map((h) => t - h).filter((d) => d >= 0 && d <= 0.55)[0];
  const hp = huepfer(hop ?? -1);
  const dash = st.pose === 'dash' ? Math.sin((t - sz.t0) * Math.PI * 2 * 1.25) * 16 : 0;
  fig.style.transform = `translate(${dash.toFixed(1)}px, ${(rise + (b.y + hp.y) * size).toFixed(1)}px) rotate(${b.rot.toFixed(2)}deg) scale(${hp.sx.toFixed(3)}, ${hp.sy.toFixed(3)})`;
}

// ------------------------------------------------------------------ Untertitel
const satzEl = $('#untertitel .satz');
{
  const ring = [];
  for (const r of [8, 5, 2.5]) for (let a = 0; a < 360; a += 15) ring.push(`${(r * Math.cos((a * Math.PI) / 180)).toFixed(2)}px ${(r * Math.sin((a * Math.PI) / 180)).toFixed(2)}px 0 #1d2433`);
  ring.push('0 9px 0 #1d2433', '3px 10px 0 #1d2433', '-3px 10px 0 #1d2433');
  satzEl.style.textShadow = ring.join(',');
}
let satzKey = null;
function untertitel(t) {
  const s = SAETZE.find((x) => t >= x.t0 && t < x.t1);
  if (!s || szeneBei(t).id === 'ende') { satzEl.style.opacity = '0'; return; }
  if (satzKey !== s.text) {
    satzKey = s.text;
    satzEl.innerHTML = s.woerter.map((w, i) => `<span class="w" data-i="${i}">${esc(w.w)}</span>`).join(' ');
    let fs = 64;
    satzEl.style.fontSize = `${fs}px`;
    while (satzEl.scrollHeight > 270 && fs > 40) { fs -= 2; satzEl.style.fontSize = `${fs}px`; }
  }
  const since = t - s.t0;
  const sc = 0.86 + 0.14 * backOut(seg(since, 0, 0.18));
  const o = Math.min(seg(since, 0, 0.08), seg(s.t1 - t, 0, 0.12));
  satzEl.style.transform = `scale(${sc.toFixed(3)})`;
  satzEl.style.opacity = o.toFixed(3);
  const cur = s.woerter.findIndex((w) => t >= w.t0 && t < w.t1);
  satzEl.querySelectorAll('.w').forEach((el, i) => el.classList.toggle('an', i === cur));
}

// ------------------------------------------------------------------ Abspann
const endeEl = $('#ende'), endeZack = $('#ende .zack'), konfetti = $('#ende .konfetti'), marke = $('#ende .marke');
const KONF = (() => {
  const r = rng(42), cols = ['#f5c542', '#2b4acb', '#f4a3a8', '#6f8af0', '#dfe6fb'];
  return Array.from({ length: 34 }, () => ({ a: -Math.PI / 2 + (r() - 0.5) * 2.4, v: 700 + r() * 900, rot: (r() - 0.5) * 900, c: cols[Math.floor(r() * cols.length)], w: 16 + r() * 12, h: 9 + r() * 6, d: r() * 0.15 }));
})();
function abspann(t) {
  const sz = szeneBei(t);
  if (sz.id !== 'ende') { endeEl.style.display = 'none'; return; }
  endeEl.style.display = 'block';
  const lt = t - sz.t0;
  const s = backOut(seg(lt, 0, 0.32)) * 0.75 + 0.25;
  endeZack.style.transform = `rotate(-2.5deg) scale(${(lt < 0.32 ? s : 1 + 0.02 * Math.sin((lt - 0.32) * 5)).toFixed(3)})`;
  marke.style.opacity = seg(lt, 0.25, 0.5).toFixed(3);
  marke.style.transform = `translateY(${(30 * (1 - easeOut(seg(lt, 0.25, 0.6)))).toFixed(1)}px)`;
  // Konfetti aus Zacks Hand (Farben der Figurenbibel, dunkle Kontur)
  const ox = 245, oy = 1180;
  konfetti.innerHTML = KONF.map((p) => {
    const q = lt - p.d;
    if (q <= 0) return '';
    const x = ox + Math.cos(p.a) * p.v * q, y = oy + Math.sin(p.a) * p.v * q + 900 * q * q;
    const o = 1 - seg(q, 1.3, 1.9);
    return `<rect x="${(-p.w / 2).toFixed(1)}" y="${(-p.h / 2).toFixed(1)}" width="${p.w.toFixed(1)}" height="${p.h.toFixed(1)}" rx="3" fill="${p.c}" stroke="#1d2433" stroke-width="3" opacity="${o.toFixed(3)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(p.rot * q).toFixed(1)})"/>`;
  }).join('');
}

// ------------------------------------------------------------------ ein Bild
const deko = $('#deko'), labels = $('#labels');
function zeige(t) {
  t = clamp(t, 0, DAUER - 1e-6);
  const sz = szeneBei(t);
  const out = SZ[sz.id](t - sz.t0, t) || {};
  deko.innerHTML = out.deko || '';
  labels.innerHTML = out.labels || '';
  kopf(t);
  wischer(t);
  zack(t);
  untertitel(t);
  abspann(t);
  $('#karte').style.display = sz.id === 'ende' ? 'none' : '';
}

await document.fonts.load('700 100px Caveat');
await document.fonts.load('900 60px "Inter Display"');
await document.fonts.load('800 40px Inter');
await document.fonts.load('900 40px Inter');
await document.fonts.ready;
window.zeige = zeige;
window.DAUER = DAUER;
window.FPS = FPS;
window.ziel = ZIEL; // zum Prüfen: welches Wort radiert wird
const q = new URLSearchParams(location.search);
if (q.has('spielen')) {
  const t0 = performance.now() - (+q.get('t') || 0) * 1000;
  const loop = () => { zeige(((performance.now() - t0) / 1000) % DAUER); requestAnimationFrame(loop); };
  loop();
} else zeige(+q.get('t') || 0);
window.bereit = true;
