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

// Only our own page may use this route (a foreign web page must not be able to hand out files "from" this site).
// A plain <form> cannot set custom headers, so same-origin is proven by the browser itself:
// Sec-Fetch-Site: same-origin, or (older browsers) an Origin header equal to our own origin, or "x-handschrift: 1" (fetch()).
function fromOwnPage(req, url) {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = req.headers.get('origin');
  if (origin) return origin === url.origin;
  return req.headers.get('x-handschrift') === '1';
}

// Reads the request body but gives up as soon as more than `max` bytes arrive (Content-Length can lie).
function limitedBody(req, max, state) {
  let n = 0;
  return req.body.pipeThrough(
    new TransformStream({
      transform(chunk, ctl) {
        n += chunk.byteLength;
        if (n > max) {
          state.tooBig = true;
          ctl.error(new Error('too big'));
        } else ctl.enqueue(chunk);
      },
    }),
  );
}

export async function handleDownload(req) {
  const url = new URL(req.url);
  const base = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (req.method === 'GET' && url.searchParams.has('ping')) return new Response(null, { status: 204, headers: base });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: base });
  if (!fromOwnPage(req, url)) return new Response('Nicht erlaubt', { status: 403, headers: base });
  const limit = MAX_BYTES * 1.4 + 4096; // multipart overhead / base64 fallback
  const len = req.headers.get('content-length');
  if (len === null || !/^\d+$/.test(len)) return new Response('Content-Length fehlt', { status: 411, headers: base });
  if (Number(len) > limit || !req.body) return new Response('Datei zu groß', { status: Number(len) > limit ? 413 : 400, headers: base });
  let form;
  const state = { tooBig: false };
  try {
    const guarded = new Response(limitedBody(req, limit, state), { headers: { 'content-type': req.headers.get('content-type') || '' } });
    form = await guarded.formData();
  } catch (_) {
    return state.tooBig ? new Response('Datei zu groß', { status: 413, headers: base }) : new Response('Ungültige Anfrage', { status: 400, headers: base });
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
    const b64 = String(form.get('data') || '');
    if (b64.length > Math.ceil((MAX_BYTES * 4) / 3) + 8) return new Response('Datei zu groß', { status: 413, headers: base }); // vor atob prüfen
    try {
      const bin = atob(b64); // Rückfall für alte Browser (Base64)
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
