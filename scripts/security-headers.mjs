// Sicherheits-Header für deinehandschrift.com – EINE Quelle für den Cloudflare Worker (scripts/build-worker.mjs)
// und den lokalen Dev-Server (scripts/dev-server.mjs), damit die Tests mit denselben Regeln laufen wie die echte Seite.
// Reine Funktionen ohne Node-Module: Diese Datei wird in den Worker gebündelt.
//
// Warum so:
//  - Content-Security-Policy (CSP): Skripte dürfen nur von der eigenen Domain und als genau bekannte Inline-Skripte
//    (Hash) laufen (pdf.js und Tesseract liegen unter /lib/, scripts/libs.mjs; nur wenn sie beim Bauen fehlen, sind
//    genau diese Pakete bei jsDelivr erlaubt, nie der ganze Host) – ein eingeschleustes
//    <script> oder onclick=… wird vom Browser nicht ausgeführt. Das ist die wichtigste Schutzschicht gegen XSS.
//    style-src erlaubt 'unsafe-inline', weil die App an einigen Stellen style="…" in Vorlagen nutzt (Stile können
//    keinen Code ausführen).
//  - frame-ancestors 'none' + X-Frame-Options: die Seite darf nicht in fremden Rahmen eingebettet werden (Clickjacking).
//  - HSTS: der Browser nimmt künftig nur noch HTTPS.
//  - Permissions-Policy: Mikrofon, Standort, Bezahlen usw. sind für die Seite und eingebettete Inhalte gesperrt.
//  - COOP: kein Fenster einer fremden Seite behält einen Draht zu unserem Fenster (Spectre/Tabnabbing).

export const SUPABASE_ORIGIN = 'https://bzoqgzvnoxiygxulncjp.supabase.co';

// Ausweichquellen, falls /lib/ bzw. /models/ beim Bauen fehlen: nur genau diese Pakete und Versionen
// (Pfade mit „/“ am Ende gelten für alles darunter; js/pdfimport.js, js/ocr.js, js/local-ocr.js).
const JSD = 'https://cdn.jsdelivr.net/npm/';
const LIB_SCRIPTS = [`${JSD}pdfjs-dist@3.11.174/build/`, `${JSD}tesseract.js@5.1.1/dist/`, `${JSD}tesseract.js-core@5.1.0/`];
const LIB_DATA = [`${JSD}pdfjs-dist@3.11.174/build/`, `${JSD}@tesseract.js-data/deu@1.0.0/`];
// Hugging Face leitet Modell-Downloads auf wechselnde Hosts um
const MODEL_DATA = [`${JSD}onnxruntime-web@1.31.1/dist/`, 'https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co'];

/**
 * Content-Security-Policy als Text.
 * @param {{ scriptHashes?: string[], upgrade?: boolean, ownLibs?: boolean, ownModels?: boolean }} opt
 *   scriptHashes: ['sha256-…'] für Inline-Skripte;
 *   upgrade: `upgrade-insecure-requests` (nur auf der echten Seite, nicht auf http://localhost);
 *   ownLibs/ownModels: /lib/ bzw. /models/ liegen auf der eigenen Seite → keine Ausweichquellen erlauben
 */
export function buildCsp({ scriptHashes = [], upgrade = true, ownLibs = false, ownModels = false } = {}) {
  const hashes = scriptHashes.map((h) => `'${h}'`);
  const d = [
    ["default-src", "'self'"],
    // 'wasm-unsafe-eval': WebAssembly der Erkennung auf dem Gerät (ONNX Runtime) und Tesseract; blob: für deren Worker
    ['script-src', "'self'", "'wasm-unsafe-eval'", 'blob:', ...(ownLibs ? [] : LIB_SCRIPTS), ...hashes],
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:'],
    ['font-src', "'self'", 'data:'],
    ['connect-src', "'self'", SUPABASE_ORIGIN, ...(ownLibs ? [] : LIB_DATA), ...(ownModels ? [] : MODEL_DATA), 'data:', 'blob:'],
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
