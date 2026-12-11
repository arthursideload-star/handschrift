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

/** Eine Adresse vollständig in `out` ab `offset` laden (mit Fortschritt); liefert die Anzahl Bytes. */
async function fetchInto(url, out, offset, limit, onGot) {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (got + value.length > limit) throw new Error('Datei größer als erwartet');
      out.set(value, offset + got);
      got += value.length;
      onGot(got);
    }
    return got;
  }
  const b = new Uint8Array(await res.arrayBuffer());
  if (b.length > limit) throw new Error('Datei größer als erwartet');
  out.set(b, offset);
  onGot(b.length);
  return b.length;
}

/**
 * Datei laden: erst aus dem Cache, sonst nacheinander aus den Quellen (mit Fortschritt), Größe und Prüfsumme
 * kontrollieren. Quellen: `parts` (Datei in Teilen von der eigenen Seite, werden aneinandergehängt), dann `urls`, dann
 * `alt` (gleichwertige Ersatzdatei mit eigener Größe/Prüfsumme, z. B. das unveränderte Original).
 */
async function getFile(spec, onBytes) {
  const cache = await openCache();
  const key = (s) => `https://ocr-modelle.invalid/${s.sha256}`; // eindeutiger Schlüssel je Dateiinhalt
  const variants = [spec, ...(spec.alt ? [spec.alt] : [])];
  if (cache) {
    for (const s of variants) {
      const hit = await cache.match(key(s));
      if (!hit) continue;
      const buf = await hit.arrayBuffer();
      if (buf.byteLength === s.bytes) {
        onBytes(spec.bytes, true);
        return buf;
      }
      await cache.delete(key(s));
    }
  }
  const sources = [];
  for (const s of variants) {
    if (s.parts && s.parts.length) sources.push({ s, parts: s.parts });
    for (const u of s.urls || []) sources.push({ s, parts: [u] });
  }
  let lastErr = null;
  for (const { s, parts } of sources) {
    try {
      const total = s.bytes;
      const out = new Uint8Array(total);
      // Fortschritt immer in Bytes der Hauptdatei (die Ersatzdatei kann größer sein)
      const report = (n) => onBytes(Math.min(spec.bytes, Math.round((n * spec.bytes) / total)), false);
      let got = 0;
      for (const url of parts) got += await fetchInto(url, out, got, total - got, (n) => report(got + n));
      if (got !== total) throw new Error('Datei unvollständig');
      const buf = out.buffer;
      if (self.crypto && self.crypto.subtle) {
        const sum = hex(await self.crypto.subtle.digest('SHA-256', buf));
        if (sum !== s.sha256) throw new Error('Prüfsumme stimmt nicht');
      }
      if (cache) {
        try {
          await cache.put(key(s), new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } }));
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

const filesOf = (cfg) => [cfg.ort, cfg.wasm, cfg.det, cfg.rec, ...(cfg.rec2 ? [cfg.rec2] : [])];

/** Nur laden und speichern (kein Start, kaum Arbeitsspeicher): Vorladen, während man noch die Ecken zurechtschiebt. */
async function fetchAll(cfg) {
  const files = filesOf(cfg);
  await Promise.all(files.map((f) => fileOnce(f, files)));
}

async function loadEngine(cfg) {
  const files = filesOf(cfg);
  // Der zweite Erkenner ist eine Verbesserung, keine Voraussetzung: lässt er sich nicht laden oder starten, liest der
  // erste allein (wie bisher) und das Ergebnis sagt es (rec2Error).
  let rec2Error = '';
  const second = cfg.rec2 ? fileOnce(cfg.rec2, files).catch((err) => ((rec2Error = err.message || 'Laden fehlgeschlagen'), null)) : Promise.resolve(null);
  const [[code, wasm, det, rec], rec2] = await Promise.all([Promise.all(files.slice(0, 4).map((f) => fileOnce(f, files))), second]);
  const ort = await importOrt(code);
  // wasmBinary statt wasmPaths: das Bundle bringt seinen Lader mit, so wird nichts weiter nachgeladen
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = cfg.threads || 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  // „all“ ist nötig: es faltet die float16→float32-Umwandlung der Gewichte des zweiten Erkenners beim Laden
  const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 };
  post({ type: 'progress', phase: 'init' });
  const detS = await ort.InferenceSession.create(new Uint8Array(det), opts);
  const recS = await ort.InferenceSession.create(new Uint8Array(rec), opts);
  // Den zweiten Erkenner erst starten, wenn ihn die Erkennung braucht (nach Zeilensuche und erstem Lesen), und nach
  // jedem Foto wieder freigeben: Speicher-Spitze (Node, gleiche Dateien) ca. 0,7 statt 0,9 GB, auch beim zweiten Foto;
  // der Start dauert nur Sekundenbruchteile. Die Datei bleibt dafür geladen (38 MB).
  const st = { rec2Error, session: null };
  const bytes2 = rec2 ? new Uint8Array(rec2) : null;
  const open2 = bytes2
    ? async () => {
        if (!st.session) {
          try {
            st.session = await ort.InferenceSession.create(bytes2, opts);
          } catch (err) {
            st.rec2Error = (err && err.message) || 'Start fehlgeschlagen';
          }
        }
        return st.session;
      }
    : null;
  st.close2 = async () => {
    const s2 = st.session;
    st.session = null;
    if (s2) await s2.release().catch(() => {});
  };
  if (cfg.rec2 && !bytes2) st.rec2Error = st.rec2Error || 'nicht verfügbar';
  const engine = createEngine({ ort, det: detS, rec: recS, rec2: open2, dict: [...PPOCR_V6_DICT], detOpts: cfg.detOpts || {} });
  return { engine, st };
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
    const { engine, st } = await enginePromise;
    if (type === 'load') return post({ id, ok: true });
    if (type === 'read') {
      const img = { data: new Uint8ClampedArray(image.buffer), width: image.width, height: image.height };
      let r;
      try {
        r = await engine.read(img, {
          maxSide: opts.maxSide,
          dark: !!opts.dark,
          onProgress: (p) => post({ type: 'progress', phase: 'read', progress: p }),
        });
      } finally {
        await st.close2(); // Speicher des zweiten Erkenners für das nächste Foto freigeben
      }
      const rec2Error = st.rec2Error;
      // ohne den zweiten Erkenner gelesen: beim nächsten Erkennen neu aufbauen und ihn erneut versuchen (die Dateien
      // kommen dann aus dem Browser-Speicher)
      if (rec2Error) enginePromise = null;
      return post({ id, ok: true, result: { lines: r.lines, ms: r.ms, boxes: r.boxes.length, second: r.second, ...(rec2Error ? { rec2Error } : {}) } });
    }
    throw new Error('Unbekannter Auftrag');
  } catch (err) {
    post({ id, ok: false, error: err && err.message ? err.message : String(err), code: (err && err.code) || 'failed' });
  }
};
