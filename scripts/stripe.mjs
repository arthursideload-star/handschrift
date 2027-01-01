// Stripe ohne SDK: eine Funktion für Anfragen an die API. Der Schlüssel ist ein Secret des Workers
// (Cloudflare → Worker → Einstellungen → Variablen und Geheimnisse: STRIPE_SECRET_KEY) und steht nirgends im Code.
export const STRIPE_VERSION = '2026-12-16.endive'; // feste Version: Stripe ändert Antworten sonst mit dem Konto

/** { a: { b: [1] } } → a[b][0]=1, so wie Stripe es erwartet */
export function form(obj, vor = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = vor ? `${vor}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

/** 'test' | 'echt' | null (fehlt oder passt nicht zur Seite). Die Testseite nimmt nie einen echten Schlüssel. */
export function geld(env) {
  const m = /^(?:sk|rk)_(test|live)_\w+$/.exec(env.STRIPE_SECRET_KEY || '');
  if (!m) return null;
  const echt = m[1] === 'live';
  return echt === (env.PRO_GELD === 'echt') ? (echt ? 'echt' : 'test') : null;
}

export class StripeFehler extends Error {
  constructor(status, e) {
    super(`Stripe ${status} ${e?.type || ''} ${e?.code || ''} ${e?.param || ''}`.trim());
    Object.assign(this, { status, code: e?.code || '', grund: e?.message || '' });
  }
}

/** @param doppelt Idempotency-Key: dieselbe Anfrage zweimal geschickt wirkt nur einmal. Läuft sie noch, warten wir kurz auf ihr Ergebnis. */
export async function stripe(env, doFetch, methode, pfad, daten = {}, doppelt, mal = 1) {
  const q = form(daten).toString();
  const lesend = methode === 'GET' || methode === 'DELETE';
  const r = await doFetch(`https://api.stripe.com/v1/${pfad}${lesend && q ? `?${q}` : ''}`, {
    method: methode,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'stripe-version': STRIPE_VERSION,
      ...(lesend ? {} : { 'content-type': 'application/x-www-form-urlencoded' }),
      ...(doppelt ? { 'idempotency-key': doppelt } : {}),
    },
    ...(lesend ? {} : { body: q }),
  });
  const data = await r.json().catch(() => null);
  if (r.status === 409 && doppelt && mal < 4) {
    await new Promise((weiter) => setTimeout(weiter, 300 * mal));
    return stripe(env, doFetch, methode, pfad, daten, doppelt, mal + 1);
  }
  if (!r.ok) throw new StripeFehler(r.status, data?.error);
  return data;
}
