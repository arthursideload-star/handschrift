// Arbeitsblatt laden: PDF (Text mit Position + Seitenbild über pdf.js) oder Foto/Bild (Texterkennung).
// pdf.js wird erst bei Bedarf vom CDN geladen.
import { groupLines, dropOcrNoise, PT_MM } from './worksheet.js';
import { normalizeBackground, binarize, estimateSkew, scanPage, paperBlocks, findSheetQuad, warpPerspective } from './ws-scan.js';
import { prepareImage, recognizeCanvas, guard, LOAD_TIMEOUT_MS, MAX_PIXELS, ABORT_MESSAGE } from './ocr.js';

const PDFJS = '3.11.174';
const CDN = 'https://cdn.jsdelivr.net/npm';
export const PDF_URLS = {
  lib: `${CDN}/pdfjs-dist@${PDFJS}/build/pdf.min.js`,
  worker: `${CDN}/pdfjs-dist@${PDFJS}/build/pdf.worker.min.js`,
};
export const MAX_PAGES = 8; // jede Seite ist ein großes Bild im Speicher (iPad!)

let libPromise = null;
async function getPdfjs(signal) {
  if (!libPromise) {
    libPromise = (async () => {
      if (!window.pdfjsLib) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = PDF_URLS.lib;
          s.onload = resolve;
          s.onerror = () => {
            s.remove();
            reject(new Error('Der PDF-Leser konnte nicht geladen werden. Prüf deine Internetverbindung.'));
          };
          document.head.appendChild(s);
        });
      }
      // Ein Worker darf nicht direkt von einer anderen Adresse starten: Code holen und lokal starten.
      const res = await fetch(PDF_URLS.worker);
      if (!res.ok) throw new Error('Der PDF-Leser konnte nicht geladen werden (Fehler ' + res.status + '). Versuch es später noch einmal.');
      const code = await res.text();
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      return window.pdfjsLib;
    })();
    libPromise.catch(() => (libPromise = null));
  }
  return guard(libPromise, { ms: LOAD_TIMEOUT_MS, signal, message: 'Der PDF-Leser wird zu langsam geladen. Prüf deine Internetverbindung und versuch es noch einmal.', onTimeout: () => (libPromise = null) });
}

/** pdf.js-Fehler → deutsche Meldung */
export function pdfErrorMessage(e) {
  const name = (e && (e.name || '')) + '';
  if (/PasswordException/i.test(name)) return 'Dieses PDF ist passwortgeschützt. Speichere es ohne Passwort und lade es dann noch einmal.';
  if (/InvalidPDFException|FormatError/i.test(name)) return 'Diese Datei ist kein gültiges PDF oder sie ist beschädigt.';
  if (/MissingPDFException/i.test(name)) return 'Das PDF wurde nicht gefunden.';
  return null;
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
  if (photo) norm = boxBlur3(norm, W, H);
  return scanPage(norm, W, H, wPt / W, photo ? { occThreshold: 238, lineContrast: 20, threshold: 238 } : { thinLight: 243 });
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
  for (const l of lines) {
    const ws = l.words && l.words.length ? l.words : [{ text: l.text, x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, conf: l.conf }];
    for (const w of ws) {
      const t = (w.text || '').trim();
      // Erkennungsmüll aus Bildern und Rahmen: „|“, „}“, „—“, unsichere Buchstabenfetzen („ED“, „N|“)
      if (/^[|}{)(\][\\/_~—–\-=:;'"`´^°*,.]+$/.test(t) && !(/^[.,;:!?]$/.test(t) && (w.conf ?? 0) >= 50)) continue;
      if (w.conf != null && w.conf < 45 && !/[A-Za-zÄÖÜäöüß]{3}/.test(t) && !/^\(?\d{1,2}[.)]?$/.test(t) && !/^[a-z]\)$/.test(t)) continue;
      items.push({ str: w.text, x0: w.x0 * k, x1: w.x1 * k, y0: w.y0 * k, y1: w.y1 * k, conf: w.conf });
    }
  }
  return items;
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

/** → { name, kind, pages: [{ wPt, hPt, canvas, lines, rules }] } */
export async function loadWorksheet(file, onProgress = () => {}, { signal = null } = {}) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  return isPdf ? loadPdf(file, onProgress, signal) : loadPhoto(file, onProgress, signal);
}

const checkAbort = (signal) => {
  if (signal && signal.aborted) throw new Error(ABORT_MESSAGE);
};

async function loadPdf(file, onProgress, signal) {
  onProgress({ status: 'PDF wird gelesen', progress: 0 });
  const pdfjs = await getPdfjs(signal);
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let doc;
  try {
    doc = await guard(task.promise, { ms: LOAD_TIMEOUT_MS, signal, message: 'Das PDF konnte nicht rechtzeitig gelesen werden.', onTimeout: () => task.destroy && task.destroy() });
  } catch (e) {
    Promise.resolve(task.destroy && task.destroy()).catch(() => {});
    throw pdfErrorMessage(e) ? new Error(pdfErrorMessage(e)) : e;
  }
  try {
    const n = Math.min(doc.numPages, MAX_PAGES);
    const pages = [];
    for (let i = 1; i <= n; i++) {
      checkAbort(signal);
      onProgress({ status: `Seite ${i} von ${n}`, progress: (i - 1) / n });
      const page = await doc.getPage(i);
      const v1 = page.getViewport({ scale: 1 });
      const wPt = v1.width, hPt = v1.height;
      // Maximal ca. 16 Megapixel (iOS-Canvas-Grenze) und höchstens Faktor 3
      const scale = Math.min(3, Math.max(1.3, 1500 / wPt), Math.sqrt(MAX_PIXELS / (wPt * hPt)));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Die Seite ist für diesen Browser zu groß.');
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
      if (lines.reduce((a, l) => a + l.text.length, 0) < 15) {
        // gescanntes PDF ohne Text: gerade drehen, dann Texterkennung auf dem Seitenbild
        onProgress({ status: `Seite ${i}: Texterkennung`, progress: (i - 1) / n });
        const st = straighten(canvas);
        const bg = st.canvas;
        const scan0 = scanOf(bg, wPt, true);
        const r = await recognizeCanvas(withoutLines(bg, scan0, wPt), (p, phase) => onProgress({ status: p.status, phase: phase || p.phase, progress: ((i - 1) + (p.progress || 0)) / n }), { signal });
        lines = dropOcrNoise(groupLines(ocrItems(r.lines, wPt / bg.width)), scan0);
        pages.push({ wPt, hPt, canvas: bg, lines, scan: scan0, rules: scan0.hsegs.map((s) => s.y), ocr: true, deskew: st.angle });
      } else {
        const scan = scanOf(canvas, wPt, false);
        pages.push({ wPt, hPt, canvas, lines, scan, rules: scan.hsegs.map((s) => s.y), ocr: false, deskew: 0 });
      }
      page.cleanup && page.cleanup();
    }
    onProgress({ status: 'Fertig', progress: 1 });
    return { name: file.name, kind: 'pdf', pages, truncated: doc.numPages > n };
  } catch (e) {
    const msg = pdfErrorMessage(e);
    throw msg ? new Error(msg) : e;
  } finally {
    Promise.resolve(doc.destroy && doc.destroy()).catch(() => {});
  }
}

async function loadPhoto(file, onProgress, signal) {
  onProgress({ status: 'Foto wird vorbereitet', progress: 0 });
  const prep = await prepareImage(file, { maxSide: 2400, minSide: 1600 });
  checkAbort(signal);
  // schräg fotografiert? Erst gerade drehen – dann liegen Zeilen und Linien waagerecht
  onProgress({ status: 'Blatt wird entzerrt', progress: 0 });
  const uw = unwarp(prep.color, [prep.canvas]);
  const st = straighten(uw ? uw.canvas : prep.color, [uw ? uw.extra[0] : prep.canvas]);
  const color = st.canvas, ocrCanvas = st.extra[0];
  const wPt = 595; // das Foto wird als Seite in A4-Breite behandelt
  const k = wPt / color.width;
  const hPt = color.height * k;
  // erst Linien/Rahmen finden und für die Texterkennung wegradieren (Tesseract liest sonst Tabellen
  // schlecht und macht aus Schreiblinien „Wörter“)
  const scan = scanOf(color, wPt, true);
  const r = await recognizeCanvas(withoutLines(ocrCanvas, scan, wPt), onProgress, { signal });
  const lines = dropOcrNoise(groupLines(ocrItems(r.lines, k)), scan);
  const mmW = wPt / PT_MM;
  return {
    name: file.name || 'Foto',
    kind: 'photo',
    pages: [{ wPt, hPt, canvas: color, lines, scan, rules: scan.hsegs.map((s) => s.y), ocr: true, deskew: st.angle, unwarped: !!uw, map: uw || st.angle ? { quad: !!uw, angle: st.angle, cx: mmW / 2, cy: hPt / PT_MM / 2 } : null }],
  };
}

export { PT_MM };
