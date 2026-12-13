// POST /_download: gibt eine vom Browser erzeugte Datei als echten HTTP-Download zurück
// (Content-Disposition: attachment + richtiger Dateiname). Nötig, weil manche Browser/In-App-Browser
// bei Blob-Downloads den Dateinamen oder die Endung verlieren (z. B. ".goodnotes" → andere Datei).
// Es wird nichts gespeichert: die Bytes kommen rein und gehen sofort wieder raus.
const TYPES = {
  '.goodnotes': 'application/octet-stream',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.json': 'application/json',
};
const MAX_BYTES = 24 * 1024 * 1024;

/**
 * Kommt der POST von unserer eigenen Seite? Ohne diese Prüfung könnte jede fremde Webseite den Browser eines Besuchers
 * dazu bringen, beliebige Dateien über deinehandschrift.com „herunterzuladen“ (Phishing/Schadsoftware unter
 * vertrauenswürdigem Domain-Namen). Browser schicken bei POST immer „Origin“ bzw. „Sec-Fetch-Site“; fehlen beide
 * (kein Browser), schadet es nicht – dann könnte der Absender die Datei auch selbst ausliefern.
 */
export function sameSite(req) {
  const fetchSite = req.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false; // „Origin: null“ (z. B. Rahmen mit sandbox) ist nicht unsere Seite
  }
}

export async function handleDownload(req) {
  const url = new URL(req.url);
  // Die Antwort ist nur eine Datei zum Speichern; sie wird in einem versteckten, gleich-originigen Rahmen geladen
  // (js/util.js) – deshalb SAMEORIGIN statt DENY.
  const base = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': "default-src 'none'; frame-ancestors 'self'" };
  if (req.method === 'GET' && url.searchParams.has('ping')) return new Response(null, { status: 204, headers: base });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: base });
  if (!sameSite(req)) return new Response('Nicht erlaubt', { status: 403, headers: base });
  if (Number(req.headers.get('content-length') || 0) > MAX_BYTES * 1.4 + 4096) return new Response('Datei zu groß', { status: 413, headers: base });
  let form;
  try {
    form = await req.formData();
  } catch (_) {
    return new Response('Ungültige Anfrage', { status: 400, headers: base });
  }
  let name = String(form.get('name') || 'datei').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120);
  const ext = (name.match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
  if (!TYPES[ext]) return new Response('Dateityp nicht erlaubt', { status: 400, headers: base });
  let bytes;
  const file = form.get('file');
  if (file && typeof file === 'object' && typeof file.arrayBuffer === 'function') {
    if (file.size > MAX_BYTES) return new Response('Datei zu groß', { status: 413, headers: base });
    bytes = new Uint8Array(await file.arrayBuffer());
  } else {
    try {
      const bin = atob(String(form.get('data') || '')); // Rückfall für alte Browser (Base64)
      if (bin.length > MAX_BYTES) return new Response('Datei zu groß', { status: 413, headers: base });
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch (_) {
      return new Response('Ungültige Daten', { status: 400, headers: base });
    }
  }
  const ascii = name.replace(/[^\x20-\x7e]/g, '_');
  return new Response(bytes, {
    headers: {
      ...base,
      'content-type': TYPES[ext],
      'content-length': String(bytes.length),
      'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
}
