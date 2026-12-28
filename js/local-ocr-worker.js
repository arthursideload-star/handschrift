// Web Worker für die Texterkennung auf dem Gerät (PP-OCRv6 über ONNX Runtime Web).
// Läuft getrennt von der Oberfläche, damit sie flüssig bleibt. Lädt Laufzeit und Modelle einmalig
// (Prüfsumme wird kontrolliert) und legt sie im Browser-Speicher ab – danach geht alles offline.
import { createEngine } from './paddle-ocr.js';
import { PPOCR_V6_DICT } from './ocr-dict.js';

const CACHE = 'ocr-modelle-v1'; // NICHT „handschrift-…“: diese Caches räumt der Service Worker bei Updates weg
let enginePromise = null;
let cfgKey = '';

const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function openCache() {
  try {
    return self.caches ? await self.caches.open(CACHE) : null;
  } catch (_) {
    return null; // z. B. privates Surfen: dann eben ohne Zwischenspeicher
  }
}

/** Datei laden: erst aus dem Cache, sonst nacheinander von den Adressen (mit Fortschritt), Prüfsumme kontrollieren. */
async function getFile(spec, onBytes) {
  const cache = await openCache();
  const key = `https://ocr-modelle.invalid/${spec.sha256}`; // eindeutiger Schlüssel je Dateiinhalt
  if (cache) {
    const hit = await cache.match(key);
    if (hit) {
      const buf = await hit.arrayBuffer();
      if (buf.byteLength === spec.bytes) {
        onBytes(spec.bytes, true);
        return buf;
      }
      await cache.delete(key);
    }
  }
  let lastErr = null;
  for (const url of spec.urls) {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = spec.bytes;
      let buf;
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        const out = new Uint8Array(total);
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (got + value.length > total) throw new Error('Datei größer als erwartet');
          out.set(value, got);
          got += value.length;
          onBytes(got, false);
        }
        if (got !== total) throw new Error('Datei unvollständig');
        buf = out.buffer;
      } else {
        buf = await res.arrayBuffer();
        onBytes(buf.byteLength, false);
      }
      if (buf.byteLength !== total) throw new Error('Dateigröße stimmt nicht');
      if (self.crypto && self.crypto.subtle) {
        const sum = hex(await self.crypto.subtle.digest('SHA-256', buf));
        if (sum !== spec.sha256) throw new Error('Prüfsumme stimmt nicht');
      }
      if (cache) {
        try {
          await cache.put(key, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } }));
        } catch (_) {
          /* Speicher voll: nächstes Mal neu laden */
        }
      }
      return buf;
    } catch (err) {
      lastErr = err;
    }
  }
  throw Object.assign(new Error(`Die Texterkennung konnte nicht geladen werden (${lastErr ? lastErr.message : 'keine Adresse'}). Prüf deine Internetverbindung.`), { code: 'load' });
}

/** Code der Laufzeit (geprüft wie die Modelle) als Modul starten. */
async function importOrt(code) {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try {
    const ort = await import(url);
    if (!ort || !ort.InferenceSession) throw new Error('Laufzeit unvollständig');
    return ort;
  } catch (err) {
    throw Object.assign(new Error(`Die Texterkennung konnte nicht gestartet werden (${err.message}).`), { code: 'load' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Jede Datei nur einmal gleichzeitig laden (Vorladen und Erkennen können sich überschneiden); Fortschritt über alle
const inflight = new Map(); // sha256 → Promise<ArrayBuffer>
const got = new Map(); // sha256 → bisher geladene Bytes
let fromNet = false;
function fileOnce(spec, files) {
  let p = inflight.get(spec.sha256);
  if (!p) {
    p = getFile(spec, (bytes, cached) => {
      got.set(spec.sha256, bytes);
      if (!cached) fromNet = true;
      const total = files.reduce((a, f) => a + f.bytes, 0);
      const loaded = files.reduce((a, f) => a + (got.get(f.sha256) || 0), 0);
      post({ type: 'progress', phase: 'load', loaded, total, cached: !fromNet });
    });
    inflight.set(spec.sha256, p);
    // danach nicht festhalten (Speicher): ein späterer Aufruf liest wieder aus dem Cache
    p.then(() => inflight.delete(spec.sha256), () => inflight.delete(spec.sha256));
  }
  return p;
}

/** Nur laden und speichern (kein Start, kaum Arbeitsspeicher): Vorladen, während man noch die Ecken zurechtschiebt. */
async function fetchAll(cfg) {
  const files = [cfg.ort, cfg.wasm, cfg.det, cfg.rec];
  await Promise.all(files.map((f) => fileOnce(f, files)));
}

async function loadEngine(cfg) {
  const files = [cfg.ort, cfg.wasm, cfg.det, cfg.rec];
  const [code, wasm, det, rec] = await Promise.all(files.map((f) => fileOnce(f, files)));
  const ort = await importOrt(code);
  // wasmBinary statt wasmPaths: das Bundle bringt seinen Lader mit, so wird nichts weiter nachgeladen
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = cfg.threads || 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 };
  post({ type: 'progress', phase: 'init' });
  const detS = await ort.InferenceSession.create(new Uint8Array(det), opts);
  const recS = await ort.InferenceSession.create(new Uint8Array(rec), opts);
  return createEngine({ ort, det: detS, rec: recS, dict: [...PPOCR_V6_DICT], detOpts: cfg.detOpts || {} });
}

self.onmessage = async (e) => {
  const { id, type, cfg, image, opts } = e.data || {};
  try {
    if (type === 'fetch') {
      await fetchAll(cfg);
      return post({ id, ok: true });
    }
    const key = JSON.stringify(cfg);
    if (!enginePromise || key !== cfgKey) {
      cfgKey = key;
      enginePromise = loadEngine(cfg);
      enginePromise.catch(() => (enginePromise = null));
    }
    const engine = await enginePromise;
    if (type === 'load') return post({ id, ok: true });
    if (type === 'read') {
      const img = { data: new Uint8ClampedArray(image.buffer), width: image.width, height: image.height };
      const r = await engine.read(img, {
        maxSide: opts.maxSide,
        onProgress: (p) => post({ type: 'progress', phase: 'read', progress: p }),
      });
      return post({ id, ok: true, result: { lines: r.lines, ms: r.ms, boxes: r.boxes.length, ...(opts.items ? { items: r.items.map((q) => ({ quad: q.quad, text: q.text, conf: q.conf, chars: q.chars })) } : {}) } });
    }
    if (type === 'quads') {
      const img = { data: new Uint8ClampedArray(image.buffer), width: image.width, height: image.height };
      const r = await engine.recognize(img, opts.quads, {});
      return post({ id, ok: true, result: r.map((q) => ({ quad: q.quad, text: q.text, conf: q.conf, chars: q.chars })) });
    }
    throw new Error('Unbekannter Auftrag');
  } catch (err) {
    post({ id, ok: false, error: err && err.message ? err.message : String(err), code: (err && err.code) || 'failed' });
  }
};
