// /api/chat – persönliche Verbindungsadresse, damit ChatGPT und Claude im Chat mit der EIGENEN Schrift schreiben.
//   GET    → { code, updated } | { code: null }
//   PUT    { font } → legt die Adresse an (oder erneuert die hinterlegte Schrift) → { code, updated }
//   DELETE → löscht Adresse und Schrift
// Nur mit gültiger Anmeldung (Supabase-Token). Die Adresse selbst (/mcp/<code>, 128 Bit Zufall) ist ein Geheimnis wie ein
// geteilter Link: Wer sie kennt, kann mit der Schrift schreiben, sieht aber weder Konto noch Texte.
//
// Gespeichert wird in Cloudflare KV (Bindung CHAT), nur wenn der Nutzer selbst auf „Verbinden“ tippt:
//   user:<Konto-ID> → { code, updated }      font:<code> → { g, c?, s, p }  (Format: js/schriftformat.js)
// Beides verfällt ein Jahr nach der letzten Aktualisierung. Die Supabase-Datenbank wird nicht verändert.
const DEFAULTS = { supabaseUrl: 'https://bzoqgzvnoxiygxulncjp.supabase.co', supabaseKey: 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp' }; // öffentlicher Schlüssel wie in js/cloud.js

const TTL = 365 * 24 * 3600;
export const MAX_BODY = 1024 * 1024;
export const CODE_RE = /^[A-Za-z0-9_-]{22}$/;

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const fail = (status, error, message) => json(status, { error, message });

const newCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function glyphs(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [ch, list] of Object.entries(raw)) {
    if ([...ch].length > 3 || ch === '__proto__' || !Array.isArray(list) || list.length > 3) return null;
    for (const v of list) {
      if (!Array.isArray(v) || v.length > 60) return null;
      for (const s of v) if (!Array.isArray(s) || s.length % 2 || s.length > 4000 || !s.every((n) => Number.isInteger(n) && Math.abs(n) < 20000)) return null;
    }
    if (list.length) out[ch] = list;
  }
  return Object.keys(out).length ? out : null;
}

/** Nur bekannte Felder in genau dem erwarteten Format durchlassen. → Schrift | null */
export function checkFont(f) {
  const g = glyphs(f?.g);
  if (!g) return null;
  const c = f.c === undefined ? null : glyphs(f.c);
  const color = /^#[0-9a-f]{6}$/i.test(f.p?.color) ? f.p.color : '#1f2f6b';
  const width = Math.min(0.9, Math.max(0.2, Number(f.p?.width) || 0.4));
  return { g, ...(c ? { c } : {}), s: f.s === 'cursive' && c ? 'cursive' : 'print', p: { color, width } };
}

async function userId(req, env, doFetch) {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return null;
  const r = await doFetch(`${(env.SUPABASE_URL || DEFAULTS.supabaseUrl).replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_KEY || DEFAULTS.supabaseKey, authorization: auth } });
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw new Error(`auth ${r.status}`);
  const id = (await r.json())?.id;
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export async function handleChat(req, env = {}, doFetch = fetch) {
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return fail(405, 'method', 'Nicht erlaubt.');
  if (!env.CHAT) return fail(503, 'not_configured', 'Die Verbindung mit ChatGPT ist gerade nicht verfügbar.');
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return fail(403, 'origin', 'Nicht erlaubt.');
  const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
  if (env.TAFEL_LIMIT?.limit) {
    const ok = await env.TAFEL_LIMIT.limit({ key: `chat:${ip}` }).catch(() => ({ success: true }));
    if (!ok.success) return fail(429, 'limit', 'Zu viele Anfragen. Warte kurz und probier es nochmal.');
  }
  try {
    const id = await userId(req, env, doFetch);
    if (!id) return fail(401, 'unauthorized', 'Bitte melde dich erneut an.');
    const have = await env.CHAT.get(`user:${id}`, 'json');
    if (req.method === 'GET') return json(200, have ? { code: have.code, updated: have.updated } : { code: null });
    if (req.method === 'DELETE') {
      if (have) await Promise.all([env.CHAT.delete(`font:${have.code}`), env.CHAT.delete(`user:${id}`)]);
      return json(200, { code: null });
    }
    if (Number(req.headers.get('content-length')) > MAX_BODY) return fail(413, 'too_large', 'Deine Schrift ist zu groß für die Verbindung.');
    const raw = await req.text();
    if (raw.length > MAX_BODY) return fail(413, 'too_large', 'Deine Schrift ist zu groß für die Verbindung.');
    let font = null;
    try {
      font = checkFont(JSON.parse(raw).font);
    } catch {
      /* kein JSON → unten */
    }
    if (!font) return fail(400, 'bad_font', 'Zeichne zuerst deine Schrift.');
    const entry = { code: have?.code || newCode(), updated: new Date().toISOString() };
    await env.CHAT.put(`font:${entry.code}`, JSON.stringify(font), { expirationTtl: TTL });
    await env.CHAT.put(`user:${id}`, JSON.stringify(entry), { expirationTtl: TTL });
    return json(200, entry);
  } catch (err) {
    console.error('chat: Fehler', err?.message || 'unbekannt'); // nie Inhalte oder Codes loggen
    return fail(503, 'unavailable', 'Das hat gerade nicht geklappt. Probier es gleich nochmal.');
  }
}

/** Nur die Zeichen mitschicken, die der Text braucht (plus Bausteine für Umlaute und Formeln). */
export function fontFor(text, font) {
  const need = new Set([...text, ...'0123456789+-=<>/|().,:;\'"*^~¨aouAOUsijx→']);
  const pick = (g) => Object.fromEntries(Object.entries(g).filter(([ch]) => ([...ch].length > 1 ? text.includes(ch) : need.has(ch))));
  return { g: pick(font.g), ...(font.c ? { c: pick(font.c) } : {}), s: font.s, p: font.p };
}
