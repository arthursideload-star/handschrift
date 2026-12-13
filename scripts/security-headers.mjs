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
    ['script-src', "'self'", "'wasm-unsafe-eval'", 'blob:', 'https://cdn.jsdelivr.net', ...hashes],
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:'],
    ['font-src', "'self'", 'data:'],
    // Hugging Face leitet Modell-Downloads auf wechselnde Hosts um (nur Ausweichquelle, wenn /models/ fehlt)
    ['connect-src', "'self'", SUPABASE_ORIGIN, 'https://cdn.jsdelivr.net', 'https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co', 'data:', 'blob:'],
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
