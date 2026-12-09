// Sicherheits-Header (Content-Security-Policy, Clickjacking-Schutz …) – einzige Quelle der Wahrheit.
// Genutzt vom Worker-Build (scripts/build-worker.mjs, Header werden je Datei vorab berechnet) und vom
// Dev-Server (scripts/dev-server.mjs, beim Ausliefern), damit lokal exakt dasselbe gilt wie live.
// Reines ES-Modul, nur Node-Bordmittel (node:crypto) – läuft nicht im Worker selbst.
//
// Nicht anfassen: /_download, /api/* und JSON-Antworten bekommen weder CSP noch X-Frame-Options
// (der Download läuft in einem versteckten iframe; diese Antworten sind kein Dokument) – dafür ruft man
// diese Funktion gar nicht erst auf.
import { createHash } from 'node:crypto';

// Supabase-Projekt (Anmeldung, Daten, Statistik) – muss zu SUPABASE_URL in js/cloud.js passen (tests/headers.test.mjs prüft das).
export const SUPABASE_ORIGIN = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
const CDN = 'https://cdn.jsdelivr.net';

// Inline-Skripte werden NICHT mit 'unsafe-inline' erlaubt, sondern einzeln per SHA-256-Hash (CSP „script-src 'sha256-…'“).
// Der Hash entsteht aus dem tatsächlichen HTML (exakt der Text zwischen <script> und </script>, nur Skripte ohne src),
// ändert sich also automatisch mit dem Skript. Der HTML-Parser macht aus CRLF/CR ein LF, bevor der Browser den Text
// hasht – deshalb hier genauso (sonst stimmt der Hash bei Dateien mit Windows-Zeilenenden nicht).
export function inlineScriptHashes(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  for (let m; (m = re.exec(html)); ) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    const text = m[2].replace(/\r\n?/g, '\n');
    if (!text) continue;
    const h = `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

// Seiten (App, Rechtsseiten, 404) und die JS-Dateien dazu (Worker erben die CSP ihrer eigenen Antwort).
// - script-src: eigene Dateien, supabase-js/pdf.js/Tesseract/ONNX Runtime von jsDelivr, blob: (pdf.js-Worker und der
//   geprüft nachgeladene Code der Erkennung auf dem Gerät werden als Blob gestartet), 'wasm-unsafe-eval' (nur WebAssembly
//   kompilieren – ONNX Runtime, Tesseract – kein eval von Text).
// - style-src 'unsafe-inline' bleibt bewusst: Die App setzt per JS style-Attribute (Größen/Positionen, Papierraster,
//   Tafel-Overlay). Das Risiko ist bei Styles klein (kein Skript-Ausführen); Nonces/Hashes gehen für style-Attribute nicht
//   sinnvoll. Skripte dagegen sind streng.
// - connect-src: Supabase, jsDelivr (pdf.js-Worker-Code, Tesseract-Modelle, ONNX Runtime), Hugging Face und dessen
//   CDN-Weiterleitungen (*.hf.co) für die Modelle der Erkennung.
function pagePolicy(hashes) {
  return [
    "default-src 'none'",
    `script-src 'self' ${CDN} blob: 'wasm-unsafe-eval'${hashes.length ? ' ' + hashes.join(' ') : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${SUPABASE_ORIGIN} ${CDN} https://huggingface.co https://*.hf.co`,
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "manifest-src 'self'",
    "media-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

// Zentrale (/dashboard/*): nur eigenes Skript (per Hash), Supabase und die eigene /sw.js (Versionsanzeige).
function dashboardPolicy(hashes) {
  return [
    "default-src 'none'",
    `script-src 'self'${hashes.length ? ' ' + hashes.join(' ') : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    `connect-src 'self' ${SUPABASE_ORIGIN}`,
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

/**
 * Header für eine ausgelieferte Datei.
 * @param {string} path        Pfad wie ausgeliefert, z. B. '/index.html', '/js/main.js', '/dashboard/index.html'
 * @param {string} contentType Content-Type der Datei
 * @param {string} [htmlText]  Inhalt, wenn HTML (daraus entstehen die Skript-Hashes)
 */
export function securityHeaders(path, contentType, htmlText = '') {
  const dashboard = path.startsWith('/dashboard/');
  const headers = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': dashboard ? 'no-referrer' : 'strict-origin-when-cross-origin',
  };
  if (dashboard) headers['x-robots-tag'] = 'noindex, nofollow';
  const isHtml = /^text\/html\b/i.test(contentType);
  const isJs = /^(text|application)\/javascript\b/i.test(contentType);
  if (isHtml || isJs) {
    const hashes = isHtml ? inlineScriptHashes(htmlText) : [];
    headers['content-security-policy'] = dashboard ? dashboardPolicy(hashes) : pagePolicy(hashes);
  }
  if (isHtml) headers['x-frame-options'] = 'DENY'; // Clickjacking; frame-ancestors 'none' macht dasselbe, X-Frame-Options für ältere Browser
  return headers;
}
