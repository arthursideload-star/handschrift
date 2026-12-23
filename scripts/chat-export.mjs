// Dateien aus dem Chat (Bild, PDF, GoodNotes) und ihre Zählung für die Zentrale.
//
// Ablauf: Die Knöpfe in der Chat-Ansicht öffnen /datei#…  Text und Einstellungen stehen hinter dem „#“, der Browser
// schickt sie also nie an uns. Die Seite (js/datei.js) baut die Datei auf dem Gerät und braucht dafür nur die Schrift:
//   POST /api/chat-datei { ticket }               → { font }   Schrift zum Ticket
//   POST /api/chat-datei { ticket, fertig: art }  → { ok }     eine Datei wurde gesichert (zählen)
// Das Ticket ist die verschlüsselte persönliche Adresse mit Ablaufzeit (1 Stunde). So steht die Adresse selbst nie in
// einem Link, und niemand muss im Browser angemeldet sein. Es wird kein Text und keine Datei gespeichert.
//
//   GET /api/chat-zahlen (Authorization: Bearer <Sitzung der Zentrale>) → Summen für das Dashboard
// Gezählt wird in Cloudflare D1 (Bindung DB): Stunde, Art, Anzahl. Kein Konto, keine Adresse, kein Inhalt.
import { SB_URL, SB_KEY } from './pageviews.mjs';
import { CODE_RE } from './chat-handler.mjs';

export const TICKET_MS = 60 * 60 * 1000;
export const KINDS = ['png', 'pdf', 'goodnotes'];
const COUNTED = [...KINDS, 'text']; // text = eine Seite im Chat geschrieben

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// ------------------------------------------------------------------ Ticket

/** Schlüssel des Servers: entsteht beim ersten Mal zufällig und liegt nur im KV-Speicher. */
async function secretKey(env) {
  let raw = await env.CHAT.get('geheim');
  if (!raw) {
    await env.CHAT.put('geheim', b64(crypto.getRandomValues(new Uint8Array(32))));
    raw = await env.CHAT.get('geheim');
  }
  return crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function makeTicket(env, code, now = Date.now()) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(`${Math.floor((now + TICKET_MS) / 1000)}.${code}`);
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await secretKey(env), body));
  return `${b64(iv)}.${b64(enc)}`;
}

/** → persönlicher Code | null (abgelaufen, verändert, Unsinn) */
export async function readTicket(env, ticket, now = Date.now()) {
  const m = /^([\w-]{16})\.([\w-]{40,120})$/.exec(typeof ticket === 'string' ? ticket : '');
  if (!m) return null;
  try {
    const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m[1]) }, await secretKey(env), unb64(m[2]));
    const [exp, code] = new TextDecoder().decode(dec).split('.');
    return Number(exp) * 1000 > now && CODE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ Zählen

const TABLE = 'create table if not exists chat_exporte (stunde text not null, art text not null, n integer not null default 0, primary key (stunde, art)) without rowid';

/** Eine Zahl erhöhen. Darf nie stören: Fehler werden nur geloggt. */
export async function countChat(env, kind, now = new Date()) {
  if (!env.DB || !COUNTED.includes(kind)) return;
  const add = () => env.DB.prepare('insert into chat_exporte (stunde, art, n) values (?1, ?2, 1) on conflict (stunde, art) do update set n = n + 1').bind(now.toISOString().slice(0, 13), kind).run();
  try {
    await add().catch(async (err) => {
      if (!/no such table/i.test(String(err?.message))) throw err;
      await env.DB.prepare(TABLE).run();
      await add();
    });
  } catch (err) {
    console.error('chat-export: nicht gezählt', err?.message || 'unbekannt');
  }
}

/** Zeilen { stunde, art, n } → Summen je Zeitraum und je Tag (letzte 30 Tage, Tage in UTC wie dashboard_stats). */
export function sumUp(rows, now = new Date()) {
  const from = (h) => new Date(now - h * 3600e3).toISOString().slice(0, 13);
  const sum = (since) => {
    const o = { all: 0, png: 0, pdf: 0, goodnotes: 0, text: 0 };
    for (const r of rows) if (r.stunde > since && r.art in o) o[r.art] += r.n;
    o.all = KINDS.reduce((a, k) => a + o[k], 0);
    return o;
  };
  const days = new Map(Array.from({ length: 30 }, (_, i) => [new Date(now - (29 - i) * 864e5).toISOString().slice(0, 10), 0]));
  for (const r of rows) {
    const d = r.stunde.slice(0, 10);
    if (KINDS.includes(r.art) && days.has(d)) days.set(d, days.get(d) + r.n);
  }
  return { exports: { '24h': sum(from(24)), '7d': sum(from(168)), '30d': sum(from(720)), all: sum('') }, per_day: [...days].map(([d, n]) => ({ d, n })) };
}

// ------------------------------------------------------------------ Adressen

async function limited(req, env) {
  if (!env.TAFEL_LIMIT?.limit) return false;
  const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
  return !(await env.TAFEL_LIMIT.limit({ key: `datei:${ip}` }).catch(() => ({ success: true }))).success;
}

export async function handleChatDatei(req, env = {}) {
  if (req.method !== 'POST') return json(405, { error: 'method', message: 'Nicht erlaubt.' });
  if (!env.CHAT) return json(503, { error: 'not_configured', message: 'Das ist gerade nicht verfügbar.' });
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return json(403, { error: 'origin', message: 'Nicht erlaubt.' });
  if (await limited(req, env)) return json(429, { error: 'limit', message: 'Zu viele Anfragen. Warte kurz und probier es nochmal.' });
  try {
    const raw = await req.text();
    let body = null;
    try {
      body = raw.length < 2000 ? JSON.parse(raw) : null;
    } catch {
      /* unten */
    }
    const code = await readTicket(env, body?.ticket);
    if (!code) return json(410, { error: 'expired', message: 'Dieser Link ist abgelaufen. Tipp im Chat nochmal auf den Knopf.' });
    if (body.fertig !== undefined) {
      if (!KINDS.includes(body.fertig)) return json(400, { error: 'kind', message: 'Unbekannte Dateiart.' });
      await countChat(env, body.fertig);
      return json(200, { ok: true });
    }
    const font = await env.CHAT.get(`font:${code}`, 'json');
    if (!font) return json(404, { error: 'gone', message: 'Diese Verbindung gibt es nicht mehr. Leg in der App unter „Konto“ eine neue an.' });
    return json(200, { font });
  } catch (err) {
    console.error('chat-export: Fehler', err?.message || 'unbekannt');
    return json(503, { error: 'unavailable', message: 'Das hat gerade nicht geklappt. Probier es gleich nochmal.' });
  }
}

const known = new Map(); // geprüfte Sitzungen der Zentrale → gültig bis (spart Supabase eine Abfrage pro Aktualisierung)

export async function handleChatZahlen(req, env = {}, doFetch = fetch, now = Date.now()) {
  if (req.method !== 'GET') return json(405, { error: 'method' });
  if (!env.DB) return json(503, { error: 'not_configured' });
  const token = /^Bearer (\S{16,200})$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!token) return json(401, { error: 'auth' });
  try {
    if (!(known.get(token) > now)) {
      const r = await doFetch(`${SB_URL}/rest/v1/rpc/dashboard_page_views`, { method: 'POST', headers: { apikey: SB_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) return json(503, { error: 'unavailable' });
      if (!d || d.error || !('per_day' in d)) return json(401, { error: 'auth' });
      if (known.size > 50) known.clear();
      known.set(token, now + 5 * 60_000);
    }
    const { results } = await env.DB.prepare('select stunde, art, n from chat_exporte').all().catch((err) => {
      if (/no such table/i.test(String(err?.message))) return { results: [] };
      throw err;
    });
    return json(200, sumUp(results, new Date(now)));
  } catch (err) {
    console.error('chat-zahlen: Fehler', err?.message || 'unbekannt');
    return json(503, { error: 'unavailable' });
  }
}
