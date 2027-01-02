// Bezahlen ohne Stripe-Schlüssel, nur für die Testseite und nur mit Testgeld.
// Solange STRIPE_SECRET_KEY fehlt, führen feste Bezahl-Links von Stripe zur Kasse (angelegt im Testmodus am 01.01.2027). Was
// passiert ist, meldet Stripe mit Unterschrift (Secret STRIPE_MELDUNG, whsec_…). Der Unterschied zum richtigen Weg: Bei Stripe
// selbst kann die App dann nichts ändern. Kündigen und Widerrufen gelten in der App, das Testabo und das Testgeld bei Stripe
// bleiben stehen. Sobald der Schlüssel da ist, wird diese Datei nicht mehr benutzt.
import { geld } from './stripe.mjs';

const KASSE = 'https://buy.stripe.com/';
const LINKS = {
  test: ['test_dRm6oA8B09dIc6m1X3awo00', 'test_6oU4gsg3sgGa2vM9pvawo04'], // 1 Jahr, erst 7 Tage gratis; zweiter Link: jemand anders zahlt
  jahr: ['test_eVqcMYcRg0Hc4DUgRXawo01', 'test_4gM14g7wW61w7Q6eJPawo05'],
  monat: ['test_4gM5kw9F4dtY0nE6djawo02', 'test_28E7sE18ygGa5HY0SZawo06'],
  immer: ['test_6oU00c9F4cpU6M27hnawo03', 'test_28E4gs4kK89E5HYcBHawo07'],
};
export const nurLinks = (env) => !geld(env) && env.PRO_GELD !== 'echt' && /^whsec_\w+$/.test(env.STRIPE_MELDUNG || '');

export const link = ({ plan, test, teilen, konto, mail, en }) =>
  `${KASSE}${LINKS[test ? 'test' : plan][teilen ? 1 : 0]}?${new URLSearchParams({ client_reference_id: konto, locale: en ? 'en' : 'de', ...(mail && !teilen ? { prefilled_email: mail } : {}) })}`;

/** Kommt die Meldung wirklich von Stripe und ist sie höchstens fünf Minuten alt? (docs.stripe.com/webhooks#verify-manually) */
export async function unterschrieben(env, kopf, text, jetzt) {
  const teile = String(kopf || '').split(',').map((x) => x.split('='));
  const t = teile.find(([k]) => k === 't')?.[1];
  if (!/^\d{10}$/.test(t || '') || Math.abs(jetzt - t * 1000) > 300e3) return false;
  const e = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', e.encode(env.STRIPE_MELDUNG), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [k, v] of teile) {
    if (k !== 'v1' || !/^[0-9a-f]{64}$/.test(v || '')) continue;
    if (await crypto.subtle.verify('HMAC', key, Uint8Array.from(v.match(/../g), (x) => parseInt(x, 16)), e.encode(`${t}.${text}`))) return true;
  }
  return false;
}
