// Texterkennung auf dem Gerät: PP-OCRv6 (PaddleOCR, Apache-2.0) mit ONNX Runtime Web (MIT) in einem Web Worker.
// Keine laufenden Kosten, kein Upload: Laufzeit (~15 MB, komprimiert ~3 MB) und Modelle (~70 MB) werden beim ersten
// Mal geladen, per SHA-256 geprüft und im Browser gespeichert. Danach funktioniert die Erkennung auch offline.
//
// Bezugsquellen (in dieser Reihenfolge): eigene Website (/models/…, siehe scripts/fetch-models.mjs) → öffentliche,
// kostenlose Quellen (jsDelivr für ONNX Runtime, Hugging Face für die offiziellen PaddlePaddle-Modelle,
// fest auf eine Version/Commit gepinnt). Es gibt keine API, keinen Schlüssel und nichts, was pro Foto abgerechnet wird.

const ORT = '1.31.1';
const JSD = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT}/dist/`;
const HF = (repo, commit) => `https://huggingface.co/PaddlePaddle/${repo}/resolve/${commit}/inference.onnx`;

export const LOCAL_OCR = {
  ortVersion: ORT,
  // Programmcode der Laufzeit wird wie die Modelle geladen, geprüft und erst dann gestartet
  ort: { name: 'ONNX Runtime (Code)', bytes: 77024, sha256: '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd', urls: ['/models/ort.wasm.bundle.min.mjs', `${JSD}ort.wasm.bundle.min.mjs`] },
  wasm: { name: 'ONNX Runtime', bytes: 14848852, sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', urls: ['/models/ort-wasm-simd-threaded.wasm', `${JSD}ort-wasm-simd-threaded.wasm`] },
  det: { name: 'PP-OCRv6 small det', bytes: 9880512, sha256: 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e', urls: ['/models/ppocrv6-small-det.onnx', HF('PP-OCRv6_small_det_onnx', '28fe5895c24fd108c19eb3e8479f4ab385fbfc62')] },
  rec: { name: 'PP-OCRv6 small rec', bytes: 21159378, sha256: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634', urls: ['/models/ppocrv6-small-rec.onnx', HF('PP-OCRv6_small_rec_onnx', 'b8f84f0b80c529de40b4fbb3544b84fa7233a513')] },
  // Zweiter, genauerer Erkenner (PP-OCRv6 medium, 19 Mio. Parameter) für die unsicheren Zeilen. Von der eigenen Seite
  // halb so groß: Gewichte als float16 gespeichert (scripts/onnx-fp16.mjs, deterministisch aus der Originaldatei; beim
  // Laden wieder float32, gleiche Ergebnisse) und in zwei Teile < 25 MiB zerlegt (Grenze für statische Dateien bei
  // Cloudflare). Ersatzquelle ist die unveränderte Originaldatei von Hugging Face (eigene Prüfsumme).
  rec2: {
    name: 'PP-OCRv6 medium rec',
    bytes: 38427294,
    sha256: 'f1e9fad5120debc391d31a5e5fb02a03afcbe9a4a1728ed4e7f915e91b76a761',
    parts: ['/models/ppocrv6-medium-rec-fp16.part1', '/models/ppocrv6-medium-rec-fp16.part2'],
    urls: [],
    alt: { name: 'PP-OCRv6 medium rec (Original)', bytes: 76554979, sha256: '9c09abf0957f7968c7586464b7397b84ad2387a0497a351af40e9acc71b673ba', urls: [HF('PP-OCRv6_medium_rec_onnx', '50c7eacafc52fa7bcf4194e8cd08e46f8558504b')] },
  },
};
const FILES = [LOCAL_OCR.ort, LOCAL_OCR.wasm, LOCAL_OCR.det, LOCAL_OCR.rec, LOCAL_OCR.rec2];
/** Einmaliger Download in MB (danach aus dem Browser-Speicher). */
export const LOCAL_OCR_MB = Math.round(FILES.reduce((a, f) => a + f.bytes, 0) / 1e6);

/** Kann dieser Browser die Erkennung ausführen? (WebAssembly mit SIMD, Worker als Modul) */
export function localOcrSupported() {
  try {
    if (typeof WebAssembly !== 'object' || typeof Worker !== 'function') return false;
    // kleinstes Modul mit SIMD-Anweisungen (i8x16.splat, i8x16.popcnt) – ohne SIMD schlägt validate fehl
    const simd = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
    return WebAssembly.validate(simd);
  } catch (_) {
    return false;
  }
}

/** Sind Laufzeit und Modelle schon gespeichert (also kein Download nötig)? */
export async function localOcrCached() {
  try {
    if (!self.caches) return false;
    const c = await caches.open('ocr-modelle-v1');
    const has = async (f) => !!(await c.match(`https://ocr-modelle.invalid/${f.sha256}`)) || (!!f.alt && has(f.alt));
    return (await Promise.all(FILES.map(has))).every(Boolean);
  } catch (_) {
    return false;
  }
}

let worker = null;
let seq = 0;
const pending = new Map();
let idleTimer = 0;
let progressCb = null;
let progressOwner = 0;
/** Fortschritt geht an den zuletzt gestarteten Auftrag (Vorladen und Erkennen können sich überschneiden). */
function takeProgress(cb) {
  const me = ++progressOwner;
  progressCb = cb || null;
  return () => {
    if (progressOwner === me) progressCb = null;
  };
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./local-ocr-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data || {};
    if (m.type === 'progress') return progressCb && progressCb(m);
    const p = pending.get(m.id);
    if (!p) return;
    if (m.ok) p.resolve(m.result);
    else p.reject(Object.assign(new Error(m.error || 'Die Erkennung ist fehlgeschlagen.'), { code: m.code || 'failed' }));
  };
  worker.onerror = (e) => {
    stopWorker(Object.assign(new Error('Die Texterkennung auf dem Gerät ist abgestürzt (zu wenig Speicher?).'), { code: 'crash' }));
    if (e && e.preventDefault) e.preventDefault();
  };
  return worker;
}

/**
 * Worker beenden (gibt den Speicher der Modelle frei; nächster Aufruf lädt sie aus dem Cache neu).
 * Noch offene Aufträge enden mit `err` (Standard: abgebrochen).
 */
export function stopWorker(err) {
  clearTimeout(idleTimer);
  if (worker) worker.terminate();
  worker = null;
  const e = err || Object.assign(new Error('abgebrochen'), { code: 'aborted' });
  const open = [...pending.values()];
  pending.clear();
  for (const p of open) p.reject(e);
}

function call(msg, transfer, signal) {
  if (signal && signal.aborted) return Promise.reject(Object.assign(new Error('abgebrochen'), { code: 'aborted' }));
  const w = getWorker();
  clearTimeout(idleTimer);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const done = (fn) => (v) => {
      // nach 3 min Ruhe Speicher freigeben (wichtig auf iPhone/iPad) – nur wenn nichts mehr läuft
      if (!pending.size) {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => !pending.size && stopWorker(), 180000);
      }
      fn(v);
    };
    pending.set(id, { resolve: (v) => (pending.delete(id), done(resolve)(v)), reject: (v) => (pending.delete(id), done(reject)(v)) });
    if (signal) {
      signal.addEventListener('abort', () => {
        if (!pending.has(id)) return;
        // laufende Rechnung lässt sich nur so wirklich stoppen; andere offene Aufträge enden mit
        stopWorker();
      }, { once: true });
    }
    w.postMessage({ id, ...msg }, transfer || []);
  });
}

/** lite: ohne den zweiten Erkenner (zweiter Versuch bei Speichermangel: braucht ~110 MB weniger). */
function config({ lite = false } = {}) {
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  const { rec2, ...base } = LOCAL_OCR;
  return { ...base, ...(lite ? {} : { rec2 }), threads };
}

/**
 * Text auf einem (entzerrten) Tafelbild erkennen.
 * @param {HTMLCanvasElement} canvas
 * @param {{ onProgress?:(p:{phase:'load'|'init'|'read', loaded?:number, total?:number, cached?:boolean, progress?:number})=>void,
 *   signal?:AbortSignal, maxSide?:number, dark?:boolean, lite?:boolean }} [o]  dark: helle Schrift auf dunkler Tafel;
 *   lite: nur der schnelle Erkenner (weniger Speicher)
 * @returns {Promise<{ lines:{text:string, conf:number, x0:number,y0:number,x1:number,y1:number, region:number, words:{text:string, conf:number, mean?:number}[]}[],
 *   ms:{det:number, rec:number, rec2?:number}, boxes:number, second:{lines:number, used:number}|null, rec2Error?:string }>}
 *   second: wie viele Zeilen der zweite Erkenner gelesen hat und bei wie vielen sich die Lesung dadurch geändert hat (null = nicht verfügbar)
 */
export async function readBoardLocal(canvas, { onProgress, signal, maxSide = 1600, dark = false, lite = false } = {}) {
  if (!localOcrSupported()) throw Object.assign(new Error('Dieser Browser unterstützt die Erkennung auf dem Gerät nicht (WebAssembly SIMD fehlt – bitte Browser/iOS aktualisieren).'), { code: 'unsupported' });
  const release = takeProgress(onProgress);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
  try {
    return await call({ type: 'read', cfg: config({ lite }), image: { buffer: im.data.buffer, width: im.width, height: im.height }, opts: { maxSide, dark } }, [im.data.buffer], signal);
  } finally {
    release();
  }
}

/**
 * Laufzeit und Modelle vorab laden und im Browser speichern, ohne sie zu starten (braucht kaum Arbeitsspeicher) –
 * z. B. während man die Ecken zurechtschiebt. Danach startet die Erkennung ohne Wartezeit für den Download.
 */
export async function preloadLocalOcr({ onProgress, signal } = {}) {
  if (!localOcrSupported()) return false;
  const release = takeProgress(onProgress);
  try {
    await call({ type: 'fetch', cfg: config() }, [], signal);
    return true;
  } finally {
    release();
  }
}
