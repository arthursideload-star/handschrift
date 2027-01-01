// /api/chat – persönliche Verbindungsadresse, damit ChatGPT und Claude im Chat mit der EIGENEN Schrift schreiben.
//   GET    → { code, updated } | { code: null }
//   PUT    { font } → legt die Adresse an (oder erneuert die hinterlegte Schrift) → { code, updated }
//   DELETE → löscht Adresse und Schrift
// Nur mit gültiger Anmeldung (Supabase-Token). Die Adresse selbst (/mcp/<code>, 128 Bit Zufall) ist ein Geheimnis wie ein
// geteilter Link: Wer sie kennt, kann mit der Schrift schreiben, sieht aber weder Konto noch Texte.
//
// Gespeichert wird in Cloudflare KV (Bindung CHAT), nur wenn der Nutzer selbst auf „Verbinden“ tippt:
//   user:<Konto-ID> → { code, updated }      font:<code> → { g, c?, d?, dc?, s, p, e? }  (Format: js/schriftformat.js; e = Einstellungen)
// Beides verfällt ein Jahr nach der letzten Aktualisierung. Die Supabase-Datenbank wird nicht verändert.
import { chatKonto } from './pro-handler.mjs';
import { cleanSettings, MAX_VARIANTS, thin } from '../js/schriftformat.js';

const DEFAULTS = { supabaseUrl: 'https://bzoqgzvnoxiygxulncjp.supabase.co', supabaseKey: 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp' }; // öffentlicher Schlüssel wie in js/cloud.js

const TTL = 365 * 24 * 3600;
export const MAX_BODY = 1024 * 1024;
export const WRITES_PER_DAY = 40; // geänderte Schrift je Konto und Tag (Cloudflare KV: 1.000 Schreibvorgänge am Tag für alle)
export const CODE_RE = /^[A-Za-z0-9_-]{22}$/;

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const fail = (status, error, message) => json(status, { error, message });

const newCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function glyphs(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [ch, list] of Object.entries(raw)) {
    if ([...ch].length > 3 || ch === '__proto__' || !Array.isArray(list) || list.length > MAX_VARIANTS) return null;
    for (const v of list) {
      if (!Array.isArray(v) || v.length > 60) return null;
      for (const s of v) if (!Array.isArray(s) || s.length % 2 || s.length > 4000 || !s.every((n) => Number.isInteger(n) && Math.abs(n) < 20000)) return null;
    }
    if (list.length) out[ch] = list;
  }
  return Object.keys(out).length ? out : null;
}

/** Stiftdruck: gleiche Form wie die Striche, eine Zahl von 0 bis 100 je Punkt */
function pressure(raw) {
  const out = {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  for (const [ch, list] of Object.entries(raw)) {
    if ([...ch].length > 3 || ch === '__proto__' || !Array.isArray(list) || list.length > MAX_VARIANTS) return null;
    for (const v of list) if (!Array.isArray(v) || v.length > 60 || !v.every((s) => Array.isArray(s) && s.length <= 2000 && s.every((n) => Number.isInteger(n) && n >= 0 && n <= 100))) return null;
    out[ch] = list;
  }
  return out;
}

/** Nur bekannte Felder in genau dem erwarteten Format durchlassen. → Schrift | null */
export function checkFont(f) {
  const g = glyphs(f?.g);
  if (!g) return null;
  const c = f.c === undefined ? null : glyphs(f.c);
  const color = /^#[0-9a-f]{6}$/i.test(f.p?.color) ? f.p.color : '#1f2f6b';
  const width = Math.min(2, Math.max(0.1, Number(f.p?.width) || 0.4));
  const type = f.p?.type === 'fountain' ? 'fountain' : 'ballpoint';
  const d = type === 'fountain' && f.d ? pressure(f.d) : null;
  const dc = type === 'fountain' && c && f.dc ? pressure(f.dc) : null;
  return { g, ...(c ? { c } : {}), ...(d ? { d } : {}), ...(dc ? { dc } : {}), s: f.s === 'cursive' && c ? 'cursive' : 'print', p: { color, width, type }, ...(f.e && typeof f.e === 'object' ? { e: cleanSettings(f.e) } : {}) };
}

/** Wert als Text samt Zähler (Metadaten); Ersatzspeicher in Tests kennen nur get() */
const stored = async (env, key) => (env.CHAT.getWithMetadata ? env.CHAT.getWithMetadata(key) : { value: await env.CHAT.get(key), metadata: null });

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
  if (env.MCP_LIMIT?.limit) {
    const ok = await env.MCP_LIMIT.limit({ key: `chat:${ip}` }).catch(() => ({ success: true }));
    if (!ok.success) return fail(429, 'limit', 'Zu viele Anfragen. Warte kurz und probier es nochmal.');
  }
  try {
    const id = await userId(req, env, doFetch);
    if (!id) return fail(401, 'unauthorized', 'Bitte melde dich erneut an.');
    const have = await env.CHAT.get(`user:${id}`, 'json');
    const pro = await chatKonto(env, id, have?.code); // solange Pro aus ist, immer ja
    if (req.method === 'GET') return json(200, have ? { code: have.code, updated: have.updated } : { code: null });
    if (req.method === 'DELETE') {
      if (have) await Promise.all([env.CHAT.delete(`font:${have.code}`), env.CHAT.delete(`user:${id}`)]);
      return json(200, { code: null });
    }
    if (!pro) return fail(402, 'pro', 'Deine Schrift in ChatGPT und Claude gehört zu Pro.');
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
    // Schreiben ist bei Cloudflare begrenzt: unveränderte Schrift gar nicht, den Eintrag zum Konto nur neu anlegen oder
    // einmal im Monat verlängern
    const fresh = have && Date.now() - Date.parse(have.updated) < 30 * 24 * 3600_000;
    const text = JSON.stringify(font);
    const old = have ? await stored(env, `font:${have.code}`) : { value: null, metadata: null };
    if (fresh && old.value === text) return json(200, { code: have.code, updated: have.updated });
    const day = new Date().toISOString().slice(0, 10);
    const n = old.metadata?.d === day ? old.metadata.n : 0;
    if (n >= WRITES_PER_DAY) return fail(429, 'limit', 'Deine Schrift wurde heute schon sehr oft geändert. Der Chat bekommt die neueste Fassung ab morgen.');
    const entry = { code: have?.code || newCode(), updated: new Date().toISOString() };
    if (!have) await chatKonto(env, id, entry.code);
    await env.CHAT.put(`font:${entry.code}`, text, { expirationTtl: TTL, metadata: { d: day, n: n + 1 } });
    if (!fresh) await env.CHAT.put(`user:${id}`, JSON.stringify(entry), { expirationTtl: TTL });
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
  const some = (k) => (font[k] ? { [k]: pick(font[k]) } : {});
  return thin({ g: pick(font.g), ...some('c'), ...some('d'), ...some('dc'), s: font.s, p: font.p, ...(font.e ? { e: font.e } : {}) }, 400_000);
}
