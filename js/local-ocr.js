// Texterkennung auf dem Gerät: PP-OCRv6 (PaddleOCR, Apache-2.0) mit ONNX Runtime Web (MIT) in einem Web Worker.
// Keine laufenden Kosten, kein Upload: Laufzeit (~15 MB, komprimiert ~3 MB) und Modelle (~31 MB) werden beim ersten
// Mal geladen, per SHA-256 geprüft und im Browser gespeichert. Danach funktioniert die Erkennung auch offline.
//
// Bezugsquellen (in dieser Reihenfolge): eigene Website (/models/…, siehe scripts/fetch-models.mjs) → öffentliche,
// kostenlose Quellen (jsDelivr für ONNX Runtime, Hugging Face für die offiziellen PaddlePaddle-Modelle,
// fest auf eine Version/Commit gepinnt). Es gibt keine API, keinen Schlüssel und nichts, was pro Foto abgerechnet wird.

const ORT = '1.31.1';
const JSD = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT}/dist/`;
const HF = (repo, commit) => `https://huggingface.co/PaddlePaddle/${repo}/resolve/${commit}/inference.onnx`;

export const LOCAL_OCR = {
  ortUrls: ['/models/ort.wasm.bundle.min.mjs', `${JSD}ort.wasm.bundle.min.mjs`],
  wasmDir: JSD,
  wasm: { name: 'ONNX Runtime', bytes: 14848852, sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', urls: ['/models/ort-wasm-simd-threaded.wasm', `${JSD}ort-wasm-simd-threaded.wasm`] },
  det: { name: 'PP-OCRv6 small det', bytes: 9880512, sha256: 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e', urls: ['/models/ppocrv6-small-det.onnx', HF('PP-OCRv6_small_det_onnx', '28fe5895c24fd108c19eb3e8479f4ab385fbfc62')] },
  rec: { name: 'PP-OCRv6 small rec', bytes: 21159378, sha256: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634', urls: ['/models/ppocrv6-small-rec.onnx', HF('PP-OCRv6_small_rec_onnx', 'b8f84f0b80c529de40b4fbb3544b84fa7233a513')] },
};
export const LOCAL_OCR_MB = Math.round((LOCAL_OCR.wasm.bytes + LOCAL_OCR.det.bytes + LOCAL_OCR.rec.bytes) / 1e6);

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
    const keys = [LOCAL_OCR.wasm, LOCAL_OCR.det, LOCAL_OCR.rec].map((f) => `https://ocr-modelle.invalid/${f.sha256}`);
    return (await Promise.all(keys.map((k) => c.match(k)))).every(Boolean);
  } catch (_) {
    return false;
  }
}

let worker = null;
let seq = 0;
const pending = new Map();
let idleTimer = 0;
let progressCb = null;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./local-ocr-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data || {};
    if (m.type === 'progress') return progressCb && progressCb(m);
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.ok) p.resolve(m.result);
    else p.reject(Object.assign(new Error(m.error || 'Die Erkennung ist fehlgeschlagen.'), { code: m.code || 'failed' }));
  };
  worker.onerror = (e) => {
    const err = Object.assign(new Error('Die Texterkennung auf dem Gerät ist abgestürzt (zu wenig Speicher?).'), { code: 'crash' });
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    stopWorker();
    if (e && e.preventDefault) e.preventDefault();
  };
  return worker;
}

/** Worker beenden (gibt den Speicher der Modelle frei; nächster Aufruf lädt sie aus dem Cache neu). */
export function stopWorker() {
  clearTimeout(idleTimer);
  if (worker) worker.terminate();
  worker = null;
}

function call(msg, transfer, signal) {
  const w = getWorker();
  clearTimeout(idleTimer);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const done = (fn) => (v) => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(stopWorker, 180000); // nach 3 min Ruhe Speicher freigeben (wichtig auf iPhone/iPad)
      fn(v);
    };
    pending.set(id, { resolve: done(resolve), reject: done(reject) });
    if (signal) {
      if (signal.aborted) return reject(Object.assign(new Error('abgebrochen'), { code: 'aborted' }));
      signal.addEventListener('abort', () => {
        if (!pending.has(id)) return;
        pending.delete(id);
        stopWorker(); // laufende Rechnung lässt sich nur so wirklich stoppen
        reject(Object.assign(new Error('abgebrochen'), { code: 'aborted' }));
      }, { once: true });
    }
    w.postMessage({ id, ...msg }, transfer || []);
  });
}

function config() {
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  return { ...LOCAL_OCR, threads };
}

/**
 * Text auf einem (entzerrten, aufbereiteten) Tafelbild erkennen.
 * @param {HTMLCanvasElement} canvas
 * @param {{ onProgress?:(p:{phase:'load'|'init'|'read', loaded?:number, total?:number, cached?:boolean, progress?:number})=>void, signal?:AbortSignal, maxSide?:number }} [o]
 * @returns {Promise<{ lines:{text:string, conf:number, x0:number,y0:number,x1:number,y1:number, region:number, words:{text:string, conf:number}[]}[], ms:{det:number, rec:number} }>}
 */
export async function readBoardLocal(canvas, { onProgress, signal, maxSide = 1600 } = {}) {
  if (!localOcrSupported()) throw Object.assign(new Error('Dieser Browser unterstützt die Erkennung auf dem Gerät nicht (WebAssembly SIMD fehlt – bitte Browser/iOS aktualisieren).'), { code: 'unsupported' });
  progressCb = onProgress || null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
  try {
    const r = await call({ type: 'read', cfg: config(), image: { buffer: im.data.buffer, width: im.width, height: im.height }, opts: { maxSide } }, [im.data.buffer], signal);
    return r;
  } finally {
    progressCb = null;
  }
}

/** Laufzeit und Modelle vorab laden (z. B. sobald der Dialog offen ist), ohne etwas zu erkennen. */
export function preloadLocalOcr({ onProgress, signal } = {}) {
  if (!localOcrSupported()) return Promise.resolve(false);
  progressCb = onProgress || null;
  return call({ type: 'load', cfg: config() }, [], signal).then(() => true).finally(() => (progressCb = null));
}
