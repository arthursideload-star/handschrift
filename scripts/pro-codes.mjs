// Codes für Pro: gratis (Pro für 30 Tage, 1 Jahr oder immer) oder Rabatt in Prozent.
//   POST  /api/pro/code   { code }   einlösen (scripts/pro-handler.mjs)
//   GET   /api/pro/codes             alle Codes, nur mit Sitzung der Zentrale (dashboard/)
//   POST  /api/pro/codes  { code?, art, plan?, prozent?, max?, bis?, notiz? }   neuer Code
//   PATCH /api/pro/codes  { code, an }                                          ein- und ausschalten
// Ein Code gilt je Konto einmal. Ein Rabatt bleibt am Konto, bis er mit einer Bestellung verbraucht ist. Stripe weiß von
// Codes nichts: Gratis-Codes laufen ganz ohne Stripe, bei einem Rabatt bekommt Stripe gleich den kleineren Preis.
import { PLAENE } from '../js/pro-plaene.js';

export const CODE_TABELLEN = [
  `create table if not exists pro_codes (code text primary key, art text not null, plan text, prozent integer, max integer, bis integer,
    an integer not null default 1, notiz text not null default '', am integer not null) without rowid`,
  // benutzt: wann der Rabatt mit einer Bestellung verbraucht wurde
  'create table if not exists pro_eingeloest (code text not null, konto text not null, am integer not null, nr text not null, benutzt integer, primary key (code, konto)) without rowid',
];

/** Groß- und Kleinschreibung, Leerzeichen und lange Striche sind egal */
export const sauber = (text) => String(text ?? '').toUpperCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, '');
const FORM = /^[A-Z0-9](?:[A-Z0-9-]{2,28})[A-Z0-9]$/;

/** Zufälliger Code ohne leicht verwechselbare Zeichen (0/O, 1/I/L) */
export function wuerfeln() {
  const zeichen = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  while (s.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 8) s += zeichen[b % 31];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

/** Was im Formular der Zentrale steht → Zeile für die Datenbank, oder ein Satz, was nicht stimmt */
export function pruefen(d, jetzt) {
  const code = sauber(d.code) || wuerfeln();
  if (!FORM.test(code)) return 'Der Code braucht 4 bis 30 Zeichen: Buchstaben ohne Umlaute, Zahlen und Striche.';
  const ganz = (x, von, bis) => Number.isInteger(x) && x >= von && x <= bis;
  if (d.art === 'gratis' ? !Object.hasOwn(PLAENE, String(d.plan)) : d.art !== 'rabatt' || !ganz(d.prozent, 5, 90)) return 'Wähl, was der Code bringt: gratis oder 5 bis 90 Prozent Rabatt.';
  if (d.max != null && !ganz(d.max, 1, 100_000)) return 'Wie oft der Code geht, muss eine Zahl ab 1 sein.';
  const bis = d.bis == null || d.bis === '' ? null : Date.parse(d.bis);
  if (bis !== null && !(bis > jetzt)) return 'Das Ablaufdatum liegt in der Vergangenheit.';
  const gratis = d.art === 'gratis';
  return { code, art: d.art, plan: gratis ? d.plan : null, prozent: gratis ? null : d.prozent, max: d.max ?? null, bis, notiz: String(d.notiz ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) };
}
const zeigen = (c) => ({ code: c.code, art: c.art, plan: c.plan, prozent: c.prozent, max: c.max, bis: c.bis == null ? null : new Date(c.bis).toISOString(), an: !!c.an, notiz: c.notiz, am: new Date(c.am).toISOString(), benutzt: c.benutzt ?? 0 });

/** Codes verwalten. Wer fragt, ist schon geprüft. @returns [Status, Antwort] */
export async function verwalten(sql, env, methode, daten, jetzt) {
  if (methode === 'GET') return [200, { codes: (await sql(env, 'select c.*, (select count(*) from pro_eingeloest e where e.code = c.code) as benutzt from pro_codes c order by c.am desc limit 200')).map(zeigen) }];
  if (methode === 'PATCH') {
    const c = (await sql(env, 'update pro_codes set an = ?2 where code = ?1 returning *', sauber(daten.code), daten.an ? 1 : 0))[0];
    return c ? [200, { ok: true }] : [404, { error: 'code', message: 'Diesen Code gibt es nicht.' }];
  }
  const n = pruefen(daten, jetzt);
  if (typeof n === 'string') return [400, { error: 'eingabe', message: n }];
  const c = (await sql(env, 'insert into pro_codes (code, art, plan, prozent, max, bis, notiz, am) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) on conflict (code) do nothing returning *', n.code, n.art, n.plan, n.prozent, n.max, n.bis, n.notiz, jetzt))[0];
  return c ? [200, { code: zeigen(c) }] : [409, { error: 'schon', message: 'Diesen Code gibt es schon.' }];
}

/** Rabatt, der an diesem Konto hängt und noch nicht verbraucht ist (der größte) */
export const rabattVon = async (sql, env, konto) =>
  (await sql(env, "select c.code, c.prozent from pro_eingeloest e join pro_codes c on c.code = e.code where e.konto = ?1 and e.benutzt is null and c.art = 'rabatt' and c.an = 1 order by c.prozent desc limit 1", konto))[0] || null;

/** Einlösen merken, wenn der Code noch gilt und noch nicht zu oft benutzt ist: alles in einer Abfrage, damit nie einer zu viel durchrutscht */
export const EINLOESEN = `insert into pro_eingeloest (code, konto, am, nr) select code, ?2, ?3, ?4 from pro_codes
  where code = ?1 and an = 1 and (bis is null or bis > ?3) and (max is null or (select count(*) from pro_eingeloest where code = ?1) < max)
  on conflict do nothing returning nr`;
