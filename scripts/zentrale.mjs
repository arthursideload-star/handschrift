// Darf die Zentrale (dashboard/) das? Ihre Sitzung kennt nur Supabase (supabase/dashboard.sql), also fragen wir dort nach.
import { SB_KEY, SB_URL } from './pageviews.mjs';

const known = new Map(); // geprüfte Sitzungen der Zentrale → gültig bis (spart Supabase eine Abfrage pro Aktualisierung)

/** Kommt die Anfrage aus der angemeldeten Zentrale? true, false, oder null wenn Supabase gerade nicht antwortet */
export async function zentrale(req, doFetch = fetch, now = Date.now()) {
  const token = /^Bearer (\S{16,200})$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!token) return false;
  if (known.get(token) > now) return true;
  const r = await doFetch(`${SB_URL}/rest/v1/rpc/dashboard_page_views`, { method: 'POST', headers: { apikey: SB_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  const d = await r.json().catch(() => null);
  if (!r.ok) return null;
  if (!d || d.error || !('per_day' in d)) return false;
  if (known.size > 50) known.clear();
  known.set(token, now + 5 * 60_000);
  return true;
}
