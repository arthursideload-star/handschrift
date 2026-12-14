// GET /api/besucher – Seitenaufrufe als Summen für das iPhone-Widget „Besucher“, ohne Login.
//
// Quelle: public.widget_page_views() (supabase/besucher-widget.sql), gezählt vom Worker (scripts/pageviews.mjs).
// Weitergegeben werden nur Summen pro Tag (30 Tage) und pro Stunde (48 Stunden) und die Gesamtzahl –
// keine Personendaten. Die Zahlen sind damit für jeden lesbar, der die Adresse kennt.
// Ist die SQL-Funktion (noch) nicht eingerichtet, antwortet die Adresse mit 503.

import { SB_URL, SB_KEY } from './pageviews.mjs';

/** Höchstens einmal pro Minute und Worker-Instanz bei Supabase fragen. */
export const TTL_MS = 60_000;
let memo = null; // { at, body }

const reply = (status, body, extra = {}) =>
  new Response(body, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': status === 200 ? 'public, max-age=60' : 'no-store',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
      ...extra,
    },
  });

const num = (v) => (Number.isFinite(+v) && +v >= 0 ? Math.round(+v) : 0);

/** Nur die bekannten Felder weitergeben – auch wenn die SQL-Funktion später mehr liefern sollte. */
export function pick(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.per_day)) return null;
  return {
    tz: typeof data.tz === 'string' ? data.tz : 'Europe/Berlin',
    since: typeof data.since === 'string' ? data.since : null,
    total: num(data.total),
    per_day: data.per_day.slice(-30).map((x) => ({ d: String(x?.d ?? '').slice(0, 10), n: num(x?.n), e: num(x?.e) })),
    per_hour: (Array.isArray(data.per_hour) ? data.per_hour : []).slice(-48).map((x) => ({ h: String(x?.h ?? ''), n: num(x?.n) })),
    now: typeof data.now === 'string' ? data.now : null,
  };
}

/**
 * @param {Request} req
 * @param {{ fetchImpl?: typeof fetch, now?: () => number }} [deps]  nur für Tests
 */
export async function handleBesucher(req, { fetchImpl = fetch, now = Date.now } = {}) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, '{"error":"method"}', { allow: 'GET, HEAD' });
  const out = (status, body) => reply(status, req.method === 'HEAD' ? null : body);
  if (memo && now() - memo.at < TTL_MS) return out(200, memo.body);
  let r;
  try {
    r = await fetchImpl(`${SB_URL}/rest/v1/rpc/widget_page_views`, {
      method: 'POST',
      headers: { apikey: SB_KEY, 'content-type': 'application/json' },
      body: '{}',
    });
  } catch {
    return out(502, '{"error":"upstream"}');
  }
  if (r.status === 404) return out(503, '{"error":"not_set_up"}'); // supabase/besucher-widget.sql fehlt noch
  if (!r.ok) return out(502, '{"error":"upstream"}');
  let data;
  try {
    data = pick(await r.json());
  } catch {
    data = null;
  }
  if (!data) return out(502, '{"error":"upstream"}');
  memo = { at: now(), body: JSON.stringify(data) };
  return out(200, memo.body);
}

/** Nur für Tests: Zwischenspeicher leeren. */
export function _resetBesucher() {
  memo = null;
}
