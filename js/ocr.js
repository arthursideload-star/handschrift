// Foto → Text: Texterkennung (Tesseract.js) direkt im Browser. Es wird nichts hochgeladen,
// nur die Programmteile und das deutsche Sprachpaket kommen einmalig vom CDN.
// Die Bibliotheken werden erst beim ersten Foto geladen (kein Gewicht für den Start der App).

const TESS_VERSION = '5.1.1';
const CORE_VERSION = '5.1.0';
const CDN = 'https://cdn.jsdelivr.net/npm';
export const OCR_URLS = {
  lib: `${CDN}/tesseract.js@${TESS_VERSION}/dist/tesseract.min.js`,
  worker: `${CDN}/tesseract.js@${TESS_VERSION}/dist/worker.min.js`,
  core: `${CDN}/tesseract.js-core@${CORE_VERSION}`,
  lang: `${CDN}/@tesseract.js-data/deu@1.0.0/4.0.0_best_int`,
};

export const LOAD_TIMEOUT_MS = 60000; // kleine Downloads (PDF-Leser, Skript) vom CDN
export const LOAD_IDLE_MS = 30000; // Texterkennung laden: Abbruch erst, wenn so lange gar kein Fortschritt kommt
export const LOAD_CAP_MS = 300000; // ... und nach höchstens 5 Minuten insgesamt
export const WORKER_IDLE_MS = 60000; // Worker nach so langer Pause beenden (Speicher freigeben)
export const RECOGNIZE_TIMEOUT_MS = 120000; // eine Seite erkennen
export const MAX_PIXELS = 16e6; // iOS-Canvas-Grenze (ca. 16,7 MP) – darüber wird verkleinert
export const HEIC_MESSAGE = 'HEIC-Fotos bitte als JPG speichern (iPhone: Einstellungen → Kamera → Formate → Maximale Kompatibilität).';
export const ABORT_MESSAGE = 'Abgebrochen.';

let libPromise = null;
let workerPromise = null;
let workerObj = null;
let currentJob = null; // { onProgress } – Fortschritt gehört immer genau zu einem Auftrag
let lastLoadActivity = Date.now(); // letzter Fortschritt beim Laden der Texterkennung
let idleTimer = null;

/** Phase einer Tesseract-Meldung: 'erkennen' (Seite lesen) oder 'laden' (Programm/Sprachpaket). */
export function phaseOf(status) {
  return /recogniz/i.test(String(status || '')) ? 'erkennen' : 'laden';
}

/** Promise mit Zeitlimit und Abbruch (AbortSignal). Beides liefert deutsche Fehler. */
export function guard(promise, { ms = 0, idleMs = 0, lastActivity = null, signal = null, message = 'Das hat zu lange gedauert. Prüf deine Internetverbindung und versuch es noch einmal.', onTimeout = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new Error(ABORT_MESSAGE));
    let done = false;
    let timer = null;
    let idleTimer = null;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(idleTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      fn(v);
    };
    const onAbort = () => {
      onTimeout && onTimeout();
      finish(reject, new Error(ABORT_MESSAGE));
    };
    if (signal) signal.addEventListener('abort', onAbort);
    if (ms) {
      timer = setTimeout(() => {
        onTimeout && onTimeout();
        finish(reject, new Error(message));
      }, ms);
    }
    if (idleMs && lastActivity) {
      // Inaktivitäts-Zeitlimit: scheitert nur, wenn idleMs lang kein Fortschritt gemeldet wurde
      const arm = () => {
        const wait = idleMs - (Date.now() - lastActivity());
        idleTimer = setTimeout(() => {
          if (done) return;
          if (idleMs - (Date.now() - lastActivity()) > 5) return arm();
          onTimeout && onTimeout();
          finish(reject, new Error(message));
        }, Math.max(wait, 10));
      };
      arm();
    }
    Promise.resolve(promise).then((v) => finish(resolve, v), (e) => finish(reject, e));
  });
}

function loadScript(src, signal) {
  const p = new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve();
    document.querySelectorAll(`script[data-ocr="${src}"]`).forEach((n) => n.remove()); // kaputten früheren Versuch entfernen
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.ocr = src;
    s.onload = resolve;
    s.onerror = () => {
      s.remove();
      reject(new Error('Die Texterkennung konnte nicht geladen werden. Prüf deine Internetverbindung.'));
    };
    document.head.appendChild(s);
  });
  return guard(p, { ms: LOAD_TIMEOUT_MS, signal, message: 'Die Texterkennung wird zu langsam geladen. Prüf deine Internetverbindung und versuch es noch einmal.' });
}

async function killWorker() {
  const p = workerPromise;
  const w = workerObj;
  workerPromise = null;
  workerObj = null;
  const worker = w || (p ? await p.catch(() => null) : null);
  if (worker && worker.terminate) await worker.terminate().catch(() => {});
}

async function getWorker(signal) {
  if (!workerPromise) {
    let cancelled = false;
    const p = (async () => {
      if (!window.Tesseract) {
        libPromise ||= loadScript(OCR_URLS.lib, null);
        await libPromise;
      }
      const w = await window.Tesseract.createWorker('deu', 1, {
        workerPath: OCR_URLS.worker,
        corePath: OCR_URLS.core,
        langPath: OCR_URLS.lang,
        logger: (m) => {
          lastLoadActivity = Date.now();
          if (currentJob && currentJob.onProgress && m) {
            const phase = phaseOf(m.status);
            currentJob.onProgress({ ...m, phase }, phase);
          }
        },
      });
      if (cancelled) {
        await w.terminate().catch(() => {}); // Laden wurde inzwischen aufgegeben
        throw new Error(ABORT_MESSAGE);
      }
      workerObj = w;
      return w;
    })();
    workerPromise = p;
    p.catch(() => {
      if (workerPromise === p) workerPromise = null;
      libPromise = null;
    });
    p.cancel = () => (cancelled = true);
  }
  const p = workerPromise;
  lastLoadActivity = Date.now();
  return guard(p, {
    ms: LOAD_CAP_MS,
    idleMs: LOAD_IDLE_MS,
    lastActivity: () => lastLoadActivity,
    signal,
    message: 'Die Texterkennung wird zu langsam geladen. Prüf deine Internetverbindung und versuch es noch einmal.',
    onTimeout: () => {
      p.cancel && p.cancel();
      if (workerPromise === p) workerPromise = null;
    },
  });
}

// ------------------------------------------------------------------ Bild vorbereiten
const isHeic = (file) => /^image\/hei[cf]/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');

function decodeWithImg(file, { decode = true } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        if (decode && img.decode) await img.decode().catch(() => {});
      } finally {
        URL.revokeObjectURL(url);
      }
      resolve({ src: img, width: img.naturalWidth, height: img.naturalHeight, close() {} }); // <img> dreht nach EXIF selbst
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(isHeic(file) ? HEIC_MESSAGE : 'Das Foto konnte nicht gelesen werden. Versuch es als JPG oder PNG.'));
    };
    img.src = url;
  });
}

/** Foto dekodieren: EXIF-Drehung beachten und große Fotos (z. B. 48 MP) schon beim Dekodieren verkleinern. */
export async function decodeImage(file, { maxSide = 2600, minSide = 1500 } = {}) {
  const target = (w, h) => {
    const k = Math.min(maxSide / Math.max(w, h), Math.max(1, minSide / Math.max(w, h)), Math.sqrt(MAX_PIXELS / (w * h)));
    return { k, w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  };
  // Größe vorab über <img> (ohne volles Dekodieren zu erzwingen), damit createImageBitmap gleich klein dekodiert
  let dims = null;
  try {
    const probe = await decodeWithImg(file, { decode: false });
    dims = { w: probe.width, h: probe.height };
    probe.src.src = '';
  } catch (_) {
    /* Größe unbekannt – weiter, die Fehlermeldung (z. B. HEIC) kommt vom endgültigen Dekodieren */
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const opts = { imageOrientation: 'from-image' };
      if (dims && dims.w && dims.h) {
        const t = target(dims.w, dims.h);
        if (t.k < 1) Object.assign(opts, { resizeWidth: t.w, resizeHeight: t.h, resizeQuality: 'high' });
      }
      const bmp = await createImageBitmap(file, opts);
      return { src: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close && bmp.close() };
    } catch (_) {
      /* weiter mit <img> */
    }
  }
  return decodeWithImg(file);
}

/** Median und Perzentil aus einem 256er-Histogramm */
function histPct(hist, total, p) {
  let a = 0;
  for (let i = 0; i < 256; i++) if ((a += hist[i]) >= total * p) return i;
  return 255;
}

/**
 * Dunkle Tafel mit heller Schrift? Nur wenn der Hintergrund (Median) UND der Rand dunkel sind und es wirklich
 * helle Pixel (Kreide) gibt. Ein weißes Blatt auf dunklem Tisch hat dunklen Rand, aber hellen Median → nicht umkehren.
 */
export function looksLikeBoard({ hist, total, border, borderTotal }) {
  const median = histPct(hist, total, 0.5);
  const bMedian = histPct(border, borderTotal, 0.5);
  const bright = histPct(hist, total, 0.995);
  if (!(median < 95 && bMedian < 110 && bright - median > 45)) return false;
  // Kreide besteht aus dünnen Strichen: nur wenige Prozent der Pixel sind deutlich heller als der Grund.
  // Ein großes weißes Blatt auf dunklem Tisch (viele helle Pixel) ist keine Tafel.
  let bigBright = 0;
  for (let i = Math.min(255, median + 50); i < 256; i++) bigBright += hist[i];
  return bigBright / total < 0.2;
}

/** Foto → Graustufen-Canvas: begrenzt die Größe, streckt den Kontrast, dreht Tafelbilder um. */
export async function prepareImage(file, { maxSide = 2600, minSide = 1500 } = {}) {
  const dec = await decodeImage(file, { maxSide, minSide });
  let w, h, c, ctx;
  try {
    let k = Math.min(maxSide / Math.max(dec.width, dec.height), Math.max(1, minSide / Math.max(dec.width, dec.height)));
    k = Math.min(k, Math.sqrt(MAX_PIXELS / (dec.width * dec.height)));
    w = Math.max(1, Math.round(dec.width * k));
    h = Math.max(1, Math.round(dec.height * k));
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Das Foto ist für diesen Browser zu groß. Mach es kleiner oder nimm ein Foto mit weniger Auflösung.');
    ctx.drawImage(dec.src, 0, 0, w, h);
  } finally {
    dec.close();
  }
  const color = document.createElement('canvas'); // Farbbild für Arbeitsblatt-Fotos (Hintergrund)
  color.width = w;
  color.height = h;
  color.getContext('2d').drawImage(c, 0, 0);
  const invert = enhanceContext(ctx, w, h);
  return { canvas: c, color, inverted: invert, width: w, height: h };
}

/**
 * Graustufen + Kontrast strecken (+ Tafel umkehren), direkt im Canvas-Kontext. Liefert true, wenn umgekehrt wurde.
 */
function enhanceContext(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  const border = new Uint32Array(256);
  const bx = Math.max(1, Math.round(w * 0.06)), by = Math.max(1, Math.round(h * 0.06));
  let borderTotal = 0;
  for (let y = 0; y < h; y++) {
    const edgeY = y < by || y >= h - by;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
      d[i] = g;
      hist[g]++;
      if (edgeY || x < bx || x >= w - bx) (border[g]++, borderTotal++);
    }
  }
  const total = w * h;
  const pct = (p) => histPct(hist, total, p);
  const invert = looksLikeBoard({ hist, total, border, borderTotal }); // dunkle Tafel mit heller Schrift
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
  return invert;
}

/** Kopie eines (Farb-)Canvas in derselben Aufbereitung wie Fotos (Graustufen, Kontrast, Tafel umkehren). Das Original bleibt unverändert. */
export function enhanceCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas: src, inverted: false };
  ctx.drawImage(src, 0, 0);
  const inverted = enhanceContext(ctx, c.width, c.height);
  return { canvas: c, inverted };
}

/** Räumt typische Erkennungsreste auf (Leerzeilen, Zeilenenden, lose Striche). */
export function cleanOcrText(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, '').replace(/^[|¦]\s+/, ''))
    .join('\n')
    // Silbentrennung am Zeilenende: "Hand-\n\nschrift" → "Handschrift". Bei "Nord- und Südamerika" bleibt der Bindestrich.
    .replace(/([a-zäöüß]{2})-[ \t]*\n(?:[ \t]*\n)*[ \t]*(?=([a-zäöüß]+))/g, (m, a, next) => (/^(und|oder|bis|sowie|bzw)$/.test(next) ? `${a}- ` : a))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Erkennt Text auf einem (vorbereiteten) Canvas.
 * opts.signal: AbortSignal zum Abbrechen (der Erkennungs-Worker wird dabei beendet).
 */
export async function recognizeCanvas(canvas, onProgress, { signal = null, timeoutMs = RECOGNIZE_TIMEOUT_MS } = {}) {
  const job = { onProgress: onProgress || null };
  currentJob = job;
  clearTimeout(idleTimer);
  try {
    onProgress && onProgress({ status: 'Texterkennung wird geladen', progress: 0, phase: 'laden' }, 'laden');
    const worker = await getWorker(signal);
    let data;
    try {
      ({ data } = await guard(worker.recognize(canvas), {
        ms: timeoutMs,
        signal,
        message: 'Die Texterkennung braucht zu lange. Versuch es mit einem kleineren oder schärferen Foto.',
        onTimeout: () => killWorker(), // laufende Erkennung lässt sich nur durch Beenden des Workers stoppen
      }));
    } catch (e) {
      if (workerObj === worker && !/zu lange|Abgebrochen/.test(e && e.message)) await killWorker();
      throw e;
    }
    const lines = (data.lines || [])
      .map((l) => ({
        text: (l.text || '').replace(/\s+$/g, ''),
        x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1,
        conf: l.confidence,
        words: (l.words || []).filter((w) => w.text && w.text.trim()).map((w) => ({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, conf: w.confidence })),
      }))
      .filter((l) => l.text.trim());
    return { text: cleanOcrText(data.text), lines };
  } finally {
    if (currentJob === job) currentJob = null;
    if (workerObj) {
      // Worker nach einer Pause beenden (gibt ~100 MB frei); jede neue Nutzung setzt den Zähler zurück
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { if (!currentJob) killWorker(); }, WORKER_IDLE_MS);
    }
  }
}

/**
 * @param {File|Blob} file
 * @param {(p:{status:string, progress:number, phase:'vorbereiten'|'laden'|'erkennen'}, phase:string)=>void} [onProgress]
 * @param {{signal?:AbortSignal}} [opts]
 * @returns {Promise<{ text:string, lines:{text:string, x0:number,y0:number,x1:number,y1:number}[], width:number, height:number, inverted:boolean, canvas:HTMLCanvasElement, color:HTMLCanvasElement }>}
 */
export async function recognizeImage(file, onProgress, opts = {}) {
  onProgress && onProgress({ status: 'Bild wird vorbereitet', progress: 0, phase: 'vorbereiten' }, 'vorbereiten');
  const prep = await prepareImage(file);
  const r = await recognizeCanvas(prep.canvas, onProgress, opts);
  return { ...r, width: prep.width, height: prep.height, inverted: prep.inverted, canvas: prep.canvas, color: prep.color };
}
