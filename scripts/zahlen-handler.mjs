// GET /zahlen.json – Summen für das iPhone-Widget „Handschrift-Cockpit“ (Claude-App).
//
// Holt public.widget_zahlen() aus Supabase (supabase/widget.sql) und gibt nur Zahlen weiter:
// alle Konten, neue Konten (24 h), Seitenaufrufe (24 h) und die letzten 7 Tage. Keine Personendaten.
// Die Antwort liegt 60 Sekunden im Cloudflare-Cache: viele Abrufe kosten Supabase nur eine Abfrage pro Minute.
import { SB_URL, SB_KEY } from './pageviews.mjs';

export const MAX_AGE = 60;
const CACHE = `public, max-age=${MAX_AGE}`;

const n = (v) => (Number.isFinite(+v) && +v >= 0 ? Math.round(+v) : 0);

/** Nimmt aus der Antwort von Supabase nur, was das Widget braucht – Zahlen und Tage. */
export function clean(d, now = new Date()) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('unerwartete Antwort');
  const days = (Array.isArray(d.days) ? d.days : [])
    .filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.d)))
    .slice(-7)
    .map((x) => ({ d: String(x.d), views: n(x.views), signups: n(x.signups) }));
  return { at: now.toISOString().replace(/\.\d+Z$/, 'Z'), users: n(d.users), usersNew: n(d.usersNew), views: n(d.views), days };
}

const json = (body, status, cache) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' },
  });

/**
 * @param {Request} req
 * @param {{ waitUntil?: (p: Promise<unknown>) => void } | undefined} ctx  Worker-Kontext
 */
export async function handleZahlen(req, ctx, { fetchImpl = fetch, cache = globalThis.caches?.default, now = () => new Date() } = {}) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const head = (res) => (req.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res);
  const key = new Request(new URL('/zahlen.json', req.url).toString());
  if (cache) {
    const hit = await cache.match(key);
    if (hit) {
      // Antworten aus dem Cache haben unveränderliche Header (der Worker setzt danach noch Sicherheits-Header) → Kopie.
      // Cloudflare schreibt bei Treffern die Browser-Cache-Zeit der Zone (4 h) hinein; das Widget soll aber frische Zahlen sehen.
      const headers = new Headers(hit.headers);
      headers.set('cache-control', CACHE);
      return head(new Response(hit.body, { status: hit.status, headers }));
    }
  }
  let data;
  try {
    const r = await fetchImpl(`${SB_URL}/rest/v1/rpc/widget_zahlen`, {
      method: 'POST',
      headers: { apikey: SB_KEY, 'content-type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) throw new Error(`Supabase ${r.status}`);
    data = clean(await r.json(), now());
  } catch {
    return head(json({ error: 'unavailable' }, 503, 'no-store'));
  }
  const res = json(data, 200, CACHE);
  if (cache) {
    const put = cache.put(key, res.clone()).catch(() => {});
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(put);
  }
  return head(res);
}
