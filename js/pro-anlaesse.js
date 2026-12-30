// Wann welche Szene läuft und wo Pro anfängt. Wird nur geladen, wenn in js/pro-schalter.js etwas an ist (oder #vorschau).
import { callRpc } from './cloud.js';
import { proAn, szenenAn, vorschau } from './pro-schalter.js';
import { euro, istPro, kasse, lesen, merken, preis, tageBis, uebrig, zaehlen, GRATIS } from './pro-stand.js';
import { karte, schrift, sprache, szene, tag, vorladen } from './szene.js';
import { paywall } from './pro-paywall.js';
import { kontoBlock, kuendigen, restAufKarte } from './pro-konto.js';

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
  ['[data-chat]', () => 'chat'],
  ['#photo-btn', () => (uebrig(lesen(), 'fotos') > 0 ? null : 'foto')],
  ['#export-gn, #export-pdf, #export-png, #export-cut, #tab-table [data-export]', () => (uebrig(lesen(), 'exporte') > 0 ? null : 'limit')],
];
function grenze(e) {
  const b = e.target.closest?.('button, a');
  if (!b || istPro(lesen())) return;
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

async function beimStart() {
  await warte(3500); // Begrüßung (js/anim.js)
  if (!(await frei())) return;
  const s = lesen();
  if (s.og && !s.geschenk && !istPro(s)) {
    await szene('geschenk'); // das Geschenk gibt es auch, wenn die Szene weggetippt wird
    await kasse.geschenk().catch(() => {});
  } else if (s.art === 'test' && !s.gekuendigt && !s.erinnert && tageBis(s) <= 2) {
    merken({ erinnert: true });
    const w = await szene('erinnerung', { preis: euro(preis(s.plan, s.og)), charge: tag(0, undefined, new Date(s.bis)) });
    if (w === 'abbrechen') await kuendigen();
  } else if (!istPro(s) && s.vormonat && !s.vormonat.gezeigt && s.vormonat.exporte >= GRATIS.exporte) {
    merken({ vormonat: { ...s.vormonat, gezeigt: true } });
    await szene('neuermonat');
  }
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
    (globalThis.requestIdleCallback || setTimeout)(() => schrift() && sprache() && ['keininternet', 'wiederonline'].forEach((n) => vorladen(n).catch(() => {})));
  }
  if (proAn()) {
    addEventListener('click', grenze, true);
    document.addEventListener('handschrift:account', (e) => kontoBlock(e.detail.dialog).catch(console.error));
    document.addEventListener('handschrift:exported', (e) => {
      if (e.detail?.written === false || istPro(lesen())) return;
      zaehlen('exporte');
      restAufKarte().catch(console.error);
    });
    beimStart().catch(console.error);
  }
  if (vorschau()) import('./pro-vorschau.js').then((m) => m.vorschauKnopf()).catch(console.error);
}
