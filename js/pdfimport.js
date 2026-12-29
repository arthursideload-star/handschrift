// Arbeitsblatt laden: PDF (Text mit Position + Seitenbild über pdf.js) oder Foto/Bild (Texterkennung).
// pdf.js wird erst bei Bedarf geladen: von der eigenen Adresse (/lib/…, scripts/libs.mjs), sonst vom CDN.
import { groupLines, dropOcrNoise, fixLabels, PT_MM } from './worksheet.js';
import { normalizeBackground, binarize, estimateSkew, scanPage, paperBlocks, findSheetQuad, screenshotCrop, warpPerspective } from './ws-scan.js';
import { prepareImage, recognizeCanvas, recognizeLabels, recognizeParts } from './ocr.js';
import { labelBoxes } from './ws-eq.js';
import { nurWort, partBoxes, shortLines } from './ws-wort.js';
import { refineLines } from './blatt-api.js';
import { readBoardLocal, readQuadsLocal, localOcrSupported, stopWorker } from './local-ocr.js';
import { readSheet, readBoxes } from './ws-lesen.js';

const PDFJS = '3.11.174';
// Nacheinander versucht. Die zweite Adresse braucht nur, wer /lib/ nicht hat (GitHub Pages, lokal).
export const PDF_BASES = [new URL(`../lib/pdfjs-${PDFJS}/`, import.meta.url).href, `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS}/build/`];
// Subresource Integrity: Der Browser führt die Dateien nur aus, wenn sie genau diesen Prüfsummen entsprechen
// (sha384 der unveränderlichen, versionierten npm-Dateien). Bei neuer pdf.js-Version die Werte neu berechnen:
//   curl -s <URL> | openssl dgst -sha384 -binary | openssl base64 -A
export const PDF_SRI = {
  lib: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
  worker: 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2',
};
export const MAX_PAGES = 8; // jede Seite ist ein großes Bild im Speicher (iPad!)

let libPromise = null;

const loadLib = (src, integrity = PDF_SRI.lib) =>
  new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.integrity = integrity;
    s.crossOrigin = 'anonymous';
    s.onload = resolve;
    s.onerror = () => (s.remove(), reject(new Error('Der PDF-Leser konnte nicht geladen werden. Prüf deine Internetverbindung.')));
    document.head.appendChild(s);
  });

/** In der Karte eines Chats: Das Programm kommt von unserer Adresse, die Seite selbst nicht */
const away = () => new URL(import.meta.url).origin !== location.origin;

async function loadPdfjs(base) {
  if (!window.pdfjsLib) await loadLib(base + 'pdf.min.js');
  // Ein Worker darf nicht direkt von einer anderen Adresse starten: Code holen und lokal starten.
  // Der Worker-Code wird vor dem Start gegen die Prüfsumme geprüft (fetch bricht bei Abweichung ab).
  const code = await (await fetch(base + 'pdf.worker.min.js', { integrity: PDF_SRI.worker })).text();
  // In der Karte eines Chats (js/chat-arbeitsblatt.js) kann der Chat Worker verbieten: dann rechnet pdf.js ohne
  if (away() && !(await workerAllowed())) await loadLib(base + 'pdf.worker.min.js', PDF_SRI.worker);
  else window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return window.pdfjsLib;
}

/** Dürfen hier Worker aus einem Blob starten? */
let allowed = null;
const workerAllowed = () => (allowed ||= tryWorker());
function tryWorker() {
  return new Promise((ok) => {
    let w = null;
    const done = (v) => (w?.terminate(), ok(v));
    try {
      w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' })));
      w.onmessage = () => done(true);
      w.onerror = () => done(false);
      setTimeout(done, 3000, false);
    } catch (_) {
      done(false);
    }
  });
}

export async function getPdfjs() {
  if (!libPromise) {
    libPromise = loadPdfjs(PDF_BASES[0])
      .catch(() => loadPdfjs(PDF_BASES[1]))
      .catch((e) => {
        libPromise = null;
        throw e;
      });
  }
  return libPromise;
}

// Graustufen eines Canvas (höchstens maxW Bildpunkte breit)
function grayOf(canvas, maxW = 1600) {
  const k = Math.min(1, maxW / canvas.width);
  const W = Math.max(1, Math.round(canvas.width * k)), H = Math.max(1, Math.round(canvas.height * k));
  let src = canvas;
  if (k < 1) {
    src = document.createElement('canvas');
    src.width = W;
    src.height = H;
    const c2 = src.getContext('2d');
    c2.imageSmoothingQuality = 'high';
    c2.drawImage(canvas, 0, 0, W, H);
  }
  const d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
  return { g, W, H };
}

/** Linien, Kästen und belegte Flächen der Seite (pt), siehe ws-scan.js */
function scanOf(canvas, wPt, photo = false) {
  const { g, W, H } = grayOf(canvas);
  // Ausgleich von Licht und Schatten nur bei Fotos/Scans – ein PDF ist schon gleichmäßig weiß
  let norm = photo ? normalizeBackground(g, W, H) : g;
  // Fotos rauschen: leicht glätten (hellgraue Flächen bleiben sonst ein Pünktchenmuster), „belegt“ erst ab etwas deutlicherem Grau
  const sharp = norm;
  if (photo) norm = boxBlur3(norm, W, H);
  return scanPage(norm, W, H, wPt / W, photo ? { occThreshold: 238, lineContrast: 12, threshold: 238, sharp } : { thinLight: 243 });
}

function boxBlur3(g, W, H) {
  const out = new Uint8Array(g.length);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - 1), y1 = Math.min(H - 1, y + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - 1), x1 = Math.min(W - 1, x + 1);
      let s = 0, n = 0;
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) (s += g[yy * W + xx]), n++;
      out[y * W + x] = s / n;
    }
  }
  return out;
}

/** Texterkennung → Textstücke je Wort (genaue x-Positionen), Koordinaten × k */
function ocrItems(lines, k) {
  const items = [];
  // Schriftgröße der Seite (Höhe der Wörter mit Oberlänge, ohne Unterlänge) und Grundlinie je Wort aus dem Wortkasten
  const hs = lines.filter((l) => l.sicher).flatMap((l) => l.words).filter((w) => /[A-ZÄÖÜbdfhkl]/.test(w.text) && !/[gjpqyQ,;()ß]/.test(w.text) && w.text.length > 2).map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const em = hs.length ? hs[hs.length >> 1] * 1.38 : 0;
  const base = (w) => (em ? { base: (w.y1 - (/[gjpqyQ,;()ß]/.test(w.text) && w.y1 - w.y0 > 0.6 * em ? 0.2 * Math.min(1.6 * em, Math.max(em, w.y1 - w.y0)) : 0)) * k, em: em * k } : {});
  for (const l of lines) {
    const wb = (w) => (l.sicher ? base(/^[\p{L}\p{N}\p{P}]*[\p{L}\p{N}]/u.test(w.text) ? w : l.words.find((o) => /[\p{L}\p{N}]/u.test(o.text)) || w) : {});
    const ws = l.words && l.words.length ? l.words : [{ text: l.text, x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, conf: l.conf }];
    for (const w of ws) {
      const t = (w.text || '').trim();
      // Zeichen in Rechenkästchen („9 3 6 : 4 =“): als Reihe gelesen, alle behalten
      if (l.reihe) { items.push({ str: t, x0: w.x0 * k, x1: w.x1 * k, y0: l.y0 * k, y1: l.y1 * k, conf: w.conf, sure: true, keep: true, ...wb(w) }); continue; }
      // Erkennungsmüll aus Bildern und Rahmen: „|“, „}“, „—“, unsichere Buchstabenfetzen („ED“, „N|“)
      if (l.sicher && /^[=+:\-–−·×÷<>/]$/.test(t) && w.conf >= 60) { items.push({ str: t, x0: w.x0 * k, x1: w.x1 * k, y0: w.y0 * k, y1: w.y1 * k, conf: w.conf, sure: w.conf >= 70, ...wb(w) }); continue; }
      if (l.sicher && w.conf >= 60 && /^[()][+\-–−=:]*$/.test(t)) { items.push({ str: t, x0: w.x0 * k, x1: w.x1 * k, y0: w.y0 * k, y1: w.y1 * k, conf: w.conf, sure: w.conf >= 70, ...wb(w) }); continue; }
      if (/^[|}{)(\][\\/_~—–\-=:;'"`´^°*,.]+$/.test(t) && !(/^[.,;:!?]$/.test(t) && (w.conf ?? 0) >= 50)) continue;
      if (w.conf != null && w.conf < 45 && !/[A-Za-zÄÖÜäöüß]{3}/.test(t) && !/^\(?\d{1,2}[.)]?$/.test(t) && !/^[a-z]\)$/.test(t)) continue;
      items.push({ str: w.text, x0: w.x0 * k, x1: w.x1 * k, y0: w.y0 * k, y1: w.y1 * k, conf: w.conf, ...(l.sicher && w.conf >= 55 && /\p{L}{2}|\d{2}/u.test(t) ? { keep: true } : {}), ...(l.sicher && w.conf >= 70 ? { sure: true } : {}), ...wb(w) });
    }
  }
  return items;
}

/** Die Teile eines Strichs, über denen nichts steht (unter Wörtern bleibt er zum Lesen stehen, sonst fehlen ihnen die Unterkanten) */
function bareParts(s, dark) {
  if (!dark || !dark.data) return [s];
  const a = Math.max(0, Math.round(s.x0)), b = Math.min(dark.w - 1, Math.round(s.x1)), out = [];
  const ink = (x) => { for (let y = Math.max(0, Math.round(s.y - 6)); y <= s.y - 1.6; y++) if (dark.data[y * dark.w + x]) return true; return false; };
  // Wörter: Tinte mit Abständen bis 5 pt, zusammen mindestens 8 pt breit
  const words = [];
  for (let x = a; x <= b; x++) if (ink(x)) { const w = words[words.length - 1]; if (w && x - w[1] <= 5) w[1] = x; else words.push([x, x]); }
  let at = s.x0;
  for (const [p, q] of words.filter(([p, q]) => q - p >= 8)) { if (p - 1 - at > 3) out.push({ ...s, x0: at, x1: p - 1 }); at = q + 2; }
  if (s.x1 - at > 3) out.push({ ...s, x0: at });
  return out;
}

/** Kopie des Bildes, in der alle gefundenen Linien und Rahmen weiß übermalt sind (nur für die Texterkennung) */
function withoutLines(canvas, scan, wPt) {
  const k = canvas.width / wPt;
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(canvas, 0, 0);
  ctx.fillStyle = '#fff';
  const pad = 1.2; // pt
  for (const s of scan.hsegs) ctx.fillRect((s.x0 - pad) * k, (s.y - s.thick / 2 - pad) * k, (s.x1 - s.x0 + 2 * pad) * k, (s.thick + 2 * pad) * k);
  for (const s of scan.vsegs) ctx.fillRect((s.x - s.thick / 2 - pad) * k, (s.y0 - pad) * k, (s.thick + 2 * pad) * k, (s.y1 - s.y0 + 2 * pad) * k);
  // Kästchen eines Kreuzworträtsels ganz: übrig bleiben die Buchstaben/Nummern daneben
  for (const c of scan.cross || []) ctx.fillRect((c.x0 - pad) * k, (c.y0 - pad) * k, (c.x1 - c.x0 + 2 * pad) * k, (c.y1 - c.y0 + 2 * pad) * k);
  return out;
}

/**
 * Foto: Blattkanten finden und das Blatt entzerren (Perspektive + Drehung, wie ein Dokumentenscanner).
 * Sind keine Blattkanten zu sehen (Blatt füllt das Foto), bleibt das Foto, wie es ist → null.
 */
function unwarp(canvas, extra = []) {
  const { g, W, H } = grayOf(canvas, 900);
  const q = findSheetQuad(g, W, H);
  if (!q) return null;
  const k = canvas.width / W;
  // ein paar Pixel nach innen: die Blattkante selbst soll nicht als Linie im Bild bleiben
  const cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4;
  const quad = q.map(([x, y]) => [(cx + (x - cx) * 0.992) * k, (cy + (y - cy) * 0.992) * k]);
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  let dw = Math.max(len(quad[0], quad[1]), len(quad[3], quad[2]));
  let dh = Math.max(len(quad[0], quad[3]), len(quad[1], quad[2]));
  const lim = 2400 / Math.max(dw, dh);
  if (lim < 1) (dw *= lim), (dh *= lim);
  (dw = Math.round(dw)), (dh = Math.round(dh));
  const warp = (c) => {
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
    const out = document.createElement('canvas');
    out.width = dw;
    out.height = dh;
    out.getContext('2d').putImageData(new ImageData(warpPerspective(d.data, c.width, c.height, quad, dw, dh), dw, dh), 0, 0);
    return out;
  };
  return { canvas: warp(canvas), extra: extra.map(warp), quad };
}

/** Foto: die Buchstaben a), b), c) vor den Rechnungen einzeln nachlesen → scan.marks [{ k, x, y }] (pt) */
async function readMarks(canvas, scan, wPt, lies) {
  const boxes = labelBoxes(scan.eq, scan.dark), k = canvas.width / wPt;
  if (boxes.length < 2) return;
  try {
    const px = boxes.map((b) => ({ x0: b.x0 * k, x1: b.x1 * k, y0: b.y0 * k, y1: b.y1 * k }));
    const got = lies ? (await lies(canvas, px)).map((q) => { const m = q.conf > 0.5 && q.text.replace(/\s/g, '').match(/^\(?([a-p])\)$/); return m ? m[1] : null; }) : await recognizeLabels(canvas, px);
    scan.marks = boxes.map((b, i) => ({ k: got[i] ? got[i].charCodeAt(0) - 97 : null, x: b.x0, y: (b.y0 + b.y1) / 2 }));
  } catch (_) {
    // ohne Nachlesen: es gilt, was die normale Erkennung gefunden hat
  }
}

/** Foto: die Wortstücke neben Lücken mitten im Wort („Wei__en“) einzeln nachlesen und vermessen → scan.parts (pt), siehe ws-wort.js */
async function readParts(canvas, scan, wPt, lies) {
  const segs = shortLines(scan), clean = withoutLines(canvas, { ...scan, hsegs: [...scan.hsegs, ...(scan.wordLines || [])] }, wPt);
  if (segs.length < 4 || segs.length > 80) return;
  const k = canvas.width / wPt, W = canvas.width, H = canvas.height;
  const ink = (c, hell) => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data; return (x, y) => d[(y * W + x) * 4] < hell; };
  const parts = partBoxes(ink(clean, 180), ink(canvas, 212), W, H, segs, k);
  if (parts.length < 4) return;
  const box = (p, q) => ({ x0: (q.x0 - 0.6) * k, x1: (q.x1 + 0.6) * k, y0: (p.y - 1.05 * p.em) * k, y1: (p.y + 0.35 * p.em) * k });
  try {
    // je Lücke einzeln („Wei“, „en“) und zusammen („Weien“) lesen, alles in einem Durchgang
    const jobs = [];
    for (const p of parts) {
      for (const q of [p.pre, p.post]) if (q) jobs.push({ b: [box(p, q)], put: (t) => (q.t = t) });
      if (p.pre && p.post && !lies) jobs.push({ b: [box(p, p.pre), box(p, p.post)], put: (t) => (p.j = t) });
    }
    const got = lies ? (await lies(canvas, jobs.map((j) => j.b[0]))).map((q) => q.text) : await recognizeParts(canvas, jobs.map((j) => j.b));
    jobs.forEach((j, i) => j.put(got[i]));
    if (lies) for (const p of parts) for (const s of ['pre', 'post']) if (p[s]) p[s] = nurWort(p[s], s);
    scan.parts = parts;
  } catch (_) {
    // ohne Nachlesen: es gilt, was die normale Erkennung gefunden hat
  }
}

/** Screenshot: dunkle Balken um das Blatt abschneiden → [Farbe, Grau] oder null */
function cropBars(list) {
  const { g, W, H } = grayOf(list[0], 900), b = screenshotCrop(g, W, H);
  if (!b) return null;
  const k = list[0].width / W, x = Math.ceil(b.x0 * k) + (b.x0 ? 1 : 0), y = Math.ceil(b.y0 * k) + (b.y0 ? 1 : 0), w = Math.floor(b.x1 * k) - x - (b.x1 < W ? 1 : 0), h = Math.floor(b.y1 * k) - y - (b.y1 < H ? 1 : 0);
  return list.map((c) => {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    out.getContext('2d', { willReadFrequently: true }).drawImage(c, -x, -y);
    return out;
  });
}

/** Schiefes Foto/Scan gerade drehen. → { canvas, angle } (angle = gemessene Schräglage in Grad) */
function straighten(canvas, extra = []) {
  const { g, W, H } = grayOf(canvas, 900);
  const angle = estimateSkew(binarize(normalizeBackground(g, W, H), W, H, 200), W, H, { paper: paperBlocks(g, W, H) });
  if (!angle) return { canvas, extra, angle: 0 };
  const rot = (c) => {
    const out = document.createElement('canvas');
    out.width = c.width;
    out.height = c.height;
    const ctx = out.getContext('2d');
    // Ecken mit der Randfarbe füllen
    const px = c.getContext('2d', { willReadFrequently: true }).getImageData(2, 2, 1, 1).data;
    ctx.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((-angle * Math.PI) / 180);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, -c.width / 2, -c.height / 2);
    return out;
  };
  return { canvas: rot(canvas), extra: extra.map(rot), angle };
}

/**
 * → { name, kind, pages: [{ wPt, hPt, canvas, lines, rules }], unread? }
 * opts.soft: Geht die Texterkennung nicht (im Chat verboten, zu langsam), kommt das Blatt trotzdem, nur ohne gelesenen Text (unread).
 */
export async function loadWorksheet(file, onProgress = () => {}, opts = {}) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  return isPdf ? loadPdf(file, onProgress, opts) : loadPhoto(file, onProgress, opts);
}

// Lesen auf dem Gerät mit PP-OCRv6 (ws-lesen.js). Schlägt es einmal fehl (alter Browser, zu wenig Speicher, kein Netz), liest Tesseract.
const PADDLE = {
  read: (canvas, onProgress) => readBoardLocal(canvas, { maxSide: 1600, items: true, onProgress: (p) => onProgress && onProgress(p.phase === 'load' ? { status: p.cached ? 'Texterkennung startet' : 'Texterkennung wird einmalig geladen', progress: p.total ? (0.3 * p.loaded) / p.total : 0 } : { status: 'Text wird gelesen', progress: p.phase === 'read' ? 0.35 + 0.6 * (p.progress || 0) : 0.3 }) }),
  quads: (canvas, quads) => readQuadsLocal(canvas, quads),
};
let paddleOk = true;
/** Im Chat (opts.soft) darf das Lesen nicht hängen: nach `ms` abbrechen, dann liest Tesseract */
const inTime = (p, ms) => {
  let timer;
  return Promise.race([p, new Promise((_, no) => (timer = setTimeout(() => (no(new Error('Zeit')), stopWorker()), ms)))]).finally(() => clearTimeout(timer));
};

/**
 * Text einer Foto-Seite lesen → { lines, unread?, boxes: Funktion zum Nachlesen einzelner Ausschnitte | null }
 * color = entzerrtes Foto, ocr = dasselbe in kontrastreichen Graustufen (für Tesseract)
 */
async function readPhoto(color, ocr, scan, wPt, onProgress, opts) {
  if (paddleOk && opts.paddle !== false && !opts.unread && localOcrSupported() && (!away() || (await workerAllowed()))) {
    try {
      // (Striche unter Wörtern bleiben zum Lesen im Bild, sonst fehlen den Wörtern die Unterkanten; nur für die Wortgrenzen sind sie weg)
      const roh = evenCanvas(color); // (erst Licht ausgleichen, dann übermalen: sonst wäre das Papier im Schatten dunkler als die übermalten Linien)
      const lesen = readSheet(eraseLines(roh, { ...scan, hsegs: scan.hsegs.flatMap((s) => bareParts(s, scan.dark)) }, wPt), grayOnly(eraseLines(roh, scan, wPt)), PADDLE, onProgress, roh);
      const r = await (opts.soft ? inTime(lesen, 120_000) : lesen);
      if (r.lines.length) return { ...r, boxes: (c, boxes) => readBoxes(c, boxes, PADDLE) };
    } catch (err) {
      console.warn('PP-OCR ging nicht, Tesseract übernimmt', err?.message);
      paddleOk = false;
    }
  }
  return { ...(await read(withoutLines(ocr, scan, wPt), onProgress, opts)), boxes: null };
}

/**
 * Wie withoutLines, für das ausgeglichene Graubild: Schrift, die über eine hellere Linie läuft (Karopapier), bleibt stehen –
 * übermalt wird nur, was höchstens so dunkel ist wie die Linie selbst.
 */
function eraseLines(roh, scan, wPt) {
  const W = roh.width, H = roh.height, k = W / wPt, im = roh.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H), d = im.data, src = grayOnly(roh), pad = 1.2;
  const karo = (scan.cells || []).filter((c) => c.x1 - c.x0 < 20 && c.y1 - c.y0 < 20), imKaro = (s) => karo.length >= 20 && karo.some((c) => Math.min(Math.abs(c.y0 - s.y), Math.abs(c.y1 - s.y)) < 2 && c.x1 > s.x0 && c.x0 < s.x1);
  const wipe = (x0, y0, x1, y1, axis, strich = false) => {
    x0 = Math.max(0, Math.round(x0 * k)), x1 = Math.min(W, Math.round(x1 * k)), y0 = Math.max(0, Math.round(y0 * k)), y1 = Math.min(H, Math.round(y1 * k));
    let keep = -1;
    if (axis) {
      // Grau der Linie: dunkelster Punkt quer zur Linie, Mitte aller Stellen
      const v = [];
      if (axis === 'h') for (let x = x0; x < x1; x += 2) { let m = 255; for (let y = y0; y < y1; y++) m = Math.min(m, src[y * W + x]); v.push(m); }
      else for (let y = y0; y < y1; y += 2) { let m = 255; for (let x = x0; x < x1; x++) m = Math.min(m, src[y * W + x]); v.push(m); }
      v.sort((a, b) => a - b);
      const m = v[v.length >> 1];
      // (gepunktet oder gestrichelt: dazwischen ist Papier, die Punkte selbst müssen ganz weg)
      if (m > 105 && !(strich && v[Math.floor(v.length * 0.75)] >= 235)) keep = m - 38;
    }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; if (src[i] > keep) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; }
  };
  for (const s of scan.hsegs) wipe(s.x0 - pad, s.y - s.thick / 2 - pad, s.x1 + pad, s.y + s.thick / 2 + pad, 'h', s.fill < 0.8 && !imKaro(s));
  for (const s of scan.vsegs) wipe(s.x - s.thick / 2 - pad, s.y0 - pad, s.x + s.thick / 2 + pad, s.y1 + pad, 'v');
  for (const c of scan.cross || []) wipe(c.x0 - pad, c.y0 - pad, c.x1 + pad, c.y1 + pad);
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  out.getContext('2d', { willReadFrequently: true }).putImageData(im, 0, 0);
  return out;
}

/** Graustufen eines schon grauen Bildes */
function grayOnly(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4];
  return g;
}

/** Licht und Schatten ausgeglichen (Papier = weiß), in voller Größe */
function evenCanvas(src) {
  const W = src.width, H = src.height, im = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H), d = im.data;
  const g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
  const n = normalizeBackground(g, W, H), c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  for (let i = 0; i < n.length; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = n[i];
  c.getContext('2d', { willReadFrequently: true }).putImageData(im, 0, 0);
  return c;
}

/** Text im Bild lesen; mit opts.soft höchstens 75 Sekunden und ohne Fehler → { lines, unread? } */
async function read(canvas, onProgress, opts) {
  if (!opts.soft) return recognizeCanvas(canvas, onProgress);
  if (opts.unread) return { lines: [], unread: true };
  try {
    return await Promise.race([recognizeCanvas(canvas, onProgress), new Promise((_, no) => setTimeout(() => no(new Error('Zeit')), 75_000))]);
  } catch (err) {
    console.warn('Texterkennung ging nicht', err?.message);
    opts.unread = true;
    return { lines: [], unread: true };
  }
}

async function loadPdf(file, onProgress, opts = {}) {
  onProgress({ status: 'PDF wird gelesen', progress: 0 });
  const pdfjs = await getPdfjs();
  // isEvalSupported:false: pdf.js darf Schriftcode nie per new Function ausführen. Sonst konnte ein präpariertes PDF
  // (CVE-2024-4367, pdf.js ≤ 4.1) Code in der App ausführen und die Anmeldung lesen. (Die CSP erlaubt ohnehin kein eval.)
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  const n = Math.min(doc.numPages, MAX_PAGES);
  const pages = [];
  for (let i = 1; i <= n; i++) {
    onProgress({ status: `Seite ${i} von ${n}`, progress: (i - 1) / n });
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const wPt = v1.width, hPt = v1.height;
    const scale = Math.min(3, Math.max(1.3, 1500 / wPt));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const tx = it.transform;
      const fh = Math.hypot(tx[2], tx[3]) || it.height || 10;
      const [x0, by] = v1.convertToViewportPoint(tx[4], tx[5]);
      const [x1] = v1.convertToViewportPoint(tx[4] + it.width, tx[5]);
      items.push({ str: it.str, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: by - fh * 0.8, y1: by + fh * 0.22 });
    }
    let lines = groupLines(items);
    let usedOcr = false;
    let bg = canvas, skew = 0;
    if (lines.reduce((a, l) => a + l.text.length, 0) < 15) {
      // gescanntes PDF ohne Text: gerade drehen, dann Texterkennung auf dem Seitenbild
      onProgress({ status: `Seite ${i}: Texterkennung`, progress: (i - 1) / n });
      const st = straighten(canvas);
      (bg = st.canvas), (skew = st.angle);
      const scan0 = scanOf(bg, wPt, true);
      const r = await readPhoto(bg, bg, scan0, wPt, (p) => onProgress({ status: p.status, progress: ((i - 1) + (p.progress || 0)) / n }), opts);
      lines = fixLabels(dropOcrNoise(groupLines(ocrItems(r.lines, wPt / bg.width)), scan0));
      if (!r.unread) {
        await readMarks(bg, scan0, wPt, r.boxes);
        await readParts(bg, scan0, wPt, r.boxes);
      }
      usedOcr = true;
      pages.push({ wPt, hPt, canvas: bg, lines, scan: scan0, rules: scan0.hsegs.map((s) => s.y), ocr: r.boxes ? 'pp' : true, deskew: skew });
      continue;
    }
    const scan = scanOf(bg, wPt, false);
    pages.push({ wPt, hPt, canvas: bg, lines, scan, rules: scan.hsegs.map((s) => s.y), ocr: usedOcr, deskew: skew });
  }
  onProgress({ status: 'Fertig', progress: 1 });
  return { name: file.name, kind: 'pdf', pages, truncated: doc.numPages > n, unread: !!opts.unread };
}

async function loadPhoto(file, onProgress, opts = {}) {
  onProgress({ status: 'Foto wird vorbereitet', progress: 0 });
  const prep = await prepareImage(file, { maxSide: 2400, minSide: 1600 });
  // schräg fotografiert? Erst gerade drehen – dann liegen Zeilen und Linien waagerecht
  onProgress({ status: 'Blatt wird entzerrt', progress: 0 });
  const cut = cropBars([prep.color, prep.canvas]);
  if (cut) [prep.color, prep.canvas] = cut;
  const uw = unwarp(prep.color, [prep.canvas]);
  const st = straighten(uw ? uw.canvas : prep.color, [uw ? uw.extra[0] : prep.canvas]);
  const color = st.canvas, ocrCanvas = st.extra[0];
  const wPt = 595; // das Foto wird als Seite in A4-Breite behandelt
  const k = wPt / color.width;
  const hPt = color.height * k;
  // erst Linien/Rahmen finden und für die Texterkennung wegradieren (Tesseract liest sonst Tabellen
  // schlecht und macht aus Schreiblinien „Wörter“)
  const scan = scanOf(color, wPt, true);
  const r = await readPhoto(color, ocrCanvas, scan, wPt, onProgress, opts);
  // Wunsch des Nutzers: KI auf dem Server liest die Wörter gegen das Foto nach (nur Korrekturen, Positionen bleiben).
  // Jeder Fehler → die Erkennung auf dem Gerät gilt.
  let ai = null;
  if (opts.ai) {
    onProgress({ status: 'KI prüft den Text', progress: 0 });
    try {
      if (color.width !== ocrCanvas.width || color.height !== ocrCanvas.height) throw Object.assign(new Error('Bildgrößen verschieden'), { code: 'size' });
      const x = await refineLines(color, r.lines, { token: opts.ai.token, signal: opts.ai.signal });
      r.lines = x.lines;
      ai = { used: true, changed: x.changed, quota: x.quota, notes: x.notes };
    } catch (err) {
      ai = { used: false, code: err.code || 'error', message: err.message };
    }
  }
  const lines = fixLabels(dropOcrNoise(groupLines(ocrItems(r.lines, k)), scan));
  if (!r.unread) {
    await readMarks(ocrCanvas, scan, wPt, r.boxes);
    await readParts(ocrCanvas, scan, wPt, r.boxes);
  }
  const mmW = wPt / PT_MM;
  return {
    name: file.name || 'Foto',
    kind: 'photo',
    ai,
    unread: !!r.unread,
    pages: [{ wPt, hPt, canvas: color, lines, scan, rules: scan.hsegs.map((s) => s.y), ocr: r.boxes ? 'pp' : true, deskew: st.angle, unwarped: !!uw, map: uw || st.angle ? { quad: !!uw, angle: st.angle, cx: mmW / 2, cy: hPt / PT_MM / 2 } : null }],
  };
}

export { PT_MM };
