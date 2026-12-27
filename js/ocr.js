// Foto → Text: Texterkennung (Tesseract.js) direkt im Browser. Es wird nichts hochgeladen,
// nur die Programmteile und das deutsche Sprachpaket werden einmalig geladen: von der eigenen Adresse
// (/lib/…, scripts/libs.mjs), sonst (GitHub Pages, lokal) vom CDN.
// Die Bibliotheken werden erst beim ersten Foto geladen (kein Gewicht für den Start der App).

const TESS_VERSION = '5.1.1';
const CORE_VERSION = '5.1.0';
const CDN = 'https://cdn.jsdelivr.net/npm';
const OWN = new URL(`../lib/tesseract-${TESS_VERSION}`, import.meta.url).href;
/** Nacheinander versucht: eigene Adresse, dann CDN. */
export const OCR_URLS = [
  { lib: `${OWN}/tesseract.min.js`, worker: `${OWN}/worker.min.js`, core: `${OWN}/core`, lang: OWN },
  {
    lib: `${CDN}/tesseract.js@${TESS_VERSION}/dist/tesseract.min.js`,
    worker: `${CDN}/tesseract.js@${TESS_VERSION}/dist/worker.min.js`,
    core: `${CDN}/tesseract.js-core@${CORE_VERSION}`,
    lang: `${CDN}/@tesseract.js-data/deu@1.0.0/4.0.0_best_int`,
  },
];

// Subresource Integrity für das Skript, das im Seiten-Kontext läuft (sha384 der versionierten npm-Datei).
// Worker, WASM-Kern und Sprachpaket lädt Tesseract.js selbst; sie laufen nur in einem Web Worker (ohne Zugriff auf
// Anmeldung oder Seite). Bei neuer Version: curl -s <URL> | openssl dgst -sha384 -binary | openssl base64 -A
export const OCR_SRI = { lib: 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F' };

let libPromise = null;
let source = OCR_URLS[1]; // woher die Bibliothek kam
let workerPromise = null;
let progressCb = null;

function loadScript(src, integrity) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[data-ocr="${src}"]`) && window.Tesseract) return resolve();
    const s = document.createElement('script');
    s.src = src;
    if (integrity) {
      s.integrity = integrity;
      s.crossOrigin = 'anonymous';
    }
    s.async = true;
    s.dataset.ocr = src;
    s.onload = resolve;
    s.onerror = () => (s.remove(), reject(new Error('Die Texterkennung konnte nicht geladen werden. Prüf deine Internetverbindung.')));
    document.head.appendChild(s);
  });
}

/** Bibliothek laden → Adressen, von denen auch Worker, Kern und Sprachpaket kommen */
async function loadLib() {
  if (window.Tesseract) return source; // schon da (zweiter Versuch)
  try {
    await loadScript(OCR_URLS[0].lib, OCR_SRI.lib);
    return (source = OCR_URLS[0]);
  } catch (_) {
    await loadScript(OCR_URLS[1].lib, OCR_SRI.lib);
    return (source = OCR_URLS[1]);
  }
}

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      libPromise ||= loadLib();
      const urls = await libPromise;
      return window.Tesseract.createWorker('deu', 1, {
        workerPath: urls.worker,
        corePath: urls.core,
        langPath: urls.lang,
        logger: (m) => progressCb && progressCb(m),
      });
    })().catch((err) => {
      workerPromise = null;
      libPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/** Foto → Graustufen-Canvas: begrenzt die Größe, streckt den Kontrast, dreht Tafelbilder um. */
export async function prepareImage(file, { maxSide = 2600, minSide = 1500 } = {}) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (_) {
    bmp = await createImageBitmap(file);
  }
  const k = Math.min(maxSide / Math.max(bmp.width, bmp.height), Math.max(1, minSide / Math.max(bmp.width, bmp.height)));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const color = document.createElement('canvas'); // Farbbild für Arbeitsblatt-Fotos (Hintergrund)
  color.width = w;
  color.height = h;
  color.getContext('2d').drawImage(c, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
    d[i] = g;
    hist[g]++;
  }
  const total = w * h;
  const pct = (p) => {
    let a = 0;
    for (let i = 0; i < 256; i++) if ((a += hist[i]) >= total * p) return i;
    return 255;
  };
  let mean = 0;
  for (let i = 0; i < 256; i++) mean += i * hist[i];
  mean /= total;
  const invert = mean < 105; // dunkle Tafel mit heller Schrift
  // Kontrast strecken. Helles Blatt: Papier = überwiegende Helligkeit, Schrift = dunkelste Pixel (wenige Prozent!).
  // Tafel: Grund = überwiegende Helligkeit (dunkel), Kreide = hellste Pixel.
  let lo = invert ? pct(0.35) : pct(0.004);
  let hi = invert ? pct(0.996) : pct(0.6);
  if (hi - lo < 40) (lo = 0), (hi = 255); // kaum Kontrast gemessen: Bild unverändert lassen
  for (let i = 0; i < d.length; i += 4) {
    let g = ((d[i] - lo) / (hi - lo)) * 255;
    g = g < 0 ? 0 : g > 255 ? 255 : g;
    if (invert) g = 255 - g;
    d[i] = d[i + 1] = d[i + 2] = g;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, color, inverted: invert, width: w, height: h };
}

/** Räumt typische Erkennungsreste auf (Leerzeilen, Zeilenenden, lose Striche). */
export function cleanOcrText(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, '').replace(/^[|¦]\s+/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Erkennt Text auf einem (vorbereiteten) Canvas. */
export async function recognizeCanvas(canvas, onProgress) {
  progressCb = onProgress || null;
  onProgress && onProgress({ status: 'Texterkennung wird geladen', progress: 0 });
  const worker = await getWorker();
  const { data } = await worker.recognize(canvas);
  progressCb = null;
  const lines = (data.lines || [])
    .map((l) => ({
      text: (l.text || '').replace(/\s+$/g, ''),
      x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1,
      conf: l.confidence,
      words: (l.words || []).filter((w) => w.text && w.text.trim()).map((w) => ({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, conf: w.confidence })),
    }))
    .filter((l) => l.text.trim());
  return { text: cleanOcrText(data.text), lines };
}

/**
 * Einzelne kleine Beschriftungen („a)“, „b)“) nachlesen: gleich groß und mit Abstand auf ein weißes Bild gesetzt, fünf je Zeile.
 * @param boxes [{ x0, y0, x1, y1 }] Pixel in canvas → je Kasten der Buchstabe oder null
 */
export async function recognizeLabels(canvas, boxes) {
  const H = 40, GAP = 30, N = 5, pos = boxes.map((b, i) => ({ w: ((b.x1 - b.x0) * H) / (b.y1 - b.y0), col: i % N, y: 20 + Math.floor(i / N) * (H + 20) }));
  const W = Math.max(...pos.map((p) => p.w)) + GAP, c = document.createElement('canvas');
  c.width = Math.ceil(GAP + N * W);
  c.height = 20 + Math.ceil(boxes.length / N) * (H + 20);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  boxes.forEach((b, i) => g.drawImage(canvas, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, GAP + pos[i].col * W, pos[i].y, pos[i].w, H));
  const words = (await recognizeCanvas(c)).lines.flatMap((l) => l.words);
  return pos.map((p) => {
    const x = GAP + p.col * W, t = words.filter((w) => (w.x0 + w.x1) / 2 > x - GAP / 2 && (w.x0 + w.x1) / 2 < x + W - GAP / 2 && (w.y0 + w.y1) / 2 > p.y && (w.y0 + w.y1) / 2 < p.y + H && w.conf >= 30).map((w) => w.text.trim()).join('');
    const m = t.match(/^\(?([a-p])\1?\s*\)$/);
    return m ? m[1] : null;
  });
}

/**
 * Wortstücke neben Lücken („Wei“ + „en“) nachlesen: vergrößert, mit viel Abstand auf ein weißes Bild gesetzt.
 * @param rows [[{ x0, y0, x1, y1 }, …]] je Eintrag die Stücke, die nebeneinander stehen sollen (Pixel in canvas)
 * @returns [string] gelesener Text je Eintrag ('' = nichts)
 */
export async function recognizeParts(canvas, rows, H = 60) {
  const GAP = 60, LEER = 0.06 * H;
  const pos = rows.map((r) => ({ w: r.reduce((a, b) => a + ((b.x1 - b.x0) * H) / (b.y1 - b.y0) + LEER, 0) }));
  const N = 4, W = Math.max(...pos.map((p) => p.w)) + GAP, c = document.createElement('canvas');
  c.width = Math.ceil(GAP + N * W);
  c.height = 30 + Math.ceil(rows.length / N) * (H + 30);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  rows.forEach((r, i) => {
    let x = GAP + (i % N) * W;
    const y = 30 + Math.floor(i / N) * (H + 30);
    for (const b of r) { const w = ((b.x1 - b.x0) * H) / (b.y1 - b.y0); g.drawImage(canvas, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, x, y, w, H); x += w + LEER; }
  });
  const words = (await recognizeCanvas(c)).lines.flatMap((l) => l.words);
  return rows.map((_, i) => {
    const x = GAP + (i % N) * W, y = 30 + Math.floor(i / N) * (H + 30);
    return words.filter((w) => { const cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2; return cx > x - GAP / 2 && cx < x + W - GAP / 2 && cy > y - 8 && cy < y + H + 8; }).sort((a, b) => a.x0 - b.x0).map((w) => w.text.trim()).join('');
  });
}

/**
 * @param {File|Blob} file
 * @param {(p:{status:string, progress:number})=>void} [onProgress]
 * @returns {Promise<{ text:string, lines:{text:string, x0:number,y0:number,x1:number,y1:number}[], width:number, height:number, inverted:boolean, canvas:HTMLCanvasElement, color:HTMLCanvasElement }>}
 */
export async function recognizeImage(file, onProgress) {
  onProgress && onProgress({ status: 'Bild wird vorbereitet', progress: 0 });
  const prep = await prepareImage(file);
  const r = await recognizeCanvas(prep.canvas, onProgress);
  return { ...r, width: prep.width, height: prep.height, inverted: prep.inverted, canvas: prep.canvas, color: prep.color };
}
