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
  ortVersion: ORT,
  // Programmcode der Laufzeit wird wie die Modelle geladen, geprüft und erst dann gestartet
  ort: { name: 'ONNX Runtime (Code)', bytes: 77024, sha256: '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd', urls: ['/models/ort.wasm.bundle.min.mjs', `${JSD}ort.wasm.bundle.min.mjs`] },
  wasm: { name: 'ONNX Runtime', bytes: 14848852, sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', urls: ['/models/ort-wasm-simd-threaded.wasm', `${JSD}ort-wasm-simd-threaded.wasm`] },
  det: { name: 'PP-OCRv6 small det', bytes: 9880512, sha256: 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e', urls: ['/models/ppocrv6-small-det.onnx', HF('PP-OCRv6_small_det_onnx', '28fe5895c24fd108c19eb3e8479f4ab385fbfc62')] },
  rec: { name: 'PP-OCRv6 small rec', bytes: 21159378, sha256: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634', urls: ['/models/ppocrv6-small-rec.onnx', HF('PP-OCRv6_small_rec_onnx', 'b8f84f0b80c529de40b4fbb3544b84fa7233a513')] },
};
const FILES = [LOCAL_OCR.ort, LOCAL_OCR.wasm, LOCAL_OCR.det, LOCAL_OCR.rec];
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
    const keys = FILES.map((f) => `https://ocr-modelle.invalid/${f.sha256}`);
    return (await Promise.all(keys.map((k) => c.match(k)))).every(Boolean);
  } catch (_) {
    return false;
  }
}

/**
 * Läuft das Programm auf einer fremden Seite (Karte im Chat, js/chat-arbeitsblatt.js)? Dann müssen alle Adressen vollständig sein, und ein
 * Worker darf nicht direkt von unserer Adresse starten: ein kleiner lokaler Worker lädt ihn als Modul nach.
 */
const HOME = new URL(import.meta.url).origin;
const AWAY = typeof location !== 'undefined' && /^https?:/.test(HOME) && HOME !== location.origin;
export const absoluteUrls = (files, home = HOME) => Object.fromEntries(Object.entries(files).map(([k, f]) => [k, f && f.urls ? { ...f, urls: f.urls.map((u) => new URL(u, home).href) } : f]));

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
  const program = new URL('./local-ocr-worker.js', import.meta.url);
  if (AWAY) {
    // Aufträge, die vor dem Laden des Moduls ankommen, gingen sonst verloren: erst sammeln, dann weitergeben
    const code = `const q = []; const keep = (e) => { e.stopImmediatePropagation(); q.push(e.data); }; addEventListener('message', keep);
import(${JSON.stringify(program.href)}).then(() => { removeEventListener('message', keep); for (const data of q) dispatchEvent(new MessageEvent('message', { data })); }, (err) => setTimeout(() => { throw err; }));`;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    worker = new Worker(url); // klassisch: Ein Modul-Worker startet in einer abgeschotteten Karte (iframe mit sandbox) nicht
  } else worker = new Worker(program, { type: 'module' });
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

function config() {
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  return { ...(AWAY ? absoluteUrls(LOCAL_OCR) : LOCAL_OCR), threads };
}

/**
 * Text auf einem (entzerrten, aufbereiteten) Tafelbild erkennen.
 * @param {HTMLCanvasElement} canvas
 * @param {{ onProgress?:(p:{phase:'load'|'init'|'read', loaded?:number, total?:number, cached?:boolean, progress?:number})=>void, signal?:AbortSignal, maxSide?:number }} [o]
 * @returns {Promise<{ lines:{text:string, conf:number, x0:number,y0:number,x1:number,y1:number, region:number, words:{text:string, conf:number}[]}[], ms:{det:number, rec:number} }>}
 */
export async function readBoardLocal(canvas, { onProgress, signal, maxSide = 1600, items = false } = {}) {
  if (!localOcrSupported()) throw Object.assign(new Error('Dieser Browser unterstützt die Erkennung auf dem Gerät nicht (WebAssembly SIMD fehlt – bitte Browser/iOS aktualisieren).'), { code: 'unsupported' });
  const release = takeProgress(onProgress);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
  try {
    return await call({ type: 'read', cfg: config(), image: { buffer: im.data.buffer, width: im.width, height: im.height }, opts: { maxSide, items } }, [im.data.buffer], signal);
  } finally {
    release();
  }
}

/** Bekannte Ausschnitte lesen (Vierecke oben-links, oben-rechts, unten-rechts, unten-links in Bildpunkten) → [{ quad, text, conf, chars }] */
export async function readQuadsLocal(canvas, quads, { signal } = {}) {
  if (!quads.length) return [];
  const im = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  return call({ type: 'quads', cfg: config(), image: { buffer: im.data.buffer, width: im.width, height: im.height }, opts: { quads } }, [im.data.buffer], signal);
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
