// Stand von Pro: kommt vom Server (/api/pro, scripts/pro-handler.mjs) und wird hier nur gemerkt, damit die App auch ohne
// Internet weiß, was gilt. Ändern am Gerät bringt nichts: Beim nächsten Abruf zählt wieder, was der Server sagt.
import { getAccessToken, getUser } from './cloud.js';
import { lang } from './sprache.js';
import { uuidUpper } from './util.js';
import { GRATIS, KULANZ_TAGE } from './pro-plaene.js';

export { GRATIS, PLAENE, euro, preis } from './pro-plaene.js';
const TAG = 86400e3;
const API = new URL('../api/pro', import.meta.url).href;
const KEY = 'handschrift.pro'; // { wer, stand, offen: [{ was, id }] }  offen = noch nicht beim Server gezählt

export const LEER = { art: 'gratis', plan: null, bis: null, cent: null, bezahltAm: null, gekuendigt: false, problem: false, geschenk: false, og: false, testFrei: true, wartet: false, widerrufBis: null, rabatt: null, zahl: { monat: '', exporte: 0, fotos: 0 }, momente: [], kasse: null };
export const monatVon = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Gemerkten Stand auf heute bringen (abgelaufen, neuer Monat) und dazurechnen, was der Server noch nicht weiß */
export function aktuell(stand, offen = [], jetzt = new Date()) {
  const n = { ...LEER, ...stand, zahl: { ...LEER.zahl, ...stand?.zahl } };
  const kulanz = n.art === 'test' && !n.gekuendigt ? KULANZ_TAGE * TAG : 0;
  if (n.bis && +jetzt >= Date.parse(n.bis) + kulanz) Object.assign(n, { art: 'gratis', plan: null, bis: null });
  if (n.zahl.monat !== monatVon(jetzt)) n.zahl = { monat: monatVon(jetzt), exporte: 0, fotos: 0 };
  for (const o of offen) n.zahl[o.was]++;
  return n;
}
export const istPro = (s) => s.art !== 'gratis';
/** Was in diesem Monat noch geht; mit Pro ohne Ende */
export const uebrig = (s, was) => (istPro(s) ? Infinity : Math.max(0, GRATIS[was] - s.zahl[was]));

const ich = () => {
  if (getUser()) return getUser().id;
  try { return JSON.parse(localStorage.getItem('handschrift.lastUser') || 'null')?.id || null; } catch (_) { return null; }
};
let speicher = null; // falls localStorage nicht geht
function holen() {
  let d = speicher;
  try { d = JSON.parse(localStorage.getItem(KEY) || 'null') || d; } catch (_) { /* privater Modus */ }
  return d && d.wer === ich() ? d : { wer: ich(), stand: null, offen: [] };
}
function merken(d) {
  speicher = d;
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_) { /* gilt dann bis zum Neuladen */ }
  document.dispatchEvent(new CustomEvent('handschrift:pro', { detail: lesen() }));
}
export function lesen() {
  const d = holen();
  return aktuell(d.stand, d.offen);
}
/** Hat der Server für dieses Konto schon einmal geantwortet? Vorher sperrt die App nichts. */
export const bekannt = () => !!holen().stand;

async function api(methode, weg = '', daten) {
  const token = await getAccessToken();
  if (!token) throw Object.assign(new Error('Dafür brauchst du Internet und musst angemeldet sein.'), { status: 0 });
  const r = await fetch(API + weg, { method: methode, headers: { authorization: `Bearer ${token}`, ...(daten ? { 'content-type': 'application/json' } : {}) }, body: daten && JSON.stringify(daten), cache: 'no-store' }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok || !d) throw Object.assign(new Error(d?.message || (r ? 'Das hat gerade nicht geklappt. Probier es gleich nochmal.' : 'Dafür brauchst du Internet.')), { status: r?.status || 0, code: d?.error || '' });
  return d;
}
const uebernehmen = (stand) => {
  merken({ ...holen(), stand });
  return lesen();
};

let nachtragend = null;
/** Exporte und Fotos nachmelden, die ohne Internet passiert sind */
function nachtragen() {
  return (nachtragend ||= (async () => {
    for (let o = holen().offen[0]; o; o = holen().offen[0]) {
      const stand = await api('POST', '/zaehlen', o).catch((err) => {
        if (err.status === 400) return holen().stand; // kaputter Eintrag: weg damit
        throw err;
      });
      const d = holen();
      merken({ ...d, stand, offen: d.offen.filter((x) => x.id !== o.id) });
    }
  })().finally(() => (nachtragend = null)));
}
export async function laden() {
  await nachtragen();
  return uebernehmen(await api('GET'));
}
export function zaehlen(was) {
  if (istPro(lesen())) return;
  const d = holen();
  merken({ ...d, offen: [...d.offen, { was, id: uuidUpper() }] });
  nachtragen().catch(() => {}); // kommt beim nächsten Laden dran
}
export const gesehen = (name) => api('POST', '/gesehen', { name }).then(uebernehmen).catch(() => {});

export const kasse = {
  /** @returns {Promise<string>} Adresse der Bezahlseite bei Stripe */
  bestellen: async ({ plan, teilen = false }) => (await api('POST', '/kasse', { plan, teilen, sofort: true, sprache: lang() })).url,
  abholen: (sitzung) => api('POST', '/abholen', { sitzung }).then(uebernehmen),
  /** Gratis- oder Rabatt-Code */
  einloesen: (code) => api('POST', '/code', { code }).then(uebernehmen),
  kuendigen: () => api('POST', '/kuendigen', {}).then(uebernehmen),
  widerrufen: (name) => api('POST', '/widerrufen', { name }).then(uebernehmen),
  /** Konto wird gelöscht: laufende Testwoche beenden, Stand löschen */
  loeschen: () => api('DELETE'),
};
