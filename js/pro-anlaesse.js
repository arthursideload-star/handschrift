// Wann welche Szene läuft und wo Pro anfängt. Wird nur geladen, wenn in js/pro-schalter.js etwas an ist.
import { callRpc } from './cloud.js';
import { GUTSCHEIN, proAn, szenenAn } from './pro-schalter.js';
import { bekannt, euro, gesehen, istPro, kasse, laden, lesen, uebrig, zaehlen } from './pro-stand.js';
import { karte, schrift, sprache, szene, tag, vorladen } from './szene.js';
import { paywall } from './pro-paywall.js';
import { kontoBlock, kuendigen, restAufKarte } from './pro-konto.js';
import { toast } from './util.js';

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const zackAus = () => document.documentElement.classList.contains('zack-off');
const lies = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } };
const schreib = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* dann eben ohne Merken */ } };
/** Warten, bis kein Fenster offen ist (Begrüßung, Rundgang, Etappen-Dialog); gibt nach einer Minute auf */
async function frei() {
  for (let i = 0; i < 120; i++) {
    if (!document.hidden && !document.querySelector('dialog[open], .anim-over, .tour')) return true;
    await warte(500);
  }
  return false;
}
let nutzer = null;

// ------------------------------------------------------------------ Szenen für alle
const BLAETTER = 'handschrift.blaetter'; // { wer: Konto, n: exportierte Seiten seit dem Einschalten }
const MARKEN = [10, 50, 100];
const NEU_TAGE = 14;
/**
 * Was nach einem Export dran ist.
 * @param o.vorher  bisher gezählte Seiten; null = auf diesem Gerät noch nie gezählt
 * @param o.neu     Seiten dieses Exports
 * @param o.jung    Konto höchstens 14 Tage alt
 * @param o.monat   Seiten dieses Monats laut Server (mit diesem Export), 0 = unbekannt
 */
export function anlassNachExport({ vorher, neu, jung, monat }) {
  const n = (vorher || 0) + neu;
  if (vorher == null && jung && monat <= neu) return { n, szene: 'ersterexport' };
  const marke = MARKEN.filter((m) => (vorher || 0) < m && n >= m).pop();
  return marke ? { n, szene: 'meilenstein', zahl: marke } : { n, szene: null };
}
async function nachExport(d) {
  if (d.written === false || zackAus()) return;
  const alt = lies(BLAETTER);
  const vorher = alt && alt.wer === nutzer?.id ? alt.n : null;
  const neu = Math.max(1, d.pages || 1);
  const jung = !!nutzer?.createdAt && Date.now() - Date.parse(nutzer.createdAt) < NEU_TAGE * 86400e3;
  const r = vorher == null && jung ? await callRpc('my_pages') : null;
  const a = anlassNachExport({ vorher, neu, jung, monat: r?.ok ? Number(r.data) || 0 : 0 });
  schreib(BLAETTER, { wer: nutzer?.id || null, n: a.n });
  if (!a.szene) return;
  await warte(1500); // erst der Papierflieger (js/anim.js)
  await szene(a.szene, a.zahl ? { zahl: a.zahl } : {});
}

let wegSeit = 0;
let gemeldet = false;
function internet() {
  if (document.body.dataset.auth !== 'unlocked' || zackAus()) return;
  if (!navigator.onLine) {
    wegSeit = Date.now();
    const marke = wegSeit;
    setTimeout(() => { // kurze Aussetzer nicht melden
      if (navigator.onLine || wegSeit !== marke) return;
      gemeldet = true;
      karte('keininternet', { ms: 9000 });
    }, 2500);
  } else {
    wegSeit = 0;
    if (gemeldet) karte('wiederonline', { ms: 6000 });
    gemeldet = false;
  }
}

/** Alle Zeichen fertig (js/main.js → showDone). @returns 'schreiben', 'ansehen' oder null */
export const alleZeichen = () => (zackAus() ? Promise.resolve('ansehen') : szene('allezeichen'));

// ------------------------------------------------------------------ Pro: Grenzen vor dem Export, Foto und Chat
const GRENZEN = [
  ['#ws-export-gn, #ws-export-pdf, #ws-export-png', () => 'arbeitsblatt'],
  ['#tab-mindmap [data-export]', () => 'mindmap'],
  ['#tab-timeline [data-export]', () => 'zeitstrahl'],
  ['[data-chat]', () => (lies('handschrift.chat')?.hash ? null : 'chat')], // schon verbunden: Fenster zeigt, dass es Pause macht, und löschen geht
  ['#photo-btn', () => (uebrig(lesen(), 'fotos') > 0 ? null : 'foto')],
  ['#export-gn, #export-pdf, #export-png, #export-cut, #tab-table [data-export]', () => (uebrig(lesen(), 'exporte') > 0 ? null : 'limit')],
];
function grenze(e) {
  const b = e.target.closest?.('button, a');
  if (!b || !bekannt() || istPro(lesen())) return;
  const g = GRENZEN.find(([wo]) => b.matches(wo));
  const grund = g?.[1]();
  if (!grund) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const offen = b.closest('dialog[open]');
  offen?.close();
  if (grund === 'limit' && !zackAus()) szene('limit').then((w) => w === 'pro' && paywall('limit'));
  else paywall(grund);
}

// ------------------------------------------------------------------ Pro: Szenen, wenn wirklich etwas passiert ist
// Der Server merkt sich, was noch niemand gesehen hat (momente). So läuft „Pro gekauft“ auch dann, wenn jemand anders über
// den Link bezahlt hat, und jede Szene nur einmal, egal auf welchem Gerät.
const in_ = (iso, tage = 0) => new Date(Date.parse(iso) + tage * 86400e3);
const lang_ = { day: 'numeric', month: 'long', year: 'numeric' };
const kurz_ = { day: 'numeric', month: 'short' };
const WERTE = {
  main: (s) => ({ sub: s.plan === 'immer' ? (s.geschenk ? 'Geschenkt. Für immer.' : 'Bezahlt. Fertig. Nie wieder etwas zahlen.') : `Bis ${tag(0, lang_, in_(s.bis))}. Endet von selbst.` }),
  testwoche: (s) => ({
    preis: euro(s.cent), remind: tag(0, kurz_, in_(s.bis, -2)), charge: tag(0, kurz_, in_(s.bis)),
    ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`d${i}`, in_(s.bis, i - 7).getDate()])),
  }),
  geschenk: (s) => ({ end: tag(0, undefined, in_(s.bis)) }),
  neuermonat: () => ({}),
  erinnerung: (s) => {
    const rest = Math.ceil((Date.parse(s.bis) - Date.now()) / 86400e3);
    return { preis: euro(s.cent), charge: tag(0, undefined, in_(s.bis)), rest: rest > 1 ? 'Noch 2 Tage testen' : 'Der letzte Testtag' };
  },
};
const OHNE_ZACK = { main: 'Pro ist an.', testwoche: 'Deine Testwoche läuft.', geschenk: 'Du hast einen Monat Pro geschenkt bekommen.' };
let spielt = false;
async function momente() {
  if (spielt) return;
  spielt = true;
  try {
    for (let name = lesen().momente[0]; name; name = lesen().momente[0]) {
      if (!(await frei())) return;
      const s = lesen();
      // Was nicht mehr stimmt (inzwischen gekündigt, abgelaufen), nur abhaken
      const passt = WERTE[name] && (name === 'neuermonat' || istPro(s));
      let wahl = null;
      if (passt && zackAus() && name !== 'erinnerung') OHNE_ZACK[name] && toast(OHNE_ZACK[name], 'ok', 6000);
      else if (passt) wahl = await szene(name, WERTE[name](s));
      await gesehen(name);
      if (wahl === 'abbrechen') await kuendigen();
      if (lesen().momente[0] === name) return; // nicht abgehakt (kein Internet): beim nächsten Laden wieder
    }
  } finally {
    spielt = false;
  }
}

/** Zurück von der Seite von Stripe (?pro=fertig&sitzung=…) */
async function vonStripe() {
  const q = new URLSearchParams(location.search);
  const was = q.get('pro');
  const sitzung = q.get('sitzung');
  if (!was) return false;
  q.delete('pro');
  q.delete('sitzung');
  history.replaceState(null, '', location.pathname + (`${q}` ? `?${q}` : '') + location.hash);
  if (was !== 'fertig' || !sitzung) return toast('Nichts bestellt.', 'info'), false;
  toast('Einen Moment …', 'info');
  const s = await kasse.abholen(sitzung);
  if (s.wartet) toast('Deine Zahlung ist unterwegs. Sobald sie da ist, geht Pro von selbst an.', 'ok', 8000);
  return true;
}

let geladen = 0;
async function auffrischen() {
  geladen = Date.now();
  await laden();
}
async function beimStart() {
  const gerade = await vonStripe().catch((err) => (console.error(err), false)); // laden() sieht gleich noch einmal nach
  await auffrischen();
  if (!gerade) await warte(3500); // Begrüßung (js/anim.js)
  await momente();
  await gutschein();
}

/** Über einen Link mit Code gekommen: Das Feld ist schon ausgefüllt, einlösen tippt man selbst */
async function gutschein() {
  let code = null;
  try { code = localStorage.getItem(GUTSCHEIN); } catch (_) { /* privater Modus */ }
  if (!code || !(await frei())) return;
  localStorage.removeItem(GUTSCHEIN);
  await paywall('konto', { code });
}

// ------------------------------------------------------------------ Start
let laeuft = false;
export function starten(user) {
  if (user) nutzer = user;
  if (laeuft) return;
  laeuft = true;
  document.addEventListener('handschrift:authed', (e) => (nutzer = e.detail?.user || nutzer));
  if (szenenAn()) {
    document.addEventListener('handschrift:exported', (e) => nachExport(e.detail || {}).catch(console.error));
    addEventListener('online', internet);
    addEventListener('offline', internet);
    // Mit Offline-Speicher liegt alles schon da (SHELL in sw.js). Ein Abruf beim Start würde dort nur den Wechsel auf eine neue
    // Version aufhalten: Chrome wartet damit rund 30 Sekunden, wenn gerade noch etwas lädt.
    if (!navigator.serviceWorker?.controller) (globalThis.requestIdleCallback || setTimeout)(() => schrift() && sprache() && ['keininternet', 'wiederonline'].forEach((n) => vorladen(n).catch(() => {})));
  }
  if (!proAn()) return;
  addEventListener('click', grenze, true);
  document.addEventListener('handschrift:account', (e) => kontoBlock(e.detail.dialog).catch(console.error));
  document.addEventListener('handschrift:exported', (e) => {
    if (e.detail?.written === false || istPro(lesen())) return;
    zaehlen('exporte');
    restAufKarte().catch(console.error);
  });
  // Foto → Handschrift (js/board-ui.js): vor dem Erkennen fragen, gezählt wird erst, wenn es geklappt hat
  document.addEventListener('handschrift:foto', (e) => {
    if (istPro(lesen())) return;
    if (e.detail === 'fertig') return zaehlen('fotos');
    if (!bekannt() || uebrig(lesen(), 'fotos') > 0) return;
    e.preventDefault();
    paywall('foto');
  });
  const leise = (err) => err?.status !== 0 && console.warn('Pro', err?.message); // ohne Internet gilt der gemerkte Stand
  beimStart().catch(leise);
  const wieder = () => !document.hidden && Date.now() - geladen > 60_000 && auffrischen().then(momente).catch(leise);
  document.addEventListener('visibilitychange', wieder);
  addEventListener('online', wieder);
  document.addEventListener('handschrift:pro', (e) => geladen && e.detail.momente.length && momente().catch(leise)); // z. B. der geschickte Link wurde bezahlt
}
