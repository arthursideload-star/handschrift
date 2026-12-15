// Sicherheits-Header für deinehandschrift.com – EINE Quelle für den Cloudflare Worker (scripts/build-worker.mjs)
// und den lokalen Dev-Server (scripts/dev-server.mjs), damit die Tests mit denselben Regeln laufen wie die echte Seite.
// Reine Funktionen ohne Node-Module: Diese Datei wird in den Worker gebündelt.
//
// Warum so:
//  - Content-Security-Policy (CSP): Skripte dürfen nur von der eigenen Domain, von jsDelivr (pdf.js/Tesseract, dort
//    zusätzlich per Integritäts-Hash gesichert) und als genau bekannte Inline-Skripte (Hash) laufen – ein eingeschleustes
//    <script> oder onclick=… wird vom Browser nicht ausgeführt. Das ist die wichtigste Schutzschicht gegen XSS.
//    style-src erlaubt 'unsafe-inline', weil die App an einigen Stellen style="…" in Vorlagen nutzt (Stile können
//    keinen Code ausführen).
//  - frame-ancestors 'none' + X-Frame-Options: die Seite darf nicht in fremden Rahmen eingebettet werden (Clickjacking).
//  - HSTS: der Browser nimmt künftig nur noch HTTPS.
//  - Permissions-Policy: Mikrofon, Standort, Bezahlen usw. sind für die Seite und eingebettete Inhalte gesperrt.
//  - COOP: kein Fenster einer fremden Seite behält einen Draht zu unserem Fenster (Spectre/Tabnabbing).

export const SUPABASE_ORIGIN = 'https://bzoqgzvnoxiygxulncjp.supabase.co';

// jsDelivr nur mit genau den Paketen und Versionen, die die App lädt – nicht die ganze Domain: Über
// cdn.jsdelivr.net/gh/… bzw. /npm/<beliebiges Paket> liefert jsDelivr fremden Code aus, ein eingeschleustes
// <script src="https://cdn.jsdelivr.net/…"> wäre sonst an der CSP vorbei ausführbar. (Pfade mit „/“ am Ende gelten
// für alles darunter.) Neue Version in js/pdfimport.js, js/ocr.js oder js/local-ocr.js? Hier mit ändern –
// tests/security.test.mjs prüft, dass jede CDN-Adresse im Code hier erlaubt ist.
const JSD = 'https://cdn.jsdelivr.net/npm/';
export const CDN_SCRIPTS = [
  `${JSD}pdfjs-dist@3.11.174/build/`, // pdf.js (js/pdfimport.js, mit Integritäts-Hash)
  `${JSD}tesseract.js@5.1.1/dist/`, // Tesseract (js/ocr.js): Bibliothek mit Integritäts-Hash, Worker
  `${JSD}tesseract.js-core@5.1.0/`, // Tesseract-Kern (lädt der Worker per importScripts)
];
export const CDN_CONNECT = [
  ...CDN_SCRIPTS,
  `${JSD}@tesseract.js-data/deu@1.0.0/`, // deutsches Sprachpaket für Tesseract
  `${JSD}onnxruntime-web@1.31.1/dist/`, // Erkennung auf dem Gerät, Ausweichquelle (SHA-256 geprüft, js/local-ocr.js)
];

/**
 * Content-Security-Policy als Text.
 * @param {{ scriptHashes?: string[], upgrade?: boolean }} opt  scriptHashes: ['sha256-…'] für Inline-Skripte;
 *   upgrade: `upgrade-insecure-requests` (nur auf der echten Seite, nicht auf http://localhost)
 */
export function buildCsp({ scriptHashes = [], upgrade = true } = {}) {
  const hashes = scriptHashes.map((h) => `'${h}'`);
  const d = [
    ["default-src", "'self'"],
    // 'wasm-unsafe-eval': WebAssembly der Erkennung auf dem Gerät (ONNX Runtime) und Tesseract; blob: für deren Worker
    ['script-src', "'self'", "'wasm-unsafe-eval'", 'blob:', ...CDN_SCRIPTS, ...hashes],
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:'],
    ['font-src', "'self'", 'data:'],
    // Hugging Face leitet Modell-Downloads auf wechselnde Hosts um (nur Ausweichquelle, wenn /models/ fehlt)
    ['connect-src', "'self'", SUPABASE_ORIGIN, ...CDN_CONNECT, 'https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co', 'data:', 'blob:'],
    ['worker-src', "'self'", 'blob:'],
    ['media-src', "'self'", 'blob:', 'data:'],
    ['manifest-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  if (upgrade) d.push(['upgrade-insecure-requests']);
  return d.map((x) => x.join(' ')).join('; ');
}

/** Header, die jede Antwort bekommt (ohne CSP, die hängt von der Seite ab). */
export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()',
  'cross-origin-opener-policy': 'same-origin',
  'x-permitted-cross-domain-policies': 'none',
};

/**
 * Setzt die Sicherheits-Header auf eine Antwort, ohne bereits gesetzte (z. B. strengere Seiten-Werte) zu überschreiben.
 * @param {Response} res  muss veränderbare Header haben (kein Response.redirect)
 * @param {string} csp  Content-Security-Policy
 */
export function secure(res, csp) {
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, 'content-security-policy': csp })) if (!res.headers.has(k)) res.headers.set(k, v);
  return res;
}
