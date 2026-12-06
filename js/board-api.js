// Foto → Handschrift: Aufruf der KI-Erkennung auf dem eigenen Server (POST /api/tafel, scripts/tafel-handler.mjs).
// Der Browser schickt nur das vorbereitete Bild und das Anmelde-Token – der API-Schlüssel liegt auf dem Server.

let statusPromise = null;

/** Ist die KI-Erkennung eingerichtet? → { configured, limit } (Fehler/offline → configured: false) */
export function tafelStatus() {
  if (!statusPromise) {
    statusPromise = fetch('/api/tafel', { method: 'GET', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d) => ({ configured: !!d.configured, limit: d.limit ?? null }))
      .catch(() => ({ configured: false, limit: null }))
      .then((d) => {
        if (!d.configured) statusPromise = null; // später noch einmal fragen (z. B. wieder online)
        return d;
      });
  }
  return statusPromise;
}

/** Blob → Base64 (ohne „data:…,“) */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).replace(/^data:[^,]*,/, ''));
    fr.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.'));
    fr.readAsDataURL(blob);
  });
}

/** Fehler mit Code (für die Oberfläche: Wiederholen, Erkennung auf dem Gerät …) */
export class TafelError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Bilder erkennen lassen.
 * @param {{blob:Blob, w:number, h:number, role:string, x?, y?, tw?, th?}[]} images  aus processBoard (board-image.js)
 * @param {{ token:string|null, board?:string, signal?:AbortSignal }} opt
 * @returns {Promise<{ lines, blocks, notes, content_type, model, fallback, usage, quota }>}
 */
export async function recognizeBoard(images, { token, board, signal } = {}) {
  if (!navigator.onLine) throw new TafelError('offline', 'Du bist offline. Die Erkennung auf dem Gerät funktioniert auch ohne Internet.');
  const payload = {
    board,
    images: await Promise.all(
      images.map(async (im) => ({ data: await blobToBase64(im.blob), media_type: im.blob.type || 'image/jpeg', w: im.w, h: im.h, x: im.x, y: im.y, tw: im.tw, th: im.th })),
    ),
  };
  let r;
  try {
    r = await fetch('/api/tafel', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw new TafelError('aborted', 'Abgebrochen.');
    throw new TafelError('network', 'Keine Verbindung zum Server. Prüf deine Internetverbindung und versuch es noch einmal.');
  }
  let data = null;
  try {
    data = await r.json();
  } catch {
    data = null;
  }
  if (!r.ok || !data || data.error) {
    const code = (data && data.error) || (r.status === 404 ? 'not_configured' : 'server');
    const msg = (data && data.message) || (r.status === 404 ? 'Die KI-Erkennung ist auf diesem Server nicht eingerichtet.' : `Die Erkennung ist fehlgeschlagen (Fehler ${r.status}).`);
    throw new TafelError(code, msg, r.status);
  }
  return data;
}
