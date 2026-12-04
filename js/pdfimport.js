// Arbeitsblatt laden: PDF (Text mit Position + Seitenbild über pdf.js) oder Foto/Bild (Texterkennung).
// pdf.js wird erst bei Bedarf vom CDN geladen.
import { groupLines, findRulesInGray, PT_MM } from './worksheet.js';
import { prepareImage, enhanceCanvas, recognizeCanvas, guard, LOAD_TIMEOUT_MS, MAX_PIXELS, ABORT_MESSAGE } from './ocr.js';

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

function rulesOf(canvas, hPt) {
  const W = 900, k = W / canvas.width, H = Math.max(1, Math.round(canvas.height * k));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
  return findRulesInGray(g, W, H).map((y) => (y / H) * hPt);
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
      let usedOcr = false;
      if (lines.reduce((a, l) => a + l.text.length, 0) < 15) {
        // gescanntes PDF ohne Text: Texterkennung auf dem Seitenbild
        onProgress({ status: `Seite ${i}: Texterkennung`, progress: (i - 1) / n });
        const r = await recognizeCanvas(enhanceCanvas(canvas).canvas, (p, phase) => onProgress({ status: p.status, phase: phase || p.phase, progress: ((i - 1) + (p.progress || 0)) / n }), { signal });
        const k = wPt / canvas.width;
        lines = groupLines(r.lines.map((l) => ({ str: l.text, x0: l.x0 * k, x1: l.x1 * k, y0: l.y0 * k, y1: l.y1 * k })));
        usedOcr = true;
      }
      pages.push({ wPt, hPt, canvas, lines, rules: rulesOf(canvas, hPt), ocr: usedOcr });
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
  const r = await recognizeCanvas(prep.canvas, onProgress, { signal });
  const wPt = 595; // das Foto wird als Seite in A4-Breite behandelt
  const k = wPt / prep.width;
  const hPt = prep.height * k;
  const lines = groupLines(r.lines.map((l) => ({ str: l.text, x0: l.x0 * k, x1: l.x1 * k, y0: l.y0 * k, y1: l.y1 * k })));
  return { name: file.name || 'Foto', kind: 'photo', pages: [{ wPt, hPt, canvas: prep.color, lines, rules: rulesOf(prep.color, hPt), ocr: true }] };
}

export { PT_MM };
