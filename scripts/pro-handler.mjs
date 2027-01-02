// /api/pro – Handschrift Pro: Stand je Konto, Limits, Kasse (Stripe), Kündigen, Widerrufen.
//   GET     /api/pro               → Stand (js/pro-stand.js zeigt ihn nur an)
//   POST    /api/pro/zaehlen       { was: 'exporte'|'fotos', id }   id = Zufallsnummer, damit nichts doppelt zählt
//   POST    /api/pro/kasse         { plan, sofort: true, teilen?, sprache? } → { url }  Seite von Stripe
//   POST    /api/pro/abholen       { sitzung }   zurück von Stripe
//   POST    /api/pro/kuendigen · /api/pro/widerrufen { name? } · /api/pro/gesehen { name }
//   POST    /api/pro/code          { code }      Gratis- oder Rabatt-Code einlösen (scripts/pro-codes.mjs)
//   DELETE  /api/pro               Konto gelöscht
//   …       /api/pro/codes         Codes verwalten, nur mit Sitzung der Zentrale
//   POST    /api/pro/stripe        Meldungen von Stripe (Webhook), ohne Anmeldung
// Alles außer dem Webhook und den Codes der Zentrale nur mit gültiger Anmeldung (Supabase-Token). Supabase selbst wird nicht verändert: Der Stand liegt
// in der Cloudflare-Datenbank D1 (Bindung DB).
//
// Wie bezahlt wird:
//   30 Tage, Für immer und 1 Jahr ohne Testwoche: eine einzelne Zahlung.
//   1 Jahr mit Testwoche: Auf der Seite von Stripe wird nur die Karte hinterlegt. Dazu legen wir eine einzelne Rechnung an, die
//   Stripe am Ende der Testwoche von selbst abbucht. Kündigen löscht sie. Es gibt bei Stripe kein Abo, also kann nie ein
//   zweites Mal abgebucht werden. Wie lange Pro läuft, steht nur hier in der Datenbank (Spalte abo = Nummer der Rechnung).
//
// Einer Meldung an den Webhook glauben wir nichts außer ihrer Nummer: Was passiert ist, fragen wir bei Stripe nach.
// Ausnahme: Testseite ohne Schlüssel (scripts/pro-links.mjs). Dort zählt die Unterschrift von Stripe.
//
// Umgebung: PRO ('an', sonst 404), DB, STRIPE_SECRET_KEY, PRO_GELD ('echt' erlaubt echte Schlüssel, sonst nur Testgeld),
//   STRIPE_MELDUNG, SITE_ORIGIN, RESEND_API_KEY oder EMAIL (scripts/pro-mails.mjs), PRO_ALT_VOR (Konten von vor diesem Tag: 1 Monat geschenkt, halber Preis)
import { GRATIS, KULANZ_TAGE, PLAENE, WIDERRUF_TAGE, preis } from '../js/pro-plaene.js';
import { STRIPE_VERSION, StripeFehler, geld, stripe } from './stripe.mjs';
import { SPAETER, datum, schicken, zurueckziehen } from './pro-mails.mjs';
import { link, nurLinks, unterschrieben } from './pro-links.mjs';
import { CODE_TABELLEN, EINLOESEN, rabattVon, sauber, verwalten } from './pro-codes.mjs';
import { zentrale } from './zentrale.mjs';

const AUTH = { url: 'https://bzoqgzvnoxiygxulncjp.supabase.co', key: 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp' }; // öffentlicher Schlüssel wie in js/cloud.js
const TAG = 86400e3;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const fail = (status, error, message) => json(status, { error, message });
class Nein extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

// ------------------------------------------------------------------ Datenbank
const TABELLEN = [
  // vor: Stand vor dem letzten Vertrag (JSON), für Widerruf und Rückzahlung. momente: noch nicht gezeigte Szenen (JSON)
  `create table if not exists pro_konten (konto text primary key, mail text, sprache text not null default 'de',
    art text not null default 'gratis', plan text, bis integer, cent integer, bezahlt_am integer, vertrag_am integer, vor text,
    gekuendigt integer not null default 0, test_benutzt integer not null default 0, geschenk integer not null default 0, problem integer not null default 0,
    kunde text, abo text, erinnerung text, erinnert integer not null default 0, sitzung text, sitzung_art text, wartet integer not null default 0, chat text,
    monat text not null default '', exporte integer not null default 0, fotos integer not null default 0, momente text not null default '[]') without rowid`,
  'create table if not exists pro_zahlungen (id text primary key, konto text not null, plan text not null, cent integer not null, am integer not null, bezug text, zurueck integer) without rowid',
  'create table if not exists pro_gezaehlt (id text primary key, am integer not null) without rowid',
  'create table if not exists pro_einstellungen (k text primary key, v text not null) without rowid',
  ...CODE_TABELLEN,
];
async function sql(env, text, ...args) {
  const go = () => env.DB.prepare(text).bind(...args).all();
  try {
    return (await go()).results || [];
  } catch (err) {
    if (!/no such table/i.test(String(err?.message))) throw err;
    for (const t of TABELLEN) await env.DB.prepare(t).run();
    return (await go()).results || [];
  }
}
const zeile = async (env, konto) => (await sql(env, 'select * from pro_konten where konto = ?1', konto))[0];
/** Felder ändern → neue Zeile. Feldnamen stehen immer fest im Code. */
async function setzen(env, konto, felder) {
  const k = Object.keys(felder);
  return (await sql(env, `update pro_konten set ${k.map((x, i) => `${x} = ?${i + 2}`).join(', ')} where konto = ?1 returning *`, konto, ...k.map((x) => felder[x] ?? null)))[0];
}
const mitMoment = (z, ...namen) => JSON.stringify([...new Set([...JSON.parse(z.momente || '[]'), ...namen])]);

// ------------------------------------------------------------------ Rechnen
export const monatVon = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' }).format(ms);
/** Testwoche vorbei, Abbuchung läuft noch: Pro bleibt ein paar Tage an */
const kulanz = (z) => z.art === 'test' && !z.gekuendigt && !z.problem;
export const istPro = (z, jetzt = Date.now()) => !!z && z.art !== 'gratis' && (z.bis == null || jetzt < z.bis + (kulanz(z) ? KULANZ_TAGE * TAG : 0));
const einJahrNach = (ms) => {
  const d = new Date(ms);
  const tag = d.getUTCDate();
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  if (d.getUTCDate() !== tag) d.setUTCDate(0); // 29. Februar
  return +d;
};
const standVor = (z) => JSON.stringify({ art: z.art, plan: z.plan, bis: z.bis, cent: z.cent, bezahlt_am: z.bezahlt_am, gekuendigt: z.gekuendigt });

/** So sieht die App den Stand */
function ansicht(z, env, jetzt, rabatt = null) {
  const pro = istPro(z, jetzt);
  const widerruf = z.vertrag_am && pro && jetzt < z.vertrag_am + WIDERRUF_TAGE * TAG;
  const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
  const momente = JSON.parse(z.momente || '[]');
  if (z.art === 'test' && pro && !z.gekuendigt && !z.erinnert && z.bis - jetzt <= 2 * TAG && z.bis > jetzt) momente.push('erinnerung');
  return {
    art: pro ? z.art : 'gratis', plan: pro ? z.plan : null, bis: pro ? iso(z.bis) : null, cent: pro ? z.cent : null,
    bezahltAm: pro ? iso(z.bezahlt_am) : null, gekuendigt: pro && !!z.gekuendigt, problem: !!z.problem,
    geschenk: pro && z.cent == null && z.art === 'pro', og: !!z.geschenk, testFrei: !z.geschenk && !z.test_benutzt && !pro,
    wartet: !!z.wartet, widerrufBis: widerruf ? iso(z.vertrag_am + WIDERRUF_TAGE * TAG) : null,
    rabatt: rabatt && { code: rabatt.code, prozent: rabatt.prozent },
    zahl: { monat: z.monat, exporte: z.exporte, fotos: z.fotos }, momente, kasse: geld(env) || (nurLinks(env) ? 'test' : null),
  };
}

// ------------------------------------------------------------------ Konto
async function anmeldung(req, env, doFetch) {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return null;
  const r = await doFetch(`${(env.SUPABASE_URL || AUTH.url).replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_KEY || AUTH.key, authorization: auth } });
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw new Error(`auth ${r.status}`);
  const u = await r.json();
  return typeof u?.id === 'string' && /^[0-9a-f-]{36}$/i.test(u.id) ? { id: u.id, mail: typeof u.email === 'string' ? u.email : '', erstellt: u.created_at || '' } : null;
}

/** Zeile holen oder anlegen; Monatswechsel und Geschenk nachziehen */
async function konto(env, nutzer, jetzt) {
  let z = (await sql(env, 'insert into pro_konten (konto, monat) values (?1, ?2) on conflict (konto) do nothing returning *', nutzer.id, monatVon(jetzt)))[0] || (await zeile(env, nutzer.id));
  const monat = monatVon(jetzt);
  if (z.monat !== monat) {
    const voll = z.exporte >= GRATIS.exporte && !istPro(z, jetzt);
    // „and monat <> …“: Zwei Geräte gleichzeitig dürfen die neuen Zahlen nicht noch einmal auf null setzen
    z = (await sql(env, 'update pro_konten set monat = ?2, exporte = 0, fotos = 0, momente = ?3 where konto = ?1 and monat <> ?2 returning *', nutzer.id, monat, voll ? mitMoment(z, 'neuermonat') : z.momente))[0] || (await zeile(env, nutzer.id));
  }
  if (env.PRO_ALT_VOR && !z.geschenk && nutzer.erstellt && Date.parse(nutzer.erstellt) < Date.parse(env.PRO_ALT_VOR)) {
    z = (await sql(env, "update pro_konten set geschenk = 1, art = 'pro', plan = 'monat', bis = ?2, momente = ?3 where konto = ?1 and geschenk = 0 and art = 'gratis' returning *", nutzer.id, jetzt + 30 * TAG, mitMoment(z, 'geschenk')))[0] || (await zeile(env, nutzer.id));
  }
  return z;
}

// ------------------------------------------------------------------ Geld ist da (oder die Testwoche läuft)
const gebucht = async (env, id) => !!(await sql(env, 'select 1 from pro_zahlungen where id = ?1', id)).length;
/**
 * Zahlung merken und Pro anmachen, beides oder keins (ein batch ist bei D1 eine Transaktion): Es gibt nie eine Zahlung ohne Pro.
 * @returns neue Zeile, oder null wenn diese Zahlung schon gebucht ist
 */
async function buchen(env, { id, konto, plan, cent, am, bezug, code }, felder) {
  const k = Object.keys(felder);
  const [r] = await env.DB.batch([
    env.DB.prepare(`update pro_konten set ${k.map((x, i) => `${x} = ?${i + 3}`).join(', ')} where konto = ?1 and not exists (select 1 from pro_zahlungen where id = ?2) returning *`).bind(konto, id, ...k.map((x) => felder[x] ?? null)),
    env.DB.prepare('insert into pro_zahlungen (id, konto, plan, cent, am, bezug) values (?1, ?2, ?3, ?4, ?5, ?6) on conflict (id) do nothing').bind(id, konto, plan, cent, am, bezug ?? null),
    ...(code ? [env.DB.prepare('update pro_eingeloest set benutzt = ?3 where code = ?1 and konto = ?2 and benutzt is null').bind(code, konto, am)] : []),
  ]);
  return r.results?.[0] || null;
}
/** Karte ist hinterlegt: eine einzelne Rechnung anlegen, die Stripe am Ende der Testwoche abbucht → Nummer der Rechnung */
async function vormerken(env, doFetch, s, cent, bis) {
  // Meldung und Rückkehr in die App kommen oft gleichzeitig, und Stripe schickt Meldungen mehrfach: Es darf nur eine Rechnung geben.
  const da = (await stripe(env, doFetch, 'GET', 'invoices', { customer: s.customer, limit: 20 })).data.find((r) => r.metadata?.sitzung === s.id);
  const name = BESCHREIBUNG[s.metadata.sprache === 'en' ? 'en' : 'de'].jahr[0];
  const r = da || (await stripe(env, doFetch, 'POST', 'invoices', {
    customer: s.customer, currency: 'eur', default_payment_method: s.setup_intent.payment_method, description: name,
    collection_method: 'charge_automatically', auto_advance: true, automatically_finalizes_at: Math.floor(bis / 1000),
    metadata: { konto: s.client_reference_id, plan: 'jahr', sitzung: s.id },
  }, `rechnung-${s.id}`));
  if (!r.total) await stripe(env, doFetch, 'POST', 'invoiceitems', { customer: s.customer, invoice: r.id, amount: cent, currency: 'eur', description: name }, `posten-${s.id}`);
  return r.id;
}
/**
 * Kasse abgeschlossen. Darf beliebig oft mit derselben Sitzung kommen: Die Zahlung zählt einmal.
 * @param gemeldet  Sitzung aus einer unterschriebenen Meldung, wenn wir nicht nachfragen können (nurLinks)
 */
async function verbuchen(env, doFetch, sitzung, jetzt, gemeldet) {
  const s = gemeldet || (await stripe(env, doFetch, 'GET', `checkout/sessions/${sitzung}`, { expand: ['setup_intent'] }));
  const wer = s.client_reference_id;
  const plan = s.metadata?.plan;
  const z = wer && Object.hasOwn(PLAENE, plan || '') ? await zeile(env, wer) : null;
  if (!z) return null;
  const aktuell = z.sitzung === s.id;
  if (s.status === 'expired') return aktuell ? setzen(env, wer, { sitzung: null, wartet: 0 }) : z;
  if (s.status !== 'complete') return z;
  const fertig = { ...(aktuell ? { sitzung: null, wartet: 0 } : {}), ...(s.metadata.teilen || !s.customer ? {} : { kunde: typeof s.customer === 'string' ? s.customer : s.customer.id }), problem: 0 }; // geteilter Link: Kunde bei Stripe ist jemand anders
  if (await gebucht(env, s.id)) return z;
  const zahlung = { id: s.id, konto: wer, plan, am: jetzt, code: s.metadata.code };

  if (s.mode === 'setup' || (gemeldet && s.mode === 'subscription')) {
    const cent = Number(s.metadata.cent) || preis('jahr', !!z.geschenk); // der Preis, der bei der Bestellung dastand
    const bis = gemeldet ? jetzt + PLAENE.jahr.test * TAG : Number(s.metadata.bis);
    const abo = gemeldet ? s.subscription : await vormerken(env, doFetch, s, cent, bis);
    const neu = await buchen(env, { ...zahlung, cent: 0, bezug: abo }, { ...fertig, art: 'test', plan, bis, cent, bezahlt_am: null, vertrag_am: jetzt, vor: standVor(z), gekuendigt: 0, test_benutzt: 1, abo, erinnerung: null, erinnert: 0, momente: mitMoment(z, 'testwoche') });
    if (!neu) return zeile(env, wer); // jemand war schneller: Meldung von Stripe und Rückkehr in die App kommen oft gleichzeitig
    const [erinnerung] = await Promise.all([
      schicken(env, doFetch, z.mail, 'erinnerung', { sprache: z.sprache, plan, cent, bis }, bis - 2 * TAG),
      schicken(env, doFetch, z.mail, 'test', { sprache: z.sprache, plan, cent, bis, widerruf: jetzt + WIDERRUF_TAGE * TAG }),
    ]);
    if (erinnerung) await sql(env, 'update pro_konten set erinnerung = ?3 where konto = ?1 and abo = ?2', wer, abo, erinnerung);
    return neu;
  }
  if (s.payment_status !== 'paid') return aktuell ? setzen(env, wer, { wartet: 1 }) : z; // Überweisung, Lastschrift: Geld ist noch unterwegs
  if (z.abo) await aboBeenden(env, doFetch, z); // z. B. in der Testwoche „Für immer“ gekauft: nichts doppelt abbuchen
  const start = istPro(z, jetzt) && z.art === 'pro' && z.bis ? Math.max(z.bis, jetzt) : jetzt; // läuft Pro noch, kommt die Zeit hintendran
  const bis = PLAENE[plan].tage ? (plan === 'jahr' ? einJahrNach(start) : start + PLAENE[plan].tage * TAG) : null;
  const neu = await buchen(env, { ...zahlung, cent: s.amount_total, bezug: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id }, { ...fertig, art: 'pro', plan, bis, cent: s.amount_total, bezahlt_am: jetzt, vertrag_am: jetzt, vor: standVor(z), gekuendigt: 0, abo: null, erinnerung: null, momente: mitMoment(z, 'main') });
  if (!neu) return zeile(env, wer);
  await schicken(env, doFetch, z.mail, 'gekauft', { sprache: z.sprache, plan, cent: s.amount_total, bis, widerruf: jetzt + WIDERRUF_TAGE * TAG });
  return neu;
}

const bezugVon = (rechnung) => {
  const p = rechnung.payments?.data?.find((x) => x.status === 'paid')?.payment;
  return (typeof p?.payment_intent === 'string' ? p.payment_intent : p?.payment_intent?.id) || null;
};
/** Unter welcher Nummer die Rechnung in der Spalte abo steht: ihre eigene, bei Bezahl-Links (scripts/pro-links.mjs) die des Testabos */
const vorgemerkt = (r) => {
  const abo = r.parent?.subscription_details?.subscription;
  return (typeof abo === 'string' ? abo : abo?.id) || r.id;
};
/** Abbuchung nach der Testwoche hat geklappt → ein Jahr Pro */
async function rechnungBezahlt(env, doFetch, nr, jetzt, gemeldet) {
  const r = gemeldet || (await stripe(env, doFetch, 'GET', `invoices/${nr}`, { expand: ['payments'] }));
  if (r.status !== 'paid' || !r.amount_paid) return;
  const z = (await sql(env, 'select * from pro_konten where abo = ?1', vorgemerkt(r)))[0];
  if (!z) return;
  await buchen(env, { id: r.id, konto: z.konto, plan: 'jahr', cent: r.amount_paid, am: jetzt, bezug: bezugVon(r) }, { art: 'pro', plan: 'jahr', bis: einJahrNach(z.problem ? jetzt : z.bis), cent: r.amount_paid, bezahlt_am: jetzt, gekuendigt: 0, problem: 0, abo: null, erinnerung: null });
}
/** Abbuchung hat nicht geklappt: sagen, nicht weiter versuchen. Wer Pro will, bestellt neu. */
async function rechnungOffen(env, doFetch, nr, jetzt, gemeldet) {
  const r = gemeldet || (await stripe(env, doFetch, 'GET', `invoices/${nr}`));
  const z = r.status === 'open' && r.attempted ? (await sql(env, 'select * from pro_konten where abo = ?1 and problem = 0', vorgemerkt(r)))[0] : null;
  if (!z) return;
  if (!gemeldet) await stripe(env, doFetch, 'POST', `invoices/${nr}/void`).catch(weg);
  await setzen(env, z.konto, { problem: 1, abo: null, erinnerung: null, bis: Math.min(z.bis ?? jetzt, jetzt) });
  await schicken(env, doFetch, z.mail, 'fehlgeschlagen', { sprache: z.sprache, plan: 'jahr', cent: z.cent });
}
/** Gibt es bei Stripe nicht mehr oder ist schon beendet: auch gut */
const weg = (err) => {
  if (!(err instanceof StripeFehler) || ![400, 404].includes(err.status)) throw err;
};
/** Die vorgemerkte Abbuchung löschen. Ist sie gerade durchgegangen, scheitert das hier, und der nächste Versuch sieht die Zahlung (nachsehen). */
async function aboBeenden(env, doFetch, z) {
  if (z.abo?.startsWith('in_') && !nurLinks(env)) {
    try {
      await stripe(env, doFetch, 'DELETE', `invoices/${z.abo}`);
    } catch (err) {
      weg(err);
      const r = err.status === 404 ? null : await stripe(env, doFetch, 'GET', `invoices/${z.abo}`);
      if (r?.status === 'paid') throw new Error('Rechnung ist schon bezahlt');
      if (r?.status === 'open') await stripe(env, doFetch, 'POST', `invoices/${z.abo}/void`);
    }
  }
  if (z.erinnerung) await zurueckziehen(env, doFetch, z.erinnerung);
}
/** Letzten Vertrag ungeschehen machen: zurück auf den Stand davor */
async function zurueckdrehen(env, z) {
  const vor = JSON.parse(z.vor || 'null') || { art: 'gratis', plan: null, bis: null, cent: null, bezahlt_am: null, gekuendigt: 0 };
  return setzen(env, z.konto, { ...vor, ...(vor.art === 'test' ? { art: 'gratis' } : {}), vor: null, vertrag_am: null, abo: null, erinnerung: null, problem: 0 });
}

/** Was eine verlorene Meldung von Stripe verraten hätte, selbst nachfragen */
async function nachsehen(env, doFetch, z, jetzt) {
  if (!geld(env)) return z;
  try {
    if (z.sitzung) z = (await verbuchen(env, doFetch, z.sitzung, jetzt)) || z;
    if (z.art === 'test' && z.abo?.startsWith('in_') && !z.gekuendigt && jetzt > z.bis) {
      const r = await stripe(env, doFetch, 'GET', `invoices/${z.abo}`);
      if (r.status === 'paid') await rechnungBezahlt(env, doFetch, r.id, jetzt);
      else if (r.status === 'open' && jetzt > z.bis + KULANZ_TAGE * TAG) await rechnungOffen(env, doFetch, r.id, jetzt);
      z = await zeile(env, z.konto);
    }
  } catch (err) {
    if (err instanceof StripeFehler && err.status === 404 && z.sitzung) return setzen(env, z.konto, { sitzung: null, wartet: 0 }); // z. B. Schlüssel gewechselt
    console.error('pro: nachsehen', err?.message); // der Stand in der Datenbank gilt weiter
  }
  return z;
}

// ------------------------------------------------------------------ Kasse
const herkunft = (req, env) => (env.SITE_ORIGIN || new URL(req.url).origin).replace(/\/$/, '');
const MELDUNGEN = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired', 'invoice.paid', 'invoice.payment_failed', 'invoice.deleted', 'customer.subscription.deleted', 'charge.refunded'];
/** Stripe beim ersten Kauf sagen, wohin es Meldungen schickt. Klappt es nicht, geht der Kauf trotzdem (nachsehen). */
async function meldungenEinrichten(env, doFetch, site) {
  if (!site.startsWith('https://')) return;
  const key = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${site} ${env.STRIPE_SECRET_KEY}`)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  if ((await sql(env, 'select v from pro_einstellungen where k = ?1', `meldungen:${key}`)).length) return;
  const url = `${site}/api/pro/stripe`;
  const da = (await stripe(env, doFetch, 'GET', 'webhook_endpoints', { limit: 100 })).data.find((w) => w.url === url && w.status === 'enabled');
  const w = da || (await stripe(env, doFetch, 'POST', 'webhook_endpoints', { url, enabled_events: MELDUNGEN, api_version: STRIPE_VERSION, description: 'Handschrift Pro' }));
  await sql(env, 'insert into pro_einstellungen (k, v) values (?1, ?2) on conflict (k) do nothing', `meldungen:${key}`, w.id);
}

const BESCHREIBUNG = {
  de: { jahr: ['Handschrift Pro, 1 Jahr', 'Endet nach einem Jahr von selbst.'], monat: ['Handschrift Pro, 30 Tage', 'Endet nach 30 Tagen von selbst.'], immer: ['Handschrift Pro, für immer', 'Einmal zahlen, nie wieder.'] },
  en: { jahr: ['Handschrift Pro, 1 year', 'Ends by itself after one year.'], monat: ['Handschrift Pro, 30 days', 'Ends by itself after 30 days.'], immer: ['Handschrift Pro, forever', 'Pay once, never again.'] },
};
async function kasse(req, env, doFetch, nutzer, z, daten, jetzt, rabatt) {
  const { plan, sofort, teilen } = daten;
  if (!Object.hasOwn(PLAENE, String(plan))) throw new Nein(400, 'plan', 'Diesen Plan gibt es nicht.');
  if (sofort !== true) throw new Nein(400, 'sofort', 'Setz das Häkchen, dann ist Pro gleich da.');
  const og = !!z.geschenk;
  if (!geld(env) && (og || !nurLinks(env))) throw new Nein(503, 'not_configured', 'Bezahlen ist noch nicht eingerichtet.');
  if (istPro(z, jetzt) && z.art === 'pro' && z.bis == null) throw new Nein(409, 'schon', 'Du hast Pro schon für immer.');
  if (istPro(z, jetzt) && z.art === 'test' && !z.gekuendigt && plan !== 'immer') throw new Nein(409, 'schon', 'Deine Testwoche läuft schon.');
  if (z.wartet) throw new Nein(409, 'wartet', 'Deine letzte Zahlung ist noch unterwegs.');
  const site = herkunft(req, env);
  const en = daten.sprache === 'en';
  const test = plan === 'jahr' && !og && !z.test_benutzt && !istPro(z, jetzt); // läuft Pro schon, gibt es nichts zu testen: Das Jahr kommt hintendran
  if (nurLinks(env)) {
    if (rabatt) throw new Nein(503, 'rabatt', 'Mit Rabatt zahlen geht erst auf der echten Seite. Gratis-Codes gehen auch hier.');
    await setzen(env, nutzer.id, { mail: nutzer.mail || null, sprache: en ? 'en' : 'de' });
    return { url: link({ plan, test, teilen, konto: nutzer.id, mail: nutzer.mail, en }) };
  }
  const cent = preis(plan, og, rabatt?.prozent);
  const art = [plan, cent, test ? 'test' : '', teilen ? 'link' : '', en ? 'en' : 'de', rabatt?.code || ''].join(':');

  // Schon eine offene Kasse? Dieselbe weiter benutzen, eine andere schließen: So kann niemand aus Versehen zweimal zahlen.
  if (z.sitzung) {
    const alt = await stripe(env, doFetch, 'GET', `checkout/sessions/${z.sitzung}`).catch(weg);
    if (alt?.status === 'open') {
      if (z.sitzung_art === art && alt.url && alt.expires_at * 1000 > jetzt + 10 * 60e3) return { url: alt.url };
      await stripe(env, doFetch, 'POST', `checkout/sessions/${alt.id}/expire`).catch(weg);
    }
  }
  await meldungenEinrichten(env, doFetch, site).catch((err) => console.error('pro: Meldungen', err?.message));

  const [name, description] = BESCHREIBUNG[en ? 'en' : 'de'][plan];
  const bis = jetzt + (PLAENE.jahr.test + (teilen ? 1 : 0)) * TAG; // ein geschickter Link gilt einen Tag, die Testwoche soll trotzdem ganz sein
  const am = datum(bis, en);
  const preisText = en ? `€${(cent / 100).toFixed(2)}` : `${(cent / 100).toFixed(2).replace('.', ',')} €`;
  const hinweis = test
    ? en ? `${name}: free until ${am}, then ${preisText} once. No renewal: Pro ends by itself after one year. Cancel before ${am} and you pay nothing.`
      : `${name}: gratis bis zum ${am}, dann einmal ${preisText}. Keine Verlängerung: Pro endet nach einem Jahr von selbst. Wer vor dem ${am} kündigt, zahlt nichts.`
    : en ? 'Paid once. No subscription, no renewal.' : 'Einmalige Zahlung. Kein Abo, keine Verlängerung.';
  const meta = { konto: nutzer.id, plan, sofort: new Date(jetzt).toISOString(), sprache: en ? 'en' : 'de', ...(teilen ? { teilen: 1 } : {}), ...(test ? { bis, cent } : {}), ...(rabatt ? { code: rabatt.code } : {}) };
  const neu = (kunde) => stripe(env, doFetch, 'POST', 'checkout/sessions', {
    mode: test ? 'setup' : 'payment', // setup: nur die Karte hinterlegen. Ein Abo mit Testzeit ginge auch, aber dann steht bei Stripe „abonnieren“ und „pro Jahr“.
    client_reference_id: nutzer.id,
    metadata: meta,
    locale: en ? 'en' : 'de',
    ...(teilen ? {} : kunde ? { customer: kunde } : nutzer.mail ? { customer_email: nutzer.mail } : {}), // geteilter Link: Dort gibt jemand anders seine Adresse ein
    ...(kunde && !teilen ? {} : { customer_creation: 'always' }),
    ...(test
      ? { currency: 'eur', setup_intent_data: { metadata: meta, description: name } }
      : {
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: cent, product_data: { name, description } } }],
        payment_intent_data: { metadata: meta, description: name },
        adaptive_pricing: { enabled: false }, // immer genau der Preis aus der App, keine Umrechnung mit Aufschlag
      }),
    excluded_payment_method_types: ['klarna'], // kein Kauf auf Rechnung oder Raten: Viele hier sind Schüler
    custom_text: { submit: { message: hinweis } },
    branding_settings: { display_name: 'Handschrift', background_color: '#f4f2ec', button_color: '#2b4acb', border_style: 'rounded', font_family: 'inter', icon: { type: 'url', url: 'https://deinehandschrift.com/icon-512.png' } },
    success_url: teilen ? `${site}/pro-danke${en ? '?lang=en' : ''}` : `${site}/?pro=fertig&sitzung={CHECKOUT_SESSION_ID}`,
    cancel_url: teilen ? `${site}/pro-danke?abgebrochen` : `${site}/?pro=zurueck`,
  });
  const s = await neu(z.kunde).catch(async (err) => {
    if (!z.kunde || err?.code !== 'resource_missing') throw err;
    await setzen(env, nutzer.id, { kunde: null }); // Kunde bei Stripe gelöscht
    return neu(null);
  });
  await setzen(env, nutzer.id, { sitzung: s.id, sitzung_art: art, mail: nutzer.mail || null, sprache: en ? 'en' : 'de' });
  return { url: s.url };
}

// ------------------------------------------------------------------ Codes
async function einloesen(env, doFetch, nutzer, z, text, jetzt) {
  // höchstens 5 Versuche in der Minute je Konto, sonst könnte man Codes erraten
  if (env.CONTACT_LIMIT?.limit && !(await env.CONTACT_LIMIT.limit({ key: `code:${nutzer.id}` }).catch(() => ({ success: true }))).success) throw new Nein(429, 'limit', 'Zu viele Versuche. Warte eine Minute.');
  const c = (await sql(env, 'select *, (select count(*) from pro_eingeloest e where e.code = c.code) as n from pro_codes c where code = ?1', sauber(text)))[0];
  if (!c) throw new Nein(404, 'code', 'Diesen Code gibt es nicht. Schau noch einmal genau hin.');
  const schon = (await sql(env, 'select benutzt from pro_eingeloest where code = ?1 and konto = ?2', c.code, nutzer.id))[0];
  if (schon && c.art === 'rabatt' && !schon.benutzt && c.an) return z; // hängt schon am Konto
  if (schon) throw new Nein(409, 'schon', 'Diesen Code hast du schon eingelöst.');
  if (!c.an || (c.bis && jetzt >= c.bis)) throw new Nein(410, 'vorbei', 'Dieser Code gilt nicht mehr.');
  if (c.max != null && c.n >= c.max) throw new Nein(410, 'leer', 'Dieser Code ist schon aufgebraucht.');
  const pro = istPro(z, jetzt);
  if (pro && z.art === 'pro' && z.bis == null) throw new Nein(409, 'immer', 'Du hast Pro schon für immer.');
  if (z.wartet) throw new Nein(409, 'wartet', 'Deine letzte Zahlung ist noch unterwegs.');
  const nr = crypto.randomUUID();
  const merken = env.DB.prepare(EINLOESEN).bind(c.code, nutzer.id, jetzt, nr);
  const zuSpaet = new Nein(410, 'leer', 'Dieser Code ist schon aufgebraucht.');
  if (c.art === 'rabatt') {
    if (!(await merken.all()).results?.length) throw zuSpaet;
    return z;
  }
  // Ab hier wird Pro verschenkt: nichts mehr abbuchen, keine Kasse offen lassen
  if (z.sitzung && geld(env)) await stripe(env, doFetch, 'POST', `checkout/sessions/${z.sitzung}/expire`).catch(weg);
  if (z.abo) await aboBeenden(env, doFetch, z);
  const bezahlt = pro && z.art === 'pro' && z.cent != null; // gekaufte Zeit läuft noch: Preis und Widerruf bleiben stehen
  const ab = (start) => (c.plan === 'immer' ? null : c.plan === 'jahr' ? einJahrNach(start) : start + PLAENE[c.plan].tage * TAG);
  const neu = { art: 'pro', plan: c.plan, bis: ab(pro && z.art === 'pro' ? Math.max(z.bis, jetzt) : jetzt), gekuendigt: 0 };
  const felder = {
    ...neu, problem: 0, abo: null, erinnerung: null, sitzung: null, momente: mitMoment(z, 'main'),
    ...(bezahlt ? { plan: neu.bis == null ? 'immer' : z.plan, vor: JSON.stringify({ ...neu, bis: ab(jetzt), cent: null, bezahlt_am: null }) } : { cent: null, bezahlt_am: null, vertrag_am: null, vor: null }),
  };
  const k = Object.keys(felder);
  const [, r] = await env.DB.batch([
    merken,
    env.DB.prepare(`update pro_konten set ${k.map((x, i) => `${x} = ?${i + 3}`).join(', ')} where konto = ?1 and exists (select 1 from pro_eingeloest where nr = ?2) returning *`).bind(nutzer.id, nr, ...k.map((x) => felder[x] ?? null)),
  ]);
  if (!r.results?.length) throw zuSpaet;
  return r.results[0];
}

async function kuendigen(env, doFetch, z, jetzt) {
  if (!istPro(z, jetzt) || z.cent == null || z.bis == null) throw new Nein(409, 'nichts', 'Es gibt nichts zu kündigen.');
  if (z.gekuendigt) return z;
  await aboBeenden(env, doFetch, z); // erst bei Stripe, dann hier: Scheitert Stripe, ist auch nicht gekündigt
  const neu = await setzen(env, z.konto, { gekuendigt: 1, abo: null, erinnerung: null });
  await schicken(env, doFetch, z.mail, 'gekuendigt', { sprache: z.sprache, plan: z.plan, bis: z.bis, jetzt });
  return neu;
}

async function widerrufen(env, doFetch, z, jetzt, nutzer, name) {
  if (!z.vertrag_am || !istPro(z, jetzt) || jetzt >= z.vertrag_am + WIDERRUF_TAGE * TAG) throw new Nein(409, 'nichts', 'Die Widerrufsfrist ist vorbei.');
  await aboBeenden(env, doFetch, z);
  const zahlung = z.bezahlt_am ? (await sql(env, 'select * from pro_zahlungen where konto = ?1 and am = ?2 and cent > 0 and zurueck is null', z.konto, z.bezahlt_am))[0] : null;
  if (zahlung && nurLinks(env)) await sql(env, 'update pro_zahlungen set zurueck = ?2 where id = ?1', zahlung.id, jetzt); // Testgeld, bleibt bei Stripe stehen
  else if (zahlung) {
    // dieselbe Rückzahlung geht bei Stripe nur einmal durch, auch wenn zwei Geräte gleichzeitig tippen
    if (zahlung.bezug) await stripe(env, doFetch, 'POST', 'refunds', { payment_intent: zahlung.bezug, reason: 'requested_by_customer' }, `widerruf-${zahlung.id}`);
    else throw new Nein(503, 'bezug', 'Das hat gerade nicht geklappt. Schreib uns, wir zahlen dir das Geld zurück.');
    await sql(env, 'update pro_zahlungen set zurueck = ?2 where id = ?1', zahlung.id, jetzt);
  }
  const neu = await zurueckdrehen(env, z);
  await schicken(env, doFetch, z.mail, 'widerrufen', { sprache: z.sprache, plan: z.plan, cent: zahlung?.cent || 0, jetzt, bestellt: z.vertrag_am, konto: nutzer.mail, name }); // § 356a Abs. 4 BGB: Inhalt, Datum und Uhrzeit
  return neu;
}

// ------------------------------------------------------------------ Meldungen von Stripe
async function meldung(req, env, doFetch, jetzt) {
  const ohneSchluessel = nurLinks(env);
  if (!geld(env) && !ohneSchluessel) return fail(503, 'not_configured', '');
  const text = await req.text();
  let e = null;
  try { e = JSON.parse(text); } catch (_) { /* unten abgelehnt */ }
  if (typeof e?.id !== 'string' || !/^evt_\w{5,100}$/.test(e.id)) return fail(400, 'bad_request', '');
  if (ohneSchluessel) {
    if (e.livemode !== false || !(await unterschrieben(env, req.headers.get('stripe-signature'), text, jetzt))) return fail(400, 'unterschrift', '');
  } else {
    try {
      e = await stripe(env, doFetch, 'GET', `events/${e.id}`);
    } catch (err) {
      if (err instanceof StripeFehler && err.status === 404) return fail(400, 'unknown', ''); // erfunden
      throw err;
    }
  }
  const o = e.data.object;
  const g = ohneSchluessel ? o : undefined;
  if (g) jetzt = e.created * 1000; // wann es passiert ist, auch wenn Stripe die Meldung erst später zustellt
  if (e.type.startsWith('checkout.session.')) {
    if (e.type === 'checkout.session.async_payment_failed') await sql(env, 'update pro_konten set sitzung = null, wartet = 0 where sitzung = ?1', o.id);
    else await verbuchen(env, doFetch, o.id, jetzt, g);
  } else if (e.type === 'invoice.paid') await rechnungBezahlt(env, doFetch, o.id, jetzt, g);
  else if (e.type === 'invoice.payment_failed') await rechnungOffen(env, doFetch, o.id, jetzt, g);
  else if (e.type === 'invoice.deleted' || e.type === 'customer.subscription.deleted') {
    // im Stripe-Dashboard gelöscht (wir selbst vergessen die Nummer gleich danach): Die Testwoche läuft noch aus
    await sql(env, "update pro_konten set gekuendigt = 1, abo = null where abo = ?1 and art = 'test' and bis > ?2", o.id, jetzt);
  } else if (e.type === 'charge.refunded' && o.refunded) {
    const p = (await sql(env, 'update pro_zahlungen set zurueck = ?2 where bezug = ?1 and zurueck is null returning *', typeof o.payment_intent === 'string' ? o.payment_intent : o.payment_intent?.id || '', jetzt))[0];
    const z = p && (await zeile(env, p.konto));
    if (z && z.bezahlt_am === p.am) await zurueckdrehen(env, z);
  }
  return json(200, { ok: true });
}

/** Fällige Erinnerungen verschicken, wenn der Mail-Dienst sie nicht selbst vormerken kann (Cloudflare). Läuft beim Aufräumen mit. */
export async function erinnern(env, doFetch = fetch, jetzt = Date.now()) {
  if (!proAktiv(env)) return;
  const faellig = await sql(env, "update pro_konten set erinnerung = null where erinnerung = ?1 and art = 'test' and gekuendigt = 0 and bis <= ?2 returning *", SPAETER, jetzt + 2 * TAG);
  for (const z of faellig) if (z.bis > jetzt) await schicken(env, doFetch, z.mail, 'erinnerung', { sprache: z.sprache, plan: z.plan, cent: z.cent, bis: z.bis });
}

// ------------------------------------------------------------------ Chat (scripts/chat-handler.mjs, scripts/mcp-handler.mjs)
export const proAktiv = (env) => env.PRO === 'an' && !!env.DB;
/** Darf dieses Konto die Schrift im Chat haben? Merkt sich dabei die Adresse. */
export async function chatKonto(env, wer, code) {
  if (!proAktiv(env)) return true;
  const z = await zeile(env, wer);
  if (z && code && z.chat !== code) await setzen(env, wer, { chat: code });
  return istPro(z);
}
/** Beim Schreiben im Chat ist nur die Adresse bekannt. Unbekannte Adresse (vor Pro angelegt, App seitdem nicht offen): ja. */
export async function chatErlaubt(env, code) {
  if (!proAktiv(env)) return true;
  const z = (await sql(env, 'select * from pro_konten where chat = ?1', code))[0];
  return !z || istPro(z);
}

// ------------------------------------------------------------------ Eingang
export async function handlePro(req, env = {}, doFetch = fetch, jetzt = Date.now()) {
  if (!proAktiv(env)) return fail(404, 'aus', 'Pro gibt es noch nicht.');
  const pfad = new URL(req.url).pathname.replace(/^\/api\/pro\/?/, '');
  const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
  if (env.MCP_LIMIT?.limit && !(await env.MCP_LIMIT.limit({ key: `pro:${ip}` }).catch(() => ({ success: true }))).success) return fail(429, 'limit', 'Zu viele Anfragen. Warte kurz und probier es nochmal.');
  try {
    if (pfad === 'stripe') return req.method === 'POST' ? await meldung(req, env, doFetch, jetzt) : fail(405, 'method', 'Nicht erlaubt.');
    const origin = req.headers.get('origin');
    if (origin && origin !== new URL(req.url).origin) return fail(403, 'origin', 'Nicht erlaubt.');
    const erlaubt = { '': ['GET', 'DELETE'], codes: ['GET', 'POST', 'PATCH'] }[pfad] || ['POST'];
    if (!erlaubt.includes(req.method)) return fail(405, 'method', 'Nicht erlaubt.');
    if (pfad === 'codes') {
      const darf = await zentrale(req, doFetch, jetzt);
      if (darf !== true) return darf === false ? fail(401, 'auth', 'Bitte melde dich in der Zentrale neu an.') : fail(503, 'unavailable', 'Das hat gerade nicht geklappt. Probier es gleich nochmal.');
      return json(...(await verwalten(sql, env, req.method, (req.method !== 'GET' && (await req.json().catch(() => null))) || {}, jetzt)));
    }
    const nutzer = await anmeldung(req, env, doFetch);
    if (!nutzer) return fail(401, 'unauthorized', 'Bitte melde dich erneut an.');
    let z = await konto(env, nutzer, jetzt);
    const daten = req.method === 'POST' ? (await req.json().catch(() => null)) || {} : {};

    if (req.method === 'DELETE') {
      z = await nachsehen(env, doFetch, z, jetzt);
      await aboBeenden(env, doFetch, z);
      if (z.sitzung && geld(env)) await stripe(env, doFetch, 'POST', `checkout/sessions/${z.sitzung}/expire`).catch(weg);
      // Mail, Kunde, Plan und Verbindung weg. Übrig bleibt nur die zufällige Kontonummer mit „Testwoche benutzt“ und den Zahlen des
      // Monats, sonst gäbe es mit jedem Löschen eine neue Testwoche. pro_zahlungen bleibt auch: Nummer, Plan, Betrag (Buchhaltung).
      await setzen(env, nutzer.id, { mail: null, art: 'gratis', plan: null, bis: null, cent: null, bezahlt_am: null, vertrag_am: null, vor: null, gekuendigt: 0, problem: 0, kunde: null, abo: null, erinnerung: null, erinnert: 0, sitzung: null, sitzung_art: null, wartet: 0, chat: null, momente: '[]' });
      return json(200, { ok: true });
    }
    if (pfad === '') {
      z = await nachsehen(env, doFetch, z, jetzt);
      if (z.chat == null && env.CHAT) z = await setzen(env, z.konto, { chat: (await env.CHAT.get(`user:${nutzer.id}`, 'json'))?.code || '' });
    } else if (pfad === 'zaehlen') {
      if (!Object.hasOwn(GRATIS, String(daten.was)) || !/^[\w-]{8,64}$/.test(String(daten.id))) throw new Nein(400, 'bad_request', 'Die Anfrage konnte nicht gelesen werden.');
      const neu = await sql(env, 'insert into pro_gezaehlt (id, am) values (?1, ?2) on conflict (id) do nothing returning id', `${nutzer.id}:${daten.id}`, jetzt);
      if (neu.length && !istPro(z, jetzt)) z = (await sql(env, `update pro_konten set ${daten.was} = ${daten.was} + 1 where konto = ?1 returning *`, nutzer.id))[0]; // daten.was ist oben auf die beiden Spalten geprüft
      if (neu.length && Math.random() < 0.01) await sql(env, 'delete from pro_gezaehlt where am < ?1', jetzt - 40 * TAG);
    } else if (pfad === 'kasse') {
      return json(200, await kasse(req, env, doFetch, nutzer, await nachsehen(env, doFetch, z, jetzt), daten, jetzt, await rabattVon(sql, env, nutzer.id)));
    } else if (pfad === 'code') {
      z = await einloesen(env, doFetch, nutzer, await nachsehen(env, doFetch, z, jetzt), daten.code, jetzt);
    } else if (pfad === 'abholen') {
      if (!/^cs_(test|live)_\w{5,200}$/.test(String(daten.sitzung))) throw new Nein(400, 'bad_request', 'Die Anfrage konnte nicht gelesen werden.');
      if (nurLinks(env)) { // die Meldung von Stripe ist oft erst ein paar Sekunden nach dem Kunden da
        for (let i = 0; i < 12 && !(await gebucht(env, daten.sitzung)); i++) await new Promise((r) => setTimeout(r, env.PRO_WARTEN ?? 700));
      } else await verbuchen(env, doFetch, daten.sitzung, jetzt); // bucht immer auf das Konto, das bestellt hat
      z = await zeile(env, nutzer.id);
    } else if (pfad === 'kuendigen') z = await kuendigen(env, doFetch, await nachsehen(env, doFetch, z, jetzt), jetzt); // nachsehen: vielleicht ist gerade abgebucht worden
    else if (pfad === 'widerrufen') z = await widerrufen(env, doFetch, await nachsehen(env, doFetch, z, jetzt), jetzt, nutzer, typeof daten.name === 'string' ? daten.name.replace(/\s+/g, ' ').trim().slice(0, 100) : '');
    else if (pfad === 'gesehen') {
      z = await setzen(env, z.konto, daten.name === 'erinnerung' ? { erinnert: 1 } : { momente: JSON.stringify(JSON.parse(z.momente || '[]').filter((m) => m !== daten.name)) });
    } else return fail(404, 'weg', 'Nicht gefunden.');
    return json(200, ansicht(z, env, jetzt, await rabattVon(sql, env, nutzer.id)));
  } catch (err) {
    if (err instanceof Nein) return fail(err.status, err.code, err.message);
    console.error('pro:', pfad, err?.message || 'unbekannt', err?.grund || ''); // nie Konto, Mail oder Schlüssel
    return fail(503, 'unavailable', 'Das hat gerade nicht geklappt. Probier es gleich nochmal.');
  }
}
