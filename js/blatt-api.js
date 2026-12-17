// Arbeitsblatt-Foto: Texterkennung auf dem Server verbessern (POST /api/blatt-ocr, scripts/blatt-handler.mjs).
// Die lokale Erkennung (Tesseract) liefert die Wörter samt Position; der Server lässt die KI jedes Wort gegen das
// Foto prüfen und gibt nur Korrekturen zurück. Die Positionen bleiben die der lokalen Erkennung. Jeder Fehler
// (offline, nicht angemeldet, Tageslimit, Server) → die lokale Erkennung bleibt unverändert.
import { blobToBase64 } from './board-api.js';

let statusPromise = null;

/** Ist die Server-Erkennung für Arbeitsblätter eingerichtet? → { configured, limit } */
export function blattStatus() {
  if (!statusPromise) {
    statusPromise = fetch('/api/blatt-ocr', { method: 'GET', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d) => ({ configured: !!d.configured, limit: d.limit ?? null }))
      .catch(() => ({ configured: false, limit: null }))
      .then((d) => {
        if (!d.configured) statusPromise = null;
        return d;
      });
  }
  return statusPromise;
}

/** Wörter der lokalen Erkennung als flache Liste: [{ i, t, b:[x0,y0,x1,y1] }] (Zeile für Zeile, Pixel des Canvas) */
export function flattenWords(lines) {
  const out = [];
  lines.forEach((l, li) => {
    const ws = l.words && l.words.length ? l.words : [{ text: l.text, x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1 }];
    for (const w of ws) {
      const t = String(w.text || '').trim();
      if (!t) continue;
      out.push({ i: out.length, li, t, b: [w.x0, w.y0, w.x1, w.y1], w });
    }
  });
  return out;
}

const overlap = (a, b) => {
  const ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return ix > 0 && iy > 0 ? (ix * iy) / Math.max(1, (a[2] - a[0]) * (a[3] - a[1])) : 0;
};

/**
 * Korrekturen der KI auf die Zeilen anwenden (gleiches Format wie recognizeCanvas: Zeilen mit Wörtern).
 * @param {object[]} lines  lokale Erkennung
 * @param {{fixes:{i,t}[], extra:{t,b}[]}} res  Antwort des Servers (Koordinaten wie gesendet)
 * @param {number} [k]  Faktor Server-Koordinaten → Koordinaten von lines (Standard 1)
 */
export function applyFixes(lines, res, k = 1) {
  const flat = flattenWords(lines);
  const fixes = new Map((res.fixes || []).map((f) => [f.i, f.t]));
  const keep = new Map(); // Zeilenindex → Wörter
  let changed = 0;
  for (const f of flat) {
    let t = f.t;
    if (fixes.has(f.i)) {
      const nt = fixes.get(f.i);
      if (nt !== t) changed++;
      t = nt;
    }
    if (!t) continue;
    const arr = keep.get(f.li) || [];
    arr.push({ ...f.w, text: t, conf: f.w.conf != null ? Math.max(f.w.conf, 80) : 90 });
    keep.set(f.li, arr);
  }
  const out = [];
  lines.forEach((l, li) => {
    const ws = keep.get(li);
    if (!ws) return;
    out.push({ ...l, text: ws.map((w) => w.text).join(' '), words: ws, conf: Math.max(l.conf || 0, 80) });
  });
  const boxes = flat.map((f) => f.b);
  for (const e of res.extra || []) {
    const b = e.b.map((v) => v * k);
    if (boxes.some((o) => overlap(b, o) > 0.3 || overlap(o, b) > 0.5)) continue; // steckt schon in der lokalen Erkennung
    const w = { text: e.t, x0: b[0], y0: b[1], x1: b[2], y1: b[3], conf: 85 };
    out.push({ text: e.t, x0: b[0], y0: b[1], x1: b[2], y1: b[3], conf: 85, words: [w] });
    changed++;
  }
  out.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  return { lines: out, changed };
}

function canvasBlob(canvas, maxSide = 2200, quality = 0.85) {
  const s = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  let c = canvas;
  if (s < 1) {
    c = document.createElement('canvas');
    c.width = Math.round(canvas.width * s);
    c.height = Math.round(canvas.height * s);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  }
  return new Promise((res) => c.toBlob((b) => res({ blob: b, w: c.width, h: c.height, s }), 'image/jpeg', quality));
}

export class BlattError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * Foto + lokale Erkennung → verbesserte Zeilen.
 * @param {HTMLCanvasElement} canvas  Foto (die Wörter müssen in dessen Pixeln liegen)
 * @param {object[]} lines  Ergebnis von recognizeCanvas().lines (Pixel von `canvas`)
 * @returns {Promise<{lines:object[], changed:number, quota:object, notes:string}>}
 */
export async function refineLines(canvas, lines, { token, signal } = {}) {
  if (!token) throw new BlattError('unauthorized', 'Bitte melde dich an, um die KI-Erkennung zu nutzen.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new BlattError('offline', 'Du bist offline.');
  const flat = flattenWords(lines);
  if (!flat.length) return { lines, changed: 0, quota: null, notes: '' };
  const img = await canvasBlob(canvas);
  const s = img.s;
  const payload = {
    image: { data: await blobToBase64(img.blob), media_type: 'image/jpeg', w: img.w, h: img.h },
    words: flat.map((f) => ({ i: f.i, t: f.t.slice(0, 80), b: f.b.map((v) => Math.round(v * s)) })),
  };
  let r;
  try {
    r = await fetch('/api/blatt-ocr', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(payload), signal });
  } catch (err) {
    throw new BlattError(err && err.name === 'AbortError' ? 'aborted' : 'network', 'Keine Verbindung zum Server.');
  }
  let data = null;
  try {
    data = await r.json();
  } catch {
    data = null;
  }
  if (!r.ok || !data || data.error) throw new BlattError((data && data.error) || 'server', (data && data.message) || `Die KI-Erkennung ist fehlgeschlagen (Fehler ${r.status}).`);
  const res = applyFixes(lines, data, 1 / s);
  return { ...res, quota: data.quota || null, notes: data.notes || '' };
}
